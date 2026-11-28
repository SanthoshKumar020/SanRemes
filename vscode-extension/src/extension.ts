import * as crypto from "node:crypto";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import * as vscode from "vscode";
import {
  BotApiError,
  DEFAULT_WAIT_SECONDS,
  MAX_MESSAGE_CHARS,
  probe,
  sendMessage,
  waitForReply,
  type BotApiConfig,
  type BotApiResult,
} from "./botApi";
import {
  checkpointFromChanges,
  diffSnapshots,
  restoreCheckpoint,
  snapshotDir,
  type Checkpoint,
  type Snapshot,
} from "./changes";
import {
  composeMessage,
  parseMentions,
  resolveMentions,
  type ContextParts,
  type DiagnosticsEntry,
} from "./context";
import { isSafeRelativePath, parseEditBlocks, parseShellBlocks } from "./edits";
import { SessionStore, sessionTitle, type ChatEntry } from "./sessions";
import { parseSlash, slashHelp } from "./slash";
import { chatHtml } from "./webview";

/** SecretStorage key for the Bot API key. The key is shown once on the desktop
 * app's Bot API card; VS Code keeps it in the OS credential store. */
const SECRET_KEY = "sanremes.botApiKey";
/** SecretStorage key for the map of bot IDs to keys, so switching bots does
 * not ask for a key twice. Also SecretStorage only, never a file. */
const KEYS_MAP_KEY = "sanremes.botApiKeys";
/** globalState key for checkpoints, grouped by thread ID. */
const CHECKPOINTS_KEY = "sanremes.checkpoints";
/** URI scheme the diff viewer reads a checkpoint's before-state through. */
const BEFORE_SCHEME = "sanremes-before";
const MAX_CHECKPOINTS_PER_THREAD = 8;
/** Longest command output kept in the panel and offered back to the bot. */
const MAX_COMMAND_OUTPUT_CHARS = 4_000;

interface Action {
  id: string;
  label: string;
  data?: string;
}

type Entry = ChatEntry & { actions?: Action[] };

interface StoredCheckpoint {
  folder: string;
  checkpoint: Checkpoint;
}

const APPROVAL_NOTE =
  "That needs your approval. Open SanRemes on your laptop and approve it in the thread, then send your message again.";
const STILL_WORKING_NOTE =
  "Still working on it — the answer will be in the SanRemes thread on your laptop. Send another message to check again.";
const FENCED_NOTE =
  "This bot's key does not act as the owner, so the bot can only answer from what it already knows — it cannot change files or run commands. Switch acts-as-owner on in the desktop app's Bot API card, or use the Apply buttons on edit blocks the bot writes.";

/** Contents the diff viewer serves for checkpoint before-states. Keyed by
 * "<checkpointId>/<relative path>". */
const beforeContents = new Map<string, string>();

function errorText(error: unknown): string {
  if (error instanceof BotApiError) {
    if (error.code === "unreachable") return "Could not reach SanRemes. Open the desktop app, or run pnpm sanremes serve from the repo, then retry.";
    if (error.code === "invalid_key") return "The Bot API key was rejected. Set the key from the bot's Bot API card again.";
    if (error.code === "api_off") return error.message;
    if (error.code === "no_such_bot") return "No bot with that ID, or the Bot API is off for it. Check the bot ID in settings.";
    if (error.code === "rate_limited") return "Too many calls: this key takes 10 a minute. Wait a minute and send again.";
    return error.message;
  }
  return error instanceof Error ? error.message : "Something went wrong sending that message.";
}

function beforeUri(checkpointId: string, relativePath: string): vscode.Uri {
  return vscode.Uri.parse(`${BEFORE_SCHEME}://checkpoint/${checkpointId}/${relativePath}`);
}

function beforeKey(checkpointId: string, relativePath: string): string {
  return `${checkpointId}/${relativePath}`;
}

function relativeDisplay(folder: string, relativePath: string, multiRoot: boolean): string {
  if (!multiRoot) return relativePath;
  return `${path.basename(folder)}/${relativePath}`;
}

class ChatProvider implements vscode.WebviewViewProvider {
  private view?: vscode.WebviewView;
  private entries: Entry[] = [];
  private threadId?: string;
  private busy = false;
  private abort?: AbortController;
  private icons: Record<string, string>;
  private planMode = false;
  private turnIndex = 0;
  private sessions: SessionStore;
  private checkpoints: StoredCheckpoint[] = [];
  private pendingDiagnostics: DiagnosticsEntry[] = [];
  private actionHandlers = new Map<string, () => void | Promise<void>>();

