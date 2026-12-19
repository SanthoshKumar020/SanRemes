import { describe, expect, it } from "vitest";
import { FastestFreeRouter, hedged, LatencyProfiler, parallelMap,
  PartialStabilizer, runBatch, SpeculativePrefetch, TtlCache } from "./speed.ts";
import { instantLocalPath, recordModelLatency, routeModel } from "./openultron.ts";
import { SkydiveManager } from "./skydive.ts";

describe("speed layer", () => {
  it("profiler reports measured percentiles", async () => {
    const p = new LatencyProfiler();
    for (const ms of [10, 20, 30, 40, 100]) p.record("x", ms);
    expect(p.stats("x")).toMatchObject({ n: 5, p50Ms: 30 });
    await p.span("y", async () => 1);
    expect(p.stats("y")!.n).toBe(1);
  });

  it("cache singleflights concurrent callers and expires", async () => {
    const cache = new TtlCache<number>(1000);
    let calls = 0;
    const fn = async () => { calls += 1; return 42; };
    const [a, b] = await Promise.all([cache.through("k", fn), cache.through("k", fn)]);
    expect([a, b]).toEqual([42, 42]);
    expect(calls).toBe(1);
    cache.set("old", 1, 0);
    expect(cache.get("old", 2000)).toBeUndefined();
  });

  it("parallelMap overlaps independent work, keeps order", async () => {
    const t0 = Date.now();
    const out = await parallelMap([30, 30, 30], 3,
      async (ms) => { await new Promise((r) => setTimeout(r, ms)); return ms; });
    expect(out).toEqual([30, 30, 30]);
    expect(Date.now() - t0).toBeLessThan(80); // sequential would be >=90
  });

  it("runBatch runs independent steps together, dependents after", async () => {
    const order: string[] = [];
    const results = await runBatch([
      { id: "a", run: async () => { order.push("a"); return 1; } },
      { id: "b", run: async () => { order.push("b"); return 2; } },
      { id: "c", dependsOn: ["a", "b"], run: async (r) => { order.push("c"); return r.get("a")! + r.get("b")!; } },
    ]);
    expect(results.get("c")).toBe(3);
    expect(order.at(-1)).toBe("c");
    await expect(runBatch([{ id: "x", dependsOn: ["y"], run: async () => 1 }])).rejects.toThrow(/cycle/);
  });

  it("hedged call takes the fast backup and aborts the loser", async () => {
    let primaryAborted = false;
    const { value, winner } = await hedged(
      (signal) => new Promise<string>((resolve) => {
        signal.addEventListener("abort", () => { primaryAborted = true; });
        setTimeout(() => resolve("slow"), 200);
      }),
      async () => "fast",
      20,
    );
    expect([value, winner]).toEqual(["fast", "backup"]);
    expect(primaryAborted).toBe(true);
  });

  it("router picks fastest measured free provider, penalizes failures", () => {
    const router = new FastestFreeRouter([
      { provider: "local-parser", model: "instant", cost: "local" },
      { provider: "groq", model: "g", cost: "free" },
      { provider: "gemini", model: "f", cost: "free" },
    ]);
    expect(router.pick(["groq", "gemini"])!.provider).toBe("groq"); // cold: order
    router.record("groq", 900); router.record("gemini", 200);
    expect(router.pick(["groq", "gemini"])!.provider).toBe("gemini");
    for (let i = 0; i < 5; i++) router.record("gemini", 200, false);
    expect(router.pick(["groq", "gemini"])!.provider).toBe("groq");
    expect(router.pick([])).toBeNull();
  });

  it("partial stabilizer early-commits reversible, never dangerous", () => {
    const s = new PartialStabilizer();
    expect(s.feed("youtube open", "open-app")).toBeNull();
    expect(s.feed("youtube open pannu", "open-app")).toBe("open-app");
    expect(s.feed("youtube open pannu machi", "open-app")).toBeNull(); // once
    const d = new PartialStabilizer();
    expect(d.feed("whatsapp la hi send", "whatsapp")).toBeNull();
    expect(d.feed("whatsapp la hi send pannu", "whatsapp")).toBeNull();
  });

  it("speculation claims matching work, cancels stale", async () => {
    const spec = new SpeculativePrefetch();
    spec.speculate("open-app", async () => ["open-app"]);
    await new Promise((r) => setTimeout(r, 5));
    expect(await spec.claim("open-app")).toEqual(["open-app"]);
    spec.speculate("scroll", async () => ["scroll"]);
    spec.cancelAll();
    expect(spec.size).toBe(0);
  });
});

describe("expanded instant local path (zero model round trips)", () => {
  it("handles open/search/scroll/back/time locally with actions", () => {
    expect(instantLocalPath("youtube open pannu")).toMatchObject(
      { handled: true, intent: "open-app", action: { type: "open-app", app: "YouTube" } });
    expect(instantLocalPath("open whatsapp")).toMatchObject({ intent: "open-app" });
    const search = instantLocalPath("chrome open panni new tamil movies lists nu search pannu");
    expect(search).toMatchObject({ intent: "search", query: "new tamil movies list" });
    expect(search.query).not.toMatch(/chrome|panni/);
    expect(instantLocalPath("scroll pannu")).toMatchObject(
      { intent: "scroll", action: { type: "scroll", direction: "down" } });
    expect(instantLocalPath("time ena machi").intent).toBe("time");
    expect(instantLocalPath("hey machi youtube open pannu").intent).toBe("open-app");
  });

  it("dangerous verbs return a gate and no action", () => {
    for (const cmd of ["whatsapp la hi message anupu", "zepto la order pannu", "pay pannu", "delete pannu"]) {
      const r = instantLocalPath(cmd);
      expect(r.handled).toBe(true);
      expect(r.gate).toBeDefined();
      expect(r.action).toBeUndefined();
    }
  });

  it("routeModel follows measured latency", () => {
    recordModelLatency("groq", 2000);
    recordModelLatency("gemini", 100);
    expect(routeModel(["groq", "gemini"], false)!.provider).toBe("gemini");
    expect(routeModel([], true)!.provider).toBe("local-parser");
  });

  it("manager speculates on stable partials, not on send partials", () => {
    const mgr = new SkydiveManager();
    mgr.startSession("youtube", "synthetic-test", 0);
    expect(mgr.command("youtube open", { final: false, source: "voice", nowMs: 1 }).speculative).toBeNull();
    expect(mgr.command("youtube open pannu", { final: false, source: "voice", nowMs: 2 }).speculative).toBe("open-app");
    const mgr2 = new SkydiveManager();
    mgr2.startSession("whatsapp", "synthetic-test", 0);
    mgr2.command("whatsapp la hi send", { final: false, source: "voice", nowMs: 1 });
    expect(mgr2.command("whatsapp la hi send pannu", { final: false, source: "voice", nowMs: 2 }).speculative).toBeNull();
  });
});
