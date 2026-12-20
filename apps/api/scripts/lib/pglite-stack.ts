import { readdirSync, readFileSync, existsSync } from 'node:fs';
import type { Socket } from 'node:net';
import { resolve } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import { seedReference } from '../seed/reference';

const MIGRATIONS_DIR = resolve(__dirname, '../../prisma/migrations');

export interface PgliteStack {
  /** Connection string for the socket server. The only user is `postgres` (a superuser); drop to forma_app with DB_SET_ROLE. */
  url: string;
  db: PGlite;
  stop(): Promise<void>;
}

/** Applies every `prisma/migrations/*​/migration.sql` that has not been applied yet, in name order. */
export async function applyMigrations(db: PGlite): Promise<string[]> {
  await db.exec(`CREATE TABLE IF NOT EXISTS _forma_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`);
  const done = new Set((await db.query<{ name: string }>('SELECT name FROM _forma_migrations')).rows.map((r) => r.name));
  const applied: string[] = [];
  const dirs = readdirSync(MIGRATIONS_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory() && existsSync(resolve(MIGRATIONS_DIR, d.name, 'migration.sql')))
    .map((d) => d.name)
    .sort();
  for (const name of dirs) {
    if (done.has(name)) continue;
    await db.exec(readFileSync(resolve(MIGRATIONS_DIR, name, 'migration.sql'), 'utf8'));
    await db.query('INSERT INTO _forma_migrations (name) VALUES ($1)', [name]);
    applied.push(name);
  }
  return applied;
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/**
 * PGlite is one backend with one session. pglite-socket can accept several sockets at once, but it feeds their
 * protocol messages to the backend one message at a time, which is only safe inside a transaction. So this admits ONE
 * socket at a time and makes the next one wait until the previous one has completely detached, instead of the library's
 * behaviour of dropping a connection that arrives a few milliseconds too early (ECONNRESET / "Connection terminated
 * unexpectedly"). Every new connection also starts from a clean session (DISCARD ALL), like a new connection to a
 * real PostgreSQL server: no role, settings or prepared statements left over from the previous client.
 *
 * A connection that is never closed would block the next one forever, so a waiting socket gives up after `waitMs`
 * and says why on stderr.
 */
function admitOneConnectionAtATime(server: PGLiteSocketServer, db: PGlite, waitMs: number): void {
  const internals = server as unknown as { handleConnection(socket: Socket): Promise<void> };
  const admit = internals.handleConnection.bind(server);
  let queue: Promise<void> = Promise.resolve();
  internals.handleConnection = (socket: Socket) => {
    const turn = queue.then(async () => {
      const deadline = Date.now() + waitMs;
      while (server.getStats().activeConnections > 0 && !socket.destroyed) {
        if (Date.now() > deadline) {
          console.error(`[pglite-stack] refusing a connection: another connection stayed open for ${waitMs} ms. Close clients you open (pool.end / client.end).`);
          socket.destroy();
          return;
        }
        await sleep(2);
      }
      if (socket.destroyed) return;
      await db.exec('DISCARD ALL');
      await admit(socket);
    });
    queue = turn.catch(() => undefined);
    return turn;
  };
}

/**
 * PostgreSQL running inside this process (PGlite, real Postgres compiled to WebAssembly), reachable over TCP so the
 * normal `pg` driver and Prisma can use it. It serves ONE connection at a time (so keep DB_POOL_MAX=1; further
 * connections wait for the current one to close) and has ONE user, which is why the API drops to the limited forma_app
 * role with DB_SET_ROLE. Used by the test suite and by the Docker-free development stack (`pnpm stack:pglite`).
 * Production uses a real PostgreSQL server.
 *
 * What this cannot show: genuine concurrent transactions. Tests that depend on real lock contention need a real
 * PostgreSQL (see docs/testing.md).
 */
export async function startPgliteStack(options: { port?: number; dataDir?: string; connectionWaitMs?: number } = {}): Promise<PgliteStack> {
  const db = new PGlite(options.dataDir);
  await db.waitReady;
  await applyMigrations(db);
  await seedReference((sql, params) => db.query(sql, params as unknown[]));
  // The server's own limit is set high on purpose: it would drop a connection arriving before the last one has fully
  // detached. The one-at-a-time rule is enforced (with waiting) by admitOneConnectionAtATime.
  const server = new PGLiteSocketServer({ db, port: options.port ?? 0, host: '127.0.0.1', maxConnections: 64 });
  admitOneConnectionAtATime(server, db, options.connectionWaitMs ?? 20_000);
  await server.start();
  const address = server.getServerConn();
  const port = Number(address.split(':').pop());
  return {
    url: `postgresql://postgres:postgres@127.0.0.1:${port}/postgres?sslmode=disable`,
    db,
    stop: async () => {
      await server.stop();
      await db.close();
    },
  };
}
