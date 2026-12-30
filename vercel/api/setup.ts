import { ensureTables } from "./_lib/db.js";
import { handle, header, requireMethod, type ApiRequest, type ApiResponse } from "./_lib/http.js";

// POST /api/setup — optional manual table creation. Tables are created
// automatically on first API use, so this endpoint is only a fallback.
// Guarded by the SETUP_SECRET environment variable: send it as the
// `x-setup-secret` header. If SETUP_SECRET is not set, setup is disabled.
// Idempotent; existing data is never dropped.

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (!requireMethod(req, res, "POST")) return;
  const secret = process.env.SETUP_SECRET;
  if (!secret) {
    res.status(503).json({
      error: "SETUP_SECRET is not set, so /api/setup is disabled. Tables are created automatically on first use, so this is optional. See README-VERCEL.md.",
    });
    return;
  }
  if (header(req, "x-setup-secret") !== secret) {
    res.status(401).json({ error: "Wrong or missing x-setup-secret header." });
    return;
  }
  await handle(res, async () => {
    await ensureTables(true);
    res.status(200).json({ ok: true, tables: ["progress", "attempts", "mistakes"] });
  });
}
