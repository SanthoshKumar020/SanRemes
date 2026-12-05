// GET /api/nyx/facts lists the current deterministic facts (?subject=,
// ?q= for plain token search); POST /api/nyx/capture { text, source } runs
// the rule-based write path over the text and returns the facts it produced.
// Reads and writes go through server/nyx.ts; no model is involved either way.
import { nyxStore, type NyxStore } from "../nyx.ts";
import { PASS, type RouteHandler } from "./table.ts";

export interface NyxRouteDeps {
  store?: NyxStore;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

export function createNyxRoutes(deps: NyxRouteDeps = {}): RouteHandler {
  const store = deps.store ?? nyxStore;
  store.load();
  return async ({ req, res, url, path, method, json, readBody }) => {
    if (path !== "/api/nyx/facts" && path !== "/api/nyx/capture") return PASS;
    if (path === "/api/nyx/facts") {
      if (method !== "GET") return json(res, 405, { error: "Use GET." });
      const subject = url.searchParams.get("subject") ?? "";
      const query = url.searchParams.get("q") ?? "";
      const facts = subject ? store.bySubject(subject) : query ? store.search(query) : store.facts();
      return json(res, 200, { facts, count: facts.length });
    }
    if (method !== "POST") return json(res, 405, { error: "Use POST." });
    const body: unknown = await readBody(req, 32_768);
    const record = isRecord(body) ? body : null;
    const text = typeof record?.text === "string" ? record.text : "";
    const source = typeof record?.source === "string" ? record.source : "api";
    if (!text.trim()) return json(res, 400, { error: "Send text to capture." });
    const facts = store.capture(text, source);
    try {
      store.save();
    } catch {
      return json(res, 200, { facts, saved: false });
    }
    return json(res, 200, { facts, saved: true });
  };
}
