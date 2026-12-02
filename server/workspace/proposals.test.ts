import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { WorkspaceProposalStore } from "./proposals.ts";

function fixture() {
  return new WorkspaceProposalStore({ dataDir: mkdtempSync(join(tmpdir(), "sanremes-ws-proposals-")), now: () => 1000 });
}

const files = [{ path: "repo/app.ts", expectedSha256: "abc", newContent: "new" }];

describe("WorkspaceProposalStore", () => {
  it("creates, reads back and lists newest first", () => {
    const store = fixture();
    const first = store.create({ companyId: "c1", threadId: "t1", botId: "b1", root: "/tmp/r", files });
    const second = store.create({ companyId: "c1", threadId: "t1", botId: "b1", root: "/tmp/r", files });
    expect(store.get(first.proposalId)?.requestId).toBe(first.requestId);
    expect(store.getByRequestId(second.requestId)?.proposalId).toBe(second.proposalId);
    const listed = store.list("c1");
    expect(listed.map((entry) => entry.proposalId)).toEqual([second.proposalId, first.proposalId]);
    expect(listed[0]?.status).toBe("pending");
    expect(listed[0]?.files).toEqual([{ path: "repo/app.ts" }]);
  });

  it("keeps companies apart and survives a reload", () => {
    const dir = mkdtempSync(join(tmpdir(), "sanremes-ws-proposals-"));
    const first = new WorkspaceProposalStore({ dataDir: dir, now: () => 1000 });
    const created = first.create({ companyId: "c1", threadId: "t1", botId: "b1", root: "/tmp/r", files });
    const second = new WorkspaceProposalStore({ dataDir: dir, now: () => 2000 });
    expect(second.list("c1")).toHaveLength(1);
    expect(second.list("c2")).toHaveLength(0);
    expect(second.setStatus(created.proposalId, "approved")?.status).toBe("approved");
    expect(second.get(created.proposalId)?.status).toBe("approved");
    expect(second.setStatus("no-such", "denied")).toBeNull();
  });
});
