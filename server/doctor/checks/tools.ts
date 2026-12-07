// The configured tool servers (config.json `mcpServers`): each enabled local one must name a program installed on
// this computer, and each entry must read as an MCP server at all. A remote server needs the network to probe, and a
// server belonging to another computer is that computer's to check, so both are counted, not failed. Tools are
// optional — none configured is fine — and there is no safe repair: removing or switching off a broken entry would
// lose the person's setup, and the server owns config.json in memory, so a disk edit could be overwritten. The check
// points at Plugins → MCP servers instead.
import { statSync } from "node:fs";
import { delimiter, isAbsolute, join, sep } from "node:path";

import { isRemoteMcpServer, parseStoredMcpServer } from "../../mcp-registry.ts";
import type { DoctorCheck } from "../types.ts";
import { asRecord, readConfig } from "./config-file.ts";

function isFile(path: string): boolean {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
}

/** Whether `command` would start here, without running anything: a path must be a file, a bare name must be on PATH. */
function commandFound(command: string, pathEnv: string, platform: NodeJS.Platform): boolean {
  if (!command.trim()) return false;
  if (command.includes(sep) || command.includes("/")) {
    return isFile(isAbsolute(command) ? command : join(process.cwd(), command));
  }
  const extensions = platform === "win32"
    ? (process.env.PATHEXT ?? ".COM;.EXE;.BAT;.CMD").split(";").filter(Boolean)
    : [""];
  return pathEnv.split(delimiter).some((dir) => dir && extensions.some((ext) => isFile(join(dir, `${command}${ext}`))));
}

export function toolsCheck(options: { path?: string; platform?: NodeJS.Platform } = {}): DoctorCheck {
  const pathEnv = options.path ?? process.env.PATH ?? "";
  const platform = options.platform ?? process.platform;
  return {
    id: "tools",
    title: "Tools",
    looksAt: "config.json (mcpServers)",
    check(ctx) {
      const read = readConfig(ctx.dataDir);
      if (read.state === "missing") return { status: "ok", summary: "None configured." };
      if (read.state !== "ok") {
        return { status: "problem",
          summary: "config.json cannot be understood, so the configured tools cannot be checked.",
          instruction: "Fix the settings file first — the Settings file check says how — then run the check again." };
      }
      const servers = asRecord(read.config.mcpServers) ?? {};
      const names = Object.keys(servers);
      if (!names.length) return { status: "ok", summary: "None configured." };
      const broken: string[] = [];
      let checked = 0, remote = 0, otherComputer = 0, disabled = 0;
      for (const name of names) {
        const parsed = parseStoredMcpServer(name, servers[name]);
        if (!parsed.ok) {
          broken.push(`${name} is not a valid MCP server (${parsed.error})`);
          continue;
        }
        const server = parsed.server;
        if (!server.enabled) {
          disabled += 1;
          continue;
        }
        if (server.runsOn) {
          otherComputer += 1;
          continue;
        }
        if (isRemoteMcpServer(server)) {
          remote += 1;
          continue;
        }
        checked += 1;
        if (!commandFound(server.command, pathEnv, platform)) broken.push(`${name} runs ${server.command}, which is not installed on this computer`);
      }
      const notChecked = [
        ...(remote ? [`${remote} remote server${remote === 1 ? "" : "s"} not checked (needs the network)`] : []),
        ...(otherComputer ? [`${otherComputer} on another computer`] : []),
        ...(disabled ? [`${disabled} switched off`] : []),
      ].join(", ");
      if (broken.length) {
        return { status: "problem",
          summary: `${broken.join("; ")}.${notChecked ? ` Also: ${notChecked}.` : ""}`,
          instruction: "Fix or remove the broken servers in Plugins → MCP servers. A local server's program must be installed on this computer; a remote one needs its URL and sign-in." };
      }
      return { status: "ok",
        summary: `${names.length} tool server${names.length === 1 ? "" : "s"} configured${checked ? `, and each local one's program is installed` : ""}${notChecked ? ` (${notChecked})` : ""}.` };
    },
  };
}
