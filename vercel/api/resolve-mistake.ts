import { and, eq } from "drizzle-orm";
import { getDb } from "./_lib/db.js";
import { handle, parseBody, requireMethod, requireUserId, type ApiRequest, type ApiResponse } from "./_lib/http.js";
import * as schema from "./_lib/schema.js";
import { loadState, resolveMistakeSchema } from "./_lib/state.js";

// POST /api/resolve-mistake — mark one notebook entry resolved/reopened.
// Scoped to the caller's user id: nobody can touch another player's rows.
export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (!requireMethod(req, res, "POST")) return;
  const key = requireUserId(req, res);
  if (!key) return;
  const args = parseBody(req, res, resolveMistakeSchema);
  if (!args) return;
  await handle(res, async () => {
    const db = getDb();
    await db.update(schema.mistakes)
      .set({ resolved: args.resolved })
      .where(and(eq(schema.mistakes.id, args.id), eq(schema.mistakes.playerKey, key)));
    res.status(200).json(await loadState(db, key));
  });
}
