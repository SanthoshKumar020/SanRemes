import { describe, expect, it } from "vitest";

import { parsePackageDocument, type PackageDocument } from "./package-format.ts";
import {
  mcpJsonForPlugin,
  parsePluginManifest,
  readPluginFolder,
  validatePluginManifest,
  writePluginFolder,
} from "./plugin-format.ts";

const skill = (name: string) => `---\nname: ${name}\ndescription: ${name} steps.\n---\n\n# ${name}\n`;

function oneBot(): PackageDocument {
  return parsePackageDocument({
    format: "sanremes.package", version: 2,
    package: {
      id: "helper", release: "1.0.0", name: "Helper", tagline: "Answers questions.", summary: "A helpful bot.", category: "Community",
      author: { name: "SanRemes user" }, license: "Unspecified", outcomes: ["Answers."], setupMinutes: 2,
      requirements: { apps: [], capabilities: [] },
      team: { name: "Helper" },
      agents: [{ key: "helper", name: "Helper", soul: "Be brief.", appearance: { color: "blue" }, skills: ["triage"] }],
      skills: { version: 1, entries: [{ name: "triage", description: "triage steps.", instructions: skill("triage") }] },
    },
  });
}

describe("writePluginFolder / readPluginFolder", () => {
  it("writes plugin.json + mcp.json beside bot.md and the skills, and reads them back", () => {
    const files = writePluginFolder(oneBot(), "bot");
    expect(JSON.parse(files["plugin.json"] as string)).toEqual({
      format: "sanremes.plugin",
      version: 1,
      name: "Helper",
      description: "Answers questions.",
      skills: ["triage"],
    });
    expect(JSON.parse(files["mcp.json"] as string)).toEqual({
      mcpServers: { helper: { command: "sanremes", args: ["mcp"] } },
    });
    expect(files["bot.md"]).toBeTypeOf("string");
    expect(files["skills/triage/SKILL.md"]).toBe(skill("triage"));

    const read = readPluginFolder(files);
    expect(read?.kind).toBe("package");
    expect(read?.manifest.name).toBe("Helper");
    expect(read?.manifest.skills).toEqual(["triage"]);
    expect(read?.document.package.name).toBe("Helper");
  });

  it("returns null when the folder carries no plugin.json", () => {
    const files = writePluginFolder(oneBot(), "bot");
    delete files["plugin.json"];
    expect(readPluginFolder(files)).toBeNull();
  });

  it("refuses a manifest that names a skill the folder does not hold", () => {
    const files = writePluginFolder(oneBot(), "bot");
    files["plugin.json"] = JSON.stringify({
      format: "sanremes.plugin", version: 1, name: "Helper", skills: ["missing-skill"],
    });
    expect(() => readPluginFolder(files)).toThrow("plugin.json names the skill missing-skill");
  });

  it("refuses plugin.json that is not JSON, and a folder with no bot.md", () => {
    const files = writePluginFolder(oneBot(), "bot");
    files["plugin.json"] = "{not json";
    expect(() => readPluginFolder(files)).toThrow("plugin.json is not valid JSON");

    const noManifest = writePluginFolder(oneBot(), "bot");
    delete noManifest["bot.md"];
    expect(() => readPluginFolder(noManifest)).toThrow();
  });

  it("returns null from validatePluginManifest when there is no plugin.json", () => {
    const files = writePluginFolder(oneBot(), "bot");
    delete files["plugin.json"];
    expect(validatePluginManifest(files, oneBot())).toBeNull();
  });
});

describe("mcpJsonForPlugin", () => {
  it("turns listed tools into the server's include filter, and omits env otherwise", () => {
    const withTools = mcpJsonForPlugin({
      format: "sanremes.plugin", version: 1, name: "Helper Bot", tools: ["list_bots", "send_bot_message"],
    });
    expect(withTools).toEqual({
      mcpServers: { "helper-bot": { command: "sanremes", args: ["mcp"], env: { SANREMES_MCP_TOOLS: "list_bots,send_bot_message" } } },
    });
    const withoutTools = mcpJsonForPlugin({ format: "sanremes.plugin", version: 1, name: "Helper" });
    expect(withoutTools.mcpServers.helper.env).toBeUndefined();
  });
});

describe("parsePluginManifest", () => {
  it("refuses the wrong format, version and tool names", () => {
    expect(() => parsePluginManifest({ format: "other", version: 1, name: "x" })).toThrow("plugin.json");
    expect(() => parsePluginManifest({ format: "sanremes.plugin", version: 2, name: "x" })).toThrow("plugin.json");
    expect(() => parsePluginManifest({ format: "sanremes.plugin", version: 1, name: "x", tools: ["List_Bots"] })).toThrow("plugin.json");
    expect(parsePluginManifest({ format: "sanremes.plugin", version: 1, name: "x" }).name).toBe("x");
  });
});
