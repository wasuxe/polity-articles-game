import { defineAction, z, type ActionsModule, type Ctx } from "@hatch/space-sdk";
import { desc, eq, and, count } from "drizzle-orm";
import * as schema from "./schema";

function playerKey(ctx: Ctx): string {
  const v = ctx.viewer as
    | { source: string; userId?: string; museId?: string; shareId?: string }
    | undefined;
  if (!v) return "owner";
  return v.museId ?? v.userId ?? v.shareId ?? "owner";
}

const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "date must be YYYY-MM-DD");

const snapshotSchema = z.object({
  known: z.array(z.string().max(40)).max(500).default([]),
  // Cards whose one-time "known" XP has already been awarded; toggling a
  // card known -> unknown -> known must never re-award it. Defaults to []
  // so snapshots saved before this field existed still parse.
  xpAwarded: z.array(z.string().max(40)).max(500).default([]),
  revision: z
    .record(z.string().max(40), z.object({ due: dateStr, box: z.number().int().min(0).max(6) }))
    .refine((r) => Object.keys(r).length <= 500, "too many revision entries")
    .default({}),
  badges: z.array(z.string().max(40)).max(60).default([]),
  seenPyq: z.array(z.string().max(40)).max(600).default([]),
  best: z
    .record(z.string().max(20), z.number().min(0).max(100))
    .refine((r) => Object.keys(r).length <= 40, "too many lectures")
    .default({}),
  games: z.number().int().min(0).max(100000).default(0),
});

const stateResponse = z.object({
  xp: z.number(),
  streak: z.number(),
  lastDate: z.string().nullable(),
  snapshot: snapshotSchema,
  // True totals across all rows; `attempts`/`mistakes` below are only the
  // latest page (60/120), so counts must come from these, not array length.
  attemptsTotal: z.number(),
  mistakesTotal: z.number(),
  mistakesOpenTotal: z.number(),
  attempts: z.array(
    z.object({
      lecture: z.string(), kind: z.string(), score: z.number(),
      total: z.number(), createdAt: z.string(),
    }),
  ),
  mistakes: z.array(
    z.object({
      id: z.number(), itemKey: z.string(), lecture: z.string(),
      prompt: z.string(), correct: z.string(), chosen: z.string(),
      resolved: z.boolean(), createdAt: z.string(),
    }),
  ),
});

async function loadState(ctx: Ctx): Promise<z.infer<typeof stateResponse>> {
  const db = ctx.db<typeof schema>();
  const key = playerKey(ctx);
  const rows = await db.select().from(schema.progress).where(eq(schema.progress.playerKey, key));
  const row = rows[0];
  let snapshot: z.infer<typeof snapshotSchema> = {
    known: [], xpAwarded: [], revision: {}, badges: [], seenPyq: [], best: {}, games: 0,
  };
  if (row) {
    try {
      const parsed = snapshotSchema.safeParse(JSON.parse(row.snapshot));
      if (parsed.success) snapshot = parsed.data;
    } catch { /* keep defaults */ }
  }
  const attemptRows = await db.select().from(schema.attempts)
    .where(eq(schema.attempts.playerKey, key))
    .orderBy(desc(schema.attempts.id)).limit(60);
  const mistakeRows = await db.select().from(schema.mistakes)
    .where(eq(schema.mistakes.playerKey, key))
    .orderBy(desc(schema.mistakes.id)).limit(120);
  const attemptsTotal = (await db.select({ c: count() }).from(schema.attempts)
    .where(eq(schema.attempts.playerKey, key)))[0]?.c ?? 0;
  const mistakesTotal = (await db.select({ c: count() }).from(schema.mistakes)
    .where(eq(schema.mistakes.playerKey, key)))[0]?.c ?? 0;
  const mistakesOpenTotal = (await db.select({ c: count() }).from(schema.mistakes)
    .where(and(eq(schema.mistakes.playerKey, key), eq(schema.mistakes.resolved, 0))))[0]?.c ?? 0;
  return {
    xp: row?.xp ?? 0,
    streak: row?.streak ?? 0,
    lastDate: row?.lastDate ?? null,
    snapshot,
    attemptsTotal,
    mistakesTotal,
    mistakesOpenTotal,
    attempts: attemptRows.map((a) => ({
      lecture: a.lecture, kind: a.kind, score: a.score, total: a.total,
      createdAt: a.createdAt.toISOString(),
    })),
    mistakes: mistakeRows.map((m) => ({
      id: m.id, itemKey: m.itemKey, lecture: m.lecture, prompt: m.prompt,
      correct: m.correct, chosen: m.chosen, resolved: m.resolved === 1,
      createdAt: m.createdAt.toISOString(),
    })),
  };
}

