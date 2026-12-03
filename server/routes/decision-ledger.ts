// GET /api/decision-ledger lists receipts; POST records one as pending; POST
// /api/decision-ledger/<id>/confirm makes it a ruling; GET /api/decision-ledger/lookup
// answers a question with its confirmed ruling, if the person confirmed one.
import { confirmReceipt, findRuling, listReceipts, recordReceipt } from "../decision-ledger.ts";
import { PASS, type RouteHandler } from "./table.ts";

const CONFIRM = /^\/api\/decision-ledger\/([\w-]{1,128})\/confirm$/;

export function createDecisionLedgerRoutes(): RouteHandler {
  return async ({ req, res, url, path, method, json, readBody }) => {
    if (path === "/api/decision-ledger/lookup" && method === "GET") {
      const question = url.searchParams.get("question") ?? "";
      const ruling = findRuling(question);
      return json(res, 200, { question, ruling });
    }
    if (path === "/api/decision-ledger" && method === "GET") {
      return json(res, 200, { now: Date.now(), receipts: listReceipts() });
    }
    if (path === "/api/decision-ledger" && method === "POST") {
      const body: unknown = await readBody(req, 64_000);
      const record = body && typeof body === "object" && !Array.isArray(body) ? body as Record<string, unknown> : null;
      const question = typeof record?.question === "string" ? record.question : "";
      const ruling = typeof record?.ruling === "string" ? record.ruling : "";
      const receipt = recordReceipt({ question, ruling, botId: typeof record?.botId === "string" ? record.botId : null, threadId: typeof record?.threadId === "string" ? record.threadId : null });
      if (!receipt) return json(res, 400, { error: "Send a question and the ruling to confirm." });
      return json(res, 201, { now: Date.now(), receipts: listReceipts() });
    }
    const match = CONFIRM.exec(path);
    if (!match) return PASS;
    if (method !== "POST") return json(res, 405, { error: "Use POST." });
    const confirmed = confirmReceipt(match[1]!);
    if (!confirmed) return json(res, 404, { error: "No pending receipt with that id." });
    return json(res, 200, { now: Date.now(), receipts: listReceipts() });
  };
}
