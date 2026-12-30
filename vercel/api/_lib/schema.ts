import { boolean, integer, pgTable, serial, text, timestamp } from "drizzle-orm/pg-core";

// Postgres port of the Muse artifact's SQLite schema. Every row is scoped
// to the anonymous per-browser user id (x-user-id header).

export const progress = pgTable("progress", {
  playerKey: text("player_key").primaryKey(),
  xp: integer("xp").notNull().default(0),
  streak: integer("streak").notNull().default(0),
  lastDate: text("last_date"),
  snapshot: text("snapshot").notNull().default("{}"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const attempts = pgTable("attempts", {
  id: serial("id").primaryKey(),
  playerKey: text("player_key").notNull(),
  clientId: text("client_id").notNull().unique(),
  lecture: text("lecture").notNull(),
  kind: text("kind").notNull(),
  score: integer("score").notNull(),
  total: integer("total").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const mistakes = pgTable("mistakes", {
  id: serial("id").primaryKey(),
  playerKey: text("player_key").notNull(),
  clientId: text("client_id").notNull().unique(),
  itemKey: text("item_key").notNull(),
  lecture: text("lecture").notNull(),
  prompt: text("prompt").notNull(),
  correct: text("correct").notNull(),
  chosen: text("chosen").notNull(),
  resolved: boolean("resolved").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
