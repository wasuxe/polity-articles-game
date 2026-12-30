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
