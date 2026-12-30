import { getSql } from "./_lib/db.js";
import { handle, header, requireMethod, type ApiRequest, type ApiResponse } from "./_lib/http.js";

// POST /api/setup — one-time (idempotent) table creation.
// Guarded by the SETUP_SECRET environment variable: send it as the
// `x-setup-secret` header. If SETUP_SECRET is not set, setup is disabled.
// Safe to run more than once; existing data is never dropped.

const DDL = [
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

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (!requireMethod(req, res, "POST")) return;
  const secret = process.env.SETUP_SECRET;
  if (!secret) {
    res.status(503).json({
      error: "SETUP_SECRET is not set, so /api/setup is disabled. Set it in Vercel → Project Settings → Environment Variables, redeploy, then retry. See README-VERCEL.md.",
    });
    return;
  }
  if (header(req, "x-setup-secret") !== secret) {
    res.status(401).json({ error: "Wrong or missing x-setup-secret header." });
    return;
  }
  await handle(res, async () => {
    const sql = getSql();
    for (const statement of DDL) {
      await sql.query(statement);
    }
    res.status(200).json({ ok: true, tables: ["progress", "attempts", "mistakes"] });
  });
}
