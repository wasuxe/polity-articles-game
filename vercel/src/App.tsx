import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BookMarked, BookOpen, Check, ChevronLeft, ChevronRight, Flame, GraduationCap,
  Layers, ListOrdered, Lock, Medal, RotateCcw, Search, Sparkles, Star,
  Target, Timer, Trophy, X, Zap,
} from "lucide-react";
import { api, ApiError, type ApiResponse } from "./api";
import { ARTICLES, LECTURES, SCHEDULES, SCHEDULE_MNEMONIC, type ArticleCard, type Lecture } from "./data/content";
import { PYQS, type Pyq } from "./data/pyqs";

type State = ApiResponse<typeof api, "getState">;
type Snapshot = State["snapshot"];
type View =
  | { name: "home" }
  | { name: "lecture"; id: string }
  | { name: "flash"; lecture: string | "revision" | "all" }
  | { name: "match"; lecture: string }
  | { name: "rapid" }
  | { name: "schedules" }
  | { name: "scheduleGame" }
  | { name: "pyq"; lecture: string }
  | { name: "notebook" }
  | { name: "badges" };

interface AttemptInput { clientId: string; lecture: string; kind: string; score: number; total: number }
interface MistakeInput { clientId: string; itemKey: string; lecture: string; prompt: string; correct: string; chosen: string }
interface CommitOpts {
  xpDelta?: number;
  update?: (s: Snapshot) => Snapshot;
  attempt?: AttemptInput;
  mistakes?: MistakeInput[];
}
interface Game {
  state: State;
  commit: (opts: CommitOpts) => void;
  go: (v: View) => void;
}

const BADGES: { id: string; label: string; hint: string }[] = [
  { id: "first-step", label: "Pehla Kadam", hint: "Pehla XP kamao" },
  { id: "century", label: "Century Club", hint: "100 XP poore karo" },
  { id: "scholar", label: "Polity Scholar", hint: "500 XP poore karo" },
  { id: "legend", label: "Article Legend", hint: "1500 XP poore karo" },
  { id: "streak-3", label: "3 Din ki Aag", hint: "3 din lagatar khelo" },
  { id: "streak-7", label: "Hafta Bhar Josh", hint: "7 din lagatar khelo" },
  { id: "pyq-ace", label: "PYQ Ace", hint: "Kisi lecture ke PYQ test mein 80%+ lao" },
  { id: "collector-25", label: "Card Collector", hint: "25 article cards yaad karo" },
  { id: "collector-75", label: "Memory Master", hint: "75 article cards yaad karo" },
  { id: "schedule-master", label: "Schedule Master", hint: "Schedule game mein 80%+ lao" },
  { id: "match-master", label: "Match Master", hint: "Match game mein 80%+ lao" },
  { id: "rapid-fire", label: "Rapid Fire", hint: "Rapid-fire round mein 8+ sahi jawab" },
];

function today(): string {
  const d = new Date();
  const m = `${d.getMonth() + 1}`.padStart(2, "0");
  const day = `${d.getDate()}`.padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}
function addDays(dateStr: string, days: number): string {
  const d = new Date(`${dateStr}T00:00:00`);
  d.setDate(d.getDate() + days);
  const m = `${d.getMonth() + 1}`.padStart(2, "0");
  const day = `${d.getDate()}`.padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}
function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = a[i] as T; a[i] = a[j] as T; a[j] = tmp;
  }
  return a;
}
function uid(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
}
function lectureById(id: string): Lecture {
  return LECTURES.find((l) => l.id === id) ?? (LECTURES[0] as Lecture);
}
function cardsOf(lecture: string): ArticleCard[] {
  return ARTICLES.filter((c) => c.lecture === lecture);
}
function pyqsOf(lecture: string): Pyq[] {
  return PYQS.filter((q) => q.lecture === lecture);
}
function mastery(state: State, lecture: string): number {
  const cards = cardsOf(lecture);
  const known = cards.filter((c) => state.snapshot.known.includes(c.id)).length;
  const cardPart = cards.length ? (known / cards.length) * 60 : 0;
  const best = state.snapshot.best[lecture] ?? 0;
  return Math.min(100, Math.round(cardPart + best * 0.4));
}
function dueCards(state: State): ArticleCard[] {
  const t = today();
  return ARTICLES.filter((c) => {
    const r = state.snapshot.revision[c.id];
    return r && r.due <= t;
  });
}
// Streak as of today, mirroring the server's rule, so streak badges are
// judged on the current streak even before today's save round-trips.
function currentStreak(state: State): number {
  const t = today();
  if (!state.lastDate) return 1;
  if (state.lastDate === t) return Math.max(state.streak, 1);
  const diff = Math.round(
    (new Date(`${t}T00:00:00Z`).getTime() - new Date(`${state.lastDate}T00:00:00Z`).getTime()) / 86400000,
  );
  if (diff === 1) return state.streak + 1;
  if (diff < 0) return Math.max(state.streak, 1);
  return 1;
}
function earnedBadges(state: State, xp: number, snap: Snapshot): string[] {
  const out = new Set(snap.badges);
  const bestVals = Object.values(snap.best);
  const streak = currentStreak(state);
  if (xp > 0) out.add("first-step");
  if (xp >= 100) out.add("century");
  if (xp >= 500) out.add("scholar");
  if (xp >= 1500) out.add("legend");
  if (streak >= 3) out.add("streak-3");
  if (streak >= 7) out.add("streak-7");
  if (LECTURES.some((l) => (snap.best[l.id] ?? 0) >= 80)) out.add("pyq-ace");
  if (snap.known.length >= 25) out.add("collector-25");
  if (snap.known.length >= 75) out.add("collector-75");
  if ((snap.best["game-schedule"] ?? 0) >= 80) out.add("schedule-master");
  if ((snap.best["game-match"] ?? 0) >= 80) out.add("match-master");
  if (bestVals.length && (snap.best["game-rapid"] ?? 0) >= 80) out.add("rapid-fire");
  return [...out];
}

