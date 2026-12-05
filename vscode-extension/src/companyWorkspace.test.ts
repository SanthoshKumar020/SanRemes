import assert from "node:assert/strict";
import test from "node:test";

import type { CompanySummary, CompanyWorkspaceSummary } from "./botApi";
import { formatWorkspaceSummary, matchCompanyForFolder, pendingProposalRows } from "./companyWorkspace";

const company = (overrides: Partial<CompanySummary> = {}): CompanySummary => ({
  id: "co-1", name: "Acme", packId: "software", status: "active", workspaceRoot: "/work/acme", ...overrides,
});

const summary = (overrides: Partial<CompanyWorkspaceSummary> = {}): CompanyWorkspaceSummary => ({
  company: company(),
  proposals: [],
  gitStatus: { isRepo: true, branch: "main", dirty: false },
  activity: [],
  ...overrides,
});

test("matchCompanyForFolder matches the bound folder, ignoring a trailing slash", () => {
  const companies = [company(), company({ id: "co-2", name: "Other", workspaceRoot: "/work/other" })];
  assert.equal(matchCompanyForFolder(companies, "/work/acme/")?.id, "co-1");
  assert.equal(matchCompanyForFolder(companies, "/work/other")?.id, "co-2");
  assert.equal(matchCompanyForFolder(companies, "/work/nowhere"), undefined);
  assert.equal(matchCompanyForFolder(companies, undefined), undefined);
  assert.equal(matchCompanyForFolder([company({ workspaceRoot: null })], "/work/acme"), undefined);
});

test("formatWorkspaceSummary covers git state, proposals and activity", () => {
  const text = formatWorkspaceSummary(summary({
    proposals: [
      { proposalId: "p1", requestId: "r1", threadId: "t1", status: "pending", files: [{ path: "app.ts" }], createdAt: 3 },
      { proposalId: "p2", requestId: "r2", threadId: "t1", status: "approved", files: [{ path: "old.ts" }], createdAt: 2 },
    ],
    gitStatus: { isRepo: true, branch: "main", dirty: true, changed: 2 },
    activity: [{ id: "a1", at: 1, actor: "You", action: "ran", detail: "npm test" }],
  }));
  assert.match(text, /Acme \(software\)/);
  assert.match(text, /Folder: \/work\/acme/);
  assert.match(text, /Git: main · 2 changed/);
  assert.match(text, /Proposals waiting: 1/);
  assert.match(text, /app\.ts/);
  assert.doesNotMatch(text, /old\.ts/);
  assert.match(text, /You ran npm test/);
});

test("formatWorkspaceSummary says so with no folder, no repo and nothing waiting", () => {
  const text = formatWorkspaceSummary(summary({
    company: company({ workspaceRoot: null }),
    gitStatus: { isRepo: false },
  }));
  assert.match(text, /no folder bound yet/);
  assert.match(text, /Git: not a repository/);
  assert.match(text, /Proposals: none waiting/);
  assert.match(text, /Activity: nothing yet/);
});

test("pendingProposalRows keeps only pending proposals, newest first", () => {
  const rows = pendingProposalRows(summary({
    proposals: [
      { proposalId: "p1", requestId: "r1", threadId: "t1", status: "pending", files: [{ path: "a.ts" }], createdAt: 1 },
      { proposalId: "p2", requestId: "r2", threadId: "t1", status: "approved", files: [{ path: "b.ts" }], createdAt: 9 },
      { proposalId: "p3", requestId: "r3", threadId: "t1", status: "pending", files: [{ path: "c.ts" }, { path: "d.ts" }], createdAt: 5 },
    ],
  }));
  assert.deepEqual(rows.map((row) => row.requestId), ["r3", "r1"]);
  assert.equal(rows[0]?.label, "c.ts, d.ts");
  assert.equal(rows[0]?.description, "Waiting for review");
});
