import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { isRemoteMcpServer, parseStoredMcpServer } from "../mcp-registry.ts";
import {
  CRAFT_ANYTHING_ID,
  CRAFT_ANYTHING_NOT_INSTALLED,
  CRAFT_ANYTHING_RELEASES_URL,
  craftAnythingBinaryName,
  craftAnythingMcpArgs,
  craftAnythingMcpServer,
  craftAnythingStatus,
  findCraftAnythingBinary,
  type BinaryProbe,
} from "./craft-anything.ts";

const okProbe: BinaryProbe = () => ({ status: 0, stdout: "craft-anything-cli 0.6.1\n" });
const failProbe: BinaryProbe = () => ({ status: null, stdout: "" });
const pathProbe: BinaryProbe = (command) => (command === "which" ? { status: 0, stdout: "/usr/local/bin/craft-anything-cli\n" } : { status: 0, stdout: "" });

describe("craftAnythingBinaryName", () => {
  it("names the Windows binary with .exe", () => {
    expect(craftAnythingBinaryName("win32")).toBe("craft-anything-cli.exe");
    expect(craftAnythingBinaryName("linux")).toBe("craft-anything-cli");
  });
});

describe("findCraftAnythingBinary", () => {
  it("returns null when the binary is nowhere to be found", () => {
    expect(findCraftAnythingBinary(undefined, {}, failProbe)).toBeNull();
  });

  it("finds the binary on PATH", () => {
    expect(findCraftAnythingBinary(undefined, {}, pathProbe)).toBe("craft-anything-cli");
  });

  it("prefers the environment override over PATH", () => {
    const here = fileURLToPath(new URL("./craft-anything.ts", import.meta.url));
    expect(findCraftAnythingBinary(undefined, { SANREMES_CRAFT_ANYTHING: here }, pathProbe)).toBe(here);
  });
});

describe("craftAnythingStatus", () => {
  it("refuses in plain words when the binary is missing, and names where to get it", () => {
    const status = craftAnythingStatus(null);
    expect(status.available).toBe(false);
    expect(status.reason).toBe(CRAFT_ANYTHING_NOT_INSTALLED);
    expect(status.reason).toContain(CRAFT_ANYTHING_RELEASES_URL);
    expect(status.reason).toContain("1.97");
  });

  it("refuses when the binary does not answer --help", () => {
    const status = craftAnythingStatus("craft-anything-cli", failProbe);
    expect(status.available).toBe(false);
    expect(status.reason).toContain("did not answer --help");
  });

  it("is available when the binary answers --help", () => {
    expect(craftAnythingStatus("craft-anything-cli", okProbe)).toEqual({ available: true, reason: "" });
  });
});

describe("craftAnythingMcpArgs", () => {
  it("serves restricted by default, with no web or capture tools", () => {
    expect(craftAnythingMcpArgs()).toEqual(["mcp", "--restricted"]);
  });

  it("opts web and capture tools in only when asked", () => {
    expect(craftAnythingMcpArgs({ allowWeb: true, allowCapture: true, allTools: true })).toEqual([
      "mcp",
      "--restricted",
      "--all-tools",
      "--allow-web",
      "--allow-capture",
    ]);
  });
});

describe("craftAnythingMcpServer", () => {
  it("builds a stdio spec that the existing stored-server parser accepts unchanged", () => {
    const spec = craftAnythingMcpServer("craft-anything-cli");
    expect(spec.command).toBe("craft-anything-cli");
    expect(spec.args).toEqual(["mcp", "--restricted"]);
    expect(spec.env).toEqual({});
    const parsed = parseStoredMcpServer(CRAFT_ANYTHING_ID, spec);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(isRemoteMcpServer(parsed.server)).toBe(false);
      if (!isRemoteMcpServer(parsed.server)) {
        expect(parsed.server.command).toBe("craft-anything-cli");
        expect(parsed.server.args).toEqual(["mcp", "--restricted"]);
      }
    }
  });

  it("accepts an explicit binary path with web tools opted in", () => {
    const parsed = parseStoredMcpServer(CRAFT_ANYTHING_ID, craftAnythingMcpServer("/opt/craft-anything-cli", { allowWeb: true }));
    expect(parsed.ok).toBe(true);
    if (parsed.ok && !isRemoteMcpServer(parsed.server)) expect(parsed.server.args).toContain("--allow-web");
  });
});