  constructor(private readonly context: vscode.ExtensionContext) {
    this.icons = {};
    for (const name of [
      "bot",
      "send",
      "refresh-cw",
      "plus",
      "triangle-alert",
      "key-round",
      "message-square",
      "history",
      "paperclip",
      "clipboard-list",
      "bug",
      "git-compare",
      "undo-2",
      "terminal",
      "play",
      "file-diff",
    ]) {
      try {
        this.icons[name] = fs.readFileSync(path.join(context.extensionPath, "media", "icons", `${name}.svg`), "utf8");
      } catch {
        this.icons[name] = "";
      }
    }
    this.sessions = new SessionStore(context.globalState);
  }

  resolveWebviewView(view: vscode.WebviewView): void {
    this.view = view;
    view.webview.options = { enableScripts: true, localResourceRoots: [this.context.extensionUri] };
    const nonce = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");
    view.webview.html = chatHtml(this.icons, nonce);
    view.webview.onDidReceiveMessage((message: { type: string; text?: string; command?: string; id?: string }) => {
      if (message.type === "ready") void this.onReady();
      else if (message.type === "send" && message.text) void this.send(message.text);
      else if (message.type === "command" && message.command) void vscode.commands.executeCommand(message.command);
      else if (message.type === "action" && message.id) void this.runAction(message.id);
    });
    view.onDidDispose(() => {
      this.view = undefined;
    });
  }

  private post(message: unknown): void {
    void this.view?.webview.postMessage(message);
  }

  private setStatus(text: string, kind: "" | "ok" | "working" | "error" = ""): void {
    this.post({ type: "setStatus", text, kind });
  }

  private setBusy(busy: boolean): void {
    this.busy = busy;
    this.post({ type: "setBusy", busy });
  }

  private setPlan(on: boolean): void {
    this.planMode = on;
    this.post({ type: "setPlan", on });
  }

  private append(role: Entry["role"], text: string, actions?: Action[]): void {
    const entry: Entry = { role, text };
    if (actions && actions.length > 0) entry.actions = actions;
    this.entries.push(entry);
    this.registerActionHandlers(entry);
    this.post({ type: "append", role, text, actions: entry.actions });
  }

  private registerActionHandlers(entry: Entry): void {
    for (const action of entry.actions ?? []) {
      const handler = this.actionFor(action);
      if (handler) this.actionHandlers.set(action.id, handler);
    }
  }

  private actionFor(action: Action): (() => void | Promise<void>) | undefined {
    const [kind, ...rest] = action.id.split(":");
    if (kind === "diff") {
      const checkpointId = rest[0];
      const relativePath = rest.slice(1).join(":");
      return () => this.showDiff(checkpointId, relativePath);
    }
    if (kind === "undo") {
      const checkpointId = rest[0];
      const relativePath = rest.slice(1).join(":");
      return () => this.undoFile(checkpointId, relativePath);
    }
    if (kind === "rewind") {
      return () => this.rewindTurn(rest.join(":"));
    }
    if (kind === "run") {
      return () => this.runShellCommand(action.data ?? "");
    }
    if (kind === "apply") {
      return () => this.applyEdit(action.data ?? "");
    }
    if (kind === "implement") {
      return () => this.implementPlan();
    }
    if (kind === "send-output") {
      return () => this.send(action.data ?? "");
    }
    return undefined;
  }

  private async runAction(id: string): Promise<void> {
    const handler = this.actionHandlers.get(id);
    if (!handler) return;
    try {
      await handler();
    } catch (error) {
      this.append("error", error instanceof Error ? error.message : "That action failed.");
    }
  }

  private async config(): Promise<{ config?: BotApiConfig; missing: string[] }> {
    const settings = vscode.workspace.getConfiguration("sanremes");
    const baseUrl = (settings.get<string>("botApiUrl") ?? "").trim() || "http://127.0.0.1:8800";
    const botId = (settings.get<string>("botId") ?? "").trim();
    const key = (await this.context.secrets.get(SECRET_KEY)) ?? "";
    const missing: string[] = [];
    if (!key) missing.push("Bot API key");
    if (!botId) missing.push("bot ID");
    if (missing.length > 0) return { missing };
    return { config: { baseUrl, botId, key }, missing };
  }

  private refresh(): void {
    if (!this.view) return;
    if (this.entries.length === 0) {
      this.post({ type: "showEmpty" });
      return;
    }
    this.post({ type: "restore", entries: this.entries, composerEnabled: !this.busy });
  }

  private async onReady(): Promise<void> {
    const currentBotId = vscode.workspace.getConfiguration("sanremes").get<string>("botId") ?? "";
    const latest = this.sessions.list().find((session) => !session.botId || session.botId === currentBotId);
    if (latest && latest.entries.length > 0) {
      this.threadId = latest.threadId;
      this.entries = latest.entries.map((entry) => ({ ...entry }));
      for (const entry of this.entries) this.registerActionHandlers(entry);
      this.loadCheckpoints();
      this.refresh();
    }
    await this.checkConnection();
  }

