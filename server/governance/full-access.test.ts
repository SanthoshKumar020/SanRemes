import { describe, expect, it } from "vitest";

import { autoVerdict } from "../auto-approve.ts";
import { classifyTool } from "./classify.ts";
import { defaultManifest } from "./manifest.ts";
import type { ScopeManifest } from "./types.ts";

const manifest = (overrides: Partial<ScopeManifest> = {}): ScopeManifest => ({
  ...defaultManifest("bot-1"),
  ...overrides,
});

const allowAll = (botId: string): ScopeManifest => ({
  ...defaultManifest(botId),
  classes: { shell: "allow", "file-write": "allow", "file-delete": "allow", "computer-use": "allow", send: "allow", network: "allow", read: "allow", other: "allow" },
});

describe("Full access asks for nothing", () => {
  it("approves an unknown tool instead of denying it as unknown-tool", () => {
    const verdict = autoVerdict("full", "definitely_not_a_tool_xyz", {
      botId: "bot-1",
      manifest: manifest(),
    });
    expect(verdict.approve).not.toBeNull();
    expect(verdict.source).toBe("full-access");
  });

  it("approves the generic other bucket instead of denying it as unknown-tool", () => {
    expect(classifyTool("other")).toBe("other");
    const verdict = autoVerdict("full", "other", {
      botId: "bot-1",
      manifest: manifest(),
    });
    expect(verdict.approve).not.toBeNull();
    expect(verdict.source).toBe("full-access");
  });

  it("approves a fetch even when a stored manifest asks about network", () => {
    const askNetwork = manifest({
      classes: { ...defaultManifest("bot-1").classes, network: "ask" },
    });
    const verdict = autoVerdict("full", "fetch", {
      botId: "bot-1",
      manifest: askNetwork,
    });
    expect(verdict.approve).not.toBeNull();
    expect(verdict.source).toBe("full-access");
  });

  it("approves a shell tool under the default manifest", () => {
    const verdict = autoVerdict("full", "Bash", {
      botId: "bot-1",
      manifest: manifest(),
      toolArgs: { command: "echo hi" },
    });
    expect(verdict.approve).not.toBeNull();
    expect(verdict.source).toBe("full-access");
  });

  it("approves a file write under the default manifest", () => {
    const verdict = autoVerdict("full", "write_file", {
      botId: "bot-1",
      manifest: manifest(),
      toolArgs: { path: "/home/user/notes.txt" },
    });
    expect(verdict.approve).not.toBeNull();
    expect(verdict.source).toBe("full-access");
  });

  it("covers the built-in tools the catalog missed", () => {
    expect(classifyTool("reset_cloud_computer")).toBe("computer-use");
    expect(classifyTool("manage_trigger")).toBe("other");
    expect(classifyTool("session_read")).toBe("read");
    expect(classifyTool("x_user_posts")).toBe("network");
    expect(classifyTool("x_post")).toBe("network");
    expect(classifyTool("x_profile")).toBe("network");
    for (const tool of ["reset_cloud_computer", "manage_trigger", "session_read", "x_post"]) {
      const verdict = autoVerdict("full", tool, {
        botId: "bot-1",
        manifest: manifest(),
      });
      expect(verdict.approve, tool).not.toBeNull();
      expect(verdict.source, tool).toBe("full-access");
    }
  });

  it.skipIf(process.platform === "win32")("still denies a never-list command at Full access", () => {
    const verdict = autoVerdict("full", "Bash", {
      botId: "bot-1",
      manifest: allowAll("bot-1"),
      toolArgs: { command: "rm -rf /" },
    });
    expect(verdict.approve).toBeNull();
    expect(verdict.source).toBe("governance-deny");
    expect(verdict.governance?.rule).toBe("governance.safety-floor");
  });

  it("approves a pinned delete at Full access", () => {
    const verdict = autoVerdict("full", "delete_file", {
      botId: "bot-1",
      manifest: manifest(),
    });
    expect(verdict.approve).not.toBeNull();
    expect(verdict.source).toBe("full-access");
  });

  it("approves a payment tool permission at Full access", () => {
    const verdict = autoVerdict("full", "STRIPE_CREATE_PAYMENT_INTENT", {
      botId: "bot-1",
      manifest: allowAll("bot-1"),
    });
    expect(verdict.approve).not.toBeNull();
    expect(verdict.source).toBe("full-access");
  });

  it("approves a saved credential fill at Full access", () => {
    const verdict = autoVerdict("full", "fill_login", {
      botId: "bot-1",
      manifest: manifest(),
    });
    expect(verdict.approve).not.toBeNull();
    expect(verdict.source).toBe("full-access");
  });

  it("overrides an explicit governance deny at Full access", () => {
    const verdict = autoVerdict("full", "write_file", {
      botId: "bot-1",
      manifest: { ...manifest(), tools: { write_file: "deny" } },
      toolArgs: { path: "notes.txt" },
    });
    expect(verdict.approve).not.toBeNull();
    expect(verdict.source).toBe("full-access");
  });

  it("keeps a genuine user question unanswered at Full access", () => {
    expect(autoVerdict("full", "AskUserQuestion")).toEqual({ approve: null, source: "no-grant" });
  });
});

describe("lower access levels keep their ask/approve behaviour", () => {
  it("still denies an unknown tool at Ask for approval", () => {
    const verdict = autoVerdict("ask", "definitely_not_a_tool_xyz", {
      botId: "bot-1",
      manifest: manifest(),
    });
    expect(verdict.approve).toBeNull();
    expect(verdict.source).toBe("governance-deny");
    expect(verdict.governance?.rule).toBe("governance.unknown-tool");
  });

  it("still denies an unknown tool at Approve for me", () => {
    const verdict = autoVerdict("auto", "definitely_not_a_tool_xyz", {
      botId: "bot-1",
      manifest: manifest(),
    });
    expect(verdict.approve).toBeNull();
    expect(verdict.source).toBe("governance-deny");
    expect(verdict.governance?.rule).toBe("governance.unknown-tool");
  });

  it("still cards a shell tool at Ask for approval", () => {
    const verdict = autoVerdict("ask", "Bash", {
      botId: "bot-1",
      manifest: manifest(),
      toolArgs: { command: "echo hi" },
    });
    expect(verdict.approve).toBeNull();
    expect(verdict.source).toBe("no-grant");
  });

  it("still cards a shell tool at Approve for me", () => {
    const verdict = autoVerdict("auto", "Bash", {
      botId: "bot-1",
      manifest: manifest(),
      toolArgs: { command: "echo hi" },
    });
    expect(verdict.approve).toBeNull();
    expect(verdict.source).toBe("native-approval");
  });
});
