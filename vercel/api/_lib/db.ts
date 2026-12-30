import { neon } from "@neondatabase/serverless";
import { drizzle, type NeonHttpDatabase } from "drizzle-orm/neon-http";
import * as schema from "./schema.js";

export type Db = NeonHttpDatabase<typeof schema>;

export class ConfigError extends Error {}

/**
 * Returns a Drizzle client over Neon's HTTP driver.
 * Throws ConfigError with a clear message when DATABASE_URL is missing —
 * handlers turn that into a 503 JSON error instead of crashing.
 * The connection string comes only from the environment (Vercel sets it
 * when you add Neon Postgres from the Marketplace). Never hardcode it.
 */
export function getDb(): Db {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new ConfigError(
      "DATABASE_URL is not set. Add Neon Postgres in Vercel (Storage → Marketplace) or set DATABASE_URL in Project Settings → Environment Variables, then redeploy. See README-VERCEL.md.",
    );
  }
  return drizzle(neon(url), { schema });
}

export function getSql() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new ConfigError(
      "DATABASE_URL is not set. Add Neon Postgres in Vercel (Storage → Marketplace) or set DATABASE_URL in Project Settings → Environment Variables, then redeploy. See README-VERCEL.md.",
    );
  }
  return neon(url);
}

// Idempotent table creation. The API runs this automatically on first use
// (see ensureTables below), so deploying needs no manual setup step;
// POST /api/setup still runs the same DDL on demand. Existing data is
// never dropped.
export const SETUP_DDL = [
  `CREATE TABLE IF NOT EXISTS progress (
     player_key TEXT PRIMARY KEY,
     xp INTEGER NOT NULL DEFAULT 0,
     streak INTEGER NOT NULL DEFAULT 0,
     last_date TEXT,
     snapshot TEXT NOT NULL DEFAULT '{}',
     updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
   )`,
  `CREATE TABLE IF NOT EXISTS attempts (
     id SERIAL PRIMARY KEY,
     player_key TEXT NOT NULL,
     client_id TEXT NOT NULL UNIQUE,
     lecture TEXT NOT NULL,
     kind TEXT NOT NULL,
     score INTEGER NOT NULL,
     total INTEGER NOT NULL,
     created_at TIMESTAMPTZ NOT NULL DEFAULT now()
   )`,
  `CREATE TABLE IF NOT EXISTS mistakes (
     id SERIAL PRIMARY KEY,
     player_key TEXT NOT NULL,
     client_id TEXT NOT NULL UNIQUE,
     item_key TEXT NOT NULL,
     lecture TEXT NOT NULL,
     prompt TEXT NOT NULL,
     correct TEXT NOT NULL,
     chosen TEXT NOT NULL,
     resolved BOOLEAN NOT NULL DEFAULT false,
     created_at TIMESTAMPTZ NOT NULL DEFAULT now()
   )`,
  `CREATE INDEX IF NOT EXISTS attempts_player_idx ON attempts (player_key, id DESC)`,
  `CREATE INDEX IF NOT EXISTS mistakes_player_idx ON mistakes (player_key, id DESC)`,
];

// Postgres codes a concurrent CREATE ... IF NOT EXISTS can still raise when
// two cold starts race: 42P07 duplicate_table, 42710 duplicate_object,
// 23505 unique_violation (catalog race). The object exists by then, so a
// short retry settles it.
const RACE_CODES = new Set(["42P07", "42710", "23505"]);

async function runDdl(): Promise<void> {
  const sql = getSql();
  for (const statement of SETUP_DDL) {
    for (let attempt = 0; ; attempt++) {
      try {
        await sql.query(statement);
        break;
      } catch (err) {
        const code = (err as { code?: unknown })?.code
          ?? (err as { cause?: { code?: unknown } })?.cause?.code;
        if (typeof code === "string" && RACE_CODES.has(code) && attempt < 3) {
          await new Promise((r) => setTimeout(r, 150 * (attempt + 1)));
          continue;
        }
        throw err;
      }
    }
  }
}

// Once per cold start: the first request creates the tables if needed,
// later requests only await an already-resolved promise.
let tablesReady: Promise<void> | null = null;

export function ensureTables(force = false): Promise<void> {
  if (force || !tablesReady) {
    tablesReady = runDdl().catch((err) => {
      // Don't cache a failure — the next request retries from scratch.
      tablesReady = null;
      throw err;
    });
  }
  return tablesReady;
}
