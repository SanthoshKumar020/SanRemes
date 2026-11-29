/** The Bot API's public address and the command the app shows for it. The receiver that takes webhooks
 * (`<base>/hooks/…`) takes these calls too, so a Cloud and a self-hosted edge need no second route. */
export const BOT_API_KEY_PLACEHOLDER = "YOUR_KEY";
/** What a caller or a person is told on the Starter plan. */
export const BOT_API_UPGRADE = "Bot API comes with a higher plan. Upgrade this Cloud to use it.";

export function botApiEndpoint(hooksBaseUrl: string, botId: string): string {
  return `${hooksBaseUrl.replace(/\/+$/, "")}/hooks/api/bots/${encodeURIComponent(botId)}/messages`;
}

/** Runs as pasted in a POSIX shell: the key sits in double quotes, the JSON body in single quotes. */
export function botApiCurl(endpoint: string, key: string = BOT_API_KEY_PLACEHOLDER): string {
  return [
    `curl -X POST "${endpoint}" \\`,
    `  -H "Authorization: Bearer ${key}" \\`,
    `  -H "Content-Type: application/json" \\`,
    `  -d '{"message": "Hello! What can you do?"}'`,
  ].join("\n");
}

/** A Bot API answer: `reply` once the bot answered; otherwise what the caller should do next. */
export type BotApiReply =
  | { reply: string; thread: string }
  | { thread: string; status: "working" | "needs_approval" };

/** Progress events on a streamed call (`{stream: true}` POST, or a GET with
 * `?thread=&stream=1`): `started` then `working` every two seconds until the
 * turn settles as `reply`, `needs_approval` or `still_working`. The engine
 * answers whole — there is no token event; `reply` carries the whole answer
 * when it settles. Mirrors server/bot-api-host.ts. */
export type BotApiStreamEvent =
  | { type: "started"; thread: string }
  | { type: "working"; thread: string; elapsedMs: number }
  | { type: "needs_approval"; thread: string }
  | { type: "reply"; thread: string; reply: string }
  | { type: "still_working"; thread: string }
  | { type: "error"; thread?: string; error: string };
