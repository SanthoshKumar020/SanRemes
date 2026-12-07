/** File context for a chat message: @-mentions, the open file, the selection and
 * the Problems panel. Pure functions; the provider supplies file reads. The
 * block built here is appended to the message the bot sees, never shown as
 * the user's own text in the panel. */

import { directTextContent, type DirectChatMessage } from "./directApi";

export interface Mention {
  /** File path as typed, without the leading @. */
  path: string;
  /** 1-based first line, when the mention carries :12 or :12-34. */
  startLine?: number;
  /** 1-based last line, when the mention carries :12-34. */
  endLine?: number;
  /** Non-file mentions carry their kind; file mentions leave this unset. */
  kind?: "terminal" | "git-changes" | "url" | "folder" | "symbol";
  /** The payload for a non-file mention: the URL, the folder, or the symbol query. */
  arg?: string;
}

export interface ResolvedMention extends Mention {
  /** Workspace-relative path the file was found at. */
  resolvedPath: string;
  /** File contents, or the requested line range. */
  content: string;
}

export interface DiagnosticsEntry {
  file: string;
  line: number;
  column: number;
  severity: string;
  message: string;
}

export interface ContextParts {
  openFile?: string;
  selection?: { file: string; startLine: number; endLine: number; text: string };
  mentions?: ResolvedMention[];
  diagnostics?: DiagnosticsEntry[];
  /** A file the bot should know about but whose contents were too large to send. */
  truncatedFiles?: string[];
  /** Resolved special mentions: terminal, git changes, URL, folder, symbol. */
  extras?: ResolvedExtra[];
}

/** One resolved special mention, ready for the context block. */
export interface ResolvedExtra {
  label: string;
  content: string;
}

/** Cap on the whole context block, so the message stays under the Bot API's
 * 20,000-character limit with room for the user's own words. */
export const MAX_CONTEXT_CHARS = 12_000;
/** Cap on one file's contents inside the context block. */
export const MAX_FILE_CHARS = 4_000;

const MENTION_PATTERN = /(?:^|\s)@([^\s]+)/g;

/** Cap on one resolved special mention inside the context block. */
export const MAX_EXTRA_CHARS = 4_000;
/** Most files listed for a @folder/ mention. */
export const MAX_FOLDER_FILES = 100;
/** Most symbols returned for one @symbol: query. */
export const MAX_SYMBOL_MATCHES = 10;

/** Mentions in the text: @path, @path:12, @path:12-34, plus the special
 * mentions @terminal, @git-changes, @url:<url>, @folder/ and @symbol:<name>.
 * An @ that starts an email address or a URL is not a mention. */
export function parseMentions(text: string): Mention[] {
  const mentions: Mention[] = [];
  for (const match of text.matchAll(MENTION_PATTERN)) {
    const token = match[1];
    if (!token || token.startsWith("@")) continue;
    if (token === "terminal") {
      mentions.push({ path: "terminal", kind: "terminal" });
      continue;
    }
    if (token === "git-changes") {
      mentions.push({ path: "git-changes", kind: "git-changes" });
      continue;
    }
    if (token.startsWith("url:")) {
      const url = token.slice(4);
      if (url.startsWith("http://") || url.startsWith("https://")) mentions.push({ path: token, kind: "url", arg: url });
      continue;
    }
    if (token.startsWith("symbol:")) {
      const query = token.slice("symbol:".length);
      if (query) mentions.push({ path: token, kind: "symbol", arg: query });
      continue;
    }
    if (token.includes("://")) continue;
    if (token.endsWith("/")) {
      mentions.push({ path: token.replace(/\/+$/, ""), kind: "folder", arg: token.replace(/\/+$/, "") });
      continue;
    }
    const lineMatch = token.match(/^(.*?):(\d+)(?:-(\d+))?$/);
    if (lineMatch) {
      const startLine = Number(lineMatch[2]);
      const endLine = lineMatch[3] === undefined ? startLine : Number(lineMatch[3]);
      if (startLine < 1 || endLine < startLine) continue;
      mentions.push({ path: lineMatch[1], startLine, endLine });
    } else if (token.includes("/") || token.includes(".")) {
      mentions.push({ path: token });
    }
  }
  return mentions;
}

/** The last terminal output, capped; an empty terminal says so plainly. */
export function resolveTerminalOutput(output: string | null): ResolvedExtra {
  if (!output || !output.trim()) {
    return { label: "Terminal (last output)", content: "No terminal output has been captured yet." };
  }
  const { text } = truncate(output.trim(), MAX_EXTRA_CHARS);
  return { label: "Terminal (last output)", content: text };
}

