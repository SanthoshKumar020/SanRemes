// GET /api/fleet-control lists the fleet, the known models and the
// recorded changes. POST /api/fleet-control/command { text, chatId? }
// takes a Telegram command's text — the shape a Telegram update forwarder
// posts — validates it, records the change and confirms back over
// Telegram through the existing connector sender. POST
// /api/fleet-control/:id/apply applies a pending change once an applier
// is wired. The default wiring has no bot store: server/routes/table.ts
// cannot reach it, and server/index.ts may only shrink. A valid
// set-model command therefore records as pending and the reply says to
// change the model in the app's model picker; /models and /help answer
// fully. The review queue is not used here: its approved items are tool
// calls a bot retries on a later turn, and a model switch has no call to
// retry, so filing one would manufacture a dead approval.
import { createConnectorTelegramSender } from "../telegram-notify.ts";
import { createFleetControl, type FleetControlOptions } from "../fleet-control.ts";
import { FREE_MODEL_PREFERENCE } from "../drivers/openrouter-free.ts";
import { PASS, type RouteHandler } from "./table.ts";

export interface FleetControlRouteDeps {
  control?: ReturnType<typeof createFleetControl>;
  chatId?: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function defaultControl(): ReturnType<typeof createFleetControl> {
  const sender = createConnectorTelegramSender();
  const options: FleetControlOptions = {
    listBots: () => [],
    catalog: [...FREE_MODEL_PREFERENCE],
    setModel: () => false,
    notify: async (targetChatId, text) => {
      const result = await sender.send(targetChatId, text);
      if (result === null) throw new Error("the Telegram connector did not accept the message");
    },
  };
  return createFleetControl(options);
}

const APPLY = /^\/api\/fleet-control\/([\w-]{1,128})\/apply$/;

export function createFleetControlRoutes(deps: FleetControlRouteDeps = {}): RouteHandler {
  const envChatId = deps.chatId ?? process.env.SANREMES_TELEGRAM_CHAT_ID ?? "";
  const control = deps.control ?? defaultControl();
  return async ({ req, res, path, method, json, readBody }) => {
    if (path === "/api/fleet-control" && method === "GET") {
      return json(res, 200, control.status());
    }
    if (path === "/api/fleet-control/command" && method === "POST") {
      const body: unknown = await readBody(req, 4096);
      const record = isRecord(body) ? body : null;
      const text = typeof record?.text === "string" ? record.text : "";
      const chatId = typeof record?.chatId === "string" && record.chatId.trim() ? record.chatId : envChatId;
      if (!text.trim()) return json(res, 400, { error: "Send a command's text." });
      if (!chatId.trim()) return json(res, 400, { error: "Send a Telegram chat id, or set one for notifications." });
      const result = await control.handleText(text, chatId);
      return json(res, 200, { reply: result.reply, change: result.change });
    }
    const match = APPLY.exec(path);
    if (match && method === "POST") {
      const applied = control.applyPending(match[1]!);
      if (!applied) return json(res, 404, { error: "No pending fleet change has that id." });
      return json(res, 200, { change: applied });
    }
    return PASS;
  };
}
