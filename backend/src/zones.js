// Delivery zones for per-piece freight (owner's "Price List with Freight", 21 Dec 2026):
//   NCR    Delhi NCR: the state Delhi, plus the NCR cities listed in Admin → Settings → Shipping & Freight
//   NORTH  Haryana / Punjab / Rajasthan / UP / Himachal / J&K
//   REST   Rest of India
export const ZONES = {
  NCR: { name: "Delhi NCR", field: "freightNcrPaise" },
  NORTH: { name: "Haryana / Punjab / Rajasthan / UP / Himachal / J&K", field: "freightNorthPaise" },
  REST: { name: "Rest of India", field: "freightRestPaise" },
};
export const NORTH_STATES = ["Haryana", "Punjab", "Rajasthan", "Uttar Pradesh", "Himachal Pradesh", "Jammu and Kashmir"];
/* starting list only; the owner edits it in Admin → Settings → Shipping & Freight */
export const DEFAULT_NCR_CITIES = ["Gurugram", "Gurgaon", "Faridabad", "Noida", "Greater Noida", "Gautam Buddha Nagar", "Ghaziabad"];

const norm = s => String(s || "").trim().toLowerCase().replace(/\s+/g, " ").replace(/&/g, "and");

/* zone key for an address {state, city, districts}, or null when the state is unknown.
   districts: the India Post districts of its pincode (see pincode.js), matched like the city */
export function zoneOf(addr, ncrCities = DEFAULT_NCR_CITIES) {
  const state = norm(addr?.state);
  if (!state) return null;
  if (state === "delhi" || state === "new delhi" || state === "nct of delhi") return "NCR";
  const places = [addr?.city, ...(addr?.districts || [])].map(norm).filter(Boolean);
  if (places.some(pl => ncrCities.some(c => norm(c) === pl))) return "NCR";
  if (NORTH_STATES.some(s => norm(s) === state)) return "NORTH";
  return "REST";
}
