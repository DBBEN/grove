import { createApp } from './app.js';
import { CURRENCY, PORT, TZ } from './config/env.js';
import { db } from './db/index.js';

const server = createApp().listen(PORT, '0.0.0.0', () => console.log(`Grove listening on :${PORT} (tz ${TZ}, ${CURRENCY})`));
const stop = () => server.close(() => { db.close(); process.exit(0); });
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
