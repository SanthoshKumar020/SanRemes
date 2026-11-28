/** Live verification for the VS Code extension's Bot API client: drives the
 * compiled out/botApi.js against a real isolated fixture server (fake engine),
 * the way server/bot-api.e2e.test.ts does. Nothing here touches the live app
 * or the user's data. Run: node --experimental-strip-types scripts/verify-live.mts
 * Exit 0 prints PASS; any failed check prints FAIL and exits 1. */
import { launchVerificationServer, runControlOmb } from "../../scripts/control-sanremes.ts";
import { pollThread, probe, sendMessage, waitForReply } from "../out/botApi.js";

const checks: Array<[string, boolean]> = [];
function check(name: string, ok: boolean, extra?: unknown): void {
  checks.push([name, ok]);
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || extra === undefined ? "" : ` — ${JSON.stringify(extra)}`}`);
}

async function appApi(url: string, method: string, path: string, body?: unknown): Promise<{ status: number; value: any }> {
  const response = await fetch(url + path, {
    method,
    headers: { "content-type": "application/json", origin: url },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return { status: response.status, value: (await response.json().catch(() => null)) as any };
}

const fixture = await launchVerificationServer({ ...process.env, FAKE_CLAUDE_VERSION: "2.1.284" });
try {
  const { url } = fixture.info;
  const doctor = await runControlOmb(["doctor", "--url", url]);
  check("fixture doctor reports no problems", (doctor as { problems?: unknown[] }).problems?.length === 0, doctor);

  const bot = ((await runControlOmb(["new-bot", "--name", "Scout", "--url", url])) as any).bot as { id: string };
  check("fixture bot created", typeof bot?.id === "string", bot);
  const port = Number(new URL(url).port);
  const baseUrl = `http://127.0.0.1:${port + 1}`;

  const before = await appApi(url, "GET", `/api/bots/${bot.id}/bot-api`);
  check("Bot API off by default, address on the receiver port", before.value?.enabled === false && before.value?.url === `${baseUrl}/hooks/api/bots/${bot.id}/messages`, before.value);

  const on = await appApi(url, "POST", `/api/bots/${bot.id}/bot-api`, { enabled: true });
  const key = on.value?.key as string | undefined;
  check("minted key starts bak_", typeof key === "string" && key.startsWith("bak_"));
  if (!key) throw new Error("no key minted");

  const config = { baseUrl, botId: bot.id, key };
  const probed = await probe(config);
  check("probe: server up, key good", probed.reachable === true && probed.auth === "ok", probed);
  check("probe: wrong key rejected", (await probe({ ...config, key: `${key}x` })).auth === "invalid_key");

  const first = await sendMessage(config, "Hello! What can you do?");
  check("sendMessage returns the fake engine reply", first.kind === "reply" && first.reply === "hello from fake claude", first);
  if (first.kind !== "reply") throw new Error("first turn did not reply");
  const thread = first.thread;

  const read = await pollThread(config, thread);
  check("pollThread reads the same reply back", read.kind === "reply" && (read as { reply: string }).reply === "hello from fake claude", read);

  const second = await sendMessage(config, "And again?", { thread });
  check("second message continues the same thread", second.kind === "reply" && (second as { thread: string }).thread === thread && typeof (second as { reply: string }).reply === "string", second);

  const followed = await waitForReply(config, thread);
  check("waitForReply on a settled thread returns its reply", followed.kind === "reply", followed);

  const refused = await sendMessage({ ...config, key: `${key}x` }, "Hi").then(
    () => false,
    (error: any) => error?.code === "invalid_key",
  );
  check("sendMessage with a wrong key fails invalid_key", refused);
} finally {
  await fixture.close();
}

const failed = checks.filter(([, ok]) => !ok);
console.log(failed.length === 0 ? "ALL LIVE CHECKS PASSED" : `${failed.length} LIVE CHECK(S) FAILED`);
process.exit(failed.length === 0 ? 0 : 1);