/** `git diff --name-only` plus `git diff --stat`, both read-only. An empty
 * diff says so instead of sending nothing. */
export function resolveGitChanges(nameOnly: string, stat: string): ResolvedExtra {
  const names = nameOnly.split("\n").map((line) => line.trim()).filter(Boolean);
  if (names.length === 0) {
    return { label: "Git changes", content: "No uncommitted changes — git diff is empty." };
  }
  const body = [`Changed files (${names.length}):`, ...names.map((name) => `- ${name}`), "", stat.trim()].join("\n").trim();
  const { text } = truncate(body, MAX_EXTRA_CHARS);
  return { label: "Git changes", content: text };
}

/** A @folder/ mention resolves to a capped file listing, never contents. */
export function resolveFolderListing(folder: string, files: string[]): ResolvedExtra {
  const shown = files.slice(0, MAX_FOLDER_FILES);
  const lines = [`Files in ${folder} (${files.length}):`, ...shown.map((file) => `- ${file}`)];
  if (files.length > MAX_FOLDER_FILES) lines.push(`…and ${files.length - MAX_FOLDER_FILES} more.`);
  return { label: `Folder ${folder}`, content: lines.join("\n") };
}

/** Fetch a URL's text, capped. No auth, no JS rendering: a page that needs
 * either comes back as a plain failure message, never an invented summary. */
export async function resolveUrlContent(url: string, fetchText: (url: string) => Promise<string | null>): Promise<ResolvedExtra> {
  let text: string | null = null;
  try {
    text = await fetchText(url);
  } catch {
    text = null;
  }
  if (!text || !text.trim()) {
    return { label: `URL ${url}`, content: `Could not fetch ${url} — the page did not answer. Try again, or paste the text instead.` };
  }
  const { text: capped } = truncate(text.trim(), MAX_EXTRA_CHARS);
  return { label: `URL ${url}`, content: capped };
}

export interface SymbolEntry {
  name: string;
  kind: string;
  file: string;
  line: number;
}

/** Workspace symbol search is host-side (vscode.executeWorkspaceSymbolProvider);
 * this is the pure matcher over its results, prefix matches first. */
export const WORKSPACE_SYMBOL_COMMAND = "vscode.executeWorkspaceSymbolProvider";

export function matchSymbols(query: string, symbols: SymbolEntry[]): SymbolEntry[] {
  const needle = query.toLowerCase();
  const scored = symbols
    .map((symbol) => {
      const name = symbol.name.toLowerCase();
      if (name === needle) return { symbol, score: 0 };
      if (name.startsWith(needle)) return { symbol, score: 1 };
      if (name.includes(needle)) return { symbol, score: 2 };
      return null;
    })
    .filter((entry): entry is { symbol: SymbolEntry; score: number } => entry !== null)
    .sort((a, b) => a.score - b.score || a.symbol.name.localeCompare(b.symbol.name));
  return scored.slice(0, MAX_SYMBOL_MATCHES).map((entry) => entry.symbol);
}

export function resolveSymbolMatches(query: string, matches: SymbolEntry[]): ResolvedExtra {
  if (matches.length === 0) {
    return { label: `Symbol ${query}`, content: `No workspace symbol named ${query} was found.` };
  }
  const lines = [`Symbols matching ${query}:`, ...matches.map((entry) => `- ${entry.name} (${entry.kind}) — ${entry.file}:${entry.line}`)];
  return { label: `Symbol ${query}`, content: lines.join("\n") };
}

/** Lines of a file, 1-based inclusive. A missing range returns the whole file. */
export function sliceLines(content: string, startLine?: number, endLine?: number): string {
  if (startLine === undefined) return content;
  const lines = content.split("\n");
  const from = Math.max(0, startLine - 1);
  const to = endLine === undefined ? from + 1 : Math.min(lines.length, endLine);
  return lines.slice(from, to).join("\n");
}

function truncate(text: string, max: number): { text: string; truncated: boolean } {
  if (text.length <= max) return { text, truncated: false };
  return { text: text.slice(0, max), truncated: true };
}

/** The footer the extension appends to a message, telling the bot what it is
 * looking at and how to propose changes back. */
