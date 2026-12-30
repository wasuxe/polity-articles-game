# Polity Articles Game

A gamified Indian Polity learning website for UPSC aspirants, built to make Constitution Articles and Schedules stick in memory instead of being crammed.

## What it has

- **14 lecture levels** — Polity divided topic by topic: Preamble/Citizenship, Schedules, Fundamental Rights, DPSP and Fundamental Duties, President/PM, Parliament, Judiciary, Governor/State, Panchayats/Municipalities, Federalism, Finance/Services/CAG, Emergency/Amendments, Elections/Bodies/Language.
- **267 curated Article cards** (including the Preamble) and **all 12 Schedule cards**, each with a Hinglish memory trick, cluster tricks (14–18 equality, 19–22 freedoms, 352/356/360 emergencies, T-E-O-R-S-T-L-L-L-D-P-M for the schedules) and a "confuse mat hona" note for commonly mixed-up articles.
- **4 mini-games** — flashcard flip recall, Article-number match, 60-second rapid-fire, and schedule sorting.
- **PYQ tests** — every lecture ends with a 5-question test drawn from 156 UPSC CSE Prelims previous-year questions (2012–2025), with year, question number, elimination analysis and retakes that prefer unseen questions.
- **Progress that persists** — XP, levels, daily streak, 12 badges, per-lecture mastery, a spaced-revision queue and a mistake notebook, saved server-side.

## Honest notes

- The 267 cards are a curated set of the most exam-relevant articles, not every article in the Constitution.
- PYQ answer keys come from my own lecture-notes PYQ library; they have not been independently re-verified against official UPSC keys. Provisional/ungraded questions are excluded.
- Practice games are labelled as practice, never as PYQs.

## Tech

React + TypeScript client, TypeScript server actions, Drizzle ORM with SQLite migrations in `drizzle/`. Content lives in `client/src/data/` (`content.ts` for lectures/articles/schedules, `pyqs.ts` for the question bank).

## Deploy on Vercel (full backend)

A Vercel-ready version lives in [`vercel/`](./vercel/): Vite + React
frontend, serverless functions in `vercel/api/`, Neon Postgres for
per-player progress (anonymous per-browser identity, no signup). Import
this repo in Vercel with **root directory `vercel`**, add Neon Postgres,
set `SETUP_SECRET`, deploy, and run the one-time `/api/setup`. Full
step-by-step and honest limits: [`vercel/README-VERCEL.md`](./vercel/README-VERCEL.md).
