import { z } from "zod";
import { ConfigError } from "./db.js";

// Minimal structural types for Vercel's Node (req, res) handlers, so the
// API needs no extra type dependency.
export interface ApiRequest {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
  body?: unknown;
  query?: Record<string, string | string[] | undefined>;
}

export interface ApiResponse {
  status(code: number): ApiResponse;
  json(body: unknown): void;
  setHeader(name: string, value: string): void;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function header(req: ApiRequest, name: string): string | undefined {
  const value = req.headers[name] ?? req.headers[name.toLowerCase()];
  return Array.isArray(value) ? value[0] : value;
}

/** Anonymous per-browser user id, sent by the client as `x-user-id`. */
export function userIdFrom(req: ApiRequest): string | null {
  const id = header(req, "x-user-id");
  return id && UUID_RE.test(id) ? id : null;
}

export function requireUserId(req: ApiRequest, res: ApiResponse): string | null {
  const id = userIdFrom(req);
  if (!id) {
    res.status(400).json({ error: "Missing or invalid x-user-id header." });
    return null;
  }
  return id;
}

export function requireMethod(req: ApiRequest, res: ApiResponse, method: string): boolean {
  if ((req.method ?? "GET").toUpperCase() !== method) {
    res.setHeader("allow", method);
    res.status(405).json({ error: `Method not allowed. Use ${method}.` });
    return false;
  }
  return true;
}

/** Parse + validate the JSON body with zod. Returns null after responding 400. */
export function parseBody<T>(req: ApiRequest, res: ApiResponse, schema: z.ZodType<T>): T | null {
  let body: unknown = req.body;
  if (typeof body === "string") {
    try {
      body = body.length ? JSON.parse(body) : {};
    } catch {
      res.status(400).json({ error: "Request body is not valid JSON." });
      return null;
    }
  }
  const parsed = schema.safeParse(body ?? {});
  if (!parsed.success) {
    res.status(400).json({
      error: "Invalid request.",
      details: parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
    });
    return null;
  }
  return parsed.data;
}

/** Run a handler body, mapping known failures to clean JSON errors. */
export async function handle(res: ApiResponse, fn: () => Promise<void>): Promise<void> {
  try {
    await fn();
  } catch (err) {
    if (err instanceof ConfigError) {
      res.status(503).json({ error: err.message });
      return;
    }
    console.error("API error:", err);
    res.status(500).json({ error: "Something went wrong on the server. Please try again." });
  }
}

export { header };
