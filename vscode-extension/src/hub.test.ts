/** Hub view: three local sections (Dev bots, Hand-offs, Audit), one shared
 * design system, no desktop surface left. */
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { HUB_SECTIONS, hubHtml } from "./hubView";
import { SHARED_CSS } from "./design";
import { chatHtml } from "./webview";

const icons: Record<string, string> = {};
for (const section of HUB_SECTIONS) icons[section.icon] = `<svg data-icon="${section.icon}"></svg>`;
const html = hubHtml(icons, "test-nonce", "https://file+.vscode-cdn.net");

describe("hub sections", () => {
  test("covers the three local sections, once each", () => {
    assert.equal(HUB_SECTIONS.length, 3);
    const ids = HUB_SECTIONS.map((section) => section.id);
    assert.equal(new Set(ids).size, 3);
    for (const id of ["devbots", "handoffs", "audit"]) {
      assert.ok(ids.includes(id), `hub is missing section ${id}`);
    }
    for (const id of ["approvals", "systems", "needs-you", "apps", "image", "bots", "memory", "usage", "vision", "video", "jobs", "computer", "mcp"]) {
      assert.ok(!ids.includes(id), `hub still has desktop section ${id}`);
    }
  });

  test("hand-offs and audit have their actions", () => {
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

  test("dev bots have a searchable browser that chats with no desktop", () => {
    assert.ok(html.includes("devBotSearch"), "dev bots have no search input");
    assert.ok(html.includes("Search development bots"), "dev bots search has no placeholder");
    assert.ok(html.includes("chatDevBot"), "dev bots have no chat action");
    assert.ok(html.includes("No desktop app needed"), "dev bots do not say no desktop is needed");
    assert.ok(html.includes("dev-bot-card"), "dev bot cards have no search class");
  });

  test("no desktop surface or server state remains", () => {
    assert.ok(!html.includes("Needs a newer desktop server"), "hub still has the needs-a-newer-server state");
    assert.ok(!html.includes("needs-server"), "hub still renders a needs-server status");
    assert.ok(!html.includes("SanRemes isn't running"), "hub still has the desktop-offline state");
    assert.ok(!html.includes("answerApproval"), "hub still has approval actions");
    assert.ok(!html.includes("generateImage"), "hub still has image generation");
    assert.ok(!html.includes("downloadVision"), "hub still has vision");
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