export function App() {
  const queryClient = useQueryClient();
  const [view, setView] = useState<View>({ name: "home" });
  const [toast, setToast] = useState<{ text: string; key: number } | null>(null);
  const [saveError, setSaveError] = useState("");
  const stateQ = useQuery({ queryKey: ["state"], queryFn: () => api.getState({}), retry: 1 });

  // Attempts/mistakes waiting to be saved. A failed save keeps them here
  // and the next commit (or the retry button) sends them again — the
  // server dedupes by clientId, so retrying can never double-record.
  // Mistakes go in chunks of 25 (the server's per-save limit).
  const pendingRef = useRef<{ attempts: AttemptInput[]; mistakes: MistakeInput[] }>({
    attempts: [], mistakes: [],
  });
  const flushingRef = useRef(false);
  const dirtyRef = useRef(false);
  const flushRef = useRef<() => void>(() => {});

  const saveMut = useMutation({
    mutationFn: (args: Parameters<typeof api.saveState>[0]) => api.saveState(args),
    onSuccess: (data, vars) => {
      setSaveError("");
      if (vars.attempt) {
        pendingRef.current.attempts = pendingRef.current.attempts.filter(
          (a) => a.clientId !== vars.attempt?.clientId,
        );
      }
      const sent = new Set((vars.mistakes ?? []).map((m) => m.clientId));
      pendingRef.current.mistakes = pendingRef.current.mistakes.filter((m) => !sent.has(m.clientId));
      flushingRef.current = false;
      // Sync server-owned fields (streak, mistakes, attempts, totals)
      // without rewinding optimistic XP/snapshot from a newer commit.
      queryClient.setQueryData<State>(["state"], (cur) =>
        cur ? {
          ...cur, streak: data.streak, lastDate: data.lastDate,
          attempts: data.attempts, mistakes: data.mistakes,
          attemptsTotal: data.attemptsTotal, mistakesTotal: data.mistakesTotal,
          mistakesOpenTotal: data.mistakesOpenTotal,
        } : data,
      );
      if (dirtyRef.current || pendingRef.current.attempts.length || pendingRef.current.mistakes.length) {
        flushRef.current();
      }
    },
    onError: (e) => {
      flushingRef.current = false;
      setSaveError(`Save nahi ho paya (${e instanceof Error ? e.message : "error"}). Progress is device par surakshit hai — retry dabao ya agla jawab do, pending test/galtiyan bhi saath save ho jayengi.`);
    },
  });

  const flush = () => {
    if (flushingRef.current) { dirtyRef.current = true; return; }
    const cur = queryClient.getQueryData<State>(["state"]);
    if (!cur) return;
    flushingRef.current = true;
    dirtyRef.current = false;
    saveMut.mutate({
      xp: cur.xp, localDate: today(), snapshot: cur.snapshot,
      attempt: pendingRef.current.attempts[0],
      mistakes: pendingRef.current.mistakes.slice(0, 25),
    });
  };
  flushRef.current = flush;

  const commit = (opts: CommitOpts) => {
    const cur = queryClient.getQueryData<State>(["state"]);
    if (!cur) return;
    const snapshot = opts.update ? opts.update(structuredClone(cur.snapshot)) : structuredClone(cur.snapshot);
    const xp = cur.xp + (opts.xpDelta ?? 0);
    const before = new Set(snapshot.badges);
    snapshot.badges = earnedBadges(cur, xp, snapshot);
    const newBadge = snapshot.badges.find((b) => !before.has(b));
    queryClient.setQueryData<State>(["state"], { ...cur, xp, snapshot });
    if (opts.attempt) {
      // Cap to the server's limits so a round can never fail the save.
      const total = Math.min(Math.max(opts.attempt.total, 1), 100);
      pendingRef.current.attempts.push({
        ...opts.attempt, total, score: Math.min(Math.max(opts.attempt.score, 0), total),
      });
    }
    for (const m of opts.mistakes ?? []) {
      if (!pendingRef.current.mistakes.some((p) => p.clientId === m.clientId)) {
        pendingRef.current.mistakes.push({
          ...m,
          prompt: m.prompt.slice(0, 600),
          correct: m.correct.slice(0, 300),
          chosen: m.chosen.slice(0, 300),
        });
      }
    }
    flush();
    if (newBadge) {
      const label = BADGES.find((b) => b.id === newBadge)?.label ?? newBadge;
      setToast({ text: `Badge mila: ${label}!`, key: Date.now() });
    } else if ((opts.xpDelta ?? 0) > 0) {
      setToast({ text: `+${opts.xpDelta} XP`, key: Date.now() });
    }
  };

  // Start/extend the streak when the player opens the game on a new day.
  const touchedRef = useRef(false);
  useEffect(() => {
    const data = stateQ.data;
    if (!data || touchedRef.current) return;
    if (data.lastDate !== today()) {
      touchedRef.current = true;
      commit({});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stateQ.data]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2200);
    return () => clearTimeout(t);
  }, [toast]);

  const go = (v: View) => { setView(v); window.scrollTo({ top: 0 }); };

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <div aria-hidden="true" style={{ height: "env(safe-area-inset-top, 0px)", background: "var(--bg)" }} />
      {toast && (
        <div key={toast.key} role="status" className="xp-float fixed left-1/2 top-16 z-50 -translate-x-1/2 rounded-full bg-[#1e1b4b] px-4 py-2 font-display font-bold text-amber-300 shadow-lg dark:bg-amber-400 dark:text-[#1e1b4b]">
          {toast.text}
        </div>
      )}
      <main className="mx-auto w-full max-w-3xl px-4 pb-16">
        {stateQ.isPending && <p className="py-16 text-center font-display text-lg">Game load ho raha hai…</p>}
        {stateQ.error && !stateQ.data && (
          <div role="alert" className="mx-auto mt-10 max-w-md rounded-2xl border border-red-300 bg-red-50 px-5 py-6 text-left text-red-950 dark:border-red-800 dark:bg-red-950 dark:text-red-50">
            <p className="font-display text-xl font-bold">Game load nahi ho paya 😕</p>
            <p className="mt-2 text-sm">
              {stateQ.error instanceof ApiError && stateQ.error.code === "database_not_configured"
                ? "Server par database (Neon) abhi juda hi nahi hai, isliye progress load nahi ho raha."
                : stateQ.error instanceof ApiError && stateQ.error.code === "tables_missing"
                  ? "Database jud gaya hai, lekin tables abhi bane nahi hain — ek baar setup chalana baaki hai."
                  : "Server se progress load nahi ho paya."}
            </p>
            <p className="mt-2 break-words rounded-lg bg-white/60 px-3 py-2 text-xs dark:bg-black/30">
              {stateQ.error instanceof Error ? stateQ.error.message : "Unknown error"}
            </p>
            <p className="mt-3 text-sm font-semibold">Deployment check karo (site owner ke liye):</p>
            <ol className="mt-1 list-decimal space-y-1 pl-5 text-sm">
              <li>Vercel project mein <b>Root Directory = vercel</b> set hai?</li>
              <li>Marketplace se <b>Neon Postgres</b> add kiya hai? (DATABASE_URL apne aap judta hai)</li>
              <li><b>SETUP_SECRET</b> environment variable set karke redeploy kiya?</li>
              <li>Ek baar <b>/api/setup</b> chalaya? (README-VERCEL.md mein exact command hai)</li>
            </ol>
            <button type="button" disabled={stateQ.isFetching} onClick={() => stateQ.refetch()}
              className="mt-4 w-full rounded-full bg-[var(--accent)] px-5 py-3 font-display font-bold text-[var(--on-accent)] disabled:opacity-60">
              {stateQ.isFetching ? "Try kar raha hai…" : "Dobara try karo"}
            </button>
          </div>
        )}
        {stateQ.data && (
          <>
            {saveError && (
              <div role="alert" className="mt-3 flex flex-wrap items-center gap-3 rounded-xl bg-red-100 px-4 py-2 text-sm text-red-900 dark:bg-red-950 dark:text-red-100">
                <span className="min-w-0 flex-1">{saveError}</span>
                <button type="button" onClick={() => flushRef.current()}
                  className="shrink-0 rounded-full bg-red-700 px-4 py-1 font-display font-bold text-white">
                  Retry save
                </button>
              </div>
            )}
            {view.name === "home" && <Home game={{ state: stateQ.data, commit, go }} />}
            {view.name === "lecture" && <LectureView game={{ state: stateQ.data, commit, go }} id={view.id} />}
            {view.name === "flash" && <Flashcards game={{ state: stateQ.data, commit, go }} lecture={view.lecture} />}
            {view.name === "match" && <MatchGame game={{ state: stateQ.data, commit, go }} lecture={view.lecture} />}
            {view.name === "rapid" && <RapidFire game={{ state: stateQ.data, commit, go }} />}
            {view.name === "schedules" && <SchedulesView game={{ state: stateQ.data, commit, go }} />}
            {view.name === "scheduleGame" && <ScheduleGame game={{ state: stateQ.data, commit, go }} />}
            {view.name === "pyq" && <PyqTest game={{ state: stateQ.data, commit, go }} lecture={view.lecture} />}
            {view.name === "notebook" && <Notebook game={{ state: stateQ.data, commit, go }} />}
            {view.name === "badges" && <BadgesView game={{ state: stateQ.data, commit, go }} />}
          </>
        )}
      </main>
    </div>
  );
}

function BackBar({ game, title, sub }: { game: Game; title: string; sub?: string }) {
  return (
    <div className="flex items-start gap-3 pb-4 pt-4">
      <button type="button" aria-label="Back to home" onClick={() => game.go({ name: "home" })}
        className="mt-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--surface)] shadow-sm ring-1 ring-[var(--border)]">
        <ChevronLeft size={22} />
      </button>
      <div>
        <h1 className="font-display text-2xl font-bold leading-tight">{title}</h1>
        {sub && <p className="text-sm text-[var(--dim)]">{sub}</p>}
      </div>
    </div>
  );
}

