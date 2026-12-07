// Scan the repo for secrets that must never be committed. Without arguments
// it scans tracked and untracked (not ignored) files from `git ls-files`;
// with file arguments it scans exactly those. Binary files and files over
// 1 MB are skipped. Findings the allowlist names (file + pattern) are
// reported as allowed, never hidden: the exit code stays 0 only when every
// finding is allowlisted. Password assignments are not covered — too many
// test fixtures set one — so a clean run is not proof no secret exists.
//
// Usage: node scripts/secret-scan.mjs [files...] [--allowlist <path>]
// Exit 0 when clean or fully allowlisted, 1 when a finding is not.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const MAX_SCAN_BYTES = 1_000_000;

export const PATTERNS = [
  { name: "aws-access-key", pattern: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: "github-token", pattern: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{36}\b|\bgithub_pat_[A-Za-z0-9_]{22,}\b/ },
  { name: "slack-token", pattern: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/ },
  { name: "stripe-live-key", pattern: /\b[rs]k_live_[A-Za-z0-9]{16,}\b/ },
  { name: "npm-token", pattern: /\bnpm_[A-Za-z0-9]{36}\b/ },
  { name: "private-key", pattern: /-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP )?PRIVATE KEY-----/ },
  // Provider-key patterns adapted from AgentShield's secrets module
  // (affaan-m/agentshield, MIT): the repo scan previously only covered
  // AWS/GitHub/Slack/Stripe/npm keys, so a pasted Anthropic, OpenAI, xAI,
  // Linear, or Cloudflare credential passed unnoticed.
  { name: "anthropic-api-key", pattern: /\bsk-ant-[A-Za-z0-9_-]{20,}\b/, fixture: true },
  { name: "openai-api-key", pattern: /\bsk-proj-[A-Za-z0-9_-]{20,}\b/, fixture: true },
  { name: "openai-legacy-api-key", pattern: /\bsk-(?!ant-|proj-)[A-Za-z0-9_-]{20,}\b/, fixture: true },
  { name: "xai-api-key", pattern: /\bxai-[A-Za-z0-9_-]{20,}\b/, fixture: true },
  { name: "linear-api-key", pattern: /\blin_api_[A-Za-z0-9]{20,}\b/, fixture: true },
  { name: "cloudflare-api-token", pattern: /(?:CLOUDFLARE_API_TOKEN|CLOUDFLARE_TOKEN|CF_API_TOKEN|CF_TOKEN)\s*[=:]\s*["']?[A-Za-z0-9_-]{20,}["']?/i, fixture: true },
  { name: "aws-secret-key", pattern: /(?:aws_secret_access_key|secret_key)\s*[=:]\s*["']?[A-Za-z0-9/+=]{40}["']?/i, fixture: true },
  {
    name: "api-key-assignment",
    pattern: /(?:api[_-]?key|client[_-]?secret|access[_-]?token)\s*[:=]\s*['"][A-Za-z0-9_\-/+=]{20,}['"]/i,
  },
];

export function isBinary(buffer) {
  return buffer.includes(0);
}

/** The findings in one file's text: pattern name, line number, and a
 * redacted preview (the match itself is never printed). */
export function scanText(text, file) {
  const findings = [];
  const lines = text.split("\n");
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    for (const { name, pattern, fixture } of PATTERNS) {
      const match = line.match(pattern);
      if (!match) continue;
      // A value that names itself a fixture (sk-ant-test-..., xai-fake-...)
      // is a test placeholder, not a secret. Real keys are random, so these
      // words in the value are a reliable marker; anything without one is
      // still flagged and needs an allowlist entry.
      if (fixture && FIXTURE_MARKER.test(match[0])) continue;
      findings.push({ file, line: index + 1, pattern: name, preview: line.replace(pattern, "[secret]").trim().slice(0, 80) });
      break;
    }
  }
  return findings;
}

// Words test fixtures put in fake provider keys to mark them as fake, plus
// the non-random shapes fixtures use (one character repeated, a counting
// sequence): a real key is random, so none of these appears in one.
const FIXTURE_MARKER = /test|fake|example|placeholder|dummy|mock|sample|demo|(.)\1{5,}|0123456789|abcdefghij/i;

/**
 * @param {unknown} value
 * @returns {Array<{ file: string, pattern: string, reason?: string }>}
 */
export function parseAllowlist(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return [];
  const entries = value.entries;
  if (!Array.isArray(entries)) return [];
  return entries.filter((entry) => entry && typeof entry === "object" && typeof entry.file === "string" && typeof entry.pattern === "string");
}

export function loadAllowlist(path) {
  if (!existsSync(path)) return [];
  try {
    return parseAllowlist(JSON.parse(readFileSync(path, "utf8")));
  } catch {
    return [];
  }
}

export function isAllowlisted(finding, allowlist) {
  return allowlist.some((entry) => entry.file === finding.file && entry.pattern === finding.pattern);
}

/** Scan files on disk. Returns every finding, each marked allowlisted or not. */
export function scanFiles(files, allowlist = []) {
  const findings = [];
  for (const file of files) {
    let buffer;
    try {
      buffer = readFileSync(file);
    } catch {
      continue;
    }
    if (buffer.length > MAX_SCAN_BYTES || isBinary(buffer)) continue;
    for (const finding of scanText(buffer.toString("utf8"), file)) {
      findings.push({ ...finding, allowlisted: isAllowlisted(finding, allowlist) });
    }
  }
  return findings;
}

/** Tracked and untracked (not ignored) files, repo-relative. */
export function repoFiles(root) {
  try {
    const out = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard"], { cwd: root, encoding: "utf8" });
    return out.split("\n").map((line) => line.trim()).filter(Boolean);
  } catch {
    return [];
  }
}

function argValue(argv, name) {
  const index = argv.indexOf(name);
  return index >= 0 ? argv[index + 1] : undefined;
}

export function main(argv = process.argv.slice(2)) {
  const root = join(fileURLToPath(new URL(".", import.meta.url)), "..");
  const allowlistPath = argValue(argv, "--allowlist") ?? join(root, "scripts", "secret-scan-allowlist.json");
  const allowlist = loadAllowlist(allowlistPath);
  const positional = argv.filter((arg) => !arg.startsWith("--") && arg !== allowlistPath);
  const files = positional.length > 0 ? positional.map((file) => resolve(file)) : repoFiles(root).map((file) => join(root, file));
  const allowlisted = allowlist.map((entry) => ({ ...entry, file: join(root, entry.file) }));
  const findings = scanFiles(files, allowlisted).map((finding) => ({ ...finding, file: relative(root, finding.file) }));
  const open = findings.filter((finding) => !finding.allowlisted);
  for (const finding of findings) {
    console.log(`${finding.file}:${finding.line} [${finding.pattern}]${finding.allowlisted ? " (allowlisted)" : ""} ${finding.preview}`);
  }
  if (open.length > 0) {
    console.log(`\n${open.length} secret finding(s) not allowlisted. Fix the file or add a named entry to ${allowlistPath} with a reason.`);
    return 1;
  }
  console.log(`\nClean: ${findings.length} finding(s), all allowlisted, in ${files.length} file(s).`);
  return 0;
}

if (import.meta.url === `file://${process.argv[1]}`) process.exit(main());
