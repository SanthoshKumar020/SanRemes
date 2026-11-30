import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { httpUp, waitForHttp } from "./dev-all.mjs";

const ROOT = new URL("../", import.meta.url);

function listen() {
  return new Promise((resolve) => {
    const server = createServer((_request, response) => {
      response.writeHead(200, { "content-type": "text/plain" });
      response.end("ok");
    });
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (typeof address !== "object" || !address) throw new Error("no address");
      resolve({ url: `http://127.0.0.1:${address.port}/`, close: () => new Promise((done) => server.close(() => done())) });
    });
  });
}

describe("dev:all readiness", () => {
  it("sees a port answer once its server is up, and nothing while it is down", async () => {
    const { url, close } = await listen();
    try {
      expect(await httpUp(url)).toBe(true);
      expect(await waitForHttp(url, 5_000)).toBe(true);
    } finally {
      await close();
    }
    expect(await httpUp(url, 200)).toBe(false);
    expect(await waitForHttp(url, 300, 100)).toBe(false);
  });

  it("starts the server, the page and the desktop shell with one command", () => {
    const packageJson = JSON.parse(readFileSync(new URL("package.json", ROOT), "utf8"));
    expect(packageJson.scripts["dev:all"]).toBe("node scripts/dev-all.mjs");
    expect(packageJson.scripts["dev:desktop"]).toBe(
      "node scripts/prepare-cloudflared.mjs --current && electron .",
    );
    for (const installer of ["install.sh", "install.ps1"]) {
      const script = readFileSync(new URL(installer, ROOT), "utf8");
      expect(script).toContain("pnpm dev:all");
      expect(script).not.toContain("pnpm dev:desktop");
    }
  });
});
