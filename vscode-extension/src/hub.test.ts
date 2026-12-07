/** Hub view: sixteen sections, one shared design system, and the graceful
 * "needs a newer desktop server" state on every desktop surface. */
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { HUB_NEEDS_SERVER_TEXT, HUB_SECTIONS, hubHtml } from "./hubView";
import { SHARED_CSS } from "./design";
import { chatHtml } from "./webview";

const icons: Record<string, string> = {};
for (const section of HUB_SECTIONS) icons[section.icon] = `<svg data-icon="${section.icon}"></svg>`;
const html = hubHtml(icons, "test-nonce", "https://file+.vscode-cdn.net");

describe("hub sections", () => {
  test("covers all sixteen sections, once each", () => {
    assert.equal(HUB_SECTIONS.length, 16);
    const ids = HUB_SECTIONS.map((section) => section.id);
    assert.equal(new Set(ids).size, 16);
    for (const id of ["approvals", "systems", "needs-you", "apps", "image", "bots", "devbots", "memory", "usage", "vision", "video", "jobs", "computer", "mcp", "handoffs", "audit"]) {
      assert.ok(ids.includes(id), `hub is missing section ${id}`);
    }
  });

  test("mcp, hand-offs and audit have their actions", () => {
    assert.ok(html.includes("setMcpServer"), "mcp has no enable/disable action");
    assert.ok(html.includes("copyHandoff"), "hand-offs have no copy action");
    assert.ok(html.includes("deleteHandoff"), "hand-offs have no delete action");
    assert.ok(html.includes("clearAudit"), "audit has no clear action");
    assert.ok(html.includes("hubSelect"), "hub has no section-jump message");
  });

  test("every section renders a tab with its label and icon", () => {
    for (const section of HUB_SECTIONS) {
      assert.ok(html.includes(`data-section="${section.id}"`), `hub has no tab for ${section.id}`);
      assert.ok(html.includes(section.label), `hub tab is missing label ${section.label}`);
      assert.ok(html.includes(`data-icon="${section.icon}"`), `hub tab is missing icon ${section.icon}`);
    }
  });

  test("the hub posts section loads to the host and renders host state", () => {
    assert.ok(html.includes("hubState"), "hub never handles hubState from the host");
    assert.ok(html.includes("post({ action: 'select'"), "tab clicks never ask the host to load a section");
    assert.ok(html.includes("action: 'ready'"), "hub never tells the host it is ready");
  });

  test("approvals can be allowed, denied, or answered with a message", () => {
    assert.ok(html.includes("answerApproval"), "hub has no approval answer action");
    assert.ok(html.includes("behavior: 'allow'"), "hub cannot allow an approval");
    assert.ok(html.includes("behavior: 'deny'"), "hub cannot deny an approval");
    assert.ok(html.includes("behavior: 'answer'"), "hub cannot answer an approval from its options");
    assert.ok(html.includes("Always allow this tool"), "hub has no always-allow choice");
  });

  test("image and video offer save to workspace, apps authorise externally", () => {
    assert.ok(html.includes("Save to workspace"), "generated media has no save-to-workspace action");
    assert.ok(html.includes("saveImage"), "image save action is missing");
    assert.ok(html.includes("saveVideo"), "video save action is missing");
    assert.ok(html.includes("authorizeApp"), "apps have no authorise action");
    assert.ok(html.includes("Generate image"), "image section has no generate action");
    assert.ok(html.includes("Generate video"), "video section has no generate action");
  });

  test("vision is file-pick only and says so; the model download is explicit", () => {
    assert.ok(html.includes("Pick an image file"), "vision has no file picker");
    assert.ok(html.includes("no screenshot API"), "vision does not say there is no screenshot API");
    assert.ok(html.includes("363 MB"), "vision download does not name its 363 MB size");
    assert.ok(html.includes("downloadVision"), "vision has no model-download action");
  });

  test("jobs are read-first with pause, resume and stop", () => {
    assert.ok(html.includes("pauseRun"), "jobs have no pause action");
    assert.ok(html.includes("resumeRun"), "jobs have no resume action");
    assert.ok(html.includes("stopRun"), "jobs have no stop action");
    assert.ok(html.includes("auto-apply itself stays in the desktop app"), "jobs do not say auto-apply stays in the desktop app");
  });

  test("computer use is view-only and usage never invents channel numbers", () => {
    assert.ok(html.includes("view-only"), "computer section does not say it is view-only");
    assert.ok(html.includes("“unknown”"), "usage does not explain the unknown channel");
    assert.ok(html.includes("Group by channel") || html.includes("groupBy"), "usage has no channel grouping");
  });

  test("dev bots have a searchable browser that chats with no desktop", () => {
    assert.ok(html.includes("devBotSearch"), "dev bots have no search input");
    assert.ok(html.includes("Search development bots"), "dev bots search has no placeholder");
    assert.ok(html.includes("chatDevBot"), "dev bots have no chat action");
    assert.ok(html.includes("No desktop app needed"), "dev bots do not say no desktop is needed");
    assert.ok(html.includes("dev-bot-card"), "dev bot cards have no search class");
  });

  test("every section can show the needs-a-newer-server state", () => {
    assert.ok(html.includes("Needs a newer desktop server"), "hub has no needs-a-newer-server state");
    assert.ok(html.includes(HUB_NEEDS_SERVER_TEXT.slice(0, 40)), "hub needs-server copy is missing");
    assert.ok(html.includes("needs-server"), "hub never renders the needs-server status");
  });

  test("icons are inline SVG, never emoji", () => {
    assert.ok(!/[\u{1F300}-\u{1FAFF}]/u.test(html), "hub html contains emoji");
  });
});

describe("shared design system", () => {
  test("the hub and the chat panel share one stylesheet module", () => {
    assert.ok(SHARED_CSS.includes(".hub-card"), "shared CSS has no card class");
    assert.ok(SHARED_CSS.includes(".hub-empty"), "shared CSS has no empty-state class");
    assert.ok(SHARED_CSS.includes(".hub-error"), "shared CSS has no error class");
    assert.ok(SHARED_CSS.includes(".hub-tab"), "shared CSS has no tab class");
    assert.ok(html.includes(".hub-card"), "hub html does not carry the shared CSS");
    const chat = chatHtml({}, "test-nonce", "https://file+.vscode-cdn.net");
    assert.ok(chat.includes(".hub-card"), "chat html does not carry the shared CSS");
  });

  test("shared styles use VS Code theme variables, not fixed colours", () => {
    assert.ok(SHARED_CSS.includes("var(--vscode-"), "shared CSS does not use VS Code theme variables");
    assert.ok(!/#[0-9a-fA-F]{3,6}/.test(SHARED_CSS), "shared CSS uses a fixed hex colour");
  });
});