  async checkConnection(): Promise<boolean> {
    const { config, missing } = await this.config();
    if (!config) {
      this.setStatus(missing.length > 0 ? `Set up needed: ${missing.join(" and ")}.` : "", "error");
      if (this.entries.length === 0) this.post({ type: "showSetup" });
      else this.append("notice", "Set up needed: add the Bot API key and bot ID first (key icon above, or the SanRemes commands).");
      return false;
    }
    this.setStatus("Checking connection…", "working");
    const result = await probe(config);
    if (!result.reachable) {
      this.setStatus("SanRemes isn't running.", "error");
      if (this.entries.length === 0) this.post({ type: "showOffline" });
      else this.append("error", "Could not reach SanRemes. Open the desktop app, or run pnpm sanremes serve from the repo, then retry.");
      return false;
    }
    if (result.auth === "invalid_key") {
      this.setStatus("The Bot API key was rejected.", "error");
      this.append("error", "The Bot API key was rejected. Set the key from the bot's Bot API card again.");
      return false;
    }
    if (result.auth === "api_off") {
      this.setStatus("The Bot API is off for this bot.", "error");
      this.append("error", "The Bot API is off for this bot, or there is no bot with that ID. Check the bot ID, and switch the Bot API on in the desktop app.");
      return false;
    }
    this.setStatus(this.planMode ? "Connected · Plan mode." : "Connected.", "ok");
    if (this.entries.length === 0) this.post({ type: "showEmpty" });
    else this.refresh();
    return true;
  }

  private workspaceFolders(): vscode.WorkspaceFolder[] {
    return [...(vscode.workspace.workspaceFolders ?? [])];
  }

  private async collectContext(text: string): Promise<{ parts: ContextParts; missingMentions: string[] }> {
    const settings = vscode.workspace.getConfiguration("sanremes");
    const parts: ContextParts = {};
    const folders = this.workspaceFolders();
    const readFile = (absolutePath: string): string | null => {
      try {
        return fs.readFileSync(absolutePath, "utf8");
      } catch {
        return null;
      }
    };
    let missingMentions: string[] = [];
    const mentions = parseMentions(text);
    if (mentions.length > 0 && folders.length > 0) {
      const resolved = resolveMentions(
        mentions,
        folders.map((folder) => folder.uri.fsPath),
        readFile,
      );
      parts.mentions = resolved.resolved;
      parts.truncatedFiles = resolved.truncated;
      missingMentions = resolved.missing;
    }
    const editor = vscode.window.activeTextEditor;
    if (settings.get<boolean>("attachOpenFile", true) && editor?.document.uri.scheme === "file") {
      parts.openFile = vscode.workspace.asRelativePath(editor.document.uri, false);
    }
    if (settings.get<boolean>("attachSelection", true) && editor && !editor.selection.isEmpty) {
      parts.selection = {
        file: vscode.workspace.asRelativePath(editor.document.uri, false),
        startLine: editor.selection.start.line + 1,
        endLine: editor.selection.end.line + 1,
        text: editor.document.getText(editor.selection).slice(0, 4000),
      };
    }
    parts.diagnostics = this.pendingDiagnostics.splice(0);
    return { parts, missingMentions };
  }

  private async snapshotWorkspace(): Promise<Map<string, Snapshot>> {
    const snapshots = new Map<string, Snapshot>();
    for (const folder of this.workspaceFolders()) {
      snapshots.set(folder.uri.fsPath, await snapshotDir(folder.uri.fsPath));
    }
    return snapshots;
  }

  private loadCheckpoints(): void {
    const all = this.context.globalState.get<Record<string, StoredCheckpoint[]>>(CHECKPOINTS_KEY, {});
    this.checkpoints = this.threadId ? (all[this.threadId] ?? []) : [];
    beforeContents.clear();
    for (const stored of this.checkpoints) {
      for (const file of stored.checkpoint.files) {
        if (file.before !== null) beforeContents.set(beforeKey(stored.checkpoint.id, file.path), file.before);
        else beforeContents.set(beforeKey(stored.checkpoint.id, file.path), "");
      }
    }
  }

  private async persistCheckpoints(): Promise<void> {
    const all = this.context.globalState.get<Record<string, StoredCheckpoint[]>>(CHECKPOINTS_KEY, {});
    if (!this.threadId) return;
    all[this.threadId] = this.checkpoints.slice(-MAX_CHECKPOINTS_PER_THREAD);
    await this.context.globalState.update(CHECKPOINTS_KEY, all);
  }

  private async saveSession(): Promise<void> {
    if (!this.threadId || this.entries.length === 0) return;
    const botId = vscode.workspace.getConfiguration("sanremes").get<string>("botId") ?? "";
    await this.sessions.save({
      threadId: this.threadId,
      botId,
      title: sessionTitle(this.entries),
      updatedAt: Date.now(),
      entries: this.entries.map((entry) => ({ role: entry.role, text: entry.text, ...(entry.actions ? { actions: entry.actions } : {}) })),
    });
  }

