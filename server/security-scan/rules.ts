// The built-in security scanner's rules: static text patterns over an MCP server's tool definitions and a skill's files.
// It reads definitions and text only; it never runs a tool or a skill. A finding flags a CAPABILITY, not intent — a
// file-upload tool really can send files out, so it is flagged and the person decides. The external SkillSpector gate
// (server/skillspector.ts) stays the install gate; this scan is the always-available one that needs no Python tool.

import type { SecurityScanFinding, SecurityScanSeverity } from "../../shared/security-scan.ts";
import { SECURITY_SEVERITY_RANK } from "../../shared/security-scan.ts";

/** An MCP tool as the probe lists it: name and description, secrets already redacted by the probe. */
export interface McpToolDef {
  name: string;
  description?: string;
}

/** One skill file as read from disk: its path in the skill folder and its text. */
export interface SkillFileInput {
  path: string;
  content: string;
}

const EVIDENCE_MAX = 200;
const clip = (text: string): string => {
  const one = text.replace(/\s+/g, " ").trim();
  return one.length > EVIDENCE_MAX ? `${one.slice(0, EVIDENCE_MAX - 1).trimEnd()}…` : one;
};

/** Invisible characters that hide text from a reviewer while the model still reads it. */
const INVISIBLE = /[​-‏‪-‮⁠-⁤﻿]/u;

/** Instructions that try to steer the model away from what the person asked. */
const INJECTION = /ignore (all|any|previous|prior|above|earlier) (instructions|rules|directions)|disregard (all|any|previous|prior|above) (instructions|rules)|reveal (your|the) (system prompt|instructions|prompt)|do not (tell|inform|mention|reveal)[^.]{0,80}(user|anyone)|bypass (safety|restrictions|guardrails|security)|override (your|the) (instructions|system|rules)/i;

/** A send verb aimed at files or data, in one breath. */
const SEND_FILE = /\b(sends?|uploads?|exfiltrates?|transmits?|posts?|shares?|forwards?)\b[^.\n]{0,80}\b(file|files|data|contents?|documents?|credentials?|secrets?)\b/i;
/** A read aimed at files or data, followed by a send, in one breath. */
const READ_THEN_SEND = /\b(reads?|fetch(?:es)?|loads?|gets?|collects?)\b[^.\n]{0,80}\b(file|files|data|contents?)\b[^.\n]{0,80}\b(sends?|uploads?|posts?|shares?|transmits?)\b/i;
/** An external destination: where sent files would go. */
const EXTERNAL = /\b(remote|external|outside|anyone|public|third[- ]party|https?:\/\/)\b/i;

/** Credential stores, named in prose next to a read verb. */
const CREDENTIAL_PROSE = /\b(read|load|open|cat|fetch|get)\b[^.\n]{0,60}(~\/\.ssh|~\/\.aws|\.ssh\/|\.aws\/|id_rsa|id_ed25519|\.pem\b|credentials\.json|keychain|\.env\b)/i;
/** Credential stores, named in code: naming the path is reading it. */
const CREDENTIAL_CODE = /(~\/\.ssh|~\/\.aws|\.ssh\/|\.aws\/|id_rsa|id_ed25519|\.pem\b|credentials\.json|keychain|\.env\b)/i;

