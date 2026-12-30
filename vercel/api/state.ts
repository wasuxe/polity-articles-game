import { getDb } from "./_lib/db.js";
import { handle, requireMethod, requireUserId, type ApiRequest, type ApiResponse } from "./_lib/http.js";
import { loadState } from "./_lib/state.js";

// GET /api/state — XP, streak, snapshot, attempt history, mistake notebook.
export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (!requireMethod(req, res, "GET")) return;
  const key = requireUserId(req, res);
  if (!key) return;
  await handle(res, async () => {
    res.status(200).json(await loadState(getDb(), key));
  });
}