  async send(text: string): Promise<void> {
    if (this.busy) return;
    const trimmed = text.slice(0, MAX_MESSAGE_CHARS).trim();
    if (!trimmed) return;
    const slash = parseSlash(trimmed);
    if (slash) {
      await this.handleSlash(slash.name);
      return;
    }
    const { config } = await this.config();
    if (!config) {
      this.post({ type: "showSetup" });
      return;
    }
    const { parts, missingMentions } = await this.collectContext(trimmed);
    if (missingMentions.length > 0) {
      this.append("notice", `Could not find in this workspace: ${missingMentions.join(", ")}.`);
    }
    const isFirstMessage = !this.threadId;
    const { message } = composeMessage(trimmed, parts, {
      planMode: this.planMode,
      includeFormatNote: isFirstMessage,
    });
    const beforeSnapshots = await this.snapshotWorkspace();
    this.append("user", trimmed);
    this.setBusy(true);
    this.abort = new AbortController();
    this.turnIndex += 1;
    const turnId = `turn-${this.turnIndex}`;
    try {
      const first = await sendMessage(config, message, { thread: this.threadId, waitSeconds: DEFAULT_WAIT_SECONDS });
      await this.handleResult(config, first, beforeSnapshots, turnId, isFirstMessage);
    } catch (error) {
      this.append("error", errorText(error));
      if (error instanceof BotApiError && error.code === "unreachable") this.setStatus("SanRemes isn't running.", "error");
    } finally {
      this.setBusy(false);
      this.abort = undefined;
      await this.saveSession();
    }
  }

  private async handleResult(
    config: BotApiConfig,
    result: BotApiResult,
    beforeSnapshots: Map<string, Snapshot>,
    turnId: string,
    isFirstMessage: boolean,
  ): Promise<void> {
    this.threadId = result.thread || this.threadId;
    if (result.kind === "reply") {
      this.setStatus(this.planMode ? "Connected · Plan mode." : "Connected.", "ok");
      await this.appendBotReply(result.reply || "Done.", beforeSnapshots, turnId, isFirstMessage);
      return;
    }
    if (result.kind === "needs_approval") {
      this.setStatus("Needs approval — answer in the desktop app.", "working");
      this.append("notice", APPROVAL_NOTE);
      return;
    }
    this.setStatus("Working…", "working");
    const followed = await waitForReply(config, result.thread, { signal: this.abort?.signal });
    if (followed.kind === "reply") {
      this.setStatus(this.planMode ? "Connected · Plan mode." : "Connected.", "ok");
      await this.appendBotReply(followed.reply || "Done.", beforeSnapshots, turnId, isFirstMessage);
    } else if (followed.kind === "needs_approval") {
      this.setStatus("Needs approval — answer in the desktop app.", "working");
      this.append("notice", APPROVAL_NOTE);
    } else {
      this.setStatus("Connected.", "ok");
      this.append("notice", STILL_WORKING_NOTE);
    }
  }

  private async appendBotReply(
    reply: string,
    beforeSnapshots: Map<string, Snapshot>,
    turnId: string,
    isFirstMessage: boolean,
  ): Promise<void> {
    const actions: Action[] = [];
    const editBlocks = parseEditBlocks(reply);
    editBlocks.forEach((block, index) => {
      actions.push({ id: `apply:${turnId}-${index}`, label: `Apply ${block.path}`, data: JSON.stringify(block) });
    });
    const shellBlocks = parseShellBlocks(reply);
    shellBlocks.forEach((block, index) => {
      const firstLine = block.command.split("\n")[0];
      actions.push({
        id: `run:${turnId}-${index}`,
        label: `Run: ${firstLine.length > 40 ? `${firstLine.slice(0, 37)}…` : firstLine}`,
        data: block.command,
      });
    });
    if (this.planMode) actions.push({ id: `implement:${turnId}`, label: "Implement this plan" });
    this.append("bot", reply, actions.length > 0 ? actions : undefined);
    if (reply.includes("can only answer from what this bot already knows")) {
      this.append("notice", FENCED_NOTE);
    } else if (isFirstMessage && this.workspaceFolders().length === 0) {
      this.append("notice", "No workspace folder is open, so the bot cannot see your files. Open the folder the bot works in to get diffs and checkpoints.");
    }
    await this.detectChanges(beforeSnapshots, turnId);
  }

