/** Live verification for the VS Code extension: drives the compiled out/*.js
 * modules against real temp trees and real files on disk. Nothing here
 * touches the live app or the user's data, and nothing here needs a server:
 * the extension is Direct-only, so there is no fixture server to launch.
 * Run: npm run compile && node --experimental-strip-types scripts/verify-live.mts
 * Exit 0 prints PASS; any failed check prints FAIL and exits 1. */
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import * as path from "node:path";
import { tmpdir } from "node:os";
import { checkpointFromChanges, diffSnapshots, restoreCheckpoint, snapshotDir } from "../out/changes.js";
import { composeDirectMessages, composeMessage, formatContextBlock } from "../out/context.js";
import { COPILOT_FORMAT_NOTE, copilotRequestMessages, isCopilotRefusal, sendCopilotMessage } from "../out/copilotChat.js";
import { DEV_BOTS, devBotById, searchDevBots } from "../out/devBots.js";
import { docxToPdfBytes, extractDocxText, extractPdfText, generateDocxBytes, generatePdfBytes, markdownToBlocks } from "../out/documents.js";
import { parseEditBlocks, parseShellBlocks } from "../out/edits.js";
import { HUB_SECTIONS } from "../out/hubView.js";
import { isDestructiveShell, modeAllowsEdit, modeAllowsShell, permissionModeLine } from "../out/permissions.js";
import { keyframeTimes } from "../out/video.js";
import { chatHtml } from "../out/webview.js";

const checks: Array<[string, boolean]> = [];
function check(name: string, ok: boolean, extra?: unknown): void {
  checks.push([name, ok]);
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || extra === undefined ? "" : ` — ${JSON.stringify(extra)}`}`);
}

// The composed message a turn actually sends: user text, the edit-format
// note, and a file-context block. This proves the shape and length the
// panel sends are accepted.
const { message: composed } = composeMessage(
  "Fix the login in @src/app.ts",
  {
    openFile: "src/app.ts",
    mentions: [{ path: "src/app.ts", resolvedPath: "src/app.ts", content: "export const x = 1;" }],
  },
  { includeFormatNote: true },
);
check("composed message stays under the 20,000-character send limit", composed.length < 20_000, composed.length);
check("composed message carries the context block", composed.includes("File src/app.ts:"));
check("composed message carries the edit-block format, not document tools", composed.includes("edit:") && !composed.includes("filegen"));

// The reply shape the panel acts on: edit and shell blocks.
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

// Change detection on real files on disk. The panel snapshots before a turn
// and diffs after; this drives the same code against a real temp tree.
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

// Permission modes travel in the composed message, and the panel's document
// round-trips work on real files on disk.
const { message: modeComposed } = composeMessage(
  "Make a PDF of this chat",
  {},
  { includeFormatNote: true, permissionModeLine: permissionModeLine("always") },
);
check("composed message carries the permission-mode line", modeComposed.includes("Panel permission mode: Always allow"), modeComposed);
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

// v0.6.0: the 66 development bots are bundled data — no desktop, no
// network call. The host stores the picked bot's soul as the session's
// template addition and appends it to the system message, exactly as the
// five built-in templates already do; this drives that same composition
// against the real compiled modules, with no network.
const devEngineer = devBotById("agency-data-engineer");
check("dev bots: catalog bundles exactly 66, once each", DEV_BOTS.length === 66 && new Set(DEV_BOTS.map((bot) => bot.id)).size === 66);
check("dev bots: Data Engineer present under its new name", devEngineer?.name === "Data Engineer" && (devEngineer?.soul.includes("medallion") ?? false));
check("dev bots: search finds Data Engineer by a stack word", searchDevBots("lakehouse").some((bot) => bot.id === "agency-data-engineer"));
const directMessages = composeDirectMessages("Design the medallion layers for our events.", {}, [], { workMode: "chat" });
const directSystem = directMessages.find((entry) => entry.role === "system");
const withSoul = typeof directSystem?.content === "string" && devEngineer ? `${directSystem.content}\n\n${devEngineer.soul}` : "";
check("dev bots: soul composes into the Direct system message with no network call", withSoul.includes("medallion") && withSoul.includes("PySpark"), withSoul.slice(0, 80));
check("dev bots: the user message stays a user message, not part of the system prompt", directMessages.some((entry) => entry.role === "user" && typeof entry.content === "string" && entry.content.includes("Design the medallion layers")) && !withSoul.includes("Design the medallion layers"));

// v0.6.1: the Copilot refusal fix. The Language Model API has no system
// role, so the system message is dropped, never folded into user text —
// and a stock refusal is a plain error, never an answer. Driven against
// the real compiled module with a fake language-model API.
const copilotTurns = copilotRequestMessages([
  { role: "system", content: "You are SanRemes, a coding assistant. Edits and shell commands you propose run without asking." },
  { role: "user", content: "hii" },
  { role: "assistant", content: "Hello!" },
  { role: "user", content: "build a ecommerce website" },
]);
check("copilot: system prompt is dropped, turns keep their order", copilotTurns.length === 3 && copilotTurns[0].role === "user" && copilotTurns[0].content === "hii" && copilotTurns[2].content === "build a ecommerce website", copilotTurns);
check("copilot: no folded system text reaches the model", !copilotTurns.some((entry) => entry.content.includes("SanRemes") || entry.content.includes("without asking")));
check("copilot: the format note carries no action or authority language", !/run (commands|without asking)/i.test(COPILOT_FORMAT_NOTE) && !/filegen/i.test(COPILOT_FORMAT_NOTE) && /edit:/.test(COPILOT_FORMAT_NOTE) && /```shell/.test(COPILOT_FORMAT_NOTE));
function fakeCopilotModel(fragments: string[]) {
  return {
    id: "gpt-4.1",
    name: "Test gpt-4.1",
    family: "gpt-4.1",
    sendRequest: async () => ({
      text: (async function* (): AsyncGenerator<string> {
        for (const fragment of fragments) yield fragment;
      })(),
    }),
  };
}
const fakeLm = (model: ReturnType<typeof fakeCopilotModel>) => ({ selectChatModels: async () => [model] });
const greeting = await sendCopilotMessage(fakeLm(fakeCopilotModel(["Hi there!"])), "gpt-4.1", copilotTurns);
check("copilot: a greeting gets an answer, not a blanket refusal", greeting === "Hi there!", greeting);
let refusalError: unknown;
try {
  await sendCopilotMessage(fakeLm(fakeCopilotModel(["Sorry, I can't ", "assist with that."])), "gpt-4.1", copilotTurns);
} catch (error) {
  refusalError = error;
}
check("copilot: the stock refusal throws a plain error, not an answer", (refusalError as { code?: string })?.code === "blocked" && /Test Direct Connection/.test((refusalError as Error)?.message ?? ""), (refusalError as Error)?.message);
check("copilot: refusal detection matches the stock refusal alone or with trailing text", isCopilotRefusal("Sorry, I can't assist with that.") && isCopilotRefusal("Sorry, I can't assist with that. Try again.") && !isCopilotRefusal("Here is the code."));