function Home({ game }: { game: Game }) {
  const { state } = game;
  const [query, setQuery] = useState("");
  const level = Math.floor(state.xp / 200) + 1;
  const intoLevel = state.xp % 200;
  const due = dueCards(state);
  const openMistakes = state.mistakesOpenTotal;
  const nextLecture = LECTURES.find((l) => (state.snapshot.best[l.id] ?? 0) < 80) ?? LECTURES[0] as Lecture;
  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q.length < 2) return [];
    return ARTICLES.filter((c) =>
      c.num.toLowerCase() === q || c.title.toLowerCase().includes(q) || c.meaning.toLowerCase().includes(q),
    ).slice(0, 12);
  }, [query]);

  return (
    <div className="pt-5">
      <div className="rounded-3xl bg-[#1e1b4b] p-5 text-white shadow-lg">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="font-display text-sm font-semibold uppercase tracking-wide text-amber-300">Polity Articles Game</p>
            <p className="font-display text-3xl font-bold leading-tight">Level {level} · {state.xp} XP</p>
            <p className="text-sm text-indigo-200">{state.snapshot.known.length}/{ARTICLES.length} curated article cards (Preamble sahit) yaad · {state.snapshot.badges.length}/{BADGES.length} badges</p>
          </div>
          <div className="shrink-0 rounded-2xl bg-white/10 px-4 py-3 text-center">
            <Flame className="mx-auto text-orange-400" size={28} />
            <p className="font-display text-xl font-bold">{state.streak} din</p>
            <p className="text-xs text-indigo-200">streak</p>
          </div>
        </div>
        <div className="mt-4 h-3 overflow-hidden rounded-full bg-white/15" role="progressbar" aria-valuenow={intoLevel} aria-valuemin={0} aria-valuemax={200} aria-label="XP to next level">
          <div className="h-full rounded-full bg-amber-400 transition-all" style={{ width: `${(intoLevel / 200) * 100}%` }} />
        </div>
        <p className="mt-1 text-xs text-indigo-200">Agla level: {200 - intoLevel} XP aur</p>
        <button type="button" onClick={() => game.go({ name: "lecture", id: nextLecture.id })}
          className="mt-4 flex w-full items-center justify-center gap-2 rounded-2xl bg-amber-400 px-5 py-3 font-display text-lg font-bold text-[#1e1b4b] shadow">
          <Sparkles size={20} /> Continue: {nextLecture.title}
        </button>
        {due.length > 0 && (
          <button type="button" onClick={() => game.go({ name: "flash", lecture: "revision" })}
            className="mt-2 flex w-full items-center justify-center gap-2 rounded-2xl bg-white/10 px-5 py-3 font-display font-bold text-white ring-1 ring-white/30">
            <RotateCcw size={18} /> Aaj ki revision: {due.length} cards due hain
          </button>
        )}
      </div>

      <div className="mt-5 grid grid-cols-2 gap-3">
        <button type="button" onClick={() => game.go({ name: "rapid" })} className="rounded-2xl bg-[var(--surface)] p-4 text-left shadow-sm ring-1 ring-[var(--border)]">
          <Zap className="text-amber-500" size={26} />
          <p className="mt-1 font-display font-bold">Rapid Fire</p>
          <p className="text-sm text-[var(--dim)]">60 second, kaun sa Article?</p>
        </button>
        <button type="button" onClick={() => game.go({ name: "scheduleGame" })} className="rounded-2xl bg-[var(--surface)] p-4 text-left shadow-sm ring-1 ring-[var(--border)]">
          <ListOrdered className="text-teal-600" size={26} />
          <p className="mt-1 font-display font-bold">Schedule Sorting</p>
          <p className="text-sm text-[var(--dim)]">12 Schedules ko pehchano</p>
        </button>
        <button type="button" onClick={() => game.go({ name: "flash", lecture: "all" })} className="rounded-2xl bg-[var(--surface)] p-4 text-left shadow-sm ring-1 ring-[var(--border)]">
          <Layers className="text-rose-600" size={26} />
          <p className="mt-1 font-display font-bold">Flashcards</p>
          <p className="text-sm text-[var(--dim)]">Palto, yaad karo, XP kamao</p>
        </button>
        <button type="button" onClick={() => game.go({ name: "schedules" })} className="rounded-2xl bg-[var(--surface)] p-4 text-left shadow-sm ring-1 ring-[var(--border)]">
          <BookOpen className="text-violet-600" size={26} />
          <p className="mt-1 font-display font-bold">12 Schedules</p>
          <p className="text-sm text-[var(--dim)]">Ek line wala trick seekho</p>
        </button>
        <button type="button" onClick={() => game.go({ name: "notebook" })} className="rounded-2xl bg-[var(--surface)] p-4 text-left shadow-sm ring-1 ring-[var(--border)]">
          <BookMarked className="text-red-600" size={26} />
          <p className="mt-1 font-display font-bold">Mistake Notebook</p>
          <p className="text-sm text-[var(--dim)]">{openMistakes} galtiyan revise karni hain</p>
        </button>
        <button type="button" onClick={() => game.go({ name: "badges" })} className="rounded-2xl bg-[var(--surface)] p-4 text-left shadow-sm ring-1 ring-[var(--border)]">
          <Medal className="text-yellow-600" size={26} />
          <p className="mt-1 font-display font-bold">Badges & History</p>
          <p className="text-sm text-[var(--dim)]">{state.attemptsTotal} tests diye hain</p>
        </button>
      </div>

      <label className="mt-6 flex items-center gap-2 rounded-2xl bg-[var(--surface)] px-4 py-1 shadow-sm ring-1 ring-[var(--border)]">
        <Search size={20} className="shrink-0 text-[var(--dim)]" />
        <input aria-label="Search articles" value={query} onChange={(e) => setQuery(e.target.value)}
          placeholder="Article khojo — jaise 21, privacy, pardon…"
          className="w-full bg-transparent py-2 outline-none placeholder:text-[var(--dim)]" />
      </label>
      {results.length > 0 && (
        <ul className="mt-3 space-y-2">
          {results.map((c) => (
            <li key={c.id}>
              <button type="button" onClick={() => game.go({ name: "lecture", id: c.lecture })}
                className="flex w-full items-center gap-3 rounded-2xl bg-[var(--surface)] p-3 text-left shadow-sm ring-1 ring-[var(--border)]">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl font-display font-bold text-white" style={{ background: lectureById(c.lecture).color }}>{c.num}</span>
                <span><span className="font-display font-bold">{c.title}</span><br /><span className="text-sm text-[var(--dim)]">{c.meaning}</span></span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <h2 className="mb-1 mt-8 font-display text-2xl font-bold">Lecture Path</h2>
      <p className="mb-4 text-sm text-[var(--dim)]">Har level ke PYQ test mein 80% lao to agla level unlock mana jayega — lekin padhna sab khula hai, koi band darwaza nahi.</p>
      <ol className="space-y-3">
        {LECTURES.map((l, i) => {
          const m = mastery(state, l.id);
          const prev = LECTURES[i - 1];
          const unlocked = i === 0 || (prev ? (state.snapshot.best[prev.id] ?? 0) >= 80 : true);
          const knownCount = cardsOf(l.id).filter((c) => state.snapshot.known.includes(c.id)).length;
          return (
            <li key={l.id} className={i % 2 ? "pl-6 sm:pl-14" : "pr-6 sm:pr-14"}>
              <button type="button" onClick={() => game.go({ name: "lecture", id: l.id })}
                aria-label={`Level ${i + 1}: ${l.title}, ${l.range}, mastery ${m}%`}
                className="flex w-full items-center gap-3 rounded-3xl bg-[var(--surface)] p-4 text-left shadow-sm ring-1 ring-[var(--border)]">
                <span className="flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-2xl font-display font-bold text-white" style={{ background: l.color }}>
                  <span className="text-[10px] uppercase leading-none">Level</span>
                  <span className="text-2xl leading-none">{i + 1}</span>
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2 font-display text-lg font-bold leading-tight">
                    {l.title}
                    {!unlocked && <Lock size={16} className="shrink-0 text-[var(--dim)]" aria-label="80 percent gate pending" />}
                    {m >= 80 && <Star size={18} className="shrink-0 fill-amber-400 text-amber-400" aria-label="Mastered" />}
                  </span>
                  <span className="block text-sm text-[var(--dim)]">{l.range} · {knownCount}/{cardsOf(l.id).length} cards · {pyqsOf(l.id).length} PYQ</span>
                  <span className="mt-2 block h-2 overflow-hidden rounded-full bg-[var(--border)]">
                    <span className="block h-full rounded-full transition-all" style={{ width: `${m}%`, background: l.color }} />
                  </span>
                </span>
                <span className="shrink-0 text-right">
                  <span className="font-display text-lg font-bold" style={{ color: l.color }}>{m}%</span>
                  <ChevronRight className="ml-auto text-[var(--dim)]" size={18} />
                </span>
              </button>
            </li>
          );
        })}
      </ol>

      <p className="mt-8 text-center text-sm text-[var(--dim)]">
        {LECTURES.length} lectures · {ARTICLES.length} curated article cards (Preamble sahit) · {SCHEDULES.length} schedule cards · {PYQS.length} UPSC PYQs (2012–2025)
      </p>
      <p className="mt-1 text-center text-xs text-[var(--dim)]">
        Lecture structure tumhare M. Puri notes se; tricks aur explanations is game ke liye apne shabdon mein. PYQ answer keys tumhare notes ki PYQ library se hain, official key se alag verify nahi kiye gaye — 2026 ke provisional sawal shamil nahi.
      </p>
    </div>
  );
}

function ArticleRow({ game, card }: { game: Game; card: ArticleCard }) {
  const [open, setOpen] = useState(false);
  const known = game.state.snapshot.known.includes(card.id);
  const lecture = lectureById(card.lecture);
  const toggleKnown = () => {
    // Known-card XP is one-time per card: toggling off and on again
    // must not farm XP.
    const alreadyAwarded = game.state.snapshot.xpAwarded.includes(card.id);
    game.commit({
      xpDelta: !known && !alreadyAwarded ? 5 : 0,
      update: (s) => {
        s.known = known ? s.known.filter((k) => k !== card.id) : [...new Set([...s.known, card.id])];
        if (!known) {
          if (!s.xpAwarded.includes(card.id)) s.xpAwarded.push(card.id);
          s.revision[card.id] = { due: addDays(today(), 3), box: 1 };
        }
        return s;
      },
    });
  };
  return (
    <li className="rounded-3xl bg-[var(--surface)] p-4 shadow-sm ring-1 ring-[var(--border)]">
      <div className="flex items-start gap-3">
        <span className="flex h-12 min-w-12 shrink-0 items-center justify-center rounded-2xl px-1 font-display text-lg font-bold text-white" style={{ background: lecture.color }}>
          {card.num}
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-display text-lg font-bold leading-tight">{card.title}</p>
          <p className="text-sm">{card.meaning}</p>
        </div>
        <button type="button" onClick={toggleKnown} aria-pressed={known}
          aria-label={known ? `Article ${card.num} yaad hai, mark not known` : `Mark Article ${card.num} as known`}
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ring-1 ${known ? "bg-green-600 text-white ring-green-600" : "bg-transparent text-[var(--dim)] ring-[var(--border)]"}`}>
          <Check size={20} />
        </button>
      </div>
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open}
        className="mt-3 w-full rounded-xl bg-amber-100 px-3 py-2 text-left font-display font-semibold text-amber-900 dark:bg-amber-950 dark:text-amber-100">
        {open ? "Trick chhupao" : "Yaad karne ki trick dekho"}
      </button>
      {open && (
        <div className="pop-in mt-3 space-y-2 text-sm">
          <p className="rounded-xl bg-[var(--bg)] p-3"><strong>Trick:</strong> {card.trick}</p>
          <p className="rounded-xl bg-[var(--bg)] p-3"><strong>Confuse mat hona:</strong> {card.confused}</p>
        </div>
      )}
    </li>
  );
}

function LectureView({ game, id }: { game: Game; id: string }) {
  const lecture = lectureById(id);
  const cards = cardsOf(id);
  const best = game.state.snapshot.best[id] ?? 0;
  const m = mastery(game.state, id);
  return (
    <div>
      <BackBar game={game} title={lecture.title} sub={`${lecture.range} · ${lecture.notes}`} />
      <div className="rounded-3xl p-5 text-white shadow" style={{ background: lecture.color }}>
        <p className="font-display text-xl font-bold">{lecture.tagline}</p>
        <p className="mt-2 rounded-2xl bg-black/20 p-3 text-sm"><strong>Cluster trick:</strong> {lecture.cluster}</p>
        <p className="mt-3 text-sm">Mastery {m}% · PYQ best {best}% {best >= 80 ? "· Level clear!" : "· 80% lao to agla level unlock"}</p>
      </div>
      <div className="mt-4 grid grid-cols-3 gap-2">
        <button type="button" onClick={() => game.go({ name: "flash", lecture: id })}
          className="flex flex-col items-center gap-1 rounded-2xl bg-[var(--surface)] p-3 font-display font-bold shadow-sm ring-1 ring-[var(--border)]">
          <Layers size={22} className="text-rose-600" /> Flashcards
        </button>
        <button type="button" onClick={() => game.go({ name: "match", lecture: id })}
          className="flex flex-col items-center gap-1 rounded-2xl bg-[var(--surface)] p-3 font-display font-bold shadow-sm ring-1 ring-[var(--border)]">
          <Target size={22} className="text-teal-600" /> Match Game
        </button>
        <button type="button" onClick={() => game.go({ name: "pyq", lecture: id })}
          className="flex flex-col items-center gap-1 rounded-2xl bg-[#1e1b4b] p-3 font-display font-bold text-white shadow dark:bg-amber-400 dark:text-[#1e1b4b]">
          <GraduationCap size={22} /> PYQ Test ({pyqsOf(id).length})
        </button>
      </div>
      {id === "L2" && (
        <button type="button" onClick={() => game.go({ name: "schedules" })}
          className="mt-3 w-full rounded-2xl bg-[var(--surface)] p-4 font-display font-bold shadow-sm ring-1 ring-[var(--border)]">
          Saari 12 Schedule cards ek saath dekho →
        </button>
      )}
      <h2 className="mb-3 mt-6 font-display text-xl font-bold">Article Cards ({cards.length})</h2>
      <ul className="space-y-3">
        {cards.map((c) => <ArticleRow key={c.id} game={game} card={c} />)}
      </ul>
    </div>
  );
}

function Flashcards({ game, lecture }: { game: Game; lecture: string | "revision" | "all" }) {
  const deck = useMemo(() => {
    if (lecture === "revision") return shuffle(dueCards(game.state));
    if (lecture === "all") return shuffle(ARTICLES).slice(0, 20);
    return shuffle(cardsOf(lecture));
    // Deck is fixed for the session; progress commits must not reshuffle it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lecture]);
  const [idx, setIdx] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [earned, setEarned] = useState(0);
  const [knownCount, setKnownCount] = useState(0);
  const card = deck[idx];

  const title = lecture === "revision" ? "Aaj ki Revision" : lecture === "all" ? "Flashcards — Mix" : `Flashcards — ${lectureById(lecture).title}`;

  if (deck.length === 0) {
    return (
      <div>
        <BackBar game={game} title={title} />
        <div className="rounded-3xl bg-[var(--surface)] p-6 text-center shadow-sm ring-1 ring-[var(--border)]">
          <Sparkles className="mx-auto text-amber-500" size={36} />
          <p className="mt-2 font-display text-xl font-bold">Aaj koi card due nahi hai!</p>
          <p className="text-sm text-[var(--dim)]">Jo cards tum 'yaad hai' mark karoge, woh 3 din baad revision mein wapas aayenge. Galat hue to kal hi.</p>
          <button type="button" onClick={() => game.go({ name: "flash", lecture: "all" })} className="mt-4 rounded-full bg-[var(--accent)] px-5 py-2 font-display font-bold text-[var(--on-accent)]">
            Mix flashcards khelo
          </button>
        </div>
      </div>
    );
  }
  if (!card) {
    return (
      <div>
        <BackBar game={game} title={title} />
        <div className="pop-in rounded-3xl bg-[var(--surface)] p-6 text-center shadow-sm ring-1 ring-[var(--border)]">
          <Trophy className="mx-auto text-amber-500" size={44} />
          <p className="mt-2 font-display text-2xl font-bold">Deck poora!</p>
          <p className="text-[var(--dim)]">{knownCount}/{deck.length} cards yaad the · +{earned} XP mile</p>
          <div className="mt-4 flex justify-center gap-2">
            <button type="button" onClick={() => game.go({ name: "home" })} className="rounded-full bg-[var(--accent)] px-5 py-2 font-display font-bold text-[var(--on-accent)]">Home</button>
            {lecture !== "revision" && lecture !== "all" && (
              <button type="button" onClick={() => game.go({ name: "pyq", lecture })} className="rounded-full bg-amber-400 px-5 py-2 font-display font-bold text-[#1e1b4b]">Ab PYQ Test do</button>
            )}
          </div>
        </div>
      </div>
    );
  }

  const willEarnXp = !game.state.snapshot.xpAwarded.includes(card.id);
  const answer = (known: boolean) => {
    // One-time per card, revision included — no repeat farming.
    const xp = known && willEarnXp ? 5 : 0;
    game.commit({
      xpDelta: xp,
      update: (s) => {
        const box = s.revision[card.id]?.box ?? 0;
        if (known) {
          if (!s.known.includes(card.id)) s.known.push(card.id);
          if (!s.xpAwarded.includes(card.id)) s.xpAwarded.push(card.id);
          const nextBox = Math.min(box + 1, 5);
          const gaps = [1, 3, 7, 14, 30, 45];
          s.revision[card.id] = { due: addDays(today(), gaps[nextBox] ?? 30), box: nextBox };
        } else {
          s.known = s.known.filter((k) => k !== card.id);
          s.revision[card.id] = { due: addDays(today(), 1), box: 0 };
        }
        return s;
      },
    });
    setEarned((e) => e + xp);
    if (known) setKnownCount((k) => k + 1);
    setFlipped(false);
    setIdx((i) => i + 1);
  };

  const lec = lectureById(card.lecture);
  return (
    <div>
      <BackBar game={game} title={title} sub={`Card ${idx + 1} / ${deck.length} · +${earned} XP is deck mein`} />
      <div className="flip-scene">
        <div className={`flip-inner ${flipped ? "flipped" : ""}`} style={{ minHeight: 320 }}>
          <button type="button" onClick={() => setFlipped(true)} aria-label={`Flashcard Article ${card.num}, tap to flip`}
            className="flip-face flex min-h-[320px] w-full flex-col items-center justify-center rounded-3xl p-6 text-center text-white shadow-lg" style={{ background: lec.color }}>
            <span className="text-sm font-semibold uppercase tracking-wide opacity-80">Article</span>
            <span className="font-display text-7xl font-bold">{card.num}</span>
            <span className="mt-3 font-display text-lg">Yeh kis ke baare mein hai?</span>
            <span className="mt-1 text-sm opacity-80">Pehle mann mein bolo, phir card palto</span>
          </button>
          <div className="flip-face flip-back flex min-h-[320px] w-full flex-col justify-center rounded-3xl bg-[var(--surface)] p-6 shadow-lg ring-1 ring-[var(--border)]" aria-hidden={!flipped}>
            <p className="font-display text-2xl font-bold">Article {card.num} — {card.title}</p>
            <p className="mt-2">{card.meaning}</p>
            <p className="mt-3 rounded-2xl bg-amber-100 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-100"><strong>Trick:</strong> {card.trick}</p>
            <p className="mt-2 text-sm text-[var(--dim)]"><strong>Confuse mat hona:</strong> {card.confused}</p>
          </div>
        </div>
      </div>
      {flipped ? (
        <div className="mt-4 grid grid-cols-2 gap-3">
          <button type="button" onClick={() => answer(false)} className="flex items-center justify-center gap-2 rounded-2xl bg-red-600 px-4 py-3 font-display text-lg font-bold text-white shadow">
            <X size={20} /> Abhi nahi aata
          </button>
          <button type="button" onClick={() => answer(true)} className="flex items-center justify-center gap-2 rounded-2xl bg-green-600 px-4 py-3 font-display text-lg font-bold text-white shadow">
            <Check size={20} /> Yaad hai!{willEarnXp ? " +5 XP" : ""}
          </button>
        </div>
      ) : (
        <button type="button" onClick={() => setFlipped(true)} className="mt-4 w-full rounded-2xl bg-[#1e1b4b] px-4 py-3 font-display text-lg font-bold text-white shadow dark:bg-amber-400 dark:text-[#1e1b4b]">
          Card palto
        </button>
      )}
      <p className="mt-3 text-center text-sm text-[var(--dim)]">Yaad hai to card kuch din baad revision mein aayega; nahi aata to kal phir milega.</p>
    </div>
  );
}

function MatchGame({ game, lecture }: { game: Game; lecture: string }) {
  const pairs = useMemo(() => shuffle(cardsOf(lecture)).slice(0, 6), [lecture]);
  const [rightOrder] = useState(() => shuffle(pairs));
  const [selected, setSelected] = useState<string | null>(null);
  const [matched, setMatched] = useState<string[]>([]);
  const [wrong, setWrong] = useState<string | null>(null);
  const [errors, setErrors] = useState(0);
  const [done, setDone] = useState(false);
  const lec = lectureById(lecture);

  const pickRight = (card: ArticleCard) => {
    if (!selected || matched.includes(card.id)) return;
    if (selected === card.id) {
      const next = [...matched, card.id];
      setMatched(next);
      setSelected(null);
      setWrong(null);
      if (next.length === pairs.length) {
        const scorePct = Math.round((pairs.length / (pairs.length + errors)) * 100);
        game.commit({
          xpDelta: pairs.length * 10,
          attempt: { clientId: uid(), lecture, kind: "match", score: pairs.length, total: pairs.length + errors },
          update: (s) => {
            s.games += 1;
            s.best["game-match"] = Math.max(s.best["game-match"] ?? 0, scorePct);
            for (const p of pairs) {
              if (!s.known.includes(p.id)) s.known.push(p.id);
              // Match already rewarded these cards; no extra known-XP later.
              if (!s.xpAwarded.includes(p.id)) s.xpAwarded.push(p.id);
            }
            return s;
          },
        });
        setDone(true);
      }
    } else {
      setErrors((e) => e + 1);
      setWrong(card.id);
    }
  };

  return (
    <div>
      <BackBar game={game} title="Match Game" sub={`${lec.title} · Article number ko sahi title se jodo`} />
      {done ? (
        <div className="pop-in rounded-3xl bg-[var(--surface)] p-6 text-center shadow-sm ring-1 ring-[var(--border)]">
          <Trophy className="mx-auto text-amber-500" size={44} />
          <p className="mt-2 font-display text-2xl font-bold">Sab jodiyan mil gayi!</p>
          <p className="text-[var(--dim)]">{errors} galtiyan · +{pairs.length * 10} XP · {pairs.length} cards 'yaad' mark ho gaye</p>
          <div className="mt-4 flex justify-center gap-2">
            <button type="button" onClick={() => game.go({ name: "lecture", id: lecture })} className="rounded-full bg-[var(--accent)] px-5 py-2 font-display font-bold text-[var(--on-accent)]">Lecture par wapas</button>
            <button type="button" onClick={() => game.go({ name: "pyq", lecture })} className="rounded-full bg-amber-400 px-5 py-2 font-display font-bold text-[#1e1b4b]">PYQ Test do</button>
          </div>
        </div>
      ) : (
        <>
          <p className="mb-3 text-sm text-[var(--dim)]">Pehle left se Article chuno, phir right se uska title. {matched.length}/{pairs.length} ho gaye · {errors} galtiyan</p>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              {pairs.map((c) => (
                <button key={c.id} type="button" disabled={matched.includes(c.id)}
                  onClick={() => { setSelected(c.id); setWrong(null); }}
                  aria-label={`Article ${c.num}${matched.includes(c.id) ? ", matched" : ""}`}
                  aria-pressed={selected === c.id}
                  className={`w-full rounded-2xl px-3 py-3 font-display text-lg font-bold shadow-sm ring-2 ${
                    matched.includes(c.id) ? "bg-green-600 text-white ring-green-600 opacity-70"
                    : selected === c.id ? "bg-[#1e1b4b] text-white ring-amber-400 dark:bg-amber-400 dark:text-[#1e1b4b]"
                    : "bg-[var(--surface)] ring-[var(--border)]"}`}>
                  {matched.includes(c.id) ? <Check className="mx-auto" size={22} /> : `Article ${c.num}`}
                </button>
              ))}
            </div>
            <div className="space-y-2">
              {rightOrder.map((c) => (
                <button key={c.id} type="button" disabled={matched.includes(c.id)}
                  onClick={() => pickRight(c)}
                  aria-label={`Title: ${c.title}${matched.includes(c.id) ? ", matched" : ""}`}
                  className={`w-full rounded-2xl px-3 py-3 text-left font-display font-semibold shadow-sm ring-2 ${
                    matched.includes(c.id) ? "bg-green-600 text-white ring-green-600 opacity-70"
                    : wrong === c.id ? "bg-red-100 text-red-900 ring-red-500 dark:bg-red-950 dark:text-red-100"
                    : "bg-[var(--surface)] ring-[var(--border)]"}`}>
                  {c.title}
                </button>
              ))}
            </div>
          </div>
          {wrong && <p role="status" className="mt-3 text-center font-display font-semibold text-red-600">Galat jodi! Trick yaad karo aur phir try karo.</p>}
        </>
      )}
    </div>
  );
}

interface RapidQ { card: ArticleCard; options: ArticleCard[]; reverse: boolean }
function makeRapidQ(): RapidQ {
  const card = ARTICLES[Math.floor(Math.random() * ARTICLES.length)] as ArticleCard;
  // Dedupe by article number AND title: anchor cards repeat numbers
  // (246, 343), which used to produce two identical-looking options.
  const seenNums = new Set([card.num]);
  const seenTitles = new Set([card.title]);
  const others: ArticleCard[] = [];
  for (const c of shuffle(ARTICLES)) {
    if (others.length >= 3) break;
    if (c.id === card.id || seenNums.has(c.num) || seenTitles.has(c.title)) continue;
    seenNums.add(c.num);
    seenTitles.add(c.title);
    others.push(c);
  }
  return { card, options: shuffle([card, ...others]), reverse: Math.random() < 0.5 };
}

function RapidFire({ game }: { game: Game }) {
  const [phase, setPhase] = useState<"ready" | "playing" | "done">("ready");
  const [seconds, setSeconds] = useState(60);
  const [q, setQ] = useState<RapidQ>(() => makeRapidQ());
  const [score, setScore] = useState(0);
  const [attempted, setAttempted] = useState(0);
  const [flash, setFlash] = useState<"right" | "wrong" | null>(null);
  const [locked, setLocked] = useState(false);
  const mistakesRef = useRef<MistakeInput[]>([]);
  const finishedRef = useRef(false);
  const lockedRef = useRef(false);
  const scoreRef = useRef(0);
  const attemptedRef = useRef(0);

  useEffect(() => {
    if (phase !== "playing") return;
    if (seconds <= 0) { finish(); return; }
    const t = setTimeout(() => setSeconds((s) => s - 1), 1000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, seconds]);

  const finish = () => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    setPhase("done");
    const finalScore = scoreRef.current;
    const finalAttempted = attemptedRef.current;
    const pct = finalAttempted ? Math.round((finalScore / finalAttempted) * 100) : 0;
    // Cap to the server's attempt limit; mistakes are chunked by commit.
    const total = Math.min(Math.max(finalAttempted, 1), 100);
    game.commit({
      xpDelta: finalScore * 10,
      attempt: { clientId: uid(), lecture: "ALL", kind: "rapid", score: Math.min(finalScore, total), total },
      mistakes: mistakesRef.current,
      update: (s) => {
        s.games += 1;
        if (finalScore >= 8) s.best["game-rapid"] = Math.max(s.best["game-rapid"] ?? 0, Math.max(pct, 80));
        return s;
      },
    });
  };

  const answer = (opt: ArticleCard) => {
    // Lock input after the first tap: fast repeat tapping during the
    // 450ms transition must count the question exactly once.
    if (phase !== "playing" || lockedRef.current) return;
    lockedRef.current = true;
    setLocked(true);
    const right = opt.id === q.card.id;
    attemptedRef.current += 1;
    setAttempted(attemptedRef.current);
    if (right) {
      scoreRef.current += 1;
      setScore(scoreRef.current);
      setFlash("right");
    } else {
      setFlash("wrong");
      mistakesRef.current.push({
        clientId: uid(), itemKey: q.card.id, lecture: q.card.lecture,
        prompt: q.reverse ? `"${q.card.title}" kaun sa Article hai? (Rapid Fire practice)` : `Article ${q.card.num} kis ke baare mein hai? (Rapid Fire practice)`,
        correct: `Article ${q.card.num} — ${q.card.title}`,
        chosen: `Article ${opt.num} — ${opt.title}`,
      });
    }
    setTimeout(() => {
      setFlash(null);
      setQ(makeRapidQ());
      lockedRef.current = false;
      setLocked(false);
    }, 450);
  };

  return (
    <div>
      <BackBar game={game} title="Rapid Fire" sub="Practice round — yeh PYQ nahi hai, speed training hai" />
      {phase === "ready" && (
        <div className="rounded-3xl bg-[var(--surface)] p-6 text-center shadow-sm ring-1 ring-[var(--border)]">
          <Timer className="mx-auto text-amber-500" size={44} />
          <p className="mt-2 font-display text-2xl font-bold">60 second, kitne Article pehchanoge?</p>
          <p className="text-sm text-[var(--dim)]">Har sahi jawab +10 XP. Galtiyan mistake notebook mein jayengi.</p>
          <button type="button" onClick={() => setPhase("playing")} className="mt-4 rounded-full bg-amber-400 px-6 py-3 font-display text-lg font-bold text-[#1e1b4b] shadow">
            Shuru karo
          </button>
        </div>
      )}
      {phase === "playing" && (
        <div>
          <div className="mb-4 flex items-center justify-between rounded-2xl bg-[#1e1b4b] px-4 py-3 text-white dark:bg-amber-400 dark:text-[#1e1b4b]">
            <span className="flex items-center gap-2 font-display text-xl font-bold"><Timer size={22} /> {seconds}s</span>
            <span className="font-display text-xl font-bold">Score: {score}/{attempted}</span>
          </div>
          <div className={`rounded-3xl p-6 text-center shadow-sm ring-1 ring-[var(--border)] ${flash === "right" ? "bg-green-100 dark:bg-green-950" : flash === "wrong" ? "bg-red-100 dark:bg-red-950" : "bg-[var(--surface)]"}`}>
            {q.reverse ? (
              <>
                <p className="text-sm text-[var(--dim)]">Yeh kis Article mein hai?</p>
                <p className="mt-1 font-display text-2xl font-bold">{q.card.title}</p>
              </>
            ) : (
              <>
                <p className="text-sm text-[var(--dim)]">Article {q.card.num} kis ke baare mein hai?</p>
                <p className="mt-1 font-display text-6xl font-bold">{q.card.num}</p>
              </>
            )}
          </div>
          <div className="mt-4 grid gap-2">
            {q.options.map((opt) => (
              <button key={opt.id} type="button" onClick={() => answer(opt)} disabled={locked}
                className="rounded-2xl bg-[var(--surface)] px-4 py-3 text-left font-display font-semibold shadow-sm ring-1 ring-[var(--border)] disabled:opacity-70">
                {q.reverse ? `Article ${opt.num}` : opt.title}
              </button>
            ))}
          </div>
        </div>
      )}
      {phase === "done" && (
        <div className="pop-in rounded-3xl bg-[var(--surface)] p-6 text-center shadow-sm ring-1 ring-[var(--border)]">
          <Trophy className="mx-auto text-amber-500" size={44} />
          <p className="mt-2 font-display text-2xl font-bold">Time up! {score} sahi jawab</p>
          <p className="text-[var(--dim)]">{attempted} sawal try kiye · +{score * 10} XP{mistakesRef.current.length ? ` · ${mistakesRef.current.length} galtiyan notebook mein gayi` : ""}</p>
          <div className="mt-4 flex justify-center gap-2">
            <button type="button" onClick={() => game.go({ name: "home" })} className="rounded-full bg-[var(--accent)] px-5 py-2 font-display font-bold text-[var(--on-accent)]">Home</button>
            <button type="button" onClick={() => game.go({ name: "notebook" })} className="rounded-full bg-amber-400 px-5 py-2 font-display font-bold text-[#1e1b4b]">Galtiyan dekho</button>
          </div>
        </div>
      )}
    </div>
  );
}

function SchedulesView({ game }: { game: Game }) {
  const [open, setOpen] = useState<number | null>(null);
  return (
    <div>
      <BackBar game={game} title="12 Schedules" sub="Mool Samvidhan mein 8 the, ab 12 hain" />
      <div className="rounded-3xl bg-teal-700 p-5 text-white shadow">
        <p className="font-display text-lg font-bold">Ek line wala master trick</p>
        <p className="mt-1">{SCHEDULE_MNEMONIC}</p>
        <button type="button" onClick={() => game.go({ name: "scheduleGame" })}
          className="mt-3 rounded-full bg-white px-5 py-2 font-display font-bold text-teal-800 shadow">
          Ab Schedule Sorting khelo
        </button>
      </div>
      <ul className="mt-4 space-y-3">
        {SCHEDULES.map((s) => (
          <li key={s.n} className="rounded-3xl bg-[var(--surface)] p-4 shadow-sm ring-1 ring-[var(--border)]">
            <div className="flex items-start gap-3">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-teal-700 font-display text-xl font-bold text-white">{s.n}</span>
              <div>
                <p className="font-display text-lg font-bold leading-tight">{s.title}</p>
                <p className="text-sm">{s.contents}</p>
                {s.addedBy && <p className="mt-1 text-xs font-semibold text-teal-700 dark:text-teal-300">Joda gaya: {s.addedBy}</p>}
              </div>
            </div>
            <button type="button" onClick={() => setOpen(open === s.n ? null : s.n)} aria-expanded={open === s.n}
              className="mt-3 w-full rounded-xl bg-amber-100 px-3 py-2 text-left font-display font-semibold text-amber-900 dark:bg-amber-950 dark:text-amber-100">
              {open === s.n ? "Trick chhupao" : "Yaad karne ki trick dekho"}
            </button>
            {open === s.n && (
              <div className="pop-in mt-3 space-y-2 text-sm">
                <p className="rounded-xl bg-[var(--bg)] p-3"><strong>Trick:</strong> {s.trick}</p>
                <p className="rounded-xl bg-[var(--bg)] p-3"><strong>Confuse mat hona:</strong> {s.confused}</p>
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

function ScheduleGame({ game }: { game: Game }) {
  const rounds = useMemo(() => shuffle(SCHEDULES).slice(0, 10), []);
  const [idx, setIdx] = useState(0);
  const [score, setScore] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [done, setDone] = useState(false);
  const current = rounds[idx];
  const options = useMemo(() => {
    if (!current) return [];
    const others = shuffle(SCHEDULES.filter((s) => s.n !== current.n)).slice(0, 3);
    return shuffle([current, ...others]);
  }, [current]);

  if (done || !current) {
    return (
      <div>
        <BackBar game={game} title="Schedule Sorting" sub="Practice game — PYQ nahi hai" />
        <div className="pop-in rounded-3xl bg-[var(--surface)] p-6 text-center shadow-sm ring-1 ring-[var(--border)]">
          <Trophy className="mx-auto text-amber-500" size={44} />
          <p className="mt-2 font-display text-2xl font-bold">{score}/10 sahi!</p>
          <p className="text-[var(--dim)]">+{score * 10} XP mile. Master trick: T-E-O-R-S-T-L-L-L-D-P-M</p>
          <div className="mt-4 flex justify-center gap-2">
            <button type="button" onClick={() => game.go({ name: "schedules" })} className="rounded-full bg-[var(--accent)] px-5 py-2 font-display font-bold text-[var(--on-accent)]">Schedule cards dekho</button>
            <button type="button" onClick={() => game.go({ name: "pyq", lecture: "L2" })} className="rounded-full bg-amber-400 px-5 py-2 font-display font-bold text-[#1e1b4b]">PYQ Test do</button>
          </div>
        </div>
      </div>
    );
  }

  const pick = (n: number) => {
    if (picked !== null) return;
    setPicked(n);
    const right = n === current.n;
    const nextScore = score + (right ? 1 : 0);
    if (right) setScore(nextScore);
    setTimeout(() => {
      setPicked(null);
      if (idx + 1 >= rounds.length) {
        game.commit({
          xpDelta: nextScore * 10,
          attempt: { clientId: uid(), lecture: "L2", kind: "schedule-game", score: nextScore, total: rounds.length },
          mistakes: right ? [] : [{
            clientId: uid(), itemKey: `schedule-${current.n}`, lecture: "L2",
            prompt: `"${current.title}" kaun si Schedule mein hai? (Schedule Sorting practice)`,
            correct: `Schedule ${current.n} — ${current.title}`,
            chosen: `Schedule ${n}`,
          }],
          update: (s) => {
            s.games += 1;
            s.best["game-schedule"] = Math.max(s.best["game-schedule"] ?? 0, Math.round((nextScore / rounds.length) * 100));
            return s;
          },
        });
        setDone(true);
      } else {
        if (!right) {
          game.commit({
            mistakes: [{
              clientId: uid(), itemKey: `schedule-${current.n}`, lecture: "L2",
              prompt: `"${current.title}" kaun si Schedule mein hai? (Schedule Sorting practice)`,
              correct: `Schedule ${current.n} — ${current.title}`,
              chosen: `Schedule ${n}`,
            }],
          });
        }
        setIdx(idx + 1);
      }
    }, 900);
  };

  return (
    <div>
      <BackBar game={game} title="Schedule Sorting" sub={`Round ${idx + 1}/10 · Score ${score} · Practice game`} />
      <div className="rounded-3xl bg-teal-700 p-6 text-center text-white shadow">
        <p className="text-sm opacity-80">Yeh kis Schedule mein hai?</p>
        <p className="mt-1 font-display text-2xl font-bold">{current.title}</p>
        <p className="mt-1 text-sm opacity-90">{current.contents}</p>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-3">
        {options.map((o) => {
          const isPicked = picked === o.n;
          const isRight = o.n === current.n;
          return (
            <button key={o.n} type="button" onClick={() => pick(o.n)}
              aria-label={`Schedule ${o.n}`}
              className={`rounded-2xl px-4 py-4 font-display text-xl font-bold shadow-sm ring-2 ${
                picked === null ? "bg-[var(--surface)] ring-[var(--border)]"
                : isRight ? "bg-green-600 text-white ring-green-600"
                : isPicked ? "bg-red-600 text-white ring-red-600"
                : "bg-[var(--surface)] opacity-60 ring-[var(--border)]"}`}>
              Schedule {o.n}
            </button>
          );
        })}
      </div>
      {picked !== null && (
        <p role="status" className="mt-3 text-center font-display font-semibold">
          {picked === current.n ? "Sahi! " : "Galat. "}{current.trick}
        </p>
      )}
    </div>
  );
}

function analysePyq(q: Pyq): { key: string; elimination: string } {
  const correct = q.options[q.answer] ?? "";
  const key = `Sahi jawab: (${"ABCD"[q.answer]}) ${correct}`;
  const combo = /only|and|both|neither|all the|none/i.test(correct);
  if (combo) {
    const labels = [...new Set([...q.text.matchAll(/\b(I{1,3}|IV|V)\./g)].map((m) => m[1] as string))];
    const numLabels = [...new Set([...q.text.matchAll(/(?:^|\s)([1-4])\.\s/g)].map((m) => m[1] as string))];
    const all = labels.length >= 2 ? labels : numLabels;
    const included = all.filter((l) => new RegExp(`\\b${l}\\b`).test(correct));
    if (all.length >= 2 && included.length > 0 && !/only one|only two|only three/i.test(correct)) {
      const excluded = all.filter((l) => !included.includes(l));
      return {
        key,
        elimination: excluded.length
          ? `Elimination: sirf statement ${included.join(", ")} sahi hai. Statement ${excluded.join(", ")} galat hai — isliye jo bhi option use shamil karta hai, woh kat jata hai. Har statement ko alag se check karna hi is sawal ki chaabi hai.`
          : `Elimination: saare statement sahi hain, isliye chhota option chunna trap hai. Jo option kisi sahi statement ko chhodta hai, woh kat jata hai.`,
      };
    }
    if (/neither|none/i.test(correct)) {
      return { key, elimination: "Elimination: dono/saare statement galat hain — yeh UPSC ka pasandeeda trap hai. Ek bhi statement sahi lagne par option badal jata, isliye har statement ki jaanch zaroori hai." };
    }
    if (/only one|only two|only three/i.test(correct)) {
      return { key, elimination: `Elimination: kul milakar ${correct.toLowerCase()} jodi/statement sahi hai. Har jodi ko alag se milao — ek galat jodi poora count badal deti hai.` };
    }
  }
  return {
    key,
    elimination: "Elimination: baaki teen options is concept ki sharton par khare nahi utarte. Sahi option ko lecture ke cluster trick se jodkar yaad rakho, taaki agli baar pehchan turant ho.",
  };
}

function PyqTest({ game, lecture }: { game: Game; lecture: string }) {
  const lec = lectureById(lecture);
  const [session, setSession] = useState(0);
  const questions = useMemo(() => {
    const pool = pyqsOf(lecture);
    const seen = new Set(game.state.snapshot.seenPyq);
    const unseen = shuffle(pool.filter((q) => !seen.has(q.id)));
    const seenQs = shuffle(pool.filter((q) => seen.has(q.id)));
    return [...unseen, ...seenQs].slice(0, Math.min(5, pool.length));
    // Fixed for the session; retake bumps `session` and prefers unseen PYQs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lecture, session]);
  const [idx, setIdx] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [score, setScore] = useState(0);
  const [finished, setFinished] = useState(false);
  const [bonus, setBonus] = useState(0);
  const q = questions[idx];

  const restart = () => {
    setIdx(0); setPicked(null); setScore(0); setFinished(false); setBonus(0);
    setSession((s) => s + 1);
  };

  if (!q && !finished) {
    return (
      <div>
        <BackBar game={game} title="PYQ Test" sub={lec.title} />
        <p className="rounded-3xl bg-[var(--surface)] p-6 text-center shadow-sm ring-1 ring-[var(--border)]">
          Is lecture ke liye verified PYQ uplabdh nahi hai. Practice ke liye flashcards aur match game khelo — hum jhootha PYQ nahi banayenge.
        </p>
      </div>
    );
  }

  if (finished) {
    const pct = questions.length ? Math.round((score / questions.length) * 100) : 0;
    const passed = pct >= 80;
    const pool = pyqsOf(lecture);
    const seenInPool = pool.filter((p) => game.state.snapshot.seenPyq.includes(p.id)).length;
    // Honest retake label: small pools (e.g. Level 4 has only 5 PYQs)
    // repeat the same questions instead of serving new ones.
    const retakeLabel = seenInPool >= pool.length
      ? `Retake — wahi ${pool.length} sawal dobara`
      : "Retake — naye sawal pehle";
    return (
      <div>
        <BackBar game={game} title="PYQ Test Result" sub={lec.title} />
        <div className="pop-in rounded-3xl bg-[var(--surface)] p-6 text-center shadow-sm ring-1 ring-[var(--border)]">
          {passed ? <Trophy className="mx-auto text-amber-500" size={48} /> : <Target className="mx-auto text-rose-500" size={48} />}
          <p className="mt-2 font-display text-3xl font-bold">{score}/{questions.length} · {pct}%</p>
          <p className="text-[var(--dim)]">
            {passed ? "80% gate clear! Agla level unlock ho gaya." : "80% gate ke liye thoda aur — galtiyan notebook mein hain, trick dobara padho aur retake do."}
            {" "}+{score * 20 + bonus} XP mile{bonus ? ` (ismein ${bonus} XP level-clear bonus)` : ""}.
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <button type="button" onClick={restart} className="rounded-full bg-amber-400 px-5 py-2 font-display font-bold text-[#1e1b4b]">{retakeLabel}</button>
            <button type="button" onClick={() => game.go({ name: "notebook" })} className="rounded-full bg-[var(--surface)] px-5 py-2 font-display font-bold ring-1 ring-[var(--border)]">Mistake Notebook</button>
            <button type="button" onClick={() => game.go({ name: "home" })} className="rounded-full bg-[var(--accent)] px-5 py-2 font-display font-bold text-[var(--on-accent)]">Lecture Path</button>
          </div>
        </div>
      </div>
    );
  }
  if (!q) return null;

  const pick = (i: number) => {
    if (picked !== null) return;
    setPicked(i);
    const right = i === q.answer;
    if (right) setScore((s) => s + 1);
    game.commit({
      xpDelta: right ? 20 : 0,
      mistakes: right ? [] : [{
        clientId: uid(), itemKey: q.id, lecture,
        prompt: `UPSC CSE ${q.year} PYQ: ${q.text.slice(0, 420)}`,
        correct: `(${"ABCD"[q.answer]}) ${q.options[q.answer] ?? ""}`,
        chosen: `(${"ABCD"[i]}) ${q.options[i] ?? ""}`,
      }],
      update: (s) => {
        if (!s.seenPyq.includes(q.id)) s.seenPyq.push(q.id);
        return s;
      },
    });
  };

  const next = () => {
    if (idx + 1 >= questions.length) {
      const pct = Math.round((score / questions.length) * 100);
      const prevBest = game.state.snapshot.best[lecture] ?? 0;
      const b = pct >= 80 && prevBest < 80 ? 50 : 0;
      setBonus(b);
      game.commit({
        xpDelta: b,
        attempt: { clientId: uid(), lecture, kind: "pyq", score, total: questions.length },
        update: (s) => {
          s.games += 1;
          s.best[lecture] = Math.max(s.best[lecture] ?? 0, pct);
          return s;
        },
      });
      setFinished(true);
    } else {
      setIdx(idx + 1);
      setPicked(null);
    }
  };

  const analysis = analysePyq(q);
  const related = q.articles
    .map((n) => ARTICLES.find((c) => c.num === n))
    .filter((c): c is ArticleCard => Boolean(c));

  return (
    <div>
      <BackBar game={game} title="PYQ Test" sub={`${lec.title} · Sawal ${idx + 1}/${questions.length} · Score ${score}`} />
      <div className="h-2 overflow-hidden rounded-full bg-[var(--border)]" role="progressbar" aria-valuenow={idx + 1} aria-valuemin={1} aria-valuemax={questions.length} aria-label="Test progress">
        <div className="h-full bg-amber-400 transition-all" style={{ width: `${((idx + (picked !== null ? 1 : 0)) / questions.length) * 100}%` }} />
      </div>
      <div className="mt-4 rounded-3xl bg-[var(--surface)] p-5 shadow-sm ring-1 ring-[var(--border)]">
        <p className="inline-block rounded-full bg-[#1e1b4b] px-3 py-1 text-xs font-bold text-amber-300 dark:bg-amber-400 dark:text-[#1e1b4b]">
          UPSC CSE Prelims PYQ · {q.year} · Q{q.qno} · {q.theme}
        </p>
        <p className="mt-3 whitespace-pre-wrap leading-relaxed">{q.text}</p>
      </div>
      <div className="mt-4 grid gap-2" role="group" aria-label="Answer options">
        {q.options.map((opt, i) => {
          const isPicked = picked === i;
          const isRight = i === q.answer;
          return (
            <button key={i} type="button" onClick={() => pick(i)} disabled={picked !== null}
              aria-label={`Option ${"ABCD"[i]}: ${opt}`}
              className={`flex items-start gap-3 rounded-2xl px-4 py-3 text-left shadow-sm ring-2 ${
                picked === null ? "bg-[var(--surface)] ring-[var(--border)]"
                : isRight ? "bg-green-600 text-white ring-green-600"
                : isPicked ? "bg-red-600 text-white ring-red-600"
                : "bg-[var(--surface)] opacity-60 ring-[var(--border)]"}`}>
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-black/10 font-display font-bold">{"ABCD"[i]}</span>
              <span className="pt-1">{opt}</span>
              {picked !== null && isRight && <Check className="ml-auto shrink-0 pt-1" size={22} />}
              {picked !== null && isPicked && !isRight && <X className="ml-auto shrink-0 pt-1" size={22} />}
            </button>
          );
        })}
      </div>
      {picked !== null && (
        <div className="pop-in mt-4 rounded-3xl bg-[var(--surface)] p-5 shadow-sm ring-1 ring-[var(--border)]" role="status">
          <p className="font-display text-lg font-bold">{picked === q.answer ? "Sahi jawab! +20 XP" : "Galat — notebook mein note ho gaya"}</p>
          <p className="mt-1 font-semibold">{analysis.key}</p>
          <p className="mt-2 text-sm">{analysis.elimination}</p>
          <p className="mt-2 rounded-2xl bg-[var(--bg)] p-3 text-sm"><strong>Concept link:</strong> {lec.cluster}</p>
          {related.length > 0 && (
            <div className="mt-2 space-y-2">
              {related.map((c) => (
                <p key={c.id} className="rounded-2xl bg-amber-100 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-100">
                  <strong>Article {c.num} — {c.title}:</strong> {c.trick}
                </p>
              ))}
            </div>
          )}
          <p className="mt-2 text-xs text-[var(--dim)]">Answer key tumhare notes ki PYQ library se hai (UPSC CSE {q.year}), official key se alag verify nahi ki gayi.</p>
          <button type="button" onClick={next} className="mt-4 w-full rounded-2xl bg-[#1e1b4b] px-4 py-3 font-display text-lg font-bold text-white shadow dark:bg-amber-400 dark:text-[#1e1b4b]">
            {idx + 1 >= questions.length ? "Result dekho" : "Agla sawal"}
          </button>
        </div>
      )}
    </div>
  );
}

function Notebook({ game }: { game: Game }) {
  const queryClient = useQueryClient();
  const [resolveError, setResolveError] = useState("");
  const resolveMut = useMutation({
    mutationFn: (args: { id: number; resolved: boolean }) => api.resolveMistake(args),
    onMutate: () => setResolveError(""),
    onSuccess: (data) => {
      queryClient.setQueryData<State>(["state"], (cur) =>
        cur ? {
          ...cur, mistakes: data.mistakes, attempts: data.attempts,
          attemptsTotal: data.attemptsTotal, mistakesTotal: data.mistakesTotal,
          mistakesOpenTotal: data.mistakesOpenTotal,
        } : data,
      );
    },
    onError: (e) => setResolveError(
      `Galti update nahi ho payi (${e instanceof Error ? e.message : "error"}). Dobara try karo.`,
    ),
  });
  const open = game.state.mistakes.filter((m) => !m.resolved);
  const done = game.state.mistakes.filter((m) => m.resolved);
  const openTotal = game.state.mistakesOpenTotal;
  const doneTotal = game.state.mistakesTotal - openTotal;
  const renderList = (list: State["mistakes"], resolved: boolean) => (
    <ul className="space-y-3">
      {list.map((m) => (
        <li key={m.id} className="rounded-3xl bg-[var(--surface)] p-4 shadow-sm ring-1 ring-[var(--border)]">
          <p className="text-xs font-bold uppercase tracking-wide text-[var(--dim)]">
            {lectureById(m.lecture).title} · {new Date(m.createdAt).toLocaleDateString("en-IN")}
          </p>
          <p className="mt-1 whitespace-pre-wrap text-sm">{m.prompt}</p>
          <p className="mt-2 text-sm"><span className="font-semibold text-red-600">Tumhara jawab:</span> {m.chosen}</p>
          <p className="text-sm"><span className="font-semibold text-green-700 dark:text-green-400">Sahi jawab:</span> {m.correct}</p>
          <button type="button" disabled={resolveMut.isPending}
            onClick={() => resolveMut.mutate({ id: m.id, resolved: !resolved })}
            className="mt-3 rounded-full bg-[var(--bg)] px-4 py-2 font-display font-semibold ring-1 ring-[var(--border)]">
            {resolved ? "Dobara kholo" : "Revise ho gaya — band karo"}
          </button>
        </li>
      ))}
    </ul>
  );
  return (
    <div>
      <BackBar game={game} title="Mistake Notebook" sub="Har galti yahan save hoti hai — revise karke band karo" />
      {resolveError && <p role="alert" className="mb-3 rounded-xl bg-red-100 px-4 py-2 text-sm text-red-900 dark:bg-red-950 dark:text-red-100">{resolveError}</p>}
      {game.state.mistakesTotal === 0 ? (
        <div className="rounded-3xl bg-[var(--surface)] p-6 text-center shadow-sm ring-1 ring-[var(--border)]">
          <BookMarked className="mx-auto text-teal-600" size={40} />
          <p className="mt-2 font-display text-xl font-bold">Notebook khali hai</p>
          <p className="text-sm text-[var(--dim)]">PYQ test ya rapid-fire mein galti hogi to woh yahan apne aap aa jayegi, taaki dobara wahi galti na ho.</p>
        </div>
      ) : (
        <>
          {game.state.mistakes.length < game.state.mistakesTotal && (
            <p className="mb-3 text-sm text-[var(--dim)]">
              Kul {game.state.mistakesTotal} galtiyan hain — yahan latest {game.state.mistakes.length} dikh rahi hain.
            </p>
          )}
          <h2 className="mb-3 font-display text-xl font-bold">Revise karna hai ({openTotal})</h2>
          {open.length ? renderList(open, false) : <p className="text-[var(--dim)]">Sab revise ho gaya. Bahut badhiya!</p>}
          {doneTotal > 0 && (
            <>
              <h2 className="mb-3 mt-8 font-display text-xl font-bold">Revise ho gaya ({doneTotal})</h2>
              {renderList(done, true)}
            </>
          )}
        </>
      )}
    </div>
  );
}

function BadgesView({ game }: { game: Game }) {
  const queryClient = useQueryClient();
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetError, setResetError] = useState("");
  const resetMut = useMutation({
    mutationFn: () => api.resetProgress({}),
    onMutate: () => setResetError(""),
    onSuccess: (data) => {
      queryClient.setQueryData<State>(["state"], data);
      setConfirmReset(false);
      game.go({ name: "home" });
    },
    onError: (e) => setResetError(
      `Reset nahi ho paya (${e instanceof Error ? e.message : "error"}). Progress waisa hi hai — dobara try karo.`,
    ),
  });
  const earned = new Set(game.state.snapshot.badges);
  return (
    <div>
      <BackBar game={game} title="Badges & History" sub={`${game.state.xp} XP · ${game.state.streak} din ki streak · ${game.state.snapshot.games} games khele`} />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {BADGES.map((b) => {
          const has = earned.has(b.id);
          return (
            <div key={b.id} className={`rounded-3xl p-4 text-center shadow-sm ring-1 ring-[var(--border)] ${has ? "bg-amber-100 dark:bg-amber-950" : "bg-[var(--surface)] opacity-60"}`}>
              <Medal className={`mx-auto ${has ? "text-amber-600" : "text-[var(--dim)]"}`} size={34} />
              <p className="mt-1 font-display font-bold leading-tight">{b.label}</p>
              <p className="text-xs text-[var(--dim)]">{has ? "Mil gaya!" : b.hint}</p>
            </div>
          );
        })}
      </div>
      <h2 className="mb-3 mt-8 font-display text-xl font-bold">Test History ({game.state.attemptsTotal})</h2>
      {game.state.attemptsTotal === 0 ? (
        <p className="text-[var(--dim)]">Abhi koi test nahi diya. Pehla PYQ test Lecture Path se shuru karo.</p>
      ) : (
        <>
        {game.state.attempts.length < game.state.attemptsTotal && (
          <p className="mb-3 text-sm text-[var(--dim)]">
            Kul {game.state.attemptsTotal} tests hain — yahan latest {game.state.attempts.length} dikh rahe hain.
          </p>
        )}
        <ul className="space-y-2">
          {game.state.attempts.map((a, i) => (
            <li key={i} className="flex items-center justify-between rounded-2xl bg-[var(--surface)] px-4 py-3 shadow-sm ring-1 ring-[var(--border)]">
              <span>
                <span className="font-display font-bold">{a.kind === "pyq" ? "PYQ Test" : a.kind === "match" ? "Match Game" : a.kind === "rapid" ? "Rapid Fire" : "Schedule Game"}</span>
                <span className="block text-sm text-[var(--dim)]">
                  {a.lecture === "ALL" ? "Saare lectures" : lectureById(a.lecture).title} · {new Date(a.createdAt).toLocaleString("en-IN")}
                </span>
              </span>
              <span className={`font-display text-lg font-bold ${a.total && a.score / a.total >= 0.8 ? "text-green-600" : ""}`}>
                {a.score}/{a.total}
              </span>
            </li>
          ))}
        </ul>
        </>
      )}
      <div className="mt-10 rounded-3xl bg-[var(--surface)] p-5 shadow-sm ring-1 ring-[var(--border)]">
        <p className="font-display font-bold">Progress reset karna hai?</p>
        {resetError && <p role="alert" className="mt-2 rounded-xl bg-red-100 px-4 py-2 text-sm text-red-900 dark:bg-red-950 dark:text-red-100">{resetError}</p>}
        <p className="text-sm text-[var(--dim)]">XP, badges, mistake notebook aur history — sab zero ho jayega. Yeh wapas nahi aayega.</p>
        {confirmReset ? (
          <div className="mt-3 flex gap-2">
            <button type="button" disabled={resetMut.isPending} onClick={() => resetMut.mutate()}
              className="rounded-full bg-red-600 px-5 py-2 font-display font-bold text-white">
              Haan, sab reset karo
            </button>
            <button type="button" onClick={() => setConfirmReset(false)}
              className="rounded-full bg-[var(--bg)] px-5 py-2 font-display font-bold ring-1 ring-[var(--border)]">
              Nahi, rehne do
            </button>
          </div>
        ) : (
          <button type="button" onClick={() => setConfirmReset(true)}
            className="mt-3 rounded-full bg-[var(--bg)] px-5 py-2 font-display font-bold text-red-600 ring-1 ring-[var(--border)]">
            Reset progress
          </button>
        )}
      </div>
    </div>
  );
}
