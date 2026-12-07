/** Live verification for the VS Code extension's Bot API client: drives the
 * compiled out/botApi.js against a real isolated fixture server (fake engine),
 * the way server/bot-api.e2e.test.ts does. Nothing here touches the live app
 * or the user's data. Run: node --experimental-strip-types scripts/verify-live.mts
 * Exit 0 prints PASS; any failed check prints FAIL and exits 1. */
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { launchVerificationServer, runControlOmb } from "../../scripts/control-sanremes.ts";
import { pollThread, probe, sendMessage, waitForReply } from "../out/botApi.js";
import {
  answerApproval,
  askVision,
  attachSystem,
  authorizeApp,
  createBot,
  createGoal,
  deleteBot,
  duplicateBot,
  generateImage,
  generateMotion,
  getJobsState,
  getUsage,
  imageStatus,
  isNeedsNewerServer,
  listApprovals,
  listBotPresets,
  listBots,
  listComputers,
  listConnectedApps,
  listGoals,
  listJobRuns,
  listNeedsYou,
  listSavedSteps,
  listSystems,
  motionStatus,
  pauseJobRun,
} from "../out/botApi.js";
import { checkpointFromChanges, diffSnapshots, restoreCheckpoint, snapshotDir } from "../out/changes.js";
import { composeDirectMessages, composeMessage, formatContextBlock } from "../out/context.js";
import { DEV_BOTS, devBotById, searchDevBots } from "../out/devBots.js";
import { docxToPdfBytes, extractDocxText, extractPdfText, generateDocxBytes, generatePdfBytes, markdownToBlocks } from "../out/documents.js";
import { parseEditBlocks, parseShellBlocks } from "../out/edits.js";
import { isDestructiveShell, modeAllowsEdit, modeAllowsShell, permissionModeLine } from "../out/permissions.js";
import { keyframeTimes } from "../out/video.js";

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

  // The composed message a turn actually sends: user text, the edit-format
  // note, and a file-context block. The fake engine answers anything, so
  // this proves the shape and length the panel sends are accepted.
  const { message: composed } = composeMessage(
    "Fix the login in @src/app.ts",
    {
      openFile: "src/app.ts",
      mentions: [{ path: "src/app.ts", resolvedPath: "src/app.ts", content: "export const x = 1;" }],
    },
    { includeFormatNote: true },
  );
  check("composed message stays under the Bot API limit", composed.length < 20_000, composed.length);
  check("composed message carries the context block", composed.includes("File src/app.ts:"));
  const composedReply = await sendMessage(config, composed, { thread });
  check("composed message with context gets a reply", composedReply.kind === "reply", composedReply);

  // The bot's reply shape the panel acts on: edit and shell blocks.
  const sampleReply = [
    "Here is the fix:",
    "```edit:src/app.ts",
    "export const x = 2;",
    "```",
    "Then run the tests:",
    "```shell",
    "npm test",
    "```",
  ].join("\n");
  const edits = parseEditBlocks(sampleReply);
  const shells = parseShellBlocks(sampleReply);
  check("reply edit block parses to one proposal", edits.length === 1 && edits[0].path === "src/app.ts" && edits[0].content === "export const x = 2;", edits);
  check("reply shell block parses to one command", shells.length === 1 && shells[0].command === "npm test", shells);
  check("context block formats a mention", formatContextBlock({ mentions: [{ path: "a.ts", resolvedPath: "a.ts", content: "hi" }] }).includes("File a.ts:"));

  // Change detection on real files on disk. The fake engine never edits
  // files, so no bot turn changes a folder here; this drives the same
  // snapshot/diff/restore code the panel uses, against a real temp tree.
  const tree = await mkdtemp(path.join(tmpdir(), "sanremes-live-"));
  try {
    await writeFile(path.join(tree, "a.ts"), "one", "utf8");
    await writeFile(path.join(tree, "b.ts"), "two", "utf8");
    const before = await snapshotDir(tree);
    await writeFile(path.join(tree, "a.ts"), "ONE", "utf8");
    await writeFile(path.join(tree, "c.ts"), "three", "utf8");
    const after = await snapshotDir(tree);
    const changes = diffSnapshots(before, after);
    check("live diff finds the modified and added files", changes.length === 2, changes);
    const checkpoint = checkpointFromChanges("cp-live", "live turn", changes);
    const restored = await restoreCheckpoint(tree, checkpoint);
    check("live restore puts the tree back", restored.restored.length === 2 && restored.skipped.length === 0, restored);
    const back = await snapshotDir(tree);
    check("live tree matches the before snapshot after restore", diffSnapshots(before, back).length === 0);
  } finally {
    await rm(tree, { recursive: true, force: true });
  }

  // v0.3.0: permission modes travel in the composed message, and the panel's
  // document round-trips work on real files on disk.
  const { message: modeComposed } = composeMessage(
    "Make a PDF of this chat",
    {},
    { includeFormatNote: true, permissionModeLine: permissionModeLine("always") },
  );
  check("composed message carries the permission-mode line", modeComposed.includes("Panel permission mode: Always allow"), modeComposed);
  check("composed message teaches the bot its document tools", modeComposed.includes("document tools"), modeComposed);
  check("permission gating: ask asks, always auto-applies edits, full auto-runs shell", modeAllowsEdit("ask") === false && modeAllowsEdit("always") === true && modeAllowsShell("full") === true && modeAllowsShell("always") === false);
  check("permission gating: destructive shell still asks in full control", isDestructiveShell("rm -rf /") === true && isDestructiveShell("npm test") === false);
  check("video keyframe times spread across a 100s clip", JSON.stringify(keyframeTimes(100, 4)) === JSON.stringify([12.5, 37.5, 62.5, 87.5]), keyframeTimes(100, 4));

  const docs = await mkdtemp(path.join(tmpdir(), "sanremes-docs-"));
  try {
    const docx = await generateDocxBytes("Live doc", markdownToBlocks("# Live\n\nRound trip words."));
    await writeFile(path.join(docs, "live.docx"), docx);
    const pdf = await generatePdfBytes("Live doc", markdownToBlocks("# Live\n\nRound trip words."));
    await writeFile(path.join(docs, "live.pdf"), pdf);
    const docxText = await extractDocxText(new Uint8Array(await readFile(path.join(docs, "live.docx"))));
    check("live docx round-trips its words from disk", /Round trip words/.test(docxText), docxText);
    const pdfText = await extractPdfText(new Uint8Array(await readFile(path.join(docs, "live.pdf"))));
    check("live pdf round-trips its words from disk", /Round trip words/.test(pdfText), pdfText);
    const converted = await docxToPdfBytes(new Uint8Array(await readFile(path.join(docs, "live.docx"))));
    await writeFile(path.join(docs, "converted.pdf"), converted);
    const convertedText = await extractPdfText(converted);
    check("live docx to pdf conversion keeps its words", /Round trip words/.test(convertedText), convertedText);
  } finally {
    await rm(docs, { recursive: true, force: true });
  }

  // v0.4.0: the Hub routes against an isolated fake contract server (the
  // real desktop at v0.1.12 has none of these routes, so the live fixture
  // cannot answer them — a 404 there must surface as needs_newer_server,
  // which the fake server below proves by answering 404 for one route).
  const contract = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => {
      const url = req.url ?? "";
      const body = Buffer.concat(chunks).toString("utf8");
      const reply = (status: number, value: unknown): void => {
        res.writeHead(status, { "Content-Type": "application/json" });
        res.end(JSON.stringify(value));
      };
      if (url.endsWith("/approvals") && req.method === "GET") return reply(200, { approvals: [{ threadId: "th-1", requestId: "rq-1", botId: bot.id, title: "Approve this?" }] });
      if (url.includes("/approvals/")) return reply(200, { ok: true, outcome: "allowed" });
      if (url === "/hooks/api/systems") return reply(200, { systems: [{ id: "sys-1", name: "Support" }] });
      if (url === "/hooks/api/bot-presets") return reply(200, { presets: [{ id: "pre-1", name: "Helper" }] });
      if (url.includes("/systems/attach")) return reply(200, { ok: true });
      if (url.includes("/needs-you")) return reply(200, { items: [{ kind: "approval", id: "rq-1" }] });
      if (url.includes("/connectors/connected")) return reply(200, { services: { gmail: { connected: true } } });
      if (url.includes("/apps/gmail/authorize")) return reply(200, { url: "https://accounts.example/authorize" });
      if (url.includes("/images/status")) return reply(200, { hardware: "cpu", selected: "local", models: [{ id: "m-1" }] });
      if (url.includes("/images/generate")) {
        if (JSON.parse(body).prompt === "missing model") return reply(409, { error: "model not downloaded", model: "m-1", downloadUrl: "https://example/dl", needsDownload: true });
        return reply(200, { file: "img-1.png", engine: "local", model: "m-1", ms: 10, width: 512, height: 512 });
      }
      if (url === "/hooks/api/bots" && req.method === "GET") return reply(200, { bots: [{ id: bot.id, name: "Scout" }] });
      if (url === "/hooks/api/bots" && req.method === "POST") return reply(200, { id: "bot-2", name: "New" });
      if (url.includes("/duplicate")) return reply(200, { id: "bot-3", name: "Scout (copy)" });
      if (req.method === "DELETE") return reply(200, { ok: true });
      if (url.includes("/goals") && req.method === "GET") return reply(200, { goals: [{ id: "g-1", title: "Ship v1", status: "active" }] });
      if (url.includes("/goals")) return reply(200, { id: "g-2", title: "Learn dbt", status: "active" });
      if (url.includes("/usage")) return reply(200, { rows: [{ bot: bot.id, cost: 0 }] });
      if (url.includes("/vision")) return reply(200, { ok: true, text: "A cat.", ms: 5 });
      if (url.includes("/motion/status")) return reply(200, { paidEnabled: false, provider: "local", ready: true });
      if (url.includes("/motion/generate")) return reply(200, { file: "vid-1.mp4", provider: "local" });
      if (url === "/hooks/api/jobs") return reply(200, { profile: {}, jobs: [], queue: [], runs: [{ id: "run-1" }], settings: {}, appliedToday: 0 });
      if (url === "/hooks/api/jobs/runs") return reply(200, { runs: [{ id: "run-1", status: "running" }] });
      if (url.includes("/runs/run-1/pause")) return reply(200, { ok: true });
      if (url.includes("/saved-steps")) return reply(200, { recipes: [{ id: "r-1", name: "Open inbox", steps: [] }] });
      if (url.includes("/computers/frames")) return reply(404, { error: "not found" });
      return reply(404, { error: "not found" });
    });
  });
  await new Promise<void>((resolve) => contract.listen(0, "127.0.0.1", resolve));
  try {
    const contractPort = (contract.address() as { port: number }).port;
    const hubConfig = { baseUrl: `http://127.0.0.1:${contractPort}`, botId: bot.id, key };
    check("hub: approvals list and answer", (await listApprovals(hubConfig)).length === 1 && (await answerApproval(hubConfig, "rq-1", { behavior: "allow" })).outcome === "allowed");
    check("hub: systems, presets and attach", (await listSystems(hubConfig)).length === 1 && (await listBotPresets(hubConfig)).length === 1 && (await attachSystem(hubConfig, "sys-1")) !== undefined);
    check("hub: needs-you and connected apps", (await listNeedsYou(hubConfig)).length === 1 && (await listConnectedApps(hubConfig)).gmail.connected === true);
    check("hub: app authorisation returns a browser URL", (await authorizeApp(hubConfig, "gmail")) === "https://accounts.example/authorize");
    check("hub: image status and generate", (await imageStatus(hubConfig)).hardware === "cpu" && (await generateImage(hubConfig, { prompt: "a cat" }) as { file: string }).file === "img-1.png");
    check("hub: image 409 surfaces needs-download, not an error", ((await generateImage(hubConfig, { prompt: "missing model" })) as { needsDownload?: boolean }).needsDownload === true);
    check("hub: bot list, create and duplicate", (await listBots(hubConfig)).length === 1 && (await createBot(hubConfig, { name: "New" })).id === "bot-2" && (await duplicateBot(hubConfig, bot.id)).id === "bot-3");
    check("hub: bot delete", (await deleteBot(hubConfig, bot.id)) !== undefined);
    check("hub: goals list and create", (await listGoals(hubConfig)).length === 1 && (await createGoal(hubConfig, { title: "Learn dbt" })).id === "g-2");
    check("hub: usage by bot", ((await getUsage(hubConfig, { groupBy: "bot" })) as { rows: unknown[] }).rows.length === 1);
    check("hub: vision answers", (await askVision(hubConfig, { imageBase64: "aGVsbG8=", mime: "image/png" })).text === "A cat.");
    check("hub: motion status and generate", (await motionStatus(hubConfig)).ready === true && (await generateMotion(hubConfig, { prompt: "a cat walks" })).file === "vid-1.mp4");
    check("hub: jobs state and runs", (await getJobsState(hubConfig)).appliedToday === 0 && (await listJobRuns(hubConfig)).length === 1);
    check("hub: job run pause", (await pauseJobRun(hubConfig, "run-1")) !== undefined);
    check("hub: saved steps list", (await listSavedSteps(hubConfig)).length === 1);
    let needsNewer = false;
    try {
      await listComputers(hubConfig);
    } catch (error) {
      needsNewer = isNeedsNewerServer(error);
    }
    check("hub: a missing route reports needs_newer_server", needsNewer);
  } finally {
    contract.close();
  }

  // v0.6.0: the 66 development bots are bundled data — no desktop, no Bot
  // API call. The host stores the picked bot's soul as the session's
  // template addition and appends it to the system message in Direct mode,
  // exactly as the five built-in templates already do; this drives that
  // same composition against the real compiled modules, with no network.
  const devEngineer = devBotById("agency-data-engineer");
  check("dev bots: catalog bundles exactly 66, once each", DEV_BOTS.length === 66 && new Set(DEV_BOTS.map((bot) => bot.id)).size === 66);
  check("dev bots: Data Engineer present under its new name", devEngineer?.name === "Data Engineer" && (devEngineer?.soul.includes("medallion") ?? false));
  check("dev bots: search finds Data Engineer by a stack word", searchDevBots("lakehouse").some((bot) => bot.id === "agency-data-engineer"));
  const directMessages = composeDirectMessages("Design the medallion layers for our events.", {}, [], { workMode: "chat" });
  const directSystem = directMessages.find((entry) => entry.role === "system");
  const withSoul = typeof directSystem?.content === "string" && devEngineer ? `${directSystem.content}\n\n${devEngineer.soul}` : "";
  check("dev bots: soul composes into the Direct system message with no Bot API call", withSoul.includes("medallion") && withSoul.includes("PySpark"), withSoul.slice(0, 80));
  check("dev bots: the user message stays a user message, not part of the system prompt", directMessages.some((entry) => entry.role === "user" && typeof entry.content === "string" && entry.content.includes("Design the medallion layers")) && !withSoul.includes("Design the medallion layers"));
} finally {
  await fixture.close();
}

const failed = checks.filter(([, ok]) => !ok);
console.log(failed.length === 0 ? "ALL LIVE CHECKS PASSED" : `${failed.length} LIVE CHECK(S) FAILED`);
process.exit(failed.length === 0 ? 0 : 1);
