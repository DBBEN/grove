import { TZ } from '../config/env.js';

export function today() {
  return new Date().toLocaleDateString('en-CA', { timeZone: TZ }); // YYYY-MM-DD
}

export const isDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));

const utc = (s) => new Date(`${s}T00:00:00Z`);
const iso = (d) => d.toISOString().slice(0, 10);

/** Strict YYYY-MM-DD that exists on the calendar (rejects 2027-02-31). */
export const isCalendarDate = (s) => isDate(s) && iso(utc(s)) === s;
export const addDays = (s, n) => iso(new Date(utc(s).getTime() + n * 864e5));
export const daysBetween = (a, b) => Math.round((utc(b) - utc(a)) / 864e5);
/** Add months, landing on anchorDay or the last day of a shorter month. */
export function addMonths(s, n, anchorDay = Number(s.slice(8))) {
  const [y, m] = s.split('-').map(Number);
  const last = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate();
  return iso(new Date(Date.UTC(y, m - 1 + n, Math.min(anchorDay, last))));
}
