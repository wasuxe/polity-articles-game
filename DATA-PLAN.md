# Data Plan

## Context provenance
- `i am not able to remember articles take this and make the interesting wedsite like divide the lectures into like wise divided but make a gamified and tricks to remember the articles from every schedule make it intersenting and testthe person by the pyq` (verbatim user request; defines lecture division, gamification, memory tricks for Articles + every Schedule, PYQ testing)
- Parent handoff: source material is user-uploaded lecture notes at `~/workspace/user/files/India_Polity_Completely_Simplified__2__0_uflb.html` (12 MB, 'Indian Polity · PYQ Library | M. Puri · Lecture notes'); use as syllabus/topic source, write all explanations/tricks/summaries in own words, do not reproduce large verbatim chunks. Accuracy hard rule: article numbers, schedule contents, amendment numbers/years must be correct; label unverified rather than guessing. 80% gate like his geography site but free browsing allowed. Progress saved server-side surviving reload.
- User standing context: UPSC aspirant (Asia/Calcutta), Hinglish-friendly explanations welcome.

## Tested sources
### User-uploaded lecture notes HTML
**Used by**: build-time data authoring only (lecture structure + PYQ bank extraction); no runtime fetch, all data bundled in-app
**Test command**: `ls -lh ~/workspace/user/files/India_Polity_Completely_Simplified__2__0_uflb.html` and python3 regex extraction of `<h1>` headings, nav links, and embedded `const cards=[...]` JSON in third `<script>`
**Sample output**: 11,888,700 bytes; 64 nav lectures (01 Study strategy & Preamble … 56 CAG/UTs/citizenship, C1–C3 Corruption, RTI, E1–E4 Elections); 65 sections; 7,031 'Article N' mentions. PYQ bank: 3,351 cards across 20 exams; UPSC CSE 466 cards. Answer key field `a` is -1 (ungraded) for pre-2012 CSE and 0–3 for 2012–2026 graded set (notes state: CSE 2012–26 collection, WriteUPSC index for 261 answers incl. 17 provisional 2026; 2021 Q80, 2023 Q34, 2026 Q64 unscored). Filter exam='UPSC CSE', 2012<=year<=2025, text+answers present, a>=0 gives 210 cards; excluding non-polity themes (Related GS I, Ethics, IR, geography, awards etc.) gives ~205 polity PYQs. Themes include Fundamental rights and duties (14), DPSP (11), President (5), Parts and schedules (4), Emergency (2), Citizenship (1), Local government (6), etc.
**Processing**: Lectures regrouped into 14 article-order levels mapping to the 64 notes lectures (shown as 'Notes lectures X–Y' on each level). PYQs: extract only question text, 4 options, year, question number, answer index, theme from the user's file; exclude 2026 (provisional keys), unscored (a=-1), image-dependent and non-polity questions; map theme→lecture level. Do NOT copy the notes' `why`/`reason`/`excerpt` explanations — write own short explanation/key-line per shipped PYQ or a concept-link analysis. Label in UI: 'UPSC CSE PYQ · <year> · key from your notes PYQ library'. Practice questions (games/rapid-fire generated from article cards) labelled 'Practice', never PYQ.

### Constitution facts (Articles/Schedules/Amendments)
**Used by**: article cards (~110), schedule cards (12), amendment facts in lectures
**Test command**: authored from standard constitutional knowledge cross-checked against the notes' article ranges in headings (e.g. Articles 12–13, 14–16, 19, 20–21, 34–35 headings) and schedule lecture titles (Schedules 1–2, 3–8, 9–10, 11–12)
**Processing**: Every card: number, title, one-line Hinglish-friendly meaning, mnemonic/trick/story, 'confused with' note. Cluster tricks (14–18 equality, 19–22 freedoms, 23–24 exploitation, 25–28 religion, 29–30 culture, 352/356/360 emergencies, 73rd/74th local bodies). Schedule mnemonic covering all 12 in order. Anything not certain is omitted or labelled, never guessed.

## Long-term data behavior
- **Refresh policy**: None. All content bundled; no external runtime loads except optional font with fallback. No cron/refresh triggers requested.
- **Growth**: User progress only: XP, level, streak, badges, per-lecture mastery, revision queue (spaced: due dates per article), mistake notebook, attempt history. Stored server-side in ctx.db keyed by viewer identity.
- **Ordering**: Lectures in Article-number order (1→395 journey); PYQ retakes prefer questions not seen in recent attempts for that lecture.
- **Time semantics**: Streak/revision due dates computed from client local date (Asia/Calcutta for user) sent as YYYY-MM-DD and validated server-side; attempt timestamps are instants rendered viewer-local.

## Rejected approaches
- **Tried**: Shipping all 3,351 PYQs from the file
  **Why rejected**: Most have no answer key (a=-1), span 20 exams and non-polity GS; unverifiable keys would break the accuracy rule. Ship only graded UPSC CSE 2012–2025 polity PYQs with keys, labelled with source.
- **Tried**: Copying notes explanations/tricks
  **Why rejected**: Handoff requires own-words explanations; also notes are 12 MB and not game-shaped.
- **Tried**: Hard-locking lectures until 80%
  **Why rejected**: Handoff says progressive unlock AND free browsing; use soft unlock (badge/path state) with all content browsable.
