// The scanner's runner: it fetches what the rules read — an MCP server's tool list through the probe (tools/list only,
// never a tool call) and a skill's files from disk — then records the findings. Everything here is local and
// read-only; the scan never executes what it scans.
import { readdirSync, statSync, type Dirent } from "node:fs";
import { join } from "node:path";

import { readNoFollow } from "../skill-folder.ts";
import { readManifest, skillDirectory } from "../skills.ts";
import { scanMcpTools, scanSkillFiles, type McpToolDef, type SkillFileInput } from "./rules.ts";
import { mcpScanKey, SecurityScanStore, skillScanKey, type SecurityScanStore as Store } from "./store.ts";

export interface SecurityScanProbe {
  (name: string): Promise<{ ok: true; tools: McpToolDef[]; total?: number } | { ok: false; error: string }>;
}

export interface SecurityScanHostDeps {
  dataDir: string;
  /** The probe a Test button runs: tools/list only. */
  probeServer: SecurityScanProbe;
  /** Configured MCP server names. */
  serverNames(): string[];
  /** Bot ids that hold skills. */
  botIds(): string[];
  /** Skill names installed for one bot. */
  skillNames(botId: string): string[];
  now?: () => number;
}

const MAX_SKILL_FILES = 32;
const MAX_SKILL_BYTES = 512 * 1024;
const TEXT_EXTENSIONS = new Set([".md", ".txt", ".js", ".ts", ".mjs", ".cjs", ".py", ".sh", ".ps1", ".json", ".yaml", ".yml", ".rb", ".go"]);
const isTextFile = (path: string): boolean => [...TEXT_EXTENSIONS].some((ext) => path.toLowerCase().endsWith(ext));

/** Every text file in a skill's folder, bounded: no following symlinks out of the folder, no binaries, no deep trees. */
function skillFiles(botId: string, name: string): SkillFileInput[] | null {
  const entry = readManifest(botId)[name];
  if (!entry) return null;
  const dir = skillDirectory(botId, name, entry);
  if (!dir) return null;
  const files: SkillFileInput[] = [];
  let bytes = 0;
  const walk = (at: string, rel: string, depth: number): void => {
    if (files.length >= MAX_SKILL_FILES || bytes >= MAX_SKILL_BYTES || depth > 2) return;
    let entries: Dirent[];
    try {
      entries = readdirSync(at, { withFileTypes: true });
    } catch {
      return;
    }
    for (const child of entries) {
      if (files.length >= MAX_SKILL_FILES || bytes >= MAX_SKILL_BYTES) return;
      if (child.name.startsWith(".") || child.name === "node_modules") continue;
      const childPath = join(at, child.name);
      const childRel = rel ? `${rel}/${child.name}` : child.name;
      if (child.isDirectory()) {
        walk(childPath, childRel, depth + 1);
        continue;
      }
      if (!child.isFile() || !isTextFile(child.name)) continue;
      let size = 0;
      try {
        size = statSync(childPath).size;
      } catch {
        continue;
      }
      if (size > MAX_SKILL_BYTES || bytes + size > MAX_SKILL_BYTES) continue;
      const content = readNoFollow(childPath);
      if (content === null) continue;
      const text = content.toString("utf8");
      if (text.includes("\uFFFD")) continue;
      files.push({ path: childRel, content: text });
      bytes += size;
    }
  };
  walk(dir, "", 0);
  return files;
}

export interface SecurityScanHost {
  store: Store;
  scanServer(name: string): Promise<{ ok: true; findings: number } | { ok: false; error: string }>;
  scanSkill(botId: string, name: string): Promise<{ ok: true; findings: number } | { ok: false; error: string }>;
  scanAll(): Promise<{ servers: number; skills: number }>;
  report(): ReturnType<Store["report"]>;
  inboxRows(): ReturnType<Store["inboxRows"]>;
  dismiss(key: string, findingId?: string): boolean;
  markRead(key: string): boolean;
  markAllRead(): number;
  /** Dismiss / mark read by inbox row id ("scan:<key>"); false for any other id. */
  dismissRow(id: string): boolean;
  readRow(id: string): boolean;
}

export function createSecurityScanHost(deps: SecurityScanHostDeps): SecurityScanHost {
  const store = new SecurityScanStore(deps.dataDir);
  const now = deps.now ?? Date.now;
  const stamp = (): string => new Date(now()).toISOString();

  const scanServer = async (name: string): Promise<{ ok: true; findings: number } | { ok: false; error: string }> => {
    const probe = await deps.probeServer(name);
    if (!probe.ok) return { ok: false, error: probe.error };
    const findings = scanMcpTools(name, probe.tools);
    store.record({
      kind: "mcp", id: name, label: `MCP server “${name}”`, scannedAt: stamp(),
      toolCount: probe.total ?? probe.tools.length, findings, worst: null,
    });
    return { ok: true, findings: findings.length };
  };

  const scanSkill = async (botId: string, name: string): Promise<{ ok: true; findings: number } | { ok: false; error: string }> => {
    const files = skillFiles(botId, name);
    if (files === null) return { ok: false, error: `No skill named "${name}" for this bot.` };
    const findings = scanSkillFiles(files);
    store.record({
      kind: "skill", id: name, botId, label: `Skill “${name}”`, scannedAt: stamp(),
      fileCount: files.length, findings, worst: null,
    });
    return { ok: true, findings: findings.length };
  };

  const scanAll = async (): Promise<{ servers: number; skills: number }> => {
    let servers = 0, skills = 0;
    const known = new Set<string>();
    for (const name of deps.serverNames()) {
      known.add(mcpScanKey(name));
      if ((await scanServer(name)).ok) servers++;
    }
    for (const botId of deps.botIds()) {
      for (const name of deps.skillNames(botId)) {
        known.add(skillScanKey(botId, name));
        if ((await scanSkill(botId, name)).ok) skills++;
      }
    }
    store.prune(known);
    return { servers, skills };
  };

  return {
    store,
    scanServer,
    scanSkill,
    scanAll,
    report: () => store.report(),
    inboxRows: () => store.inboxRows(),
    dismiss: (key, findingId) => store.dismiss(key, findingId),
    markRead: (key) => store.markRead(key),
    markAllRead: () => store.markAllRead(),
    dismissRow: (id) => (id.startsWith("scan:") ? store.dismiss(id.slice("scan:".length)) : false),
    readRow: (id) => (id.startsWith("scan:") ? store.markRead(id.slice("scan:".length)) : false),
  };
}