export function formatContextBlock(parts: ContextParts): string {
  const lines: string[] = ["", "---", "[VS Code context]"];
  if (parts.openFile) lines.push(`Open file: ${parts.openFile}`);
  if (parts.selection) {
    const { file, startLine, endLine, text } = parts.selection;
    lines.push(`Selection (${file}:${startLine}-${endLine}):`);
    lines.push("```");
    lines.push(text);
    lines.push("```");
  }
  for (const mention of parts.mentions ?? []) {
    lines.push(`File ${mention.resolvedPath}${mention.startLine !== undefined ? `:${mention.startLine}${mention.endLine !== undefined && mention.endLine !== mention.startLine ? `-${mention.endLine}` : ""}` : ""}:`);
    lines.push("```");
    lines.push(mention.content);
    lines.push("```");
  }
  for (const file of parts.truncatedFiles ?? []) {
    lines.push(`File ${file}: contents too large to include; ask for a smaller range if you need it.`);
  }
  for (const extra of parts.extras ?? []) {
    lines.push(`${extra.label}:`);
    lines.push("```");
    lines.push(extra.content);
    lines.push("```");
  }
  if (parts.diagnostics && parts.diagnostics.length > 0) {
    lines.push("Problems:");
    for (const entry of parts.diagnostics) {
      lines.push(`- ${entry.file}:${entry.line}:${entry.column} ${entry.severity}: ${entry.message}`);
    }
  }
  return lines.join("\n");
}

/** Instruction appended to the first message of a thread, so the bot knows
 * how to hand changes back to the panel. When the bot can reach the files
 * itself it uses its own tools; the blocks below are the fallback for when
 * it cannot. */
export const EDIT_FORMAT_NOTE = [
  "You are chatting from VS Code. When you can, change files and run commands with your own tools. When you cannot reach a file, reply with its complete new contents in a fenced block marked edit: followed by the workspace-relative path, for example ```edit:src/app.ts. When you want the user to run a command in VS Code instead of running it yourself, put it in a fenced block labelled shell, bash, sh, zsh, powershell or pwsh — the label picks the shell it runs in.",
  "When the user asks for a document, build it with your document tools (filegen_document for .docx, filegen_pdf for .pdf, filegen_presentation for .pptx) and reply with the saved file path. When the user asks to convert a document, say which tool you used and the saved path of the result.",
].join(" ");

/** What a turn may do. Chat answers only; Plan proposes, never applies;
 * Build applies edits and commands behind the permission-mode gates. The
 * default is Build, which is what the panel did before modes existed. */
export type WorkMode = "chat" | "plan" | "build";

export interface WorkModeInfo {
  mode: WorkMode;
  /** Short label shown in the composer picker. */
  label: string;
  /** One line for the picker and the slash help. */
  description: string;
}

export const WORK_MODES: readonly WorkModeInfo[] = [
  { mode: "chat", label: "Chat", description: "Ask and discuss — nothing changes, nothing runs." },
  { mode: "plan", label: "Plan", description: "Ask the bot to plan first and change nothing — a request in the message, not a lock. Approve with Implement, then it builds." },
  { mode: "build", label: "Build", description: "Build directly — edits and commands run behind the permission mode." },
];

export function workModeInfo(mode: WorkMode): WorkModeInfo {
  return WORK_MODES.find((entry) => entry.mode === mode) ?? WORK_MODES[2];
}

/** A stored value that is not a mode fails closed to Build, the old behaviour. */
export function parseWorkMode(value: unknown): WorkMode {
  return value === "chat" || value === "plan" ? value : "build";
}

/** Instruction for Chat mode: answer only, and say what a change would
 * take instead of making it. */
export const CHAT_INSTRUCTION =
  "Answer only: do not change any files and do not run any commands. If the user asks for a change, explain what you would do and which files it touches, and offer to switch to Plan or Build.";

/** Instruction prepended in plan mode: a request to the bot to plan and
 * approve first, not an enforced rule — with an acts-as-owner key the bot
 * still has its own file and shell tools. */
export const PLAN_INSTRUCTION =
  "Plan only: do not change any files and do not run any commands. Write a concrete step-by-step plan for this task, naming the files each step touches. End with one line: 'Ready to implement — say so and I will do it.'";

/** Builds the full message the bot receives: the user's text, the mode
 * instruction, and the context block, kept under the Bot API's message
 * limit. The edit-format note only goes out in Build mode, when the bot
 * may actually write edit blocks. */
