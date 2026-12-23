import assert from "node:assert/strict";
import test from "node:test";
import { bufferExport, claimCheck, decideDraft, runDailyJob, scoreLead } from "./lib/core.mjs";
import { store } from "./lib/store.mjs";

test("daily job is idempotent per date", async () => {
  store._clear();
  const a = await runDailyJob("2026-12-24", { llm: async () => null });
  const b = await runDailyJob("2026-12-24", { llm: async () => null });
  assert.equal(a.draftId, b.draftId);
  assert.equal(b.idempotent, true);
  assert.equal((await store.list("drafts")).length, 1);
});

test("approval gate: flagged draft cannot be approved, clean draft exports", async () => {
  store._clear();
  await store.push("drafts", { id: "bad", status: "pending", title: "x", body: "AGI guaranteed", claimFlags: claimCheck("AGI guaranteed") });
  const blocked = await decideDraft("bad", "approve");
  assert.equal(blocked.blocked, "claim-flags");
  const { draftId } = await runDailyJob("2026-12-25", { llm: async () => null });
  const ok = await decideDraft(draftId, "approve");
  assert.equal(ok.draft.status, "approved");
  assert.equal((await bufferExport()).length, 1);
  const again = await decideDraft(draftId, "reject");
  assert.equal(again.idempotent, true);
  assert.equal(again.draft.status, "approved");
});

test("claim checker flags banned, unsourced, undisclosed", () => {
  assert.ok(claimCheck("fully autonomous AGI, 10000 users").length >= 3);
  assert.deepEqual(claimCheck("Demo of the team grid. AI-generated voiceover. [src:demo]"), []);
});

test("lead scoring", () => {
  assert.equal(scoreLead({ thesisFit: true, warmPath: true, stageFit: true }), 90);
  assert.equal(scoreLead({ conflict: true }), 0);
});
