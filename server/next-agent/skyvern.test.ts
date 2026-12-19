import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { BrowserAction, BrowserStepResult, PageSnapshot } from "./browser-executor.ts";
import {
  AiPage, classifyTask, downloadFile, extractFromSnapshot, parseActPrompt,
  registerSkyvernModel, SkyvernManager, validateSnapshot, type PageDriver,
} from "./skyvern.ts";

const SNAP: PageSnapshot = {
  url: "https://example.com/jobs", title: "Data Engineer jobs",
  aria: "", text: "Data Engineer Chennai ₹6 LPA contact hr@example.com posted 19 Dec 2026",
  labels: ["Search", "Email", "Full name", "Apply now", "Submit"],
  elements: [
    { tag: "input", role: "textbox", name: "Search", type: "text", x: 0, y: 0, w: 10, h: 10, visible: true },
    { tag: "input", role: "textbox", name: "Email", type: "email", x: 0, y: 0, w: 10, h: 10, visible: true },
    { tag: "input", role: "textbox", name: "Full name", type: "text", x: 0, y: 0, w: 10, h: 10, visible: true },
    { tag: "button", role: "button", name: "Apply now", type: "", x: 0, y: 0, w: 10, h: 10, visible: true },
    { tag: "a", role: "link", name: "Resume PDF", type: "", href: "https://example.com/resume.pdf", x: 0, y: 0, w: 10, h: 10, visible: true },
  ],
  fingerprint: "abc", captcha: false,
};

class FakeDriver implements PageDriver {
  actions: BrowserAction[] = [];
  lastSnapshot: PageSnapshot | null = SNAP;
  async act(action: BrowserAction): Promise<BrowserStepResult> {
    this.actions.push(action);
    return { ok: true, status: "done", action: action.type, detail: "ok", verified: true, verifyDetail: "verified", snapshot: SNAP };
  }
}

afterEach(() => registerSkyvernModel(null));

describe("skyvern concepts (original implementation)", () => {
  it("classifies cheapest sufficient command", () => {
    expect(classifyTask("click submit", { selector: "#go" })).toBe("primitive");
    expect(classifyTask("is the user logged in?")).toBe("validate");
    expect(classifyTask("extract all job titles")).toBe("extract");
    expect(classifyTask("click Apply now")).toBe("act");
    expect(classifyTask("check jobs every day")).toBe("workflow");
  });

  it("act: selector-first, deterministic parse, honest unavailable, model fallback", async () => {
    const d = new FakeDriver();
    const page = new AiPage(d);
    const sel = await page.act("click it", { selector: "#apply" });
    expect(sel.via).toBe("selector");
    expect(d.actions[0]).toMatchObject({ type: "click", selector: "#apply" });

    const det = await page.act("click Apply now");
    expect(det).toMatchObject({ ok: true, via: "deterministic" });

    const unknown = await page.act("do the mysterious thing somehow");
    expect(unknown).toMatchObject({ ok: false, via: "unavailable" });

    registerSkyvernModel(async () => [{ type: "scroll", direction: "down" }]);
    const modelled = await page.act("do the mysterious thing somehow");
    expect(modelled).toMatchObject({ ok: true, via: "model" });
  });

  it("parseActPrompt covers navigate/type/search/scroll", () => {
    expect(parseActPrompt("open https://example.com/x")[0]).toEqual({ type: "navigate", url: "https://example.com/x" });
    expect(parseActPrompt('type "hello" into Email', SNAP)[0]).toMatchObject({ type: "type", label: "Email", text: "hello" });
    expect(parseActPrompt("search for data engineer")).toHaveLength(2);
    expect(parseActPrompt("scroll down")[0]).toEqual({ type: "scroll", direction: "down" });
  });

  it("extract + validate from snapshot evidence", () => {
    const r = extractFromSnapshot(SNAP, {
      title: { type: "string" }, email: { type: "string" },
      price: { type: "string" }, links: { type: "array" }, missingField: { type: "string" },
    });
    expect(r.data.title).toBe("Data Engineer jobs");
    expect(r.data.email).toBe("hr@example.com");
    expect(String(r.data.price)).toContain("6");
    expect(r.missing).toContain("missingField");
    expect(validateSnapshot(SNAP, "is Apply now visible").valid).toBe(true);
    expect(validateSnapshot(SNAP, "is the user not logged in").valid).toBe(true);
  });

  it("form filling skips sensitive fields and does not submit by default", async () => {
    const d = new FakeDriver();
    const r = await new AiPage(d).fillForm({ "Full name": "Santhoshkumar", Email: "a@b.com", Password: "x" });
    expect(r.filled).toEqual(["Full name", "Email"]);
    expect(r.skipped[0]?.field).toBe("Password");
    expect(r.submitted).toBe(false);
    expect(d.actions.some((a) => a.type === "click")).toBe(false);
  });

  it("download is https-only, capped and hashed", async () => {
    const dir = await mkdtemp(join(tmpdir(), "skyvern-dl-"));
    const fakeFetch = (async () => new Response("hello file", { status: 200 })) as typeof fetch;
    const ok = await downloadFile("https://example.com/resume.pdf", dir, { fetchImpl: fakeFetch });
    expect(ok.ok).toBe(true);
    expect(await readFile(ok.path!, "utf8")).toBe("hello file");
    expect((await downloadFile("http://example.com/x.pdf", dir, { fetchImpl: fakeFetch })).ok).toBe(false);
    expect((await downloadFile("https://example.com/big.pdf", dir, { fetchImpl: fakeFetch, maxBytes: 2 })).ok).toBe(false);
  });

  it("workflow blocks chain with loop, condition, outputs and livestream events", async () => {
    const d = new FakeDriver();
    const dir = await mkdtemp(join(tmpdir(), "skyvern-wf-"));
    const mgr = new SkyvernManager(d, { downloadDir: dir, now: () => 1000 });
    const seen: string[] = [];
    mgr.subscribe((e) => seen.push(`${e.block}:${e.status}`));
    const wf = mgr.createWorkflow("jobs", [
      { type: "navigate", url: "https://example.com/jobs" },
      { type: "validate", prompt: "is Apply now visible" },
      { type: "extract", prompt: "extract title", schema: { title: { type: "string" } }, saveAs: "job" },
      { type: "for-each", items: ["sql", "spark"], blocks: [{ type: "act", prompt: "search for {{item}}" }] },
      { type: "condition", prompt: "is Submit visible", thenBlocks: [{ type: "act", prompt: "scroll down" }] },
    ]);
    const run = await mgr.runWorkflow(wf.id);
    expect(run.status).toBe("done");
    expect((run.outputs.job as { title: string }).title).toBe("Data Engineer jobs");
    expect(seen.length).toBeGreaterThan(5);
    expect(mgr.status().active).toBeNull();
    expect(mgr.listRuns()).toHaveLength(1);
  });
});
