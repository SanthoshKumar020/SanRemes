import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { StandupDigest } from "../shared/company-cockpit.ts";
import { StandupStore } from "./company-standups.ts";

const digest = (date: string): StandupDigest => ({
  companyId: "co-1",
  date,
  generatedAt: 1000,
  sections: [],
  recurringBlockers: [],
});

describe("StandupStore", () => {
  it("schedules one standup per company per day and approves it with its digest", () => {
    const store = new StandupStore({ dataDir: mkdtempSync(join(tmpdir(), "sanremes-standups-")), now: () => 2000 });
    const first = store.schedule("co-1", "2026-12-08", 1_765_000_000_000);
    const again = store.schedule("co-1", "2026-12-08", 1_765_000_000_000);
    expect(again.id).toBe(first.id);
    expect(store.list("co-1")).toHaveLength(1);
    const ready = store.markReady("co-1", first.id, digest("2026-12-08"));
    expect("error" in ready).toBe(false);
    if (!("error" in ready)) expect(ready.status).toBe("ready");
    const approved = store.approve("co-1", first.id);
    expect("error" in approved).toBe(false);
    if (!("error" in approved)) {
      expect(approved.status).toBe("approved");
      expect(approved.reviewedAt).toBe(2000);
      expect(approved.digest?.date).toBe("2026-12-08");
    }
    expect(store.list("co-2")).toHaveLength(0);
  });

  it("refuses unknown standups", () => {
    const store = new StandupStore({ dataDir: mkdtempSync(join(tmpdir(), "sanremes-standups-")) });
    expect(store.approve("co-1", "nope")).toEqual({ error: "no such standup" });
    expect(store.markReady("co-1", "nope", digest("2026-12-08"))).toEqual({ error: "no such standup" });
  });
});
