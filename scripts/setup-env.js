// Create .env from .env.example with random secrets. Cross-platform; never overwrites an existing .env.
import crypto from 'node:crypto';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const at = (f) => fileURLToPath(new URL(`../${f}`, import.meta.url));

if (fs.existsSync(at('.env'))) {
  console.log('.env already exists; leaving it alone.');
} else {
  const secrets = { APP_PASSWORD: 9, API_TOKEN: 24, SESSION_SECRET: 32 };
  let env = fs.readFileSync(at('.env.example'), 'utf8');
  for (const [key, bytes] of Object.entries(secrets)) {
    env = env.replace(new RegExp(`^${key}=.*$`, 'm'), `${key}=${crypto.randomBytes(bytes).toString('base64url')}`);
  }
  fs.writeFileSync(at('.env'), env, { mode: 0o600 });
  console.log('Created .env with fresh secrets. Your login password is APP_PASSWORD in that file.');
}
