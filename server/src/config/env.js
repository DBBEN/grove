// Every path and process-level setting is resolved here, independent of the current working directory.
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SERVER_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

export const TZ = process.env.TZ || 'Asia/Manila';
export const CURRENCY = process.env.CURRENCY || 'PHP';
export const PORT = Number(process.env.PORT) || 8088;
/** SQLite database and generated secrets. Defaults to server/data for local development. */
export const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(SERVER_ROOT, 'data'));
/** Built web client, served by the API in production. */
export const PUBLIC_DIR = path.resolve(process.env.PUBLIC_DIR || path.join(SERVER_ROOT, '..', 'client', 'dist'));
