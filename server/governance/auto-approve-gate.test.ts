import { describe, expect, it } from "vitest";

import { autoVerdict } from "../auto-approve.ts";
import { defaultManifest } from "./manifest.ts";

describe("autoVerdict with the governance gate", () => {
  it("lets a read through and keeps the existing grant logic", () => {
    const verdict = autoVerdict("auto", "read_file", {
      botId: "bot-1",
      manifest: defaultManifest("bot-1"),
    });
    expect(verdict).toEqual({ approve: null, source: "native-approval" });
  });

  it("lets a shell tool through at Full access under the default manifest", () => {
    const verdict = autoVerdict("full", "Bash", {
      botId: "bot-1",
      manifest: defaultManifest("bot-1"),
      toolArgs: { command: "echo hi" },
    });
    expect(verdict.approve).not.toBeNull();
    expect(verdict.source).toBe("full-access");
  });

  it("leaves a card the existing rules would already have shown under its own reason", () => {
    expect(autoVerdict("auto", "Bash", {
      botId: "bot-1",
      manifest: defaultManifest("bot-1"),
      toolArgs: { command: "echo hi" },
    })).toEqual({ approve: null, source: "native-approval" });
    expect(autoVerdict("ask", "Bash", {
      botId: "bot-1",
      manifest: defaultManifest("bot-1"),
      toolArgs: { command: "echo hi" },
    })).toEqual({ approve: null, source: "no-grant" });
  });

  it("turns a saved-command grant for a shell tool into a card under the default manifest", () => {
    const verdict = autoVerdict("auto", "Bash", {
      botId: "bot-1",
      manifest: defaultManifest("bot-1"),
      commandAllowed: true,
      toolArgs: { command: "echo hi" },
    });
    expect(verdict.approve).toBeNull();
    expect(verdict.source).toBe("governance-ask");
  });

  it("approves an unknown tool at Full access instead of denying it as unknown-tool", () => {
    const verdict = autoVerdict("full", "definitely_not_a_tool_xyz", {
      botId: "bot-1",
      manifest: defaultManifest("bot-1"),
    });
    expect(verdict.approve).not.toBeNull();
    expect(verdict.source).toBe("full-access");
  });

  it.skipIf(process.platform === "win32")("denies a never-list command at Full access", () => {
    const verdict = autoVerdict("full", "Bash", {
      botId: "bot-1",
      manifest: { ...defaultManifest("bot-1"), classes: { ...defaultManifest("bot-1").classes, shell: "allow" } },
      toolArgs: { command: "rm -rf /" },
    });
    expect(verdict.source).toBe("governance-deny");
    expect(verdict.governance?.rule).toBe("governance.safety-floor");
  });

  it("skips the gate when the caller passes no bot", () => {
    expect(autoVerdict("full", "Bash")).toEqual({ approve: "approved Bash (full access)", source: "full-access" });
  });

  it("never answers a question for the person, gate or not", () => {
    const verdict = autoVerdict("full", "AskUserQuestion", {
      botId: "bot-1",
      manifest: defaultManifest("bot-1"),
    });
    expect(verdict).toEqual({ approve: null, source: "no-grant" });
  });
});
