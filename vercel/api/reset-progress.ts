import { eq } from "drizzle-orm";
import { getDb } from "./_lib/db.js";
import { handle, requireMethod, requireUserId, type ApiRequest, type ApiResponse } from "./_lib/http.js";
import * as schema from "./_lib/schema.js";
import { loadState } from "./_lib/state.js";

// POST /api/reset-progress — wipe only the caller's own progress.
export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (!requireMethod(req, res, "POST")) return;
  const key = requireUserId(req, res);
  if (!key) return;
  await handle(res, async () => {
    const db = getDb();
    await db.delete(schema.progress).where(eq(schema.progress.playerKey, key));
    await db.delete(schema.attempts).where(eq(schema.attempts.playerKey, key));
    await db.delete(schema.mistakes).where(eq(schema.mistakes.playerKey, key));
    res.status(200).json(await loadState(db, key));
  });
}
