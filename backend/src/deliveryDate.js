// The delivery date a customer is shown (owner, 1 Jan 2027): a real date, counted in working days from the day of the order.
//   Delhi NCR 3, nearby states 4, rest of India 7, and 2 more when anything in the order is printed with a logo or text.
//   The days are set in Admin → Settings → Shipping. Sundays don't count, so the date is never a Sunday.
//   The day is India's day, wherever the server is, and the time of the order makes no difference.
export const DEFAULT_DAYS = { NCR: 3, NORTH: 4, REST: 7, LOGO: 2 };

/* working days for a zone (zones.js), or null when the zone isn't known yet */
export const deliveryDays = (zone, logo, days = DEFAULT_DAYS) => ["NCR", "NORTH", "REST"].includes(zone) ? days[zone] + (logo ? days.LOGO : 0) : null;

/* the date n working days after the India day of `from`, as 2027-01-05 */
export function dateKey(from, n) {
  const d = new Date(from.getTime() + 330 * 6e4);      // India is 5½ hours ahead all year, so the UTC fields now hold India's day
  while (n > 0) { d.setUTCDate(d.getUTCDate() + 1); if (d.getUTCDay() !== 0) n--; }
  return d.toISOString().slice(0, 10);
}
/* 2027-01-05 → "Tue, 5 Jan 2027" */
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const dayText = key => { const d = new Date(key + "T00:00:00Z"); return `${DAYS[d.getUTCDay()]}, ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`; };
/* "Tue, 5 Jan 2027", or "" when the zone isn't known */
export const deliveryDate = (zone, logo, days, from = new Date()) => { const n = deliveryDays(zone, logo, days); return n == null ? "" : dayText(dateKey(from, n)); };
