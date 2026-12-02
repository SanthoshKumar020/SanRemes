import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { WorkspaceActivityStore } from "./activity.ts";
import { WorkspaceCommentStore } from "./comments.ts";

describe("WorkspaceActivityStore", () => {
  it("records events and lists one company's newest first", () => {
    const dataDir = mkdtempSync(join(tmpdir(), "sanremes-activity-"));
    let now = 1000;
    const store = new WorkspaceActivityStore({ dataDir, now: () => now });
    store.record("c1", "You", "viewed", "repo/app.ts");
    now = 2000;
    store.record("c1", "Coordinator", "proposed", "2 files");
    now = 3000;
    store.record("c2", "You", "viewed", "repo/other.ts");
    const listed = store.list("c1");
    expect(listed).toHaveLength(2);
    expect(listed[0]?.detail).toBe("2 files");
    expect(listed[1]?.detail).toBe("repo/app.ts");
    expect(listed[0]).not.toHaveProperty("companyId");
  });

  it("caps the list at the requested limit", () => {
    const dataDir = mkdtempSync(join(tmpdir(), "sanremes-activity-"));
    const store = new WorkspaceActivityStore({ dataDir });
    for (let i = 0; i < 5; i++) store.record("c1", "You", "viewed", `file-${i}.ts`);
    expect(store.list("c1", 2)).toHaveLength(2);
  });
});

describe("WorkspaceCommentStore", () => {
  it("adds a comment and lists one proposal's oldest first", () => {
    const dataDir = mkdtempSync(join(tmpdir(), "sanremes-comments-"));
    let now = 1000;
    const store = new WorkspaceCommentStore({ dataDir, now: () => now });
    const first = store.add({ proposalId: "p1", path: "repo/app.ts", line: 3, author: "You", text: "Why this value?" });
    now = 2000;
    store.add({ proposalId: "p1", path: "repo/app.ts", line: 5, author: "You", text: "Looks right." });
    store.add({ proposalId: "p2", path: "repo/app.ts", line: 3, author: "You", text: "Other proposal." });
    expect(first.id).toBeTruthy();
    expect(first.createdAt).toBe(1000);
    const listed = store.list("p1");
    expect(listed).toHaveLength(2);
    expect(listed[0]?.line).toBe(3);
    expect(listed[1]?.line).toBe(5);
  });
});
