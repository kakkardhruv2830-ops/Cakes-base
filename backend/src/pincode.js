// Pincode → state and districts, from India Post's public pincode service (api.postalpincode.in).
// Used to find the delivery zone for freight (zones.js). Answers are kept in memory for a day.
import { bad } from "./core.js";
import { shippingSettings } from "./settings.js";
import { ZONES, zoneOf } from "./zones.js";

const CACHE = new Map(), TTL = 24 * 36e5, MAX = 5000;
export const PIN = /^[1-9][0-9]{5}$/;

/* India Post still uses some old state names; the address form uses today's */
const TODAY = { "jammu & kashmir": "Jammu and Kashmir", pondicherry: "Puducherry", orissa: "Odisha", uttaranchal: "Uttarakhand", chattisgarh: "Chhattisgarh",
  "andaman & nicobar islands": "Andaman and Nicobar Islands", "andaman & nicobar": "Andaman and Nicobar Islands", "daman & diu": "Dadra and Nagar Haveli and Daman and Diu", "dadra & nagar haveli": "Dadra and Nagar Haveli and Daman and Diu" };
const stateOf = p => {
  if (/^(leh|kargil)\b/i.test(p.District || "")) return "Ladakh";
  const s = String(p.State || "").trim();
  return TODAY[s.toLowerCase().replace(/ and /g, " & ")] || s;
};
const uniq = a => [...new Set(a.map(x => String(x || "").trim()).filter(x => x && x !== "NA"))];

/* {pin, state, states, districts, places, place} or null when India Post has no such pincode.
   Throws when the service can't be reached (the caller decides what to do). */
export async function lookupPincode(pin) {
  pin = String(pin || "").trim();
  if (!PIN.test(pin)) return null;
  const hit = CACHE.get(pin);
  if (hit && Date.now() - hit.at < TTL) return hit.v;
  const r = await fetch(`https://api.postalpincode.in/pincode/${pin}`, { signal: AbortSignal.timeout(7000) });
  if (!r.ok) throw new Error(`pincode service ${r.status}`);
  const j = (await r.json())?.[0];
  const pos = j?.Status === "Success" ? j.PostOffice || [] : [];
  if (!pos.length && !/no records/i.test(j?.Message || "")) throw new Error("pincode service gave no answer");   /* a fault, not "no such pincode" */
  const states = uniq(pos.map(stateOf)), districts = uniq(pos.map(p => p.District));
  const v = pos.length ? { pin, state: states[0], states, districts, places: uniq(pos.map(p => p.Block)), place: districts[0] || states[0] } : null;
  if (CACHE.size >= MAX) CACHE.delete(CACHE.keys().next().value);
  CACHE.set(pin, { v, at: Date.now() });
  return v;
}

/* The pincode decides the zone, not the state or city typed with it: a far pincode typed with "Delhi" or "Gurugram"
   must not get the Delhi NCR price (29 Dec 2026). A pincode that lies in two states follows the state typed, if it is one of them.
   places are matched like districts, because the owner's NCR list may name a town that is not a district. */
const zoneOfPin = (v, typed, cities) => zoneOf({ state: v.states.includes(typed) ? typed : v.state, districts: [...v.districts, ...v.places] }, cities);

/* delivery zone of an address {pincode, state, city}: by its pincode; by state and city alone only when the
   service can't be reached or doesn't know the pincode */
export async function zoneForAddress(addr) {
  const s = await shippingSettings();
  let v = null;
  if (addr?.pincode) { try { v = await lookupPincode(addr.pincode); } catch { /* service down: state and city only */ } }
  return v ? zoneOfPin(v, addr.state, s.ncrCities) : zoneOf(addr, s.ncrCities);
}

/* states whose border the post offices of a pincode do not follow exactly: either name is accepted */
const NEAR = [["Chandigarh", "Punjab", "Haryana"], ["Jammu and Kashmir", "Ladakh"], ["Andhra Pradesh", "Telangana"]];
/* a delivery address in India must have a real pincode, in the state chosen with it. When the service can't be reached the address is accepted as typed. */
export async function checkPincode(a) {
  if (String(a.country || "India").trim().toLowerCase() !== "india") return;
  let v;
  try { v = await lookupPincode(a.pincode); } catch { return; }
  if (!v) throw bad("We couldn't find that PIN code. Please check it.", { field: "pincode" });
  if (v.states.includes(a.state) || NEAR.some(g => g.includes(a.state) && v.states.some(s => g.includes(s)))) return;
  throw bad(`PIN code ${v.pin} is in ${v.states.join(" / ")}, not ${a.state}. Please correct the PIN code or the state.`, { field: "state" });
}

/* public answer for GET /api/pincode/:pin. city: what the address form fills in (all of Delhi's districts are the city Delhi) */
export async function pincodeZone(pin) {
  const v = await lookupPincode(pin);
  if (!v) return null;
  const zone = zoneOfPin(v, "", (await shippingSettings()).ncrCities);
  return { pin: v.pin, state: v.state, place: v.place, city: v.state === "Delhi" ? "Delhi" : v.place, zone, zoneName: ZONES[zone].name };
}
