// Craft Anything (storytold/craft-anything, MIT OR Apache-2.0) as an optional MCP
// toolset: the `craft-anything-cli mcp` server, launched only when the person
// installs it. The binary is never bundled and never installed by this code.
// Attribution and the study notes live in third_party/craft-anything/README.md.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";

import type { StdioMcpSpec } from "../contracts.ts";

export const CRAFT_ANYTHING_ID = "craft-anything";
export const CRAFT_ANYTHING_REPO_URL = "https://github.com/storytold/craft-anything";
export const CRAFT_ANYTHING_RELEASES_URL = `${CRAFT_ANYTHING_REPO_URL}/releases`;
export const CRAFT_ANYTHING_MIN_RUST = "1.97";
export const CRAFT_ANYTHING_NOT_INSTALLED =
  `Craft Anything is not installed on this machine, so its tools are unavailable. Download a prebuilt craft-anything-cli binary from ${CRAFT_ANYTHING_RELEASES_URL} (or build it with Rust ${CRAFT_ANYTHING_MIN_RUST} or newer: cargo install --path apps/craft-anything-cli), put it on PATH, and try again.`;

export function craftAnythingBinaryName(platform: NodeJS.Platform = process.platform): string {
  return platform === "win32" ? "craft-anything-cli.exe" : "craft-anything-cli";
}

export type BinaryProbe = (command: string, args: readonly string[]) => { status: number | null; stdout: string };

function defaultBinaryProbe(command: string, args: readonly string[]): { status: number | null; stdout: string } {
  try {
    const result = spawnSync(command, [...args], { timeout: 10_000, encoding: "utf8", windowsHide: true });
    return { status: result.status, stdout: typeof result.stdout === "string" ? result.stdout : "" };
  } catch {
    return { status: null, stdout: "" };
  }
}

/** Where the craft-anything-cli binary is: a configured path, an environment override, or PATH. */
export function findCraftAnythingBinary(configPath?: string, env: NodeJS.ProcessEnv = process.env, probe: BinaryProbe = defaultBinaryProbe): string | null {
  if (configPath?.trim() && existsSync(configPath.trim())) return configPath.trim();
  if (env.SANREMES_CRAFT_ANYTHING?.trim() && existsSync(env.SANREMES_CRAFT_ANYTHING.trim())) return env.SANREMES_CRAFT_ANYTHING.trim();
  const name = craftAnythingBinaryName();
  const lookup = process.platform === "win32" ? "where" : "which";
  const result = probe(lookup, [name]);
  if (result.status === 0 && result.stdout.trim()) return name;
  return null;
}

export function craftAnythingStatus(binary: string | null, probe: BinaryProbe = defaultBinaryProbe): { available: boolean; reason: string } {
  if (!binary) return { available: false, reason: CRAFT_ANYTHING_NOT_INSTALLED };
  const result = probe(binary, ["--help"]);
  if (result.status !== 0) return { available: false, reason: `The craft-anything-cli binary at ${binary} did not answer --help, so it cannot be used. Reinstall it from ${CRAFT_ANYTHING_RELEASES_URL}.` };
  return { available: true, reason: "" };
}

export interface CraftAnythingMcpOptions {
  /** List every tool instead of the Essentials plus enabled toolsets. */
  allTools?: boolean;
  /** Turn on web tools (web_site_open) in restricted mode. */
  allowWeb?: boolean;
  /** Turn on capture tools (web_site_capture, web_page_states_capture) in restricted mode. */
  allowCapture?: boolean;
}

/** The argv for `craft-anything-cli mcp`. Restricted mode is the default: upstream turns off
 * machine-acting tools, and web and capture tools stay off unless the person opts in.
 * (https://github.com/storytold/craft-anything, apps/craft-anything-cli/src/main.rs) */
export function craftAnythingMcpArgs(options: CraftAnythingMcpOptions = {}): string[] {
  const args = ["mcp", "--restricted"];
  if (options.allTools) args.push("--all-tools");
  if (options.allowWeb) args.push("--allow-web");
  if (options.allowCapture) args.push("--allow-capture");
  return args;
}

/** The stored-server spec for Apps → MCP servers. It is only a spec: registration still goes
 * through the existing stored-server path (parseStoredMcpServer), and the server starts only
 * when the binary exists — a missing binary is refused in plain words, never installed. */
export function craftAnythingMcpServer(binary: string, options: CraftAnythingMcpOptions = {}): StdioMcpSpec {
  return { command: binary, args: craftAnythingMcpArgs(options), env: {} };
}