  private async detectChanges(beforeSnapshots: Map<string, Snapshot>, turnId: string): Promise<void> {
    const folders = this.workspaceFolders();
    const multiRoot = folders.length > 1;
    const changedLines: string[] = [];
    const actions: Action[] = [];
    let totalChanged = 0;
    for (const folder of folders) {
      const before = beforeSnapshots.get(folder.uri.fsPath);
      if (!before) continue;
      const after = await snapshotDir(folder.uri.fsPath);
      const changes = diffSnapshots(before, after);
      if (changes.length === 0) continue;
      const checkpointId = `${turnId}-${folders.indexOf(folder)}`;
      const checkpoint = checkpointFromChanges(checkpointId, `Turn ${this.turnIndex}`, changes);
      this.checkpoints.push({ folder: folder.uri.fsPath, checkpoint });
      for (const file of checkpoint.files) {
        if (file.before !== null) beforeContents.set(beforeKey(checkpointId, file.path), file.before);
        else beforeContents.set(beforeKey(checkpointId, file.path), "");
      }
      totalChanged += changes.length;
      for (const change of changes.slice(0, 10)) {
        const display = relativeDisplay(folder.uri.fsPath, change.path, multiRoot);
        const mark = change.kind === "added" ? "+" : change.kind === "deleted" ? "-" : "~";
        changedLines.push(`${mark} ${display} (${change.kind})`);
        actions.push({ id: `diff:${checkpointId}:${change.path}`, label: `Diff ${display}` });
        actions.push({ id: `undo:${checkpointId}:${change.path}`, label: `Undo ${display}` });
      }
      if (changes.length > 10) changedLines.push(`…and ${changes.length - 10} more in this folder`);
    }
    if (totalChanged === 0) return;
    actions.push({ id: `rewind:${turnId}`, label: "Rewind this turn" });
    this.append(
      "notice",
      [`Changed ${totalChanged} file${totalChanged === 1 ? "" : "s"} in this turn:`, ...changedLines, "Diff shows the change; Undo puts one file back; Rewind restores every file as it was before this turn."].join("\n"),
      actions,
    );
    await this.persistCheckpoints();
  }

  private findCheckpoint(checkpointId: string): StoredCheckpoint | undefined {
    return this.checkpoints.find((stored) => stored.checkpoint.id === checkpointId);
  }

  private async showDiff(checkpointId: string, relativePath: string): Promise<void> {
    const stored = this.findCheckpoint(checkpointId);
    if (!stored) {
      this.append("error", "That checkpoint is gone. Rewind is only available for recent turns.");
      return;
    }
    const file = stored.checkpoint.files.find((item) => item.path === relativePath);
    if (!file) return;
    const afterUri = vscode.Uri.file(path.join(stored.folder, relativePath));
    const label = `${relativePath} (before this turn) vs ${relativePath} (after)`;
    await vscode.commands.executeCommand("vscode.diff", beforeUri(checkpointId, relativePath), afterUri, label);
  }

  private async undoFile(checkpointId: string, relativePath: string): Promise<void> {
    const stored = this.findCheckpoint(checkpointId);
    if (!stored) {
      this.append("error", "That checkpoint is gone. Rewind is only available for recent turns.");
      return;
    }
    const file = stored.checkpoint.files.find((item) => item.path === relativePath);
    if (!file) return;
    const single: Checkpoint = { id: checkpointId, at: stored.checkpoint.at, label: stored.checkpoint.label, files: [file] };
    const result = await restoreCheckpoint(stored.folder, single);
    if (result.restored.length > 0) this.append("notice", `Undid ${relativePath}.`);
    else this.append("error", `Could not undo ${relativePath} — its before-state was not kept (binary or oversize file).`);
  }

  private async rewindTurn(turnId: string): Promise<void> {
    const matching = this.checkpoints.filter((stored) => stored.checkpoint.id.startsWith(`${turnId}-`));
    if (matching.length === 0) {
      this.append("error", "Nothing to rewind for that turn.");
      return;
    }
    const restored: string[] = [];
    const skipped: string[] = [];
    for (const stored of matching) {
      const result = await restoreCheckpoint(stored.folder, stored.checkpoint);
      restored.push(...result.restored);
      skipped.push(...result.skipped);
    }
    this.append(
      "notice",
      restored.length > 0
        ? `Rewound ${restored.length} file${restored.length === 1 ? "" : "s"} to before this turn.${skipped.length > 0 ? ` Skipped (binary or oversize): ${skipped.join(", ")}.` : ""}`
        : "Nothing was restored — the before-states were not kept (binary or oversize files).",
    );
  }

