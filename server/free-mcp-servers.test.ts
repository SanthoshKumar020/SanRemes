import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

type CatalogServer = {
  args?: string[];
  auth: string;
  command?: string;
  free: boolean;
  gated: boolean;
  id: string;
  kind: string;
  name: string;
  notes: string;
  setup: string;
  transport: string;
  unlimited: boolean;
  url?: string;
};

function loadCatalog(): { note: string; servers: CatalogServer[]; updated: string; version: string } {
  return JSON.parse(readFileSync(join(process.cwd(), "server", "free-mcp-servers.json"), "utf8"));
}

const EXPECTED_IDS = [
  "github",
  "notion",
  "slack",
  "google-gmail",
  "google-drive",
  "google-docs",
  "google-sheets",
  "google-slides",
  "google-calendar",
  "google-chat",
  "google-tasks",
  "google-people",
  "figma",
  "blender",
];

describe("free MCP server catalog", () => {
  it("parses, carries a semver version and a date, and states the no-triggers limit up front", () => {
    const catalog = loadCatalog();
    expect(catalog.version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(catalog.updated).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(catalog.note).toContain("no triggers");
    expect(catalog.servers.length).toBeGreaterThan(0);
  });

  it("has exactly the curated set, each with a unique id and complete fields", () => {
    const catalog = loadCatalog();
    const ids = catalog.servers.map((server) => server.id);
    expect([...ids].sort()).toEqual([...EXPECTED_IDS].sort());
    expect(new Set(ids).size).toBe(ids.length);
    for (const server of catalog.servers) {
      expect(server.name.trim()).not.toBe("");
      expect(["remote", "local"]).toContain(server.kind);
      expect(["http", "stdio"]).toContain(server.transport);
      expect(typeof server.auth).toBe("string");
      expect(typeof server.free).toBe("boolean");
      expect(typeof server.unlimited).toBe("boolean");
      expect(typeof server.gated).toBe("boolean");
      expect(server.notes.trim()).not.toBe("");
      expect(server.setup.trim()).not.toBe("");
    }
  });

  it("lists remote servers as https URLs and local servers as a command with arguments", () => {
    const catalog = loadCatalog();
    for (const server of catalog.servers) {
      if (server.kind === "remote") {
        expect(server.transport).toBe("http");
        expect(server.url).toMatch(/^https:\/\//);
        expect(() => new URL(server.url as string)).not.toThrow();
        expect(server.command).toBeUndefined();
      } else {
        expect(server.transport).toBe("stdio");
        expect(server.command?.trim()).not.toBe("");
        expect(server.args?.length).toBeGreaterThan(0);
        expect(server.url).toBeUndefined();
      }
    }
  });

  it("marks Figma gated and capped, never as an unlimited working connection", () => {
    const catalog = loadCatalog();
    const figma = catalog.servers.find((server) => server.id === "figma");
    expect(figma).toBeDefined();
    expect(figma?.gated).toBe(true);
    expect(figma?.unlimited).toBe(false);
    expect(figma?.notes).toContain("GATED");
  });

  it("wires Blender as a local stdio server started with uvx", () => {
    const catalog = loadCatalog();
    const blender = catalog.servers.find((server) => server.id === "blender");
    expect(blender).toBeDefined();
    expect(blender?.kind).toBe("local");
    expect(blender?.command).toBe("uvx");
    expect(blender?.args).toContain("mcp-for-blender");
    expect(blender?.free).toBe(true);
    expect(blender?.unlimited).toBe(true);
  });

  it("keeps every Google Workspace server on Google's own mcp host pattern", () => {
    const catalog = loadCatalog();
    const google = catalog.servers.filter((server) => server.id.startsWith("google-"));
    expect(google.length).toBe(9);
    for (const server of google) {
      expect(server.url).toMatch(/^https:\/\/[a-z]+mcp\.googleapis\.com\/mcp\/v1$|^https:\/\/people\.googleapis\.com\/mcp\/v1$/);
      expect(server.notes).toContain("24 Nov 2026");
    }
  });
});
