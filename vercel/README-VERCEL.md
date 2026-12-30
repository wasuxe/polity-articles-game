# Polity Articles Game — Vercel deploy guide

Full-backend version: the game (14 lecture levels, 267 curated Article
cards, 12 Schedule cards, memory tricks, 4 mini-games, PYQ tests) runs as
a Vite + React site, progress (XP, streak, mastery, attempts, mistake
notebook) is saved server-side in Neon Postgres through Vercel Serverless
Functions in `api/`. Each player is an anonymous per-browser UUID — no
signup. Clearing browser storage or switching device starts a fresh
profile; real accounts can replace this later.

## Deploy steps

1. **Import the repo in Vercel** — Add New → Project → import
   `wasuxe/polity-articles-game`.
2. **Set Root Directory to `vercel`** — this is the most important step.
   The repo root is the Muse version; the Vercel app lives in `vercel/`.
   Framework preset: Vite (auto-detected from `vercel.json`).
3. **Add Neon Postgres** — in the project, Storage tab → Marketplace →
   Neon. This sets `DATABASE_URL` automatically.
4. **Set `SETUP_SECRET`** — Project Settings → Environment Variables →
   add `SETUP_SECRET` with any long random string you choose.
5. **Deploy** (or redeploy after adding the env vars).
6. **Create the tables once** — run this with your secret and your
   deployed URL:

   ```bash
   curl -X POST https://YOUR-DEPLOYMENT.vercel.app/api/setup \
     -H "x-setup-secret: YOUR_SETUP_SECRET"
   ```

   It is idempotent — safe to run again; existing data is never dropped.
7. Open the site, play a flashcard round, reload — XP and progress should
   still be there. That proves the database leg works end to end.
8. Optional: add a custom domain in Project Settings → Domains.

## Honest limits

- **Anonymous identity, not accounts.** Progress is tied to a UUID in the
  browser's localStorage. Another device/browser = another profile.
- **PYQ answer keys come from the lecture notes** the game was built
  from, not independently re-verified against official UPSC keys.
- **267 cards are curated**, not every Article in the Constitution;
  practice games are labelled practice, never PYQ.
- **Free tiers:** Vercel Hobby + Neon free tier have usage/storage caps
  and cold starts; fine for aspirant-scale traffic, not unlimited.
- **Progress from the Muse version does not migrate** — the Vercel
  database starts empty.
- The only external load at runtime is the Google Font (Baloo 2), with a
  system-font fallback if it is blocked.
