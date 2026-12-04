import { bad } from '../utils/errors.js';

/** Parse a positive integer route parameter. */
export const id = (req, name = 'id') => {
  const n = Number(req.params[name]);
  if (!Number.isInteger(n) || n <= 0) throw bad('Invalid id');
  return n;
};
