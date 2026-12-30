// Fetch client for the Vercel Serverless Functions in /api.
// Same method names/signatures the Muse actions client exposed, so
// App.tsx needed no changes beyond imports.
//
// Identity: an anonymous per-browser UUID kept in localStorage and sent as
// the `x-user-id` header. Each player's XP, streak, attempts and mistake
// notebook are stored server-side under that id — no signup. Clearing
// browser storage (or switching device) starts a fresh profile; real
// accounts can replace this later without changing the API shape.

const USER_ID_KEY = "polity-articles-game-user-id";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function userId(): string {
  try {
    const existing = window.localStorage.getItem(USER_ID_KEY);
    if (existing && UUID_RE.test(existing)) return existing;
    const id =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
            const r = (Math.random() * 16) | 0;
            const v = c === "x" ? r : (r & 0x3) | 0x8;
            return v.toString(16);
          });
    window.localStorage.setItem(USER_ID_KEY, id);
    return id;
  } catch {
    // Storage blocked (private mode etc.): fall back to a session-only id so
    // the game still works; progress just won't survive a reload.
    return "00000000-0000-4000-8000-000000000000";
  }
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: {
      "content-type": "application/json",
      "x-user-id": userId(),
      ...(init?.headers ?? {}),
    },
  });
  const data: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const message =
      data && typeof data === "object" && "error" in data && typeof (data as { error: unknown }).error === "string"
        ? (data as { error: string }).error
        : `Request failed (${res.status})`;
    throw new Error(message);
  }
  return data as T;
}

const post = <T>(path: string, body: unknown): Promise<T> =>
  call<T>(path, { method: "POST", body: JSON.stringify(body ?? {}) });

export interface Snapshot {
  known: string[];
  xpAwarded: string[];
  revision: Record<string, { due: string; box: number }>;
  badges: string[];
  seenPyq: string[];
  best: Record<string, number>;
  games: number;
}

export interface GameState {
  xp: number;
  streak: number;
  lastDate: string | null;
  snapshot: Snapshot;
  attemptsTotal: number;
  mistakesTotal: number;
  mistakesOpenTotal: number;
  attempts: { lecture: string; kind: string; score: number; total: number; createdAt: string }[];
  mistakes: {
    id: number; itemKey: string; lecture: string; prompt: string;
    correct: string; chosen: string; resolved: boolean; createdAt: string;
  }[];
}

export interface SaveStateArgs {
  xp: number;
  localDate: string;
  snapshot: Snapshot;
  attempt?: { clientId: string; lecture: string; kind: string; score: number; total: number };
  mistakes?: { clientId: string; itemKey: string; lecture: string; prompt: string; correct: string; chosen: string }[];
}

export const api = {
  getState: (_args: Record<string, never>): Promise<GameState> => call<GameState>("/api/state"),
  saveState: (args: SaveStateArgs): Promise<GameState> => post<GameState>("/api/save-state", args),
  resolveMistake: (args: { id: number; resolved: boolean }): Promise<GameState> =>
    post<GameState>("/api/resolve-mistake", args),
  resetProgress: (_args: Record<string, never>): Promise<GameState> => post<GameState>("/api/reset-progress", {}),
};

// Mirrors the helper App.tsx used with the actions client:
// ApiResponse<typeof api, "getState"> is that method's return type.
export type ApiResponse<T, K extends keyof T> = T[K] extends (...args: never[]) => Promise<infer R> ? R : never;
export type ApiRequest<T, K extends keyof T> = T[K] extends (args: infer A) => unknown ? A : never;
