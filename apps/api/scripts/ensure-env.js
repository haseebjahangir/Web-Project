// Creates apps/api/.env from .env.example on first setup, with a random JWT secret.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const target = path.join(dir, '.env');
if (existsSync(target)) {
  console.log('apps/api/.env already exists, leaving it as is.');
} else {
  const example = readFileSync(path.join(dir, '.env.example'), 'utf8');
  writeFileSync(target, example.replace('change-me-to-a-long-random-string', crypto.randomBytes(32).toString('hex')));
  console.log('Created apps/api/.env with a random JWT secret.');
}