  private async applyEdit(data: string): Promise<void> {
    let block: { path?: unknown; content?: unknown };
    try {
      block = JSON.parse(data) as { path?: unknown; content?: unknown };
    } catch {
      this.append("error", "That edit block could not be read.");
      return;
    }
    if (typeof block.path !== "string" || typeof block.content !== "string" || !isSafeRelativePath(block.path)) {
      this.append("error", "That edit has an unsafe path. Edits only apply inside the workspace.");
      return;
    }
    const folders = this.workspaceFolders();
    if (folders.length === 0) {
      this.append("error", "Open a workspace folder first — there is nowhere to apply the edit.");
      return;
    }
    const folder = folders[0];
    const target = vscode.Uri.file(path.join(folder.uri.fsPath, block.path));
    let before: string | null;
    let existed = true;
    try {
      before = fs.readFileSync(target.fsPath, "utf8");
    } catch {
      before = null;
      existed = false;
    }
    await vscode.workspace.fs.writeFile(target, Buffer.from(block.content, "utf8"));
    const checkpointId = `edit-${Date.now().toString(36)}`;
    const checkpoint: Checkpoint = {
      id: checkpointId,
      at: Date.now(),
      label: `Apply ${block.path}`,
      files: [{ path: block.path, existed, before }],
    };
    this.checkpoints.push({ folder: folder.uri.fsPath, checkpoint });
    beforeContents.set(beforeKey(checkpointId, block.path), before ?? "");
    await this.persistCheckpoints();
    const actions: Action[] = [
      { id: `diff:${checkpointId}:${block.path}`, label: `Diff ${block.path}` },
      { id: `undo:${checkpointId}:${block.path}`, label: `Undo ${block.path}` },
    ];
    this.append("notice", `Applied the edit to ${block.path}.`, actions);
    await vscode.commands.executeCommand("vscode.diff", beforeUri(checkpointId, block.path), target, `${block.path} (before edit) ↔ ${block.path}`);
  }

  private async runShellCommand(command: string): Promise<void> {
    const trimmed = command.trim();
    if (!trimmed) return;
    const folders = this.workspaceFolders();
    const cwd = folders.length > 0 ? folders[0].uri.fsPath : os.homedir();
    const id = crypto.randomBytes(6).toString("hex");
    const scriptFile = path.join(os.tmpdir(), `sanremes-cmd-${id}${process.platform === "win32" ? ".ps1" : ".sh"}`);
    const logFile = path.join(os.tmpdir(), `sanremes-cmd-${id}.log`);
    try {
      fs.writeFileSync(scriptFile, trimmed, "utf8");
    } catch (error) {
      this.append("error", `Could not stage the command: ${error instanceof Error ? error.message : "unknown error"}`);
      return;
    }
    const terminal = vscode.window.createTerminal({
      name: "SanRemes",
      cwd,
      ...(process.platform === "win32" ? { shellPath: "powershell.exe" } : {}),
    });
    terminal.show();
    if (process.platform === "win32") {
      terminal.sendText(`powershell -NoProfile -ExecutionPolicy Bypass -File "${scriptFile}" *> "${logFile}"; "SANREMES_EXIT:$LASTEXITCODE" | Out-File -Append "${logFile}"`);
    } else {
      terminal.sendText(`bash "${scriptFile}" > "${logFile}" 2>&1; echo "SANREMES_EXIT:$?" >> "${logFile}"`);
    }
    this.append("notice", `Running in the SanRemes terminal:\n${trimmed}`);
    const started = Date.now();
    const timer = setInterval(() => {
      let content: string | null = null;
      try {
        content = fs.readFileSync(logFile, "utf8");
      } catch {
        content = null;
      }
      const marker = content?.match(/SANREMES_EXIT:(-?\d+)\s*$/m);
      if (marker && content) {
        clearInterval(timer);
        const exitCode = Number(marker[1]);
        const output = content
          .slice(0, marker.index)
          .replace(/\r\n/g, "\n")
          .trim()
          .slice(-MAX_COMMAND_OUTPUT_CHARS);
        const lines = [`Command finished (exit ${exitCode}):`, output || "(no output)"].join("\n");
        this.append("notice", lines, [
          { id: `send-output:${id}`, label: "Send output to bot", data: `Command output (exit ${exitCode}):\n${output}` },
        ]);
        void this.saveSession();
        try {
          fs.unlinkSync(scriptFile);
          fs.unlinkSync(logFile);
        } catch {
          // Temp files are harmless if they linger.
        }
        return;
      }
      if (Date.now() - started > 5 * 60_000) {
        clearInterval(timer);
        this.append("notice", "Still running after 5 minutes — check the SanRemes terminal. Its output is not captured once it finishes.");
      }
    }, 250);
  }

  private async implementPlan(): Promise<void> {
    this.setPlan(false);
    this.setStatus("Connected.", "ok");
    await this.send("Implement the plan above.");
  }

