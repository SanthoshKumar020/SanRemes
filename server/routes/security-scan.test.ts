import { describe, expect, it, vi } from "vitest";

import type { SecurityScanHost } from "../security-scan/host.ts";
import { createSecurityScanRoutes } from "./security-scan.ts";
import { PASS, type RouteHandler } from "./table.ts";

const report = { scannedAt: null, sources: [], mode: "warn" as const };

function fakeHost(overrides: Partial<SecurityScanHost> = {}): SecurityScanHost {
  return {
    store: undefined as never,
    scanServer: vi.fn(async () => ({ ok: true as const, findings: 2 })),
    scanSkill: vi.fn(async () => ({ ok: true as const, findings: 0 })),
    scanAll: vi.fn(async () => ({ servers: 1, skills: 0 })),
    report: () => report,
    inboxRows: () => [],
    dismiss: vi.fn(() => true),
    dismissRow: vi.fn(() => true),
    readRow: vi.fn(() => true),
    markRead: vi.fn(() => true),
    markAllRead: vi.fn(() => 0),
    setMode: vi.fn(() => undefined),
    activationCheck: vi.fn(async () => ({ allowed: true as const, mode: "warn" as const, worst: null, findings: 0, scanned: false })),
    ...overrides,
  };
}

interface Sent { status: number; body: unknown }
function harness(host: SecurityScanHost) {
  const handler = createSecurityScanRoutes({ host });
  const sent: Sent[] = [];
  const ctx = (path: string, method: string, body?: unknown): Parameters<RouteHandler>[0] => ({
    req: { headers: {} },
    res: {},
    url: new URL(`http://127.0.0.1${path}`),
    path,
    method,
    auth: { kind: "loopback", trust: "service" },
    json: (_res: unknown, status: number, value: unknown) => { sent.push({ status, body: value }); },
    readBody: async () => body ?? {},
  } as unknown as Parameters<RouteHandler>[0]);
  return { handler, sent, ctx };
}

describe("createSecurityScanRoutes", () => {
  it("GET /api/security-scan returns the report", async () => {
    const { handler, sent, ctx } = harness(fakeHost());
    await handler(ctx("/api/security-scan", "GET"));
    expect(sent).toEqual([{ status: 200, body: report }]);
  });

  it("POST /api/security-scan/run scans one server and returns its result", async () => {
    const host = fakeHost();
    const { handler, sent, ctx } = harness(host);
    await handler(ctx("/api/security-scan/run", "POST", { server: "githab" }));
    expect(host.scanServer).toHaveBeenCalledWith("githab");
    expect(sent[0]?.status).toBe(200);
    expect(sent[0]?.body).toMatchObject({ ok: true, findings: 2 });
  });

  it("POST /api/security-scan/run with no target starts a background scan-all", async () => {
    const host = fakeHost();
    const { handler, sent, ctx } = harness(host);
    await handler(ctx("/api/security-scan/run", "POST", {}));
    expect(host.scanAll).toHaveBeenCalled();
    expect(sent[0]?.status).toBe(202);
    expect(sent[0]?.body).toMatchObject({ started: true });
  });

  it("POST /api/security-scan/run refuses a skill without its bot, and a server plus a skill together", async () => {
    const { handler, sent, ctx } = harness(fakeHost());
    await handler(ctx("/api/security-scan/run", "POST", { skill: "notes" }));
    expect(sent[0]?.status).toBe(400);
    await handler(ctx("/api/security-scan/run", "POST", { server: "a", skill: "b", botId: "c" }));
    expect(sent[1]?.status).toBe(400);
  });

  it("POST /api/security-scan/mode sets the mode and returns the report, and rejects anything else", async () => {
    const host = fakeHost();
    const { handler, sent, ctx } = harness(host);
    await handler(ctx("/api/security-scan/mode", "POST", { mode: "block" }));
    expect(host.setMode).toHaveBeenCalledWith("block");
    expect(sent[0]?.status).toBe(200);
    await handler(ctx("/api/security-scan/mode", "POST", { mode: "maybe" }));
    expect(sent[1]?.status).toBe(400);
    await handler(ctx("/api/security-scan/mode", "GET"));
    expect(sent[2]?.status).toBe(405);
  });

  it("POST /api/security-scan/dismiss dismisses and returns the report, 404 when already gone", async () => {
    const host = fakeHost({ dismiss: vi.fn(() => false) });
    const { handler, sent, ctx } = harness(host);
    await handler(ctx("/api/security-scan/dismiss", "POST", { source: "mcp:gone" }));
    expect(sent[0]?.status).toBe(404);
    const open = fakeHost();
    const second = harness(open);
    await second.handler(second.ctx("/api/security-scan/dismiss", "POST", { source: "mcp:githab", finding: "typosquat::" }));
    expect(open.dismiss).toHaveBeenCalledWith("mcp:githab", "typosquat::");
    expect(second.sent[0]?.status).toBe(200);
  });

  it("declines other paths and wrong methods", async () => {
    const { handler, sent, ctx } = harness(fakeHost());
    expect(await handler(ctx("/api/other", "GET"))).toBe(PASS);
    await handler(ctx("/api/security-scan", "POST", {}));
    expect(sent[0]?.status).toBe(405);
  });
});
