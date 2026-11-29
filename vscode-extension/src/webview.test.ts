/** Direct-only panel: no Bot API path anywhere, the model picker and the
 * inline key form are the setup paths, and the 66 development bots are one
 * click away in the panel header — the 0.6.0 Hub tab alone was not found. */
import { readFileSync } from "node:fs";
import * as path from "node:path";
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { chatHtml } from "./webview";

const html = chatHtml({}, "test-nonce", "https://file+.vscode-cdn.net");
const extensionSource = readFileSync(path.join(__dirname, "..", "src", "extension.ts"), "utf8");
const manifest = JSON.parse(
  readFileSync(path.join(__dirname, "..", "package.json"), "utf8"),
) as { contributes?: { commands?: Array<{ command?: string }> } };

describe("no Bot API path remains in the panel", () => {
  test("no Bot API copy, toggle, label or command", () => {
    assert.ok(!html.includes("Bot API"), "panel still mentions the Bot API");
    assert.ok(!html.includes("botModeLabel"), "panel still has the Bot API mode label");
    assert.ok(!html.includes("switchChatMode"), "panel still switches chat mode");
    assert.ok(!html.includes("setApiKey"), "panel still sets a Bot API key");
    assert.ok(!html.includes("setBotId"), "panel still sets a bot ID");
    assert.ok(!html.includes("showSetupPanel"), "panel still renders the two-path setup screen");
    assert.ok(!html.includes("showOffline"), "panel still renders the desktop-offline screen");
    assert.ok(!html.includes("setChatMode"), "panel still handles a chat-mode message");
    assert.ok(!extensionSource.includes("Bot API"), "extension.ts still mentions the Bot API");
  });
});

describe("development bots are one click away in the panel header", () => {
  test("header has a Dev bots button that opens the picker", () => {
    assert.ok(html.includes('id="devBotsBtn"'), "panel has no Dev bots button");
    assert.ok(html.includes("Development bots"), "Dev bots button has no such title");
    assert.ok(html.includes("sanremes.useDevBot"), "Dev bots button does not open the picker");
  });

  test("the host marks the armed bot on the button", () => {
    assert.ok(html.includes("setDevBot"), "panel has no setDevBot handler");
    assert.ok(html.includes("Development bot: "), "panel never shows the armed bot's name");
    assert.ok(html.includes("classList.add('active')"), "panel never marks the button active");
    assert.ok(extensionSource.includes('type: "setDevBot"'), "host never posts setDevBot");
  });

  test("sanremes.useDevBot is contributed and registered", () => {
    const commands = manifest.contributes?.commands ?? [];
    assert.ok(commands.some((entry) => entry.command === "sanremes.useDevBot"), "useDevBot is not in contributes.commands");
    assert.ok(extensionSource.includes('registerCommand("sanremes.useDevBot"'), "useDevBot is not registered in extension.ts");
  });
});

describe("composer bar (chat-first Direct panel)", () => {
  test("carries a mode picker with Chat, Plan and Build", () => {
    assert.ok(html.includes('id="workModeSelect"'), "composer has no mode picker");
    for (const mode of ["chat", "plan", "build"]) assert.ok(html.includes(`value="${mode}"`), `mode picker is missing ${mode}`);
    assert.ok(html.includes("setWorkMode"), "mode picker never posts setWorkMode to the host");
  });

  test("carries one model picker for every provider", () => {
    assert.ok(html.includes('id="modelSelect"'), "composer has no model picker");
    assert.ok(html.includes("pickModel"), "model picker never posts pickModel to the host");
    assert.ok(html.includes("setModelPicker"), "host has no setModelPicker handler");
    assert.ok(html.includes("createElement('optgroup')"), "model picker does not group by provider");
    assert.ok(html.includes("group.status"), "model picker does not show the provider status");
  });
});

describe("inline provider setup", () => {
  test("a provider without a key shows its key field in the panel", () => {
    assert.ok(html.includes("showKeyForm"), "host has no showKeyForm handler");
    assert.ok(html.includes('id="keyForm"'), "panel has no inline key form");
    assert.ok(html.includes("saveKey"), "key form never posts saveKey to the host");
    assert.ok(html.includes("Get one at"), "key form does not say where to get the key");
    assert.ok(html.includes("cancelKey"), "key form has no cancel path");
  });

  test("Copilot shows sign-in state, not a key field", () => {
    assert.ok(html.includes("showCopilotSetup"), "host has no showCopilotSetup handler");
    assert.ok(html.includes("Sign in with GitHub Copilot"), "Copilot setup has no sign-in button");
    assert.ok(html.includes('id="copilotSetup"'), "panel has no Copilot setup area");
  });

  test("the empty state names the Direct provider and the model picker", () => {
    assert.ok(html.includes("Chat directly with"), "empty state does not name the Direct provider");
    assert.ok(html.includes("Pick a model below"), "empty state does not point at the model picker");
    assert.ok(html.includes("which providers have a key"), "empty state does not explain the key status");
  });
});

describe("setup command wiring", () => {
  test("sanremes.setupDirect is contributed and registered", () => {
    const commands = manifest.contributes?.commands ?? [];
    assert.ok(commands.some((entry) => entry.command === "sanremes.setupDirect"), "setupDirect is not in contributes.commands");
    assert.ok(extensionSource.includes('registerCommand("sanremes.setupDirect"'), "setupDirect is not registered in extension.ts");
    assert.ok(extensionSource.includes("startDirectSetup"), "setupDirect has no startDirectSetup handler");
  });

  test("webview command messages pass their arg to the host", () => {
    assert.ok(
      extensionSource.includes("executeCommand(message.command, message.arg)"),
      "host drops the command arg instead of passing it through",
    );
  });
});
