// GET /api/receipts/session?botId=&threadId=, /api/receipts/task/<id>, and
// /api/receipts/range?from=YYYY-MM-DD&to=YYYY-MM-DD: one self-contained
// offline HTML document each. The file carries its own styling and no
// external references, so it reads with no network.
import { DATA_DIR, EVENTS_DIR } from "../config.ts";
import { readBotActivity } from "../activity.ts";
import { rangeReceipt, sessionReceipt, taskReceipt, toolCallsFromActivity } from "../session-receipt.ts";
import { TasksStore } from "../tasks-store.ts";
import { parseUsageRange, readUsage, summarizeUsage } from "../usage-ledger.ts";
import { PASS, type RouteHandler } from "./table.ts";

const ID = /^[\w-]{1,128}$/u;
const TASK = /^\/api\/receipts\/task\/([\w-]{1,128})$/u;

function sendHtml(res: Parameters<RouteHandler>[0]["res"], name: string, html: string): void {
  res.writeHead(200, {
    "content-type": "text/html; charset=utf-8",
    "content-disposition": `attachment; filename="${name}"`,
    "cache-control": "no-store",
  });
  res.end(html);
}

export function createSessionReceiptRoutes(): RouteHandler {
  return async ({ res, url, path, method, json }) => {
    if (method !== "GET") {
      if (path === "/api/receipts/session" || path === "/api/receipts/range" || TASK.test(path)) {
        return json(res, 405, { error: "Use GET." });
      }
      return PASS;
    }
    if (path === "/api/receipts/session") {
      const botId = url.searchParams.get("botId") ?? "";
      const threadId = url.searchParams.get("threadId") ?? "";
      if (!ID.test(botId) || !ID.test(threadId)) return json(res, 400, { error: "Send botId and threadId." });
      const rows = readBotActivity({ dataDir: DATA_DIR, eventsDir: EVENTS_DIR, botId, threadIds: [threadId], limit: 2000 });
      const calls = toolCallsFromActivity(rows);
      const last = calls[calls.length - 1];
      const outcome = last?.outcome === "failed" ? "Ended with a failure" : last?.outcome === "running" ? "Still running" : last ? "Finished" : undefined;
      sendHtml(res, `receipt-${threadId}.html`, sessionReceipt({
        title: `Session ${threadId}`,
        ...(outcome ? { outcome } : {}),
        ...(calls[0] ? { startedAt: calls[0].at } : {}),
        ...(last ? { endedAt: last.at } : {}),
        toolCalls: calls,
      }));
      return;
    }
    const taskMatch = TASK.exec(path);
    if (taskMatch) {
      const task = new TasksStore({ dataDir: DATA_DIR }).list().find((candidate) => candidate.id === taskMatch[1]);
      if (!task) return json(res, 404, { error: "No such task." });
      sendHtml(res, `receipt-task-${task.id}.html`, taskReceipt(task));
      return;
    }
    if (path === "/api/receipts/range") {
      const range = parseUsageRange(url.searchParams.get("from"), url.searchParams.get("to"));
      if (!range) return json(res, 400, { error: "from and to must be YYYY-MM-DD, from no later than to, at most a year apart" });
      const summary = summarizeUsage(readUsage(DATA_DIR, range), "day");
      sendHtml(res, `receipt-${range.from.toISOString().slice(0, 10)}-${range.to.toISOString().slice(0, 10)}.html`, rangeReceipt({
        from: range.from.toISOString().slice(0, 10),
        to: range.to.toISOString().slice(0, 10),
        groups: summary.groups,
        total: summary.total,
      }));
      return;
    }
    return PASS;
  };
}