  private async handleSlash(name: string): Promise<void> {
    switch (name) {
      case "new":
        this.newChat();
        return;
      case "clear":
        this.entries = [];
        this.refresh();
        return;
      case "plan":
        this.setPlan(!this.planMode);
        this.setStatus(this.planMode ? "Connected · Plan mode." : "Connected.", "ok");
        this.append(
          "notice",
          this.planMode
            ? "Plan mode on: the bot plans first and changes nothing until you approve with Implement this plan."
            : "Plan mode off: the bot builds directly.",
        );
        return;
      case "history":
        await this.showHistory();
        return;
      case "model": {
        const settings = vscode.workspace.getConfiguration("sanremes");
        const botId = settings.get<string>("botId") ?? "";
        this.append(
          "notice",
          `The model is the bot's own setting in the desktop app — the Bot API has no model picker. This panel is talking to bot ${botId || "(not set)"}. Use SanRemes: Switch Bot to talk to a different bot.`,
        );
        return;
      }
      case "usage": {
        const { config } = await this.config();
        this.append(
          "notice",
          [
            `Connected to ${config?.baseUrl ?? "(not configured)"} as bot ${config?.botId ?? "(not set)"}.`,
            `Thread: ${this.threadId ?? "(none yet)"}.`,
            "Call limit: 10 Bot API calls a minute per key. Polling a working thread does not count.",
            "The Bot API sends no partial replies, so answers arrive whole, not streamed.",
          ].join("\n"),
        );
        return;
      }
      case "retry":
        await this.checkConnection();
        return;
      case "help":
        this.append("notice", slashHelp());
        return;
      default:
        this.append("notice", `Unknown command /${name}. ${slashHelp()}`);
        return;
    }
  }

  async showHistory(): Promise<void> {
    const currentBotId = vscode.workspace.getConfiguration("sanremes").get<string>("botId") ?? "";
    const sessions = this.sessions.list().filter((session) => !session.botId || session.botId === currentBotId);
    if (sessions.length === 0) {
      this.append("notice", "No earlier chats yet.");
      return;
    }
    const picked = await vscode.window.showQuickPick(
      sessions.map((session) => ({
        label: session.title,
        description: new Date(session.updatedAt).toLocaleString(),
        detail: session.threadId,
        session,
      })),
      { placeHolder: "Pick a chat to reopen", matchOnDescription: true },
    );
    if (!picked) return;
    await this.saveSession();
    this.abort?.abort();
    this.threadId = picked.session.threadId;
    this.entries = picked.session.entries.map((entry) => ({ ...entry }));
    for (const entry of this.entries) this.registerActionHandlers(entry);
    this.loadCheckpoints();
    this.setStatus(this.planMode ? "Connected · Plan mode." : "Connected.", "ok");
    this.refresh();
  }

  async togglePlan(): Promise<void> {
    await this.handleSlash("plan");
  }

  async attachFile(): Promise<void> {
    const files = await vscode.workspace.findFiles("**/*", "{**/node_modules/**,**/.git/**,**/out/**,**/dist/**}", 200);
    if (files.length === 0) {
      this.append("notice", "No files in this workspace to attach.");
      return;
    }
    const picked = await vscode.window.showQuickPick(
      files.map((uri) => vscode.workspace.asRelativePath(uri, false)),
      { placeHolder: "Pick a file to mention (@-mention — its contents go to the bot)" },
    );
    if (!picked) return;
    this.post({ type: "insertText", text: `@${picked} ` });
  }

  async attachProblems(): Promise<void> {
    const diagnostics = vscode.languages.getDiagnostics();
    const entries: DiagnosticsEntry[] = [];
    const active = vscode.window.activeTextEditor?.document.uri;
    const ordered = [...diagnostics].sort(([a], [b]) => (active && a.fsPath === active.fsPath ? -1 : active && b.fsPath === active.fsPath ? 1 : 0));
    for (const [uri, list] of ordered) {
      for (const diagnostic of list) {
        entries.push({
          file: vscode.workspace.asRelativePath(uri, false),
          line: diagnostic.range.start.line + 1,
          column: diagnostic.range.start.character + 1,
          severity: vscode.DiagnosticSeverity[diagnostic.severity] ?? "info",
          message: diagnostic.message.split("\n")[0],
        });
        if (entries.length >= 20) break;
      }
      if (entries.length >= 20) break;
    }
    if (entries.length === 0) {
      this.append("notice", "No problems in the Problems panel to attach.");
      return;
    }
    this.pendingDiagnostics = entries;
    this.setStatus(`Problems attached (${entries.length}) — send your message to include them.`, "working");
  }

