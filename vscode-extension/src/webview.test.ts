/** Setup screen + mode toggle: the panel must offer both chat paths up front,
 * and the header must show both mode labels — the 0.3.3 setup screen only
 * offered the Bot API flow, and the toggle showed only the current mode, so
 * a fresh install never revealed Direct mode. */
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

describe("setup screen offers both paths", () => {
  test("Bot API path is present with its two steps", () => {
    assert.ok(html.includes("Bot API — desktop app"));
    assert.ok(html.includes("Set Bot API key"));
    assert.ok(html.includes("Set bot ID"));
  });

  test("Direct path is present with all eight providers", () => {
    assert.ok(html.includes("Direct — API key, no desktop app"));
    for (const label of ["Groq", "Google Gemini", "OpenAI", "Claude", "DeepSeek", "xAI Grok", "Mistral", "GitHub Copilot"]) {
      assert.ok(html.includes(label), `setup screen is missing provider ${label}`);
    }
  });

  test("provider buttons run the setup command with the provider as arg", () => {
    assert.ok(html.includes("sanremes.setupDirect"));
    for (const provider of ["groq", "gemini", "openai", "anthropic", "deepseek", "xai", "mistral", "copilot"]) {
      assert.ok(html.includes(`'${provider}'`), `setup screen never passes provider ${provider}`);
    }
    assert.ok(html.includes("msg.arg = arg"), "command messages do not carry the arg");
  });

  test("the setup screen is what showSetup renders", () => {
    assert.ok(html.includes("showSetupPanel()"), "showSetup does not render the two-path panel");
  });
});

describe("header mode toggle", () => {
  test("shows both labels, not just the current mode", () => {
    assert.ok(html.includes('data-mode="bot"'), "toggle has no Bot API segment");
    assert.ok(html.includes('data-mode="direct"'), "toggle has no Direct segment");
    assert.ok(html.includes('class="seg'), "toggle segments are missing");
  });

  test("switching mode moves the active segment instead of rewriting the label", () => {
    assert.ok(html.includes("querySelectorAll('.seg')"), "mode switch does not update the segments");
    assert.ok(html.includes("classList.toggle('on'"), "mode switch does not mark the active segment");
    assert.ok(!html.includes("chatModeBtn.textContent ="), "mode switch still rewrites the button text");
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

  test("the setup screen passes the provider ids the host understands", () => {
    for (const id of ["groq", "gemini", "openai", "anthropic", "deepseek", "xai", "mistral", "copilot"]) {
      assert.ok(html.includes(`'${id}'`), `setup screen never passes provider id ${id}`);
    }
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

  test("Switch Chat Mode command still exists", () => {
    const commands = manifest.contributes?.commands ?? [];
    assert.ok(commands.some((entry) => entry.command === "sanremes.switchChatMode"), "switchChatMode went missing");
    assert.ok(extensionSource.includes('registerCommand("sanremes.switchChatMode"'), "switchChatMode is not registered in extension.ts");
  });

  test("webview command messages pass their arg to the host", () => {
    assert.ok(
      extensionSource.includes("executeCommand(message.command, message.arg)"),
      "host drops the command arg instead of passing it through",
    );
  });
});

describe("permission shield and plan wording", () => {
  test("the shield says it governs only the panel's own buttons", () => {
    assert.ok(html.includes("Panel permission mode: what the panel's own Apply and Run buttons may do without asking"), "shield still reads as a safety lock");
    assert.ok(html.includes("The bot's own tools follow its approval mode in the desktop app"), "shield never says the bot's tools are separate");
    assert.ok(html.includes("the panel's own edits and commands run without asking"), "Full-control strip still reads as a safety lock");
  });

  test("Plan is presented as a request to the bot, not an enforced mode", () => {
    assert.ok(html.includes("Plan asks the bot to plan first"), "work-mode picker still presents Plan as enforced");
    assert.ok(html.includes("(asks it to plan; no edits until you approve)"), "Plan placeholder still presents Plan as enforced");
  });

  test("a running command's entry updates in place as output streams in", () => {
    assert.ok(html.includes("updateEntry"), "host has no updateEntry handler");
    assert.ok(html.includes("data-entry-id"), "entries carry no id to update");
    assert.ok(html.includes("updateMessage(m.id, m.text, m.actions)"), "updateEntry never rewrites the entry");
  });
});
