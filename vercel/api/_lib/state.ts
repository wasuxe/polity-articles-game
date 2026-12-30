import { and, count, desc, eq } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "./db.js";
import * as schema from "./schema.js";

// Ported 1:1 from the Muse artifact's server/src/actions.ts — same zod
// validation limits, same streak/mastery semantics, same response shape.
// The only change: identity is the anonymous x-user-id instead of the
// Muse viewer, and resolved is a Postgres boolean.

const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "date must be YYYY-MM-DD");

export const snapshotSchema = z.object({
  known: z.array(z.string().max(40)).max(500).default([]),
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

export type Snapshot = z.infer<typeof snapshotSchema>;

export const saveStateSchema = z.object({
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
});

export const resolveMistakeSchema = z.object({
  id: z.number().int().positive(),
  resolved: z.boolean(),
});

export async function loadState(db: Db, key: string) {
  const rows = await db.select().from(schema.progress).where(eq(schema.progress.playerKey, key));
  const row = rows[0];
  let snapshot: Snapshot = {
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
    .where(and(eq(schema.mistakes.playerKey, key), eq(schema.mistakes.resolved, false))))[0]?.c ?? 0;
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
      correct: m.correct, chosen: m.chosen, resolved: m.resolved,
      createdAt: m.createdAt.toISOString(),
    })),
  };
}

export function nextStreak(lastDate: string | null, streak: number, today: string): number {
  if (!lastDate) return 1;
  if (lastDate === today) return Math.max(streak, 1);
  const prev = new Date(`${lastDate}T00:00:00Z`).getTime();
  const now = new Date(`${today}T00:00:00Z`).getTime();
  const diffDays = Math.round((now - prev) / 86400000);
  if (diffDays === 1) return streak + 1;
  if (diffDays < 0) return Math.max(streak, 1);
  return 1;
}
