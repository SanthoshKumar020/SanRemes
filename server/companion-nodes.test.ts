import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { CompanionNodes } from "./companion-nodes.ts";
import { removeTempDir } from "./testing/cleanup.ts";
import { COMPANION_NODE_APPROVAL_TTL_MS, COMPANION_NODE_DISPATCH_TTL_MS } from "../packages/phone-protocol/src/companion-node.ts";

const scratch: string[] = [];
afterEach(async () => {
  for (const dir of scratch.splice(0)) await removeTempDir(dir);
});

function store(now = 1_000_000) {
  const dir = mkdtempSync(join(tmpdir(), "sanremes-companion-nodes-"));
  scratch.push(dir);
  let at = now;
  const nodes = new CompanionNodes({ file: join(dir, "companion-nodes.json"), now: () => at });
  return { nodes, advance: (ms: number) => { at += ms; }, dir };
}

describe("companion nodes", () => {
  it("registers a node, refreshes its label on re-register, and unregisters it", () => {
    const { nodes } = store();
    expect(nodes.register("bad id!", "Phone")).toBe(null);
    const node = nodes.register("sess-1", "Pixel");
    expect(node).toMatchObject({ id: "sess-1", label: "Pixel", enabled: true, lastSeenAt: null, lastReport: null });
    expect(nodes.register("sess-1", "Pixel 8")).toMatchObject({ label: "Pixel 8" });
    expect(nodes.listNodes()).toHaveLength(1);
    expect(nodes.unregister("sess-1")).toBe(true);
    expect(nodes.unregister("sess-1")).toBe(false);
    expect(nodes.listNodes()).toHaveLength(0);
  });

  it("records a report on check-in and keeps the previous one when the new one is invalid", () => {
    const { nodes } = store();
    nodes.register("sess-1", "Pixel");
    const touched = nodes.touch("sess-1", { online: true, batteryLevel: 0.42, charging: false, reportedAt: 1_000_001 });
    expect(touched?.lastReport).toMatchObject({ online: true, batteryLevel: 0.42 });
    expect(touched?.lastSeenAt).toBe(1_000_000);
    const kept = nodes.touch("sess-1", { online: "yes" });
    expect(kept?.lastReport).toMatchObject({ batteryLevel: 0.42 });
    expect(nodes.touch("nope", { online: true })).toBe(null);
  });

  it("holds an action for approval, dispatches it once approved, and completes it with the phone's answer", () => {
    const { nodes } = store();
    nodes.register("sess-1", "Pixel");
    const asked = nodes.requestAction("sess-1", "notify", "Dinner is ready");
    expect(asked).toMatchObject({ action: { status: "awaiting-approval", kind: "notify", detail: "Dinner is ready" } });
    if (!("action" in asked)) throw new Error("expected an action");
    const id = asked.action.id;
    expect(nodes.takeApproved("sess-1")).toEqual([]);
    expect(nodes.complete(id, { ok: true })).toBe(null);
    expect(nodes.approve(id)).toMatchObject({ status: "approved" });
    expect(nodes.approve(id)).toBe(null);
    const taken = nodes.takeApproved("sess-1");
    expect(taken).toHaveLength(1);
    expect(taken[0]?.status).toBe("dispatched");
    expect(nodes.takeApproved("sess-1")).toEqual([]);
    const done = nodes.complete(id, { ok: true, report: { online: true, batteryLevel: 0.4, reportedAt: 1_000_002 } });
    expect(done).toMatchObject({ status: "done" });
    expect(nodes.node("sess-1")?.lastReport).toMatchObject({ batteryLevel: 0.4 });
    expect(nodes.complete(id, { ok: true })).toBe(null);
  });

  it("denies an action, refuses bad kinds and notify without text, and refuses a node that is off", () => {
    const { nodes } = store();
    nodes.register("sess-1", "Pixel");
    expect(nodes.requestAction("sess-1", "photograph")).toEqual({ error: "bad-kind" });
    expect(nodes.requestAction("sess-1", "notify", "   ")).toEqual({ error: "bad-detail" });
    expect(nodes.requestAction("ghost", "ping")).toEqual({ error: "unknown-node" });
    const asked = nodes.requestAction("sess-1", "ping");
    if (!("action" in asked)) throw new Error("expected an action");
    expect(nodes.deny(asked.action.id)).toMatchObject({ status: "denied" });
    nodes.setEnabled("sess-1", false);
    expect(nodes.requestAction("sess-1", "ping")).toEqual({ error: "node-off" });
    expect(nodes.takeApproved("sess-1")).toEqual([]);
  });

  it("expires an unapproved action after the approval window and an uncollected one after the dispatch window", () => {
    const { nodes, advance } = store();
    nodes.register("sess-1", "Pixel");
    const first = nodes.requestAction("sess-1", "ping");
    if (!("action" in first)) throw new Error("expected an action");
    advance(COMPANION_NODE_APPROVAL_TTL_MS + 1);
    expect(nodes.listActions("sess-1")[0]?.status).toBe("expired");
    expect(nodes.approve(first.action.id)).toBe(null);
    const second = nodes.requestAction("sess-1", "report");
    if (!("action" in second)) throw new Error("expected an action");
    nodes.approve(second.action.id);
    advance(COMPANION_NODE_DISPATCH_TTL_MS + 1);
    expect(nodes.listActions("sess-1").find((action) => action.id === second.action.id)?.status).toBe("expired");
    expect(nodes.takeApproved("sess-1")).toEqual([]);
  });

  it("persists nodes and actions across instances", () => {
    const { nodes, dir } = store();
    nodes.register("sess-1", "Pixel");
    nodes.requestAction("sess-1", "vibrate");
    nodes.flush();
    const saved = JSON.parse(readFileSync(join(dir, "companion-nodes.json"), "utf8")) as { nodes: unknown[]; actions: unknown[] };
    expect(saved.nodes).toHaveLength(1);
    expect(saved.actions).toHaveLength(1);
    const reopened = new CompanionNodes({ file: join(dir, "companion-nodes.json") });
    expect(reopened.listNodes()).toHaveLength(1);
    expect(reopened.listActions("sess-1")).toHaveLength(1);
  });
});
