// A plugin folder: the Hermes-shaped alias over a SanRemes template folder.
//   plugin.json              the manifest: name, description, the MCP tools it needs, its skills
//   mcp.json                 the client config that runs this plugin over SanRemes-as-MCP-server
//   bot.md | team.md         the template itself (BotMRR Markdown v2, the only gate)
//   skills/<name>/SKILL.md  each skill the manifest names
// plugin.json annotates; it never replaces the package gate. A folder without
// bot.md/team.md is refused whatever its plugin.json says, and a manifest that
// names a skill the folder does not hold is refused too.
import { z } from "zod";

import { PackageFormatError, type PackageDocument } from "./package-format.ts";
import type { TemplateScope } from "./share-card.ts";
import { isSkillName } from "./skill-md.ts";
import { readShareFolder, writeShareFolder, type ShareFolderFiles } from "./share-folder.ts";

export const PLUGIN_FORMAT = "sanremes.plugin" as const;
export const PLUGIN_VERSION = 1 as const;

const toolNameSchema = z.string().regex(/^[a-z][a-z0-9_]*$/, { message: "must be a lowercase tool name" });
const skillNameSchema = z.string().refine(isSkillName, { message: "must be a valid skill name" });

const pluginManifestSchema = z.object({
  format: z.literal(PLUGIN_FORMAT),
  version: z.literal(PLUGIN_VERSION),
  name: z.string().min(1).max(100),
  description: z.string().max(4000).optional(),
  /** MCP server tools the plugin needs; omitted means the server's own default surface. */
  tools: z.array(toolNameSchema).max(200).optional(),
  skills: z.array(skillNameSchema).max(120).optional(),
});

export type PluginManifest = z.output<typeof pluginManifestSchema>;

export function parsePluginManifest(value: unknown): PluginManifest {
  const parsed = pluginManifestSchema.safeParse(value);
  if (!parsed.success) {
    throw new PackageFormatError("invalid", `plugin.json: ${parsed.error.issues[0]?.message ?? "is not a valid plugin manifest"}`);
  }
  return parsed.data;
}

function pluginKey(name: string): string {
  return name.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48) ||
    "sanremes-plugin";
}

export function pluginManifestFor(document: PackageDocument): PluginManifest {
  const pkg = document.package;
  const description = pkg.tagline ?? pkg.summary;
  return {
    format: PLUGIN_FORMAT,
    version: PLUGIN_VERSION,
    name: pkg.name,
    ...(description ? { description } : {}),
    ...(pkg.skills?.entries.length ? { skills: pkg.skills.entries.map((skill) => skill.name) } : {}),
  };
}

export interface McpServerEntry {
  command: string;
  args: string[];
  env?: Record<string, string>;
}

/** The client config for driving this plugin over SanRemes-as-MCP-server: the
 * manifest's tools become the server's include filter, so the client sees
 * only what the plugin asked for. */
export function mcpJsonForPlugin(manifest: PluginManifest): { mcpServers: Record<string, McpServerEntry> } {
  return {
    mcpServers: {
      [pluginKey(manifest.name)]: {
        command: "sanremes",
        args: ["mcp"],
        ...(manifest.tools?.length ? { env: { SANREMES_MCP_TOOLS: manifest.tools.join(",") } } : {}),
      },
    },
  };
}

/** The folder for a package, plus its plugin manifest and client config. */
export function writePluginFolder(document: PackageDocument, scope: TemplateScope): Record<string, string | Uint8Array> {
  const manifest = pluginManifestFor(document);
  return {
    ...writeShareFolder(document, scope),
    "plugin.json": `${JSON.stringify(manifest, null, 2)}\n`,
    "mcp.json": `${JSON.stringify(mcpJsonForPlugin(manifest), null, 2)}\n`,
  };
}

/** A plugin.json beside bot.md/team.md must agree with the folder it sits in,
 * or the import is refused. Returns null when the folder carries no plugin.json. */
export function validatePluginManifest(files: ShareFolderFiles, document: PackageDocument): PluginManifest | null {
  const raw = files["plugin.json"];
  if (raw === undefined) return null;
  const text = typeof raw === "string" ? raw : new TextDecoder("utf-8", { fatal: false }).decode(raw);
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new PackageFormatError("invalid", "plugin.json is not valid JSON");
  }
  const manifest = parsePluginManifest(value);
  const skills = new Set(document.package.skills?.entries.map((skill) => skill.name) ?? []);
  for (const skill of manifest.skills ?? []) {
    if (!skills.has(skill)) throw new PackageFormatError("invalid", `plugin.json names the skill ${skill}, but the folder does not hold it.`);
  }
  return manifest;
}

/** A folder carrying plugin.json, read through the same gate as any template
 * folder: the package document decides, the manifest only annotates. */
export function readPluginFolder(files: ShareFolderFiles): {
  kind: "package";
  scope: TemplateScope;
  document: PackageDocument;
  manifest: PluginManifest;
} | null {
  if (files["plugin.json"] === undefined) return null;
  const folder = readShareFolder(files);
  if (folder.kind !== "package") return null;
  const manifest = validatePluginManifest(files, folder.document);
  if (manifest === null) return null;
  return { kind: "package", scope: folder.scope, document: folder.document, manifest };
}
