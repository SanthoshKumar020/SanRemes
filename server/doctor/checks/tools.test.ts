import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { context, dataFolder } from "../../testing/doctor-folders.ts";
import { toolsCheck } from "./tools.ts";

const config = (data: string, value: unknown) => writeFileSync(join(data, "config.json"), JSON.stringify(value));
const stdio = (command: string, extra: Record<string, unknown> = {}) => ({ command, ...extra });
const remote = (extra: Record<string, unknown> = {}) => ({ type: "http", url: "https://example.com/mcp", ...extra });

describe("tools check", () => {
  it("is ok with no settings, no servers, and with servers switched off", () => {
    const data = dataFolder();
    expect(toolsCheck().check(context(data))).toMatchObject({ status: "ok", summary: "None configured." });
    config(data, {});
    expect(toolsCheck().check(context(data))).toMatchObject({ status: "ok", summary: "None configured." });
    config(data, { mcpServers: { notes: stdio(process.execPath, { enabled: false }) } });
    expect(toolsCheck().check(context(data))).toMatchObject({ status: "ok" });
  });

  it("is ok when a local server's program is installed, by path and by PATH", () => {
    const data = dataFolder();
    config(data, { mcpServers: { notes: stdio(process.execPath) } });
    expect(toolsCheck().check(context(data))).toMatchObject({ status: "ok" });
    const bin = join(data, "bin");
    mkdirSync(bin);
    writeFileSync(join(bin, "my-mcp"), "#!/bin/sh\n");
    config(data, { mcpServers: { notes: stdio("my-mcp") } });
    expect(toolsCheck({ path: bin }).check(context(data))).toMatchObject({ status: "ok" });
  });

  it("fails for a local server whose program is missing, and points at MCP servers", () => {
    const data = dataFolder();
    config(data, { mcpServers: { notes: stdio("/definitely/not/a/program") } });
    const missing = toolsCheck().check(context(data));
    expect(missing).toMatchObject({ status: "problem" });
    expect(missing.fixable).toBeFalsy();
    expect(missing.summary).toContain("notes runs /definitely/not/a/program");
    expect(missing.instruction).toContain("Plugins → MCP servers");
    config(data, { mcpServers: { notes: stdio("no-such-mcp-program") } });
    expect(toolsCheck({ path: join(data, "empty-bin") }).check(context(data))).toMatchObject({ status: "problem" });
  });

  it("fails for an entry that is not a valid MCP server, and names only the broken one", () => {
    const data = dataFolder();
    config(data, { mcpServers: { notes: stdio(process.execPath), broken: { command: 42 } } });
    const finding = toolsCheck().check(context(data));
    expect(finding).toMatchObject({ status: "problem" });
    expect(finding.summary).toContain("broken is not a valid MCP server");
    expect(finding.summary).not.toContain("notes runs");
  });

  it("does not fail remote servers, another computer's servers, or switched-off ones", () => {
    const data = dataFolder();
    config(data, { mcpServers: {
      docs: remote(),
      elsewhere: stdio("/definitely/not/a/program", { runsOn: { environmentId: "other-pc", label: "Other PC" } }),
      off: stdio("/definitely/not/a/program", { enabled: false }),
    } });
    const finding = toolsCheck().check(context(data));
    expect(finding).toMatchObject({ status: "ok" });
    expect(finding.summary).toContain("1 remote server not checked");
    expect(finding.summary).toContain("1 on another computer");
    expect(finding.summary).toContain("1 switched off");
  });

  it("fails when the settings cannot be read, and points at the settings file", () => {
    const data = dataFolder();
    writeFileSync(join(data, "config.json"), "[]");
    const finding = toolsCheck().check(context(data));
    expect(finding).toMatchObject({ status: "problem" });
    expect(finding.instruction).toContain("Settings file check");
  });
});