export function composeMessage(
  text: string,
  parts: ContextParts,
  opts: { workMode?: WorkMode; includeFormatNote?: boolean; permissionModeLine?: string } = {},
): { message: string; contextAttached: boolean } {
  const mode = opts.workMode ?? "build";
  const chunks: string[] = [text];
  if (mode === "chat") chunks.push(CHAT_INSTRUCTION);
  if (mode === "plan") chunks.push(PLAN_INSTRUCTION);
  if (opts.permissionModeLine) chunks.push(opts.permissionModeLine);
  if (opts.includeFormatNote && mode === "build") chunks.push(EDIT_FORMAT_NOTE);
  let message = chunks.join("\n\n");
  const block = formatContextBlock(parts);
  const contextAttached = block.trim().length > "---\n[VS Code context]".length;
  if (contextAttached) {
    const room = 19_000 - message.length;
    if (room > 200) message += block.slice(0, room);
  }
  return { message, contextAttached };
}

/** The system prompt sent with every Direct-mode turn. */
export const DIRECT_SYSTEM_PROMPT =
  "You are SanRemes, a coding helper inside VS Code. Answer plainly and concisely. When you change a file, write the change as an edit block (```edit:relative/path, the full new contents of the file). When you want a command run, write it as a shell block (```shell, ```bash, ```sh, ```zsh, ```powershell or ```pwsh — the label picks the shell). Only one action per turn. Do not invent files, commands, or facts.";

/** The Direct system prompt per work mode. Chat answers only and never
 * mentions edit blocks; Plan plans only; Build is the full prompt. */
export const DIRECT_SYSTEM_PROMPTS: Record<WorkMode, string> = {
  chat: "You are SanRemes, a coding helper inside VS Code. Answer plainly and concisely. Do not change any files and do not run any commands. If the user asks for a change, explain what you would do and which files it touches, and offer to switch to Plan or Build.",
  plan: "You are SanRemes, a coding helper inside VS Code. Plan only: do not change any files and do not run any commands. Write a concrete step-by-step plan for the task, naming the files each step touches. End with one line: 'Ready to implement — say so and I will do it.'",
  build: DIRECT_SYSTEM_PROMPT,
};

/** Cap on a Direct-mode request, so a long history cannot push the call over
 * the provider's limit. The current message is already capped by
 * composeMessage; history is dropped oldest-first when it would overflow. */
export const MAX_DIRECT_CHARS = 30_000;

/** Builds the messages a Direct provider receives: the system prompt for
 * the work mode, the recent history, and the current message with its
 * context block. */
export function composeDirectMessages(
  text: string,
  parts: ContextParts,
  history: Array<{ role: "user" | "assistant"; content: string }>,
  opts: { workMode?: WorkMode; includeFormatNote?: boolean; permissionModeLine?: string } = {},
): DirectChatMessage[] {
  const { message } = composeMessage(text, parts, opts);
  const mode = opts.workMode ?? "build";
  const messages: DirectChatMessage[] = [{ role: "system", content: DIRECT_SYSTEM_PROMPTS[mode] }];
  for (const entry of history.slice(-10)) {
    messages.push({ role: entry.role, content: entry.content.slice(0, 4000) });
  }
  messages.push({ role: "user", content: message });
  const totalChars = (): number => messages.reduce((sum, entry) => sum + directTextContent(entry).length, 0);
  while (totalChars() > MAX_DIRECT_CHARS && messages.length > 2) messages.splice(1, 1);
  return messages;
}

/** Resolves parsed mentions against workspace folders. The provider passes
 * its own existence check so this stays testable without VS Code. */
export function resolveMentions(
  mentions: Mention[],
  folders: string[],
  readFile: (absolutePath: string) => string | null,
): { resolved: ResolvedMention[]; missing: string[]; truncated: string[] } {
  const resolved: ResolvedMention[] = [];
  const missing: string[] = [];
  const truncated: string[] = [];
  const seen = new Set<string>();
  for (const mention of mentions) {
    if (mention.kind) continue;
    if (seen.has(mention.path)) continue;
    seen.add(mention.path);
    let found: { relative: string; content: string } | null = null;
    for (const folder of folders) {
      const candidate = `${folder.replace(/\/+$/, "")}/${mention.path}`;
      const content = readFile(candidate);
      if (content !== null) {
        found = { relative: mention.path, content };
        break;
      }
    }
    if (!found) {
      missing.push(mention.path);
      continue;
    }
    const ranged = sliceLines(found.content, mention.startLine, mention.endLine);
    const { text, truncated: wasTruncated } = truncate(ranged, MAX_FILE_CHARS);
    if (wasTruncated) truncated.push(found.relative);
    resolved.push({ ...mention, resolvedPath: found.relative, content: text });
  }
  return { resolved, missing, truncated };
}
