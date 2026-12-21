// Pincode → state and districts, from India Post's public pincode service (api.postalpincode.in).
// Used to find the delivery zone for freight (zones.js). Answers are kept in memory for a day.
import { shippingSettings } from "./settings.js";
import { ZONES, zoneOf } from "./zones.js";

const CACHE = new Map(), TTL = 24 * 36e5, MAX = 5000;
export const PIN = /^[1-9][0-9]{5}$/;

/* {pin, state, districts, place} or null when India Post has no such pincode.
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
  const v = pos.length ? { pin, state: pos[0].State, districts: [...new Set(pos.map(p => p.District))], place: pos[0].District } : null;
  if (CACHE.size >= MAX) CACHE.delete(CACHE.keys().next().value);
  CACHE.set(pin, { v, at: Date.now() });
  return v;
}

/* delivery zone of an address {pincode, state, city}: by its pincode's districts when the
   service answers, else by state and city alone */
export async function zoneForAddress(addr) {
  const s = await shippingSettings();
  let districts = [];
  if (addr?.pincode) { try { districts = (await lookupPincode(addr.pincode))?.districts || []; } catch { /* service down: state and city only */ } }
  return zoneOf({ ...addr, districts }, s.ncrCities);
}

/* public answer for GET /api/pincode/:pin */
export async function pincodeZone(pin) {
  const v = await lookupPincode(pin);
  if (!v) return null;
  const s = await shippingSettings();
  const zone = zoneOf(v, s.ncrCities);
  return { pin: v.pin, state: v.state, place: v.place, zone, zoneName: ZONES[zone].name };
}
