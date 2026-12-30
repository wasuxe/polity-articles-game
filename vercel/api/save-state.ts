import { eq } from "drizzle-orm";
import { getDb } from "./_lib/db.js";
import { handle, parseBody, requireMethod, requireUserId, type ApiRequest, type ApiResponse } from "./_lib/http.js";
import * as schema from "./_lib/schema.js";
import { loadState, nextStreak, saveStateSchema } from "./_lib/state.js";

// POST /api/save-state — saves the progress snapshot (absolute, monotonic
// XP) and optionally records one attempt plus its mistakes, idempotently
// by client id (unique client_id + onConflictDoNothing, same as original).
export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (!requireMethod(req, res, "POST")) return;
  const key = requireUserId(req, res);
  if (!key) return;
  const args = parseBody(req, res, saveStateSchema);
  if (!args) return;
  await handle(res, async () => {
    const db = getDb();
    const existing = (await db.select().from(schema.progress)
      .where(eq(schema.progress.playerKey, key)))[0];
    const xp = Math.max(existing?.xp ?? 0, args.xp);
    const streak = nextStreak(existing?.lastDate ?? null, existing?.streak ?? 0, args.localDate);
    const values = {
      playerKey: key, xp, streak, lastDate: args.localDate,
      snapshot: JSON.stringify(args.snapshot), updatedAt: new Date(),
    };
    if (existing) {
      await db.update(schema.progress).set(values).where(eq(schema.progress.playerKey, key));
    } else {
      await db.insert(schema.progress).values(values);
    }
    if (args.attempt) {
      await db.insert(schema.attempts).values({
        playerKey: key, clientId: `${key}:${args.attempt.clientId}`,
        lecture: args.attempt.lecture, kind: args.attempt.kind,
        score: args.attempt.score, total: args.attempt.total,
      }).onConflictDoNothing();
    }
    for (const m of args.mistakes) {
      await db.insert(schema.mistakes).values({
        playerKey: key, clientId: `${key}:${m.clientId}`,
        itemKey: m.itemKey, lecture: m.lecture, prompt: m.prompt,
        correct: m.correct, chosen: m.chosen,
      }).onConflictDoNothing();
    }
    res.status(200).json(await loadState(db, key));
  });
}
