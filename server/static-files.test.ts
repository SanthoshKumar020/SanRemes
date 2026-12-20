import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import type { ServerResponse } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";

import { serveStatic } from "./static-files.ts";

const dir = mkdtempSync(join(tmpdir(), "sanremes-static-"));
writeFileSync(join(dir, "index.html"), "app");
writeFileSync(join(dir, "rail.html"), "rail");
mkdirSync(join(dir, "companion"));
writeFileSync(join(dir, "companion", "index.html"), "companion");
mkdirSync(join(dir, "freefall"));
writeFileSync(join(dir, "freefall", "index.html"), "freefall");
writeFileSync(join(dir, "freefall", "app.js"), "freefall-js");
mkdirSync(join(dir, "jarvis"));
writeFileSync(join(dir, "jarvis", "index.html"), "jarvis");
mkdirSync(join(dir, "remote"));
writeFileSync(join(dir, "remote", "index.html"), "remote");
writeFileSync(join(dir, "remote", "app.js"), "remote-js");
writeFileSync(join(dir, "remote", "manifest.webmanifest"), "{}");
mkdirSync(join(dir, "assets"));
writeFileSync(join(dir, "assets", "rail-1a2b.js"), "js");
afterAll(() => rmSync(dir, { recursive: true, force: true }));

function get(path: string, staticDir: string = dir) {
  const answer: { status?: number; headers: Record<string, string>; body?: string } = { headers: {} };
  const res = {
    writeHead(status: number, headers: Record<string, string>) { answer.status = status; answer.headers = headers; return res; },
    end(data: Buffer) { answer.body = String(data); },
  } as unknown as ServerResponse;
  return { served: serveStatic(res, path, staticDir), ...answer };
}

describe("serveStatic", () => {
  it("answers the window's rail with its own small page, never cached", () => {
    const rail = get("/rail");
    expect(rail.body).toBe("rail");
    expect(rail.headers).toMatchObject({ "content-type": "text/html", "cache-control": "no-cache", "x-frame-options": "DENY" });
  });

  it("answers the phone companion at its own address", () => {
    expect(get("/companion").body).toBe("companion");
    expect(get("/companion/").body).toBe("companion");
    expect(get("/companion/index.html").body).toBe("companion");
  });

  it("answers the freefall and jarvis pages at their own addresses, never the app", () => {
    expect(get("/freefall").body).toBe("freefall");
    expect(get("/freefall/").body).toBe("freefall");
    expect(get("/freefall/index.html").body).toBe("freefall");
    const js = get("/freefall/app.js");
    expect(js.body).toBe("freefall-js");
    expect(js.headers["content-type"]).toBe("text/javascript");
    expect(get("/jarvis").body).toBe("jarvis");
    expect(get("/jarvis/").body).toBe("jarvis");
  });

  it("answers the phone remote PWA at its own address, with its script and manifest", () => {
    expect(get("/remote").body).toBe("remote");
    expect(get("/remote/").body).toBe("remote");
    expect(get("/remote/index.html").body).toBe("remote");
    const js = get("/remote/app.js");
    expect(js.body).toBe("remote-js");
    expect(js.headers["content-type"]).toBe("text/javascript");
    expect(get("/remote/manifest.webmanifest").headers["content-type"]).toBe("application/manifest+json");
  });

  it("answers the app's paths with the app, and keeps hashed assets for good", () => {
    expect(get("/").body).toBe("app");
    expect(get("/settings").body).toBe("app");
    expect(get("/rail/more").body).toBe("app");
    expect(get("/assets/rail-1a2b.js").headers["cache-control"]).toBe("public, max-age=31536000, immutable");
  });

  it("answers a shipped sample as a CSV, never as the app page", () => {
    mkdirSync(join(dir, "samples"));
    writeFileSync(join(dir, "samples", "messy-sales.csv"), "order_id,date\n1001,2026-11-02\n");
    const sample = get("/samples/messy-sales.csv");
    expect(sample.body).toBe("order_id,date\n1001,2026-11-02\n");
    expect(sample.headers["content-type"]).toBe("text/csv");
    const missing = get("/samples/no-such.csv");
    expect(missing.body).toBe("app");
    expect(missing.headers["content-type"]).toBe("text/html");
  });
});
