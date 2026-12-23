import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  approveDraft,
  getMetrics,
  listDrafts,
  listLeads,
  rejectDraft,
  setGrowthToken,
  setGrowthUrl,
} from "./growth-client";

const draft = {
  id: "d1",
  kind: "post",
  title: "Launch note",
  body: "Hello",
  status: "pending",
  createdAt: "2026-12-23T00:00:00Z",
  claimFlags: [],
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

beforeEach(() => {
  const store = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("growth-client", () => {
  it("lists drafts from the configured base URL, trailing slash trimmed", async () => {
    setGrowthUrl("https://growth.example.com/");
    const fetchMock = vi.fn(async (_url: URL, _init?: RequestInit) => jsonResponse({ drafts: [draft] }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(listDrafts()).resolves.toEqual([draft]);
    expect(String(fetchMock.mock.calls[0]?.[0])).toBe("https://growth.example.com/api/drafts");
  });

  it("approves and rejects with the bearer token, never in the body", async () => {
    setGrowthUrl("https://growth.example.com");
    setGrowthToken("secret-token");
    const fetchMock = vi.fn(async (_url: URL, _init?: RequestInit) => jsonResponse({ draft: { ...draft, status: "approved" } }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(approveDraft("d1")).resolves.toMatchObject({ status: "approved" });
    await rejectDraft("d1");
    const [approveInit, rejectInit] = fetchMock.mock.calls.map((call) => call[1]!);
    expect(approveInit!.method).toBe("POST");
    expect(JSON.parse(String(approveInit!.body))).toEqual({ id: "d1", action: "approve" });
    expect(JSON.parse(String(rejectInit!.body))).toEqual({ id: "d1", action: "reject" });
    expect(approveInit!.headers).toMatchObject({ authorization: "Bearer secret-token" });
    expect(String(approveInit!.body)).not.toContain("secret-token");
  });

  it("reads metrics summary and leads", async () => {
    setGrowthUrl("https://growth.example.com");
    const fetchMock = vi.fn(async (url: URL) =>
      String(url).endsWith("/api/metrics")
        ? jsonResponse({ summary: { posts: 3, views: 10, clicks: 2, signups: 1 }, events: [{}] })
        : jsonResponse({ leads: [{ id: "l1", name: "Asha", score: 80, stage: "new" }] }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(getMetrics()).resolves.toEqual({
      summary: { posts: 3, views: 10, clicks: 2, signups: 1 },
      events: [{}],
    });
    await expect(listLeads()).resolves.toEqual([{ id: "l1", name: "Asha", score: 80, stage: "new" }]);
  });

  it("fails gracefully when unconfigured, offline, or unauthorized", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({})));
    await expect(listDrafts()).rejects.toThrow(/not configured/);

    setGrowthUrl("https://growth.example.com");
    setGrowthToken("secret-token");
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("fetch failed"); }));
    await expect(listDrafts()).rejects.toThrow(/offline/);

    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({}, 401)));
    const error = await approveDraft("d1").then(
      () => null,
      (cause: unknown) => (cause instanceof Error ? cause : new Error(String(cause))),
    );
    expect(error?.message).toMatch(/admin token/);
    expect(error?.message).not.toContain("secret-token");
  });
});
