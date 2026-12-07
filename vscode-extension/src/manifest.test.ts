/** Manifest: the contributed chat view must be a webview, and its id must
 * match the provider registered in extension.ts. */
import { readFileSync } from "node:fs";
import * as path from "node:path";
import { describe, test } from "node:test";
import assert from "node:assert/strict";

type ViewEntry = { id?: string; name?: string; type?: string };
type Manifest = {
  activationEvents?: string[];
  contributes?: { views?: Record<string, ViewEntry[]> };
  engines?: { vscode?: string };
};

const manifest = JSON.parse(
  readFileSync(path.join(__dirname, "..", "package.json"), "utf8")
) as Manifest;

function chatView(): ViewEntry {
  const views = manifest.contributes?.views ?? {};
  for (const entries of Object.values(views)) {
    for (const entry of entries) {
      if (entry.id === "sanremes.chat") return entry;
    }
  }
  throw new Error('no contributed view with id "sanremes.chat"');
}

describe("contributed chat view", () => {
  test('declares type "webview"', () => {
    // Without type "webview" VS Code treats the view as a tree view, never
    // calls resolveWebviewView, and shows "no data provider registered" with
    // no error anywhere — activation succeeds and commands register, so the
    // failure is silent. That was the 0.3.1 panel bug.
    assert.equal(chatView().type, "webview");
  });

  test("id matches the provider registered in extension.ts", () => {
    const source = readFileSync(path.join(__dirname, "..", "src", "extension.ts"), "utf8");
    const match = source.match(/registerWebviewViewProvider\("([^"]+)"/);
    assert.ok(match, "registerWebviewViewProvider call not found in extension.ts");
    assert.equal(match[1], "sanremes.chat");
  });

  test("hub view is also a webview, registered, and activated", () => {
    const views = manifest.contributes?.views ?? {};
    let hub: ViewEntry | undefined;
    for (const entries of Object.values(views)) {
      for (const entry of entries) {
        if (entry.id === "sanremes.hub") hub = entry;
      }
    }
    assert.ok(hub, 'no contributed view with id "sanremes.hub"');
    assert.equal(hub.type, "webview");
    const source = readFileSync(path.join(__dirname, "..", "src", "extension.ts"), "utf8");
    assert.ok(source.includes('registerWebviewViewProvider("sanremes.hub"'), "sanremes.hub is not registered in extension.ts");
    assert.ok((manifest.activationEvents ?? []).includes("onView:sanremes.hub"));
  });

  test('activationEvents contains "onView:sanremes.chat"', () => {
    assert.ok((manifest.activationEvents ?? []).includes("onView:sanremes.chat"));
  });

  test("engines requires VS Code 1.90 or newer (Language Model API)", () => {
    // Copilot mode uses vscode.lm.selectChatModels, which stabilized in
    // VS Code 1.90. Below that the API does not exist and Copilot mode must
    // degrade gracefully instead of crashing.
    const required = manifest.engines?.vscode ?? "";
    const match = required.match(/(\d+)\.(\d+)/);
    assert.ok(match, `engines.vscode is not a version: ${required}`);
    const major = Number(match[1]);
    const minor = Number(match[2]);
    assert.ok(major > 1 || (major === 1 && minor >= 90), `engines.vscode ${required} is below 1.90`);
  });
});
