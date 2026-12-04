import { bad } from './errors.js';

// Money is stored as integer centavos.
export const toMinor = (x) => {
  const v = typeof x === 'string' ? Number(x.replace(/,/g, '')) : x;
  if (!Number.isFinite(v)) throw bad(`Invalid amount: ${x}`);
  return Math.round(v * 100);
};
export const fromMinor = (m) => (m ?? 0) / 100;