  async switchBot(): Promise<void> {
    const settings = vscode.workspace.getConfiguration("sanremes");
    const currentBotId = (settings.get<string>("botId") ?? "").trim();
    const currentKey = (await this.context.secrets.get(SECRET_KEY)) ?? "";
    let map: Record<string, string> = {};
    try {
      map = JSON.parse((await this.context.secrets.get(KEYS_MAP_KEY)) ?? "{}") as Record<string, string>;
    } catch {
      map = {};
    }
    if (currentBotId && currentKey) map[currentBotId] = currentKey;
    const known = [...new Set([...Object.keys(map), ...(currentBotId ? [currentBotId] : [])])];
    const picked = await vscode.window.showQuickPick(
      [...known.map((botId) => ({ label: botId, description: botId === currentBotId ? "current bot" : "" })), { label: "Add another bot…", description: "" }],
      { placeHolder: "Pick a bot to chat with" },
    );
    if (!picked) return;
    let botId = picked.label;
    let key: string | undefined;
    if (botId === "Add another bot…") {
      const nextBotId = await vscode.window.showInputBox({
        title: "SanRemes bot ID",
        prompt: "The bot ID shown on the bot's Bot API card in the desktop app.",
        ignoreFocusOut: true,
      });
      if (!nextBotId?.trim()) return;
      botId = nextBotId.trim();
      const nextKey = await vscode.window.showInputBox({
        title: "SanRemes Bot API key",
        prompt: "Paste the key from that bot's Bot API card (starts bak_…). Stored in SecretStorage, never in a file.",
        password: true,
        ignoreFocusOut: true,
      });
      if (!nextKey?.trim()) return;
      key = nextKey.trim();
    } else {
      key = map[botId];
      if (!key) {
        const nextKey = await vscode.window.showInputBox({
          title: "SanRemes Bot API key",
          prompt: `Paste the key for bot ${botId} from its Bot API card (starts bak_…). Stored in SecretStorage, never in a file.`,
          password: true,
          ignoreFocusOut: true,
        });
        if (!nextKey?.trim()) return;
        key = nextKey.trim();
      }
    }
    map[botId] = key;
    await this.context.secrets.store(KEYS_MAP_KEY, JSON.stringify(map));
    await this.context.secrets.store(SECRET_KEY, key);
    await settings.update("botId", botId, vscode.ConfigurationTarget.Global);
    await this.saveSession();
    this.newChat();
    await this.checkConnection();
  }

  newChat(): void {
    void this.saveSession();
    this.abort?.abort();
    this.threadId = undefined;
    this.entries = [];
    this.checkpoints = [];
    this.pendingDiagnostics = [];
    this.setStatus(this.planMode ? "Connected · Plan mode." : "Connected.", "ok");
    this.post({ type: "showEmpty" });
    if (this.view) this.refresh();
  }
}

export function activate(context: vscode.ExtensionContext): void {
  const provider = new ChatProvider(context);
  context.subscriptions.push(
    vscode.workspace.registerTextDocumentContentProvider(BEFORE_SCHEME, {
      provideTextDocumentContent(uri: vscode.Uri): string {
        const parts = uri.path.split("/").filter(Boolean);
        if (parts.length < 2) return "";
        const checkpointId = parts[0];
        const relativePath = parts.slice(1).join("/");
        return beforeContents.get(beforeKey(checkpointId, relativePath)) ?? "";
      },
    }),
    vscode.window.registerWebviewViewProvider("sanremes.chat", provider, { webviewOptions: { retainContextWhenHidden: true } }),
    vscode.commands.registerCommand("sanremes.setApiKey", async () => {
      const key = await vscode.window.showInputBox({
        title: "SanRemes Bot API key",
        prompt: "Paste the key from the bot's Bot API card in the desktop app (starts bak_…). It is stored in VS Code's SecretStorage, never in a file.",
        password: true,
        ignoreFocusOut: true,
      });
      if (!key?.trim()) return;
      await context.secrets.store(SECRET_KEY, key.trim());
      await provider.checkConnection();
    }),
    vscode.commands.registerCommand("sanremes.setBotId", async () => {
      const settings = vscode.workspace.getConfiguration("sanremes");
      const botId = await vscode.window.showInputBox({
        title: "SanRemes bot ID",
        prompt: "The bot ID shown on the bot's Bot API card in the desktop app.",
        value: settings.get<string>("botId") ?? "",
        ignoreFocusOut: true,
      });
      if (botId === undefined) return;
      await settings.update("botId", botId.trim(), vscode.ConfigurationTarget.Global);
      await provider.checkConnection();
    }),
    vscode.commands.registerCommand("sanremes.newChat", () => provider.newChat()),
    vscode.commands.registerCommand("sanremes.retryConnection", () => provider.checkConnection()),
    vscode.commands.registerCommand("sanremes.switchBot", () => provider.switchBot()),
    vscode.commands.registerCommand("sanremes.showHistory", () => provider.showHistory()),
    vscode.commands.registerCommand("sanremes.togglePlan", () => provider.togglePlan()),
    vscode.commands.registerCommand("sanremes.attachFile", () => provider.attachFile()),
    vscode.commands.registerCommand("sanremes.attachProblems", () => provider.attachProblems()),
  );
}

export function deactivate(): void {}