function nextStreak(lastDate: string | null, streak: number, today: string): number {
  if (!lastDate) return 1;
  if (lastDate === today) return Math.max(streak, 1);
  const prev = new Date(`${lastDate}T00:00:00Z`).getTime();
  const now = new Date(`${today}T00:00:00Z`).getTime();
  const diffDays = Math.round((now - prev) / 86400000);
  if (diffDays === 1) return streak + 1;
  if (diffDays < 0) return Math.max(streak, 1);
  return 1;
}

export const Actions = {
  getState: defineAction({
    description: "Loads the player's XP, streak, mastery snapshot, attempt history and mistake notebook.",
    request: z.object({}),
    response: stateResponse,
    async handler(ctx) {
      return loadState(ctx);
    },
  }),

  saveState: defineAction({
    description:
      "Saves the player's progress snapshot (absolute XP, known cards, revision queue, badges) and optionally records one attempt plus its mistakes, idempotently by client id.",
    request: z.object({
      xp: z.number().int().min(0).max(200000),
      localDate: dateStr,
      snapshot: snapshotSchema,
      attempt: z.object({
        clientId: z.string().min(4).max(80),
        lecture: z.string().min(1).max(20),
        kind: z.string().min(1).max(30),
        score: z.number().int().min(0).max(100),
        total: z.number().int().min(1).max(100),
      }).refine((a) => a.score <= a.total, "score cannot exceed total").optional(),
      mistakes: z.array(z.object({
        clientId: z.string().min(4).max(80),
        itemKey: z.string().min(1).max(60),
        lecture: z.string().min(1).max(20),
        prompt: z.string().min(1).max(600),
        correct: z.string().min(1).max(300),
        chosen: z.string().min(1).max(300),
      })).max(25).default([]),
    }),
    response: stateResponse,
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const key = playerKey(ctx);
      const existing = (await db.select().from(schema.progress)
        .where(eq(schema.progress.playerKey, key)))[0];
      // XP is absolute and monotonic: a stale tab can never rewind progress.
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
      ctx.invalidateQueries();
      return loadState(ctx);
    },
  }),

  resolveMistake: defineAction({
    description: "Marks one mistake-notebook entry as revised/resolved, or reopens it.",
    request: z.object({ id: z.number().int().positive(), resolved: z.boolean() }),
    response: stateResponse,
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const key = playerKey(ctx);
      await db.update(schema.mistakes)
        .set({ resolved: args.resolved ? 1 : 0 })
        .where(and(eq(schema.mistakes.id, args.id), eq(schema.mistakes.playerKey, key)));
      ctx.invalidateQueries();
      return loadState(ctx);
    },
  }),

  resetProgress: defineAction({
    description: "Resets the player's XP, streak, mastery, attempts and mistake notebook to zero.",
    request: z.object({}),
    response: stateResponse,
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const key = playerKey(ctx);
      await db.delete(schema.progress).where(eq(schema.progress.playerKey, key));
      await db.delete(schema.attempts).where(eq(schema.attempts.playerKey, key));
      await db.delete(schema.mistakes).where(eq(schema.mistakes.playerKey, key));
      ctx.invalidateQueries();
      return loadState(ctx);
    },
  }),
} satisfies ActionsModule;
