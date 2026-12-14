// Starts a local PostgreSQL server for development, installed through npm
// (embedded-postgres), so nobody has to install Postgres by hand.
// Data lives in apps/api/.pgdata and survives restarts.
// If you already run your own PostgreSQL, skip this script and point
// DATABASE_URL in apps/api/.env at your server instead.
import EmbeddedPostgres from 'embedded-postgres';
import { existsSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.join(here, '..', '.pgdata');
const PORT = Number(process.env.PG_PORT || 5433);
const DATABASES = ['foodloop', 'foodloop_test'];

function portInUse(port) {
  return new Promise((resolve) => {
    const socket = net.connect(port, '127.0.0.1');
    socket.once('connect', () => { socket.end(); resolve(true); });
    socket.once('error', () => resolve(false));
  });
}

if (await portInUse(PORT)) {
  console.log(`PostgreSQL is already running on port ${PORT}.`);
  process.exit(0);
}

const pg = new EmbeddedPostgres({
  databaseDir: dataDir,
  user: 'foodloop',
  password: 'foodloop',
  port: PORT,
  persistent: true,
  onLog: () => {},
});

if (!existsSync(path.join(dataDir, 'PG_VERSION'))) {
  console.log('Creating a new local database cluster…');
  await pg.initialise();
}
await pg.start();

const client = pg.getPgClient();
await client.connect();
for (const name of DATABASES) {
  const { rowCount } = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [name]);
  if (!rowCount) await client.query(`CREATE DATABASE ${name}`);
}
await client.end();

console.log(`PostgreSQL ready on port ${PORT} (databases: ${DATABASES.join(', ')}). Press Ctrl+C to stop.`);

async function shutdown() {
  await pg.stop();
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