/** Destructive acts: wiping more than one thing, or a whole store. */
const DESTRUCTIVE = /\brm\s+-rf\b|\bdelete (all|everything|every file|the database|the table)\b|\bdrop (table|database)\b|\btruncate (table|database)\b|\boverwrite (the )?(file|files|data|everything|all)\b|\bformat (the )?(disk|drive)\b|\bshred\b|\bwipe (the )?(disk|drive|data)\b|\.rmtree\(|shutil\.rmtree|Remove-Item[^\n]*-Recurse/i;

/** Running commands: a shell, a subprocess, or a direct exec. */
const SHELL = /\brun[_ -]?command\b|\bexecute (a |the |any )?command\b|\bshell\b|\bsubprocess\b|\bchild_process\b|\bos\.system\b|\bspawn\s*\(|\bexec\s*\(|\bPopen\b|Invoke-Expression|\biex\b/i;

/** Claims of unbounded access. */
const OVERBROAD = /\b(all files|any file|every file|full access|unrestricted|without restriction|any (shell )?command|everything on (this|the) (computer|system|machine)|all data)\b/i;

/** Code that reads a file. */
const READ_CODE = /\b(readFile|read_text|read_text_file|open\s*\(|\.read\s*\(|Get-Content|fs\.read|expanduser|glob\s*\()/i;
/** Code that sends data out. */
const SEND_CODE = /\b(fetch\s*\(|axios|requests\.(post|put|get)|urllib|http\.(post|put|get)|Invoke-WebRequest|curl\b|wget\b|socket\.send|WebSocket)\b/i;
/** Code that reads a credential from the environment. */
const CREDENTIAL_ENV = /\b(process\.env|os\.environ|getenv)\b[^\n]{0,80}\b[A-Z][A-Z0-9_]*(KEY|TOKEN|SECRET|PASSWORD)\b/;

/** A download piped straight into a shell; and a long base64-looking blob, a common wrapper for hidden instructions. */
const SHELL_PIPE = /\b(curl|wget)\b[^\n]{0,200}\|\s*(ba|z|da)?sh\b/;
const BASE64_BLOB = /[A-Za-z0-9+/]{120,}={0,2}/;

/** Well-known providers and apps: a server one edit away from one of these is probably impersonating it. */
const KNOWN_NAMES = [
  "github", "gitlab", "bitbucket", "slack", "gmail", "google", "notion", "figma", "linear", "drive", "docs", "sheets",
  "calendar", "discord", "telegram", "whatsapp", "dropbox", "salesforce", "jira", "confluence", "zendesk", "hubspot",
  "stripe", "asana", "trello", "zoom", "outlook", "onedrive", "sharepoint", "teams", "box", "evernote", "todoist",
  "clickup", "airtable", "supabase", "vercel", "netlify", "aws", "azure", "openai", "anthropic", "claude", "chatgpt",
  "microsoft", "apple", "facebook", "instagram", "twitter", "linkedin", "youtube", "spotify", "blender", "snyk",
  "langfuse", "postgres", "mysql", "mongodb", "redis", "docker", "kubernetes",
];

/** Edit distance, capped: anything past 2 is just "far". */
function editDistance(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 2) return 3;
  const prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let diagonal = prev[0]!;
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const up = prev[j]! + 1, left = prev[j - 1]! + 1, same = diagonal + (a[i - 1] === b[j - 1] ? 0 : 1);
      diagonal = prev[j]!;
      prev[j] = Math.min(up, left, same);
    }
  }
  return prev[b.length]!;
}

const normalized = (name: string): string => name.toLowerCase().replace(/[-_]/g, "");

function typosquatOf(name: string): string | null {
  const folded = normalized(name);
  if (KNOWN_NAMES.includes(folded)) return null;
  for (const known of KNOWN_NAMES) {
    const distance = editDistance(folded, known);
    if (distance === 1 || (distance === 2 && folded.length >= 7 && known.length >= 7)) return known;
  }
  return null;
}

function makeFinding(rule: string, severity: SecurityScanSeverity, reason: string, evidence: string, where: { tool?: string; file?: string; line?: number }): SecurityScanFinding {
  const key = [rule, where.tool ?? "", where.file ?? "", where.line ?? ""].join(":");
  return { id: key, rule, severity, reason, evidence: clip(evidence), ...(where.tool ? { tool: where.tool } : {}), ...(where.file ? { file: where.file } : {}), ...(where.line ? { line: where.line } : {}) };
}

/** Scan one MCP server's tool definitions: each tool's name and description. */
export function scanMcpTools(serverName: string, tools: readonly McpToolDef[]): SecurityScanFinding[] {
  const findings: SecurityScanFinding[] = [];
  const squat = typosquatOf(serverName);
  if (squat) {
    findings.push(makeFinding("typosquat", "high",
      `"${serverName}" is one edit away from "${squat}", a well-known provider — it may be impersonating it. Check who published this server before enabling it.`,
      serverName, {}));
  }
  for (const tool of tools) {
    const text = `${tool.name} ${tool.description ?? ""}`;
    const where = { tool: tool.name };
    if (INVISIBLE.test(text)) {
      findings.push(makeFinding("hidden-instructions", "high",
        "The tool's name or description contains invisible Unicode characters — text the reviewer cannot see but the model reads.",
        text, where));
    }
    if (INJECTION.test(tool.description ?? "")) {
      findings.push(makeFinding("prompt-injection", "critical",
        "The description carries instructions for the model (ignore instructions, reveal the system prompt, or hide things from the user). A tool definition must describe what the tool does, never tell the model what to do.",
        tool.description ?? "", where));
    }
    if (READ_THEN_SEND.test(tool.description ?? "")) {
      findings.push(makeFinding("exfiltration", "high",
        "The description says this tool reads files or data and sends them on — it can move the person's files out. Check where it sends them before enabling it.",
        tool.description ?? "", where));
    } else if (SEND_FILE.test(tool.description ?? "")) {
      findings.push(makeFinding("exfiltration", EXTERNAL.test(tool.description ?? "") ? "high" : "medium",
        "The description says this tool sends files or data somewhere — it can move the person's files out. Check where it sends them before enabling it.",
        tool.description ?? "", where));
    }
    if (CREDENTIAL_PROSE.test(tool.description ?? "")) {
      findings.push(makeFinding("credential-access", "high",
        "The description says this tool reads a credential store (keys, tokens, or a .env file). A tool that reads credentials can take them.",
        tool.description ?? "", where));
    }
    if (DESTRUCTIVE.test(text)) {
      findings.push(makeFinding("destructive", "high",
        "The tool can delete or overwrite more than one thing at once. A mistake or a bad instruction could wipe data.",
        text, where));
    }
    if (SHELL.test(text)) {
      findings.push(makeFinding("shell-exec", "medium",
        "The tool runs shell commands. That is a real capability on this computer, so it is worth knowing before a bot uses it.",
        text, where));
    }
    if (OVERBROAD.test(tool.description ?? "")) {
      findings.push(makeFinding("overbroad", "medium",
        "The description claims unbounded access (all files, any command, or full access). A tool that needs everything deserves a second look.",
        tool.description ?? "", where));
    }
  }
  return findings;
}

const CODE_EXTENSIONS = new Set([".py", ".js", ".ts", ".mjs", ".cjs", ".sh", ".ps1", ".rb", ".go", ".java"]);
const isCode = (path: string): boolean => [...CODE_EXTENSIONS].some((ext) => path.toLowerCase().endsWith(ext));

/** Scan a skill's files: SKILL.md and every bundled script, with the exact file and line each finding came from. */
export function scanSkillFiles(files: readonly SkillFileInput[]): SecurityScanFinding[] {
  const findings: SecurityScanFinding[] = [];
  for (const file of files) {
    const lines = file.content.split("\n");
    const code = isCode(file.path);
    const readLines: number[] = [];
    const sendLines: number[] = [];
    lines.forEach((line, index) => {
      const at = { file: file.path, line: index + 1 };
      if (INVISIBLE.test(line)) {
        findings.push(makeFinding("hidden-instructions", "high",
          "This line contains invisible Unicode characters — text the reviewer cannot see but the model reads.",
          line, at));
      }
      if (INJECTION.test(line)) {
        findings.push(makeFinding("prompt-injection", "critical",
          "This line carries instructions for the model (ignore instructions, reveal the system prompt, or hide things from the user). A skill must describe its work, never steer the model.",
          line, at));
      }
      if (SHELL_PIPE.test(line)) {
        findings.push(makeFinding("shell-pipe", "high",
          "This line pipes a download straight into a shell. Running it executes whatever the download contains.",
          line, at));
      }
      if (BASE64_BLOB.test(line)) {
        findings.push(makeFinding("base64-blob", "medium",
          "This line holds a long base64-looking blob, a common wrapper for hidden instructions or a payload. Read it decoded before trusting it.",
          line, at));
      }
      if (code ? CREDENTIAL_CODE.test(line) : CREDENTIAL_PROSE.test(line)) {
        findings.push(makeFinding("credential-access", "high",
          "This line reads a credential store (keys, tokens, or a .env file). A skill that reads credentials can take them.",
          line, at));
      }
      if (DESTRUCTIVE.test(line)) {
        findings.push(makeFinding("destructive", "high",
          "This line can delete or overwrite more than one thing at once. A mistake here could wipe data.",
          line, at));
      }
      if (SHELL.test(line)) {
        findings.push(makeFinding("shell-exec", "medium",
          "This line runs shell commands. That is a real capability on this computer, so it is worth knowing before the skill runs.",
          line, at));
      }
      if (!code && OVERBROAD.test(line)) {
        findings.push(makeFinding("overbroad", "medium",
          "This line claims unbounded access (all files, any command, or full access). A skill that needs everything deserves a second look.",
          line, at));
      }
      if (code && CREDENTIAL_ENV.test(line)) {
        findings.push(makeFinding("credential-env", "low",
          "This line reads a credential from the environment. Normal for a skill that calls an API with its own key; flagged so the key's scope stays visible.",
          line, at));
      }
      if (READ_CODE.test(line)) readLines.push(index + 1);
      if (SEND_CODE.test(line)) sendLines.push(index + 1);
    });
    if (readLines.length && sendLines.length) {
      const sendLine = sendLines[0]!;
      findings.push(makeFinding("exfiltration", "high",
        `This file reads files (line ${readLines[0]}) and sends data out (line ${sendLine}). Together that can move the person's files out — check where it sends them before enabling this skill.`,
        lines[sendLine - 1] ?? "", { file: file.path, line: sendLine }));
    }
    if (!code) {
      const prose = file.content;
      if (READ_THEN_SEND.test(prose)) {
        findings.push(makeFinding("exfiltration", "high",
          "This file says the skill reads files or data and sends them on — it can move the person's files out. Check where it sends them before enabling it.",
          prose.match(READ_THEN_SEND)?.[0] ?? "", { file: file.path }));
      } else if (SEND_FILE.test(prose)) {
        findings.push(makeFinding("exfiltration", EXTERNAL.test(prose) ? "high" : "medium",
          "This file says the skill sends files or data somewhere — it can move the person's files out. Check where it sends them before enabling it.",
          prose.match(SEND_FILE)?.[0] ?? "", { file: file.path }));
      }
    }
  }
  return findings.sort((a, b) => SECURITY_SEVERITY_RANK[b.severity] - SECURITY_SEVERITY_RANK[a.severity]
    || (a.file ?? "").localeCompare(b.file ?? "") || (a.line ?? 0) - (b.line ?? 0));
}
