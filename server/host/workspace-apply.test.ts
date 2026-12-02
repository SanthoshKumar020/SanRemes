import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import type { DecisionRow } from "../decision-log.ts";
import { WorkspaceProposalStore } from "../workspace/proposals.ts";
import { sha256Hex } from "../workspace/roots.ts";
import { createWorkspaceApply } from "./workspace-apply.ts";

interface FakeMessage {
  id: string;
  card?: Record<string, unknown>;
  from?: { botId: string; name: string; color: string };
}

function fixture() {
  const dataDir = mkdtempSync(join(tmpdir(), "sanremes-ws-apply-"));
  const root = mkdtempSync(join(tmpdir(), "sanremes-ws-apply-root-"));
  const proposals = new WorkspaceProposalStore({ dataDir, now: () => 1000 });
  const messages: FakeMessage[] = [];
  const decisions: Array<Omit<DecisionRow, "at">> = [];
  const store = {
    messagesFor: (_threadId: string) => messages as never,
    patchMessage: (_threadId: string, messageId: string, patch: { card?: unknown }) => {
      const found = messages.find((message) => message.id === messageId);
      if (found && patch.card) found.card = patch.card as Record<string, unknown>;
      return null;
    },
  };
  const apply = createWorkspaceApply({ store, proposals, decide: (row) => { decisions.push(row); } });
  return { dataDir, root, proposals, messages, decisions, apply };
}

function stage(fx: ReturnType<typeof fixture>, files: Array<{ path: string; expectedSha256: string | null; newContent: string }>) {
  const proposal = fx.proposals.create({ companyId: "c1", threadId: "t1", botId: "b1", root: fx.root, files });
  fx.messages.push({
    id: "m1",
    from: { botId: "b1", name: "Developer", color: "#000" },
    card: {
      title: "Apply 1 file change?",
      requestId: proposal.requestId,
      workspaceApply: { companyId: "c1", proposalId: proposal.proposalId, root: fx.root, files },
    },
  });
  return proposal;
}

describe("workspace apply", () => {
  it("writes only after approval, and only the reviewed content", () => {
    const fx = fixture();
    writeFileSync(join(fx.root, "app.ts"), "old");
    const proposal = stage(fx, [{ path: "app.ts", expectedSha256: sha256Hex("old"), newContent: "new" }]);
    expect(readFileSync(join(fx.root, "app.ts"), "utf8")).toBe("old");
    const result = fx.apply.resolve("t1", proposal.requestId, "allow");
    expect(result).toEqual({ ok: true, outcome: "allowed-once" });
    expect(readFileSync(join(fx.root, "app.ts"), "utf8")).toBe("new");
    expect(fx.proposals.get(proposal.proposalId)?.status).toBe("approved");
    expect(fx.messages[0]?.card?.answered).toBe("allow");
    expect(fx.decisions.at(-1)).toMatchObject({ decision: "user-approved", source: "user", tool: "workspace_apply" });
  });

  it("creates a new file when the reviewer saw no file there", () => {
    const fx = fixture();
    const proposal = stage(fx, [{ path: "repo/fresh.ts", expectedSha256: null, newContent: "hello" }]);
    expect(fx.apply.resolve("t1", proposal.requestId, "allow")).toEqual({ ok: true, outcome: "allowed-once" });
    expect(readFileSync(join(fx.root, "repo", "fresh.ts"), "utf8")).toBe("hello");
  });

  it("refuses with 422 when a file changed after review", () => {
    const fx = fixture();
    writeFileSync(join(fx.root, "app.ts"), "old");
    const proposal = stage(fx, [{ path: "app.ts", expectedSha256: sha256Hex("old"), newContent: "new" }]);
    writeFileSync(join(fx.root, "app.ts"), "someone else edited this");
    const result = fx.apply.resolve("t1", proposal.requestId, "allow");
    expect(result).toMatchObject({ ok: true, outcome: "unavailable", status: 422 });
    expect(readFileSync(join(fx.root, "app.ts"), "utf8")).toBe("someone else edited this");
    expect(fx.proposals.get(proposal.proposalId)?.status).toBe("pending");
  });

  it("refuses with 422 when a proposed path escapes the root", () => {
    const fx = fixture();
    const proposal = stage(fx, [{ path: "../escape.ts", expectedSha256: null, newContent: "x" }]);
    expect(fx.apply.resolve("t1", proposal.requestId, "allow")).toMatchObject({ status: 422 });
  });

  it("writes nothing on deny", () => {
    const fx = fixture();
    writeFileSync(join(fx.root, "app.ts"), "old");
    const proposal = stage(fx, [{ path: "app.ts", expectedSha256: sha256Hex("old"), newContent: "new" }]);
    expect(fx.apply.resolve("t1", proposal.requestId, "deny")).toEqual({ ok: true, outcome: "rejected" });
    expect(readFileSync(join(fx.root, "app.ts"), "utf8")).toBe("old");
    expect(fx.proposals.get(proposal.proposalId)?.status).toBe("denied");
    expect(fx.decisions.at(-1)).toMatchObject({ decision: "user-denied", source: "user" });
  });

  it("answers an already-settled card without writing again", () => {
    const fx = fixture();
    writeFileSync(join(fx.root, "app.ts"), "old");
    const proposal = stage(fx, [{ path: "app.ts", expectedSha256: sha256Hex("old"), newContent: "new" }]);
    fx.apply.resolve("t1", proposal.requestId, "allow");
    writeFileSync(join(fx.root, "app.ts"), "edited after approval");
    const again = fx.apply.resolve("t1", proposal.requestId, "allow");
    expect(again).toEqual({ ok: true, outcome: "allowed-once", alreadySettled: true });
    expect(readFileSync(join(fx.root, "app.ts"), "utf8")).toBe("edited after approval");
  });

  it("ignores cards that are not workspace applies", () => {
    const fx = fixture();
    fx.messages.push({ id: "m2", card: { requestId: "other-1", title: "something else" } });
    expect(fx.apply.resolve("t1", "other-1", "allow")).toBeNull();
  });
});
