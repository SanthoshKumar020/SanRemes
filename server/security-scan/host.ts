// The scanner's runner: it fetches what the rules read — an MCP server's tool list through the probe (tools/list only,
// never a tool call) and a skill's files from disk — then records the findings. Everything here is local and
// read-only; the scan never executes what it scans.
import { createHash } from "node:crypto";
import { readdirSync, statSync, type Dirent } from "node:fs";
import { join } from "node:path";

import { SECURITY_SEVERITY_RANK, securityScanSourceKey, worstSecuritySeverity, type SecurityScanMode, type SecurityScanSeverity } from "../../shared/security-scan.ts";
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

/** One text file the scan reads, with the stat it had when listed. */
interface SkillFileEntry {
  path: string;
  size: number;
  mtimeMs: number;
}

/** The skill's folder and the text files a scan reads, bounded: no following symlinks out of the folder, no binaries,
 * no deep trees. The same set the rules see, so a fingerprint of these entries matches what was scanned. A binary
 * file the scan skips (undecodable text) still moves the fingerprint; a re-scan clears that. */
function skillFileEntries(botId: string, name: string): { dir: string; files: SkillFileEntry[] } | null {
  const entry = readManifest(botId)[name];
  if (!entry) return null;
  const dir = skillDirectory(botId, name, entry);
  if (!dir) return null;
  const files: SkillFileEntry[] = [];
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
      let mtimeMs = 0;
      try {
        const stat = statSync(childPath);
        size = stat.size;
        mtimeMs = stat.mtimeMs;
      } catch {
        continue;
      }
      if (size > MAX_SKILL_BYTES || bytes + size > MAX_SKILL_BYTES) continue;
      files.push({ path: childRel, size, mtimeMs });
      bytes += size;
    }
  };
  walk(dir, "", 0);
  return { dir, files };
}

/** Every text file in a skill's folder, bounded: no following symlinks out of the folder, no binaries, no deep trees. */
function skillFiles(botId: string, name: string): SkillFileInput[] | null {
  const found = skillFileEntries(botId, name);
  if (!found) return null;
  const files: SkillFileInput[] = [];
  for (const entry of found.files) {
    const content = readNoFollow(join(found.dir, entry.path));
    if (content === null) continue;
    const text = content.toString("utf8");
    if (text.includes("\uFFFD")) continue;
    files.push({ path: entry.path, content: text });
  }
  return files;
}

/** SHA-256 of the skill files' path:size:mtime, stat-only so a report fetch can check it without reading files.
 * Null when the skill is not one the built-in scan resolves (a native or computer-wide skill): those have no
 * built-in report to go stale. Same-mtime same-size rewrites slip past it; the manifest's content-hash check
 * (skillContentMatches) still blocks enabling those. */
function skillFingerprint(botId: string, name: string): string | null {
  const found = skillFileEntries(botId, name);
  if (!found) return null;
  const lines = [...found.files]
    .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))
    .map((entry) => `${entry.path}:${entry.size}:${entry.mtimeMs}`);
  return createHash("sha256").update(lines.join("\n")).digest("hex");
}

/** The pre-activation verdict for one skill: whether enabling it is allowed under the current scan mode. */
export interface SkillActivationCheck {
  allowed: boolean;
  mode: SecurityScanMode;
  /** The worst live finding, after a fresh scan when the stored report was stale or missing. */
  worst: SecurityScanSeverity | null;
  findings: number;
  /** The stored report was stale or missing, so a fresh scan ran for this verdict. */
  scanned: boolean;
  /** Why enabling is refused, or why no scan could run. */
  reason?: string;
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
  /** What enabling a flagged skill does; persisted with the scan data. */
  setMode(mode: SecurityScanMode): void;
  activationCheck(botId: string, name: string): Promise<SkillActivationCheck>;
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
      fileCount: files.length, findings, worst: null, fingerprint: skillFingerprint(botId, name) ?? undefined,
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

  /** The report with staleness: a skill source whose files changed since its scan says so, so the panel and the
   * enable gate never trust a report about files that no longer exist. A source from before fingerprints existed
   * has no baseline and reads as stale. */
  const report = (): ReturnType<Store["report"]> => {
    const found = store.report();
    return {
      ...found,
      sources: found.sources.map((source) => {
        if (source.kind !== "skill" || !source.botId) return source;
        const now = skillFingerprint(source.botId, source.id);
        return { ...source, stale: now === null || now !== source.fingerprint };
      }),
    };
  };

  const activationCheck = async (botId: string, name: string): Promise<SkillActivationCheck> => {
    const mode = store.scanMode();
    if (mode === "off") return { allowed: true, mode, worst: null, findings: 0, scanned: false };
    const key = skillScanKey(botId, name);
    if (skillFingerprint(botId, name) === null) {
      return { allowed: true, mode, worst: null, findings: 0, scanned: false, reason: "This skill is not one the built-in scan resolves." };
    }
    const stored = store.report().sources.find((source) => securityScanSourceKey(source) === key);
    let scanned = false;
    if (!stored || stored.fingerprint !== skillFingerprint(botId, name)) {
      const result = await scanSkill(botId, name);
      scanned = true;
      if (!result.ok) {
        return mode === "block"
          ? { allowed: false, mode, worst: null, findings: 0, scanned, reason: `The scan could not run: ${result.error}` }
          : { allowed: true, mode, worst: null, findings: 0, scanned, reason: `The scan could not run: ${result.error}` };
      }
    }
    const live = store.liveFindings(key);
    const worst = worstSecuritySeverity(live.map((finding) => finding.severity));
    if (mode === "block" && worst !== null && SECURITY_SEVERITY_RANK[worst] >= SECURITY_SEVERITY_RANK.high) {
      return { allowed: false, mode, worst, findings: live.length, scanned, reason: `This skill cannot be enabled while the security scan flags ${worst} risk (${live.length} live finding${live.length === 1 ? "" : "s"}). Dismiss the findings on the Connectors page, or fix the skill and import it again.` };
    }
    return { allowed: true, mode, worst, findings: live.length, scanned };
  };

  return {
    store,
    scanServer,
    scanSkill,
    scanAll,
    report,
    inboxRows: () => store.inboxRows(),
    dismiss: (key, findingId) => store.dismiss(key, findingId),
    markRead: (key) => store.markRead(key),
    markAllRead: () => store.markAllRead(),
    dismissRow: (id) => (id.startsWith("scan:") ? store.dismiss(id.slice("scan:".length)) : false),
    readRow: (id) => (id.startsWith("scan:") ? store.markRead(id.slice("scan:".length)) : false),
    setMode: (mode) => store.setScanMode(mode),
    activationCheck,
  };
}
