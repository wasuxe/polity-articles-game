import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const progress = sqliteTable("progress", {
  playerKey: text("player_key").primaryKey(),
  xp: integer("xp").notNull().default(0),
  streak: integer("streak").notNull().default(0),
  lastDate: text("last_date"),
  snapshot: text("snapshot").notNull().default("{}"),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const attempts = sqliteTable("attempts", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  playerKey: text("player_key").notNull(),
  clientId: text("client_id").notNull().unique(),
  lecture: text("lecture").notNull(),
  kind: text("kind").notNull(),
  score: integer("score").notNull(),
  total: integer("total").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const mistakes = sqliteTable("mistakes", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  playerKey: text("player_key").notNull(),
  clientId: text("client_id").notNull().unique(),
  itemKey: text("item_key").notNull(),
  lecture: text("lecture").notNull(),
  prompt: text("prompt").notNull(),
  correct: text("correct").notNull(),
  chosen: text("chosen").notNull(),
  resolved: integer("resolved").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});