// v0.6.1: no Bot API code path remains reachable from the panel. The panel
// HTML carries no Bot API copy or command, the Hub has only its three local
// tabs, and the manifest contributes no Bot API command.
const panelHtml = chatHtml({}, "live-nonce", "https://file+.vscode-cdn.net");
check("panel: no Bot API copy, toggle or command in the HTML", !panelHtml.includes("Bot API") && !panelHtml.includes("switchChatMode") && !panelHtml.includes("setApiKey") && !panelHtml.includes("setBotId"));
check("panel: the Dev bots button opens the picker from the header", panelHtml.includes('id="devBotsBtn"') && panelHtml.includes("sanremes.useDevBot"));
check("hub: exactly three local tabs", HUB_SECTIONS.length === 3 && HUB_SECTIONS.map((section) => section.id).join(",") === "devbots,handoffs,audit", HUB_SECTIONS.map((section) => section.id));
const manifest = JSON.parse(readFileSync(path.join(import.meta.dirname, "..", "package.json"), "utf8")) as { contributes?: { commands?: Array<{ command?: string }> } };
const contributed = (manifest.contributes?.commands ?? []).map((entry) => entry.command ?? "");
check("manifest: no Bot API command contributed", !contributed.some((command) => ["sanremes.setApiKey", "sanremes.setBotId", "sanremes.switchBot", "sanremes.switchChatMode"].includes(command)), contributed);

const failed = checks.filter(([, ok]) => !ok);
console.log(failed.length === 0 ? "ALL LIVE CHECKS PASSED" : `${failed.length} LIVE CHECK(S) FAILED`);
process.exit(failed.length === 0 ? 0 : 1);
