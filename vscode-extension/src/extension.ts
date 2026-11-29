import { spawnSync } from "node:child_process";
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
  composeDirectMessages,
  composeMessage,
  parseMentions,
  parseWorkMode,
  resolveMentions,
  workModeInfo,
  type ContextParts,
  type DiagnosticsEntry,
  type WorkMode,
} from "./context";
import {
  COPILOT_INSTALL_HINT,
  CopilotError,
  listCopilotModels,
  lmAvailable,
  probeCopilot,
  sendCopilotMessage,
  type CopilotModelInfo,
} from "./copilotChat";
import {
  DIRECT_PROVIDERS,
  DirectApiError,
  DirectKeyStore,
  directProviderInfo,
  isRetiredDirectModel,
  maskKey,
  parseChatMode,
  parseDirectProvider,
  probeDirect,
  sendDirectMessage,
  type ChatMode,
  type DirectChatMessage,
  type DirectConfig,
  type DirectProvider,
} from "./directApi";
import {
  docKindFor,
  docxToPdfBytes,
  extractDocxText,
  extractPdfText,
  findDocPaths,
  generateDocxBytes,
  generatePdfBytes,
  markdownToBlocks,
  pdfToDocxBytes,
  type DocKind,
} from "./documents";
import { isSafeRelativePath, parseEditBlocks, parseShellBlocks } from "./edits";
import {
  PERMISSION_MODES,
  isDestructiveShell,
  modeAllowsEdit,
  modeAllowsShell,
  parsePermissionMode,
  permissionModeInfo,
  permissionModeLine,
  type PermissionMode,
} from "./permissions";
import { SessionStore, sessionTitle, type ChatEntry } from "./sessions";
import { parseSlash, slashHelp } from "./slash";
import {
  DIRECT_VIDEO_LIMIT_NOTE,
  VIDEO_LIMIT_NOTE,
  detectFfmpeg,
  ffmpegFrameArgs,
  ffprobeArgs,
  isVideoFile,
  keyframeTimes,
  parseFfprobeProbe,
  videoBrief,
  type VideoFacts,
} from "./video";
import { chatHtml } from "./webview";
import { HubProvider } from "./hub";

/** SecretStorage key for the Bot API key. The key is shown once on the desktop
 * app's Bot API card; VS Code keeps it in the OS credential store. */
const SECRET_KEY = "sanremes.botApiKey";
/** SecretStorage key for the map of bot IDs to keys, so switching bots does
 * not ask for a key twice. Also SecretStorage only, never a file. */
const KEYS_MAP_KEY = "sanremes.botApiKeys";
/** globalState key for checkpoints, grouped by thread ID. */
const CHECKPOINTS_KEY = "sanremes.checkpoints";
/** workspaceState key for the permission mode. Stored per workspace, so a
 * throwaway folder and a trusted one can hold different modes. */
const PERMISSION_MODE_KEY = "sanremes.permissionMode";
/** workspaceState key for the chat mode: Bot API or Direct. */
const CHAT_MODE_KEY = "sanremes.chatMode";
/** workspaceState key for the Direct provider. */
const DIRECT_PROVIDER_KEY = "sanremes.directProvider";
/** workspaceState key for the Direct model chosen per provider. */
const DIRECT_MODELS_KEY = "sanremes.directModels";
/** workspaceState key for the work mode: Chat, Plan or Build. */
const WORK_MODE_KEY = "sanremes.workMode";
/** URI scheme the diff viewer reads a checkpoint's before-state through. */
const BEFORE_SCHEME = "sanremes-before";
const MAX_CHECKPOINTS_PER_THREAD = 8;
/** Longest command output kept in the panel and offered back to the bot. */
const MAX_COMMAND_OUTPUT_CHARS = 4_000;
/** Folder in the workspace a picked video and its keyframes are copied to,
 * so the bot can reach the file with its own tools. */
const VIDEO_DIR = "sanremes-videos";
/** Keyframes sampled from one video. */
const VIDEO_FRAME_COUNT = 4;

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

/** Direct providers and Copilot already phrase their failures for the panel,
 * so the message is passed through as-is. */
function directErrorText(error: unknown): string {
  if (error instanceof DirectApiError || error instanceof CopilotError) return error.message;
  return error instanceof Error ? error.message : "Something went wrong sending that message.";
}

/** The Language Model API has no system role, so the system prompt is folded
 * into the first user message. History turns are user/assistant already. */
function toCopilotMessages(messages: DirectChatMessage[]): vscode.LanguageModelChatMessage[] {
  const system = messages.find((entry) => entry.role === "system")?.content;
  const turns = messages.filter((entry) => entry.role !== "system");
  return turns.map((entry, index) => {
    const content = index === 0 && entry.role === "user" && system ? `${system}\n\n${entry.content}` : entry.content;
    return entry.role === "assistant"
      ? vscode.LanguageModelChatMessage.Assistant(content)
      : vscode.LanguageModelChatMessage.User(content);
  });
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
  private workMode: WorkMode = "build";
  private permissionMode: PermissionMode = "ask";
  private chatMode: ChatMode = "bot";
  private directProvider: DirectProvider = "groq";
  private directModels: Partial<Record<DirectProvider, string>> = {};
  private directKeys: DirectKeyStore;
  private copilotModels: CopilotModelInfo[] = [];
  private copilotToken?: vscode.CancellationTokenSource;
  private turnIndex = 0;
  private sessions: SessionStore;
  private checkpoints: StoredCheckpoint[] = [];
  private pendingDiagnostics: DiagnosticsEntry[] = [];
  private pendingDocEdit: { documentUri: string; kind: Exclude<DocKind, null>; format: "docx" | "pdf" } | null = null;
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
      "shield",
      "shield-alert",
      "file-text",
      "video",
      "file-down",
      "pen-line",
    ]) {
      try {
        this.icons[name] = fs.readFileSync(path.join(context.extensionPath, "media", "icons", `${name}.svg`), "utf8");
      } catch {
        this.icons[name] = "";
      }
    }
    this.sessions = new SessionStore(context.globalState);
    this.permissionMode = parsePermissionMode(context.workspaceState.get<unknown>(PERMISSION_MODE_KEY));
    this.workMode = parseWorkMode(context.workspaceState.get<unknown>(WORK_MODE_KEY));
    this.directKeys = new DirectKeyStore(context.secrets);
    this.chatMode = parseChatMode(context.workspaceState.get<unknown>(CHAT_MODE_KEY));
    this.directProvider = parseDirectProvider(context.workspaceState.get<unknown>(DIRECT_PROVIDER_KEY));
    const storedModels = context.workspaceState.get<Record<string, string>>(DIRECT_MODELS_KEY, {});
    for (const entry of DIRECT_PROVIDERS) {
      const model = storedModels[entry.id];
      if (typeof model === "string" && model.trim() && !isRetiredDirectModel(model.trim())) this.directModels[entry.id] = model.trim();
    }
  }

  /** The tag sessions are filed under: the mode and the bot ID in Bot API
   * mode, the mode and the provider in Direct mode, so switching modes or
   * providers never resumes the other chat. */
  private sessionTag(): string {
    return this.chatMode === "direct"
      ? `direct:${this.directProvider}:${this.workMode}`
      : `${vscode.workspace.getConfiguration("sanremes").get<string>("botId") ?? ""}:${this.workMode}`;
  }

  /** Sessions filed before modes existed carry no mode suffix. A legacy
   * session resumes once under the new tag instead of being orphaned. */
  private legacySessionTag(): string {
    return this.chatMode === "direct" ? `direct:${this.directProvider}` : (vscode.workspace.getConfiguration("sanremes").get<string>("botId") ?? "");
  }

  /** The newest session for this mode and provider/bot, falling back to a
   * legacy session filed before modes existed. */
  private findSession() {
    const tag = this.sessionTag();
    const legacy = this.legacySessionTag();
    const sessions = this.sessions.list();
    return sessions.find((session) => session.botId === tag) ?? sessions.find((session) => !session.botId || session.botId === legacy);
  }

  private directModel(): string {
    const stored = this.directModels[this.directProvider];
    if (stored && !isRetiredDirectModel(stored)) return stored;
    return directProviderInfo(this.directProvider).defaultModel;
  }

  private chatModeLabel(): string {
    return this.chatMode === "direct" ? `Direct · ${directProviderInfo(this.directProvider).label}` : "Bot API";
  }

  /** The connected status line: the work mode and the permission mode, so
   * the person always sees what the panel will do on its own. Build is the
   * default and needs no mention; Chat and Plan are called out. */
  private connectedStatus(): string {
    const parts = [this.chatMode === "direct" ? `Direct · ${directProviderInfo(this.directProvider).label} · ${this.directModel()}` : "Connected"];
    if (this.workMode !== "build") parts.push(workModeInfo(this.workMode).label);
    if (this.permissionMode !== "ask") parts.push(permissionModeInfo(this.permissionMode).label);
    return `${parts.join(" · ")}.`;
  }

  /** The model picker payload: every provider as a group, each model as an
   * option, each group labelled with whether its key is set — or, for
   * Copilot, whether a model is signed in. A stored model outside the
   * provider's fixed list is shown as its own option so the picker never
   * lies about what is selected. */
  private async postModelPicker(): Promise<void> {
    const groups: Array<{ id: DirectProvider; label: string; status: string; models: Array<{ id: string; label: string }> }> = [];
    for (const info of DIRECT_PROVIDERS) {
      if (info.id === "copilot") {
        const models = await this.refreshCopilotModels();
        groups.push({
          id: "copilot",
          label: info.label,
          status: models.length > 0 ? "signed in" : "not signed in",
          models: models.map((model) => ({ id: model.id, label: model.family || model.name })),
        });
        continue;
      }
      const saved = await this.directKeys.get(info.id);
      const current = this.directModelFor(info.id);
      const models = [...info.models];
      if (current && !models.includes(current)) models.push(current);
      groups.push({
        id: info.id,
        label: info.label,
        status: saved ? `key set ${maskKey(saved)}` : "needs key",
        models: models.map((model) => ({ id: model, label: model })),
      });
    }
    this.post({ type: "setModelPicker", groups, selected: `${this.directProvider}:${this.directModel()}` });
  }

  private directModelFor(provider: DirectProvider): string {
    const stored = this.directModels[provider];
    if (stored && !isRetiredDirectModel(stored)) return stored;
    return directProviderInfo(provider).defaultModel;
  }

  /** Switching the work mode starts a fresh session under the new tag, so a
   * plan never resumes as a build that applies edits on its own. */
  private async setWorkMode(mode: WorkMode, announce: boolean): Promise<void> {
    if (mode === this.workMode) {
      this.post({ type: "setWorkMode", mode });
      return;
    }
    await this.saveSession();
    this.workMode = mode;
    await this.context.workspaceState.update(WORK_MODE_KEY, mode);
    this.newChat();
    this.post({ type: "setWorkMode", mode });
    this.setStatus(this.connectedStatus(), "ok");
    if (announce) {
      const info = workModeInfo(mode);
      this.append(
        "notice",
        mode === "chat"
          ? "Chat mode: ask and discuss — nothing changes and nothing runs."
          : mode === "plan"
            ? "Plan mode on: the bot plans first and changes nothing until you approve with Implement this plan."
            : `Build mode: ${info.description}`,
      );
    }
  }

  /** From the composer bar: the mode picker posts the mode straight to the
   * host. */
  private async onWorkModeMessage(mode: unknown): Promise<void> {
    await this.setWorkMode(parseWorkMode(mode), true);
  }

  /** From the composer bar: "provider:modelId". Switching provider or
   * model starts a fresh session under the new tag. A provider without a
   * key shows its key field inline in the panel instead of an error. */
  private async onPickModelMessage(value: unknown): Promise<void> {
    if (typeof value !== "string") return;
    const separator = value.indexOf(":");
    if (separator < 1) return;
    const provider = parseDirectProvider(value.slice(0, separator));
    const model = value.slice(separator + 1);
    if (!model) return;
    if (provider !== this.directProvider) await this.setDirectProvider(provider);
    await this.setDirectModel(provider, model);
    await this.postModelPicker();
    if (provider === "copilot") {
      const models = await this.refreshCopilotModels();
      if (models.length === 0) this.post({ type: "showCopilotSetup", text: `No Copilot model is available. ${COPILOT_INSTALL_HINT}` });
      return;
    }
    const key = await this.directKeys.get(provider);
    if (!key) {
      const info = directProviderInfo(provider);
      this.post({ type: "showKeyForm", provider, label: info.label, keyUrl: info.keyUrl });
    }
  }

  /** From the inline key form in the panel: the key goes straight to
   * SecretStorage, never to a file or a log, and the form closes. */
  private async saveDirectKeyInline(provider: unknown, key: unknown): Promise<void> {
    const parsed = parseDirectProvider(provider);
    if (parsed === "copilot" || typeof key !== "string" || !key.trim()) return;
    await this.directKeys.set(parsed, key.trim());
    this.post({ type: "hideProviderSetup" });
    this.append("notice", `Saved the ${directProviderInfo(parsed).label} key.`);
    await this.postModelPicker();
    await this.checkConnection();
  }

  private async setPermissionMode(mode: PermissionMode, announce: boolean): Promise<void> {
    this.permissionMode = mode;
    await this.context.workspaceState.update(PERMISSION_MODE_KEY, mode);
    this.post({ type: "setMode", mode, label: permissionModeInfo(mode).label });
    this.setStatus(this.connectedStatus(), "ok");
    if (announce) {
      const info = permissionModeInfo(mode);
      this.append(
        "notice",
        mode === "full"
          ? `Full control on: edits and commands now run without asking. Dangerous commands still ask, and every change is checkpointed — Undo and Rewind still work. ${info.description}`
          : `Permission mode: ${info.label}. ${info.description}`,
      );
    }
  }

  async pickPermissionMode(): Promise<void> {
    const picked = await vscode.window.showQuickPick(
      PERMISSION_MODES.map((entry) => ({
        label: entry.label,
        description: entry.mode === this.permissionMode ? "current" : "",
        detail: entry.description,
        mode: entry.mode,
      })),
      { placeHolder: "Permission mode — what the panel may do without asking" },
    );
    if (!picked) return;
    await this.setPermissionMode(picked.mode, true);
  }

  async pickChatMode(): Promise<void> {
    const picked = await vscode.window.showQuickPick(
      [
        {
          label: "Bot API (desktop app)",
          description: this.chatMode === "bot" ? "current" : "",
          detail: "Chat with a bot on your laptop through the SanRemes desktop app. Needs a bot ID and a Bot API key.",
          mode: "bot" as ChatMode,
        },
        {
          label: "Direct (API key)",
          description: this.chatMode === "direct" ? "current" : "",
          detail: "Chat with Groq, Gemini, OpenAI, Claude, DeepSeek, xAI Grok, Mistral or GitHub Copilot directly from an API key — no desktop app, no bot setup.",
          mode: "direct" as ChatMode,
        },
      ],
      { placeHolder: "Chat mode — where this panel's answers come from" },
    );
    if (!picked) return;
    await this.setChatMode(picked.mode, true);
  }

  async setChatMode(mode: ChatMode, announce: boolean): Promise<void> {
    if (mode === this.chatMode) {
      this.post({ type: "setChatMode", mode, label: this.chatModeLabel() });
      return;
    }
    await this.saveSession();
    this.chatMode = mode;
    await this.context.workspaceState.update(CHAT_MODE_KEY, mode);
    this.newChat();
    this.post({ type: "setChatMode", mode, label: this.chatModeLabel() });
    this.post({ type: "setWorkMode", mode: this.workMode });
    await this.postModelPicker();
    this.setStatus(this.connectedStatus(), "ok");
    if (announce) {
      this.append(
        "notice",
        mode === "direct"
          ? `Direct mode: this panel now chats with ${directProviderInfo(this.directProvider).label} using an API key — no desktop app, no bot. Set the key with the key icon above, or pick another provider.`
          : "Bot API mode: this panel chats with the bot on your laptop through the desktop app again.",
      );
    }
    await this.checkConnection();
  }

  async pickDirectProvider(): Promise<void> {
    const picked = await vscode.window.showQuickPick(
      DIRECT_PROVIDERS.map((entry) => ({
        label: entry.label,
        description: entry.id === this.directProvider ? "current" : "",
        detail: entry.needsKey ? `Needs an API key — get one at ${entry.keyUrl}` : "No key — sign in with GitHub in the Copilot Chat extension.",
        provider: entry.id,
      })),
      { placeHolder: "Direct provider" },
    );
    if (!picked) return;
    await this.setDirectProvider(picked.provider);
  }

  async setDirectProvider(provider: DirectProvider): Promise<void> {
    if (provider === this.directProvider) return;
    this.directProvider = provider;
    await this.context.workspaceState.update(DIRECT_PROVIDER_KEY, provider);
    if (this.chatMode !== "direct") {
      this.append("notice", `Direct provider set to ${directProviderInfo(provider).label} — it takes effect when you switch to Direct mode.`);
      return;
    }
    await this.saveSession();
    this.newChat();
    this.post({ type: "setChatMode", mode: this.chatMode, label: this.chatModeLabel() });
    await this.postModelPicker();
    await this.checkConnection();
  }

  /** From the setup screen: pick a Direct provider, switch the panel to
   * Direct mode with it, then set its key — or, for Copilot, check the
   * Language Model API and show the sign-in guidance. */
  async startDirectSetup(provider: DirectProvider): Promise<void> {
    if (this.chatMode === "direct") {
      await this.setDirectProvider(provider);
    } else {
      if (provider !== this.directProvider) {
        this.directProvider = provider;
        await this.context.workspaceState.update(DIRECT_PROVIDER_KEY, provider);
      }
      await this.setChatMode("direct", false);
    }
    if (provider === "copilot") return;
    await this.setDirectKey();
  }

  async setDirectKey(): Promise<void> {
    const provider = this.directProvider;
    if (provider === "copilot") {
      this.append("notice", `GitHub Copilot needs no API key. ${COPILOT_INSTALL_HINT}`);
      return;
    }
    const info = directProviderInfo(provider);
    const key = await vscode.window.showInputBox({
      title: `SanRemes ${info.label} API key`,
      prompt: `Paste your ${info.label} API key (get one at ${info.keyUrl}). It is stored in VS Code's SecretStorage, never in a file.`,
      password: true,
      ignoreFocusOut: true,
    });
    if (!key?.trim()) return;
    await this.directKeys.set(provider, key.trim());
    await this.postModelPicker();
    await this.checkConnection();
  }

  async clearDirectKey(): Promise<void> {
    const provider = this.directProvider;
    if (provider === "copilot") {
      this.append("notice", "GitHub Copilot stores no key — there is nothing to clear.");
      return;
    }
    await this.directKeys.delete(provider);
    this.append("notice", `Cleared the saved ${directProviderInfo(provider).label} key.`);
    await this.postModelPicker();
    await this.checkConnection();
  }

  private async refreshCopilotModels(): Promise<CopilotModelInfo[]> {
    if (!lmAvailable(vscode.lm)) {
      this.copilotModels = [];
      return [];
    }
    try {
      this.copilotModels = await listCopilotModels(vscode.lm);
    } catch {
      this.copilotModels = [];
    }
    return this.copilotModels;
  }

  async pickDirectModel(): Promise<void> {
    const provider = this.directProvider;
    if (provider === "copilot") {
      const models = await this.refreshCopilotModels();
      if (models.length === 0) {
        this.append("error", `No Copilot model is available. ${COPILOT_INSTALL_HINT}`);
        return;
      }
      const picked = await vscode.window.showQuickPick(
        models.map((model) => ({
          label: model.family || model.name,
          description: model.id === this.directModel() ? "current" : "",
          detail: model.name,
          model,
        })),
        { placeHolder: "Copilot model" },
      );
      if (!picked) return;
      await this.setDirectModel(provider, picked.model.id);
      return;
    }
    const info = directProviderInfo(provider);
    const picked = await vscode.window.showQuickPick(
      [...info.models.map((model) => ({ label: model, description: model === this.directModel() ? "current" : "" })), { label: "Custom model…", description: "" }],
      { placeHolder: `${info.label} model` },
    );
    if (!picked) return;
    if (picked.label === "Custom model…") {
      const custom = await vscode.window.showInputBox({
        title: `${info.label} model`,
        prompt: "The exact model ID, for example openai/gpt-oss-20b.",
        ignoreFocusOut: true,
      });
      if (!custom?.trim()) return;
      await this.setDirectModel(provider, custom.trim());
      return;
    }
    await this.setDirectModel(provider, picked.label);
  }

  private async setDirectModel(provider: DirectProvider, model: string): Promise<void> {
    this.directModels[provider] = model;
    await this.context.workspaceState.update(DIRECT_MODELS_KEY, { ...this.directModels });
    this.setStatus(this.connectedStatus(), "ok");
    this.append("notice", `${directProviderInfo(provider).label} model: ${model}.`);
    await this.postModelPicker();
  }

  async testDirectConnection(): Promise<void> {
    const provider = this.directProvider;
    const info = directProviderInfo(provider);
    if (provider === "copilot") {
      if (!lmAvailable(vscode.lm)) {
        this.append("error", "This VS Code is too old for Copilot mode — it needs VS Code 1.90 or newer. Update VS Code, or use Groq, Gemini or OpenAI instead.");
        return;
      }
      const result = await probeCopilot(vscode.lm, [vscode.LanguageModelChatMessage.User("Reply with OK")]);
      if (result.ok) this.append("notice", `Copilot answered with ${result.model.family || result.model.name} — Direct mode is ready.`);
      else this.append("error", `Copilot did not answer: ${result.message} ${COPILOT_INSTALL_HINT}`);
      return;
    }
    const key = await this.directKeys.get(provider);
    if (!key) {
      this.append("error", `No ${info.label} key saved yet. Set it first (key icon above), or pick another provider.`);
      return;
    }
    this.setStatus("Testing connection…", "working");
    const result = await probeDirect({ provider, model: this.directModel(), key });
    this.setStatus(this.connectedStatus(), "ok");
    if (result.ok) this.append("notice", `${info.label} answered — Direct mode is ready.`);
    else this.append("error", `${info.label} did not answer: ${result.message}`);
  }

  async openCopilotChat(): Promise<void> {
    try {
      await vscode.commands.executeCommand("workbench.extensions.installExtension", "GitHub.copilot-chat");
      this.append("notice", "GitHub Copilot Chat is installing. Sign in with GitHub when it asks, then test the connection again.");
    } catch {
      this.append("notice", "Could not install it from here — open the Extensions view, search for GitHub Copilot Chat, install it, and sign in with GitHub.");
    }
  }

  resolveWebviewView(view: vscode.WebviewView): void {
    this.view = view;
    // Keyframes the panel shows live in the workspace, so the webview may
    // load them from there as well as from the extension itself.
    view.webview.options = {
      enableScripts: true,
      localResourceRoots: [this.context.extensionUri, ...(vscode.workspace.workspaceFolders ?? []).map((folder) => folder.uri)],
    };
    const nonce = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");
    view.webview.html = chatHtml(this.icons, nonce, view.webview.cspSource);
    view.webview.onDidReceiveMessage((message: { type: string; text?: string; command?: string; arg?: string; id?: string; mode?: string; value?: string; provider?: string; key?: string }) => {
      if (message.type === "ready") void this.onReady();
      else if (message.type === "send" && message.text) void this.send(message.text);
      else if (message.type === "setWorkMode") void this.onWorkModeMessage(message.mode);
      else if (message.type === "pickModel") void this.onPickModelMessage(message.value);
      else if (message.type === "saveKey") void this.saveDirectKeyInline(message.provider, message.key);
      else if (message.type === "cancelKey") this.post({ type: "hideProviderSetup" });
      else if (message.type === "command" && message.command) void vscode.commands.executeCommand(message.command, message.arg);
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
    if (kind === "open") {
      return () => this.openGeneratedDoc(action.data ?? "");
    }
    if (kind === "save-doc-edit") {
      return () => this.saveDocEdit();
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

  /** The Hub view's config: the same key and bot ID, or null when the
   * panel is not set up yet. The Hub shows its own setup state then. */
  async botConfig(): Promise<BotApiConfig | null> {
    const { config } = await this.config();
    return config ?? null;
  }

  private refresh(): void {
    if (!this.view) return;
    if (this.entries.length === 0) {
      this.post({
        type: "showEmpty",
        mode: this.chatMode,
        providerLabel: this.chatMode === "direct" ? directProviderInfo(this.directProvider).label : undefined,
      });
      return;
    }
    this.post({ type: "restore", entries: this.entries, composerEnabled: !this.busy });
  }

  private async onReady(): Promise<void> {
    this.post({ type: "setMode", mode: this.permissionMode, label: permissionModeInfo(this.permissionMode).label });
    this.post({ type: "setChatMode", mode: this.chatMode, label: this.chatModeLabel() });
    this.post({ type: "setWorkMode", mode: this.workMode });
    await this.postModelPicker();
    const latest = this.findSession();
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
    if (this.chatMode === "direct") return this.checkDirectConnection();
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
    this.setStatus(this.connectedStatus(), "ok");
    if (this.entries.length === 0) this.post({ type: "showEmpty" });
    else this.refresh();
    return true;
  }

  /** Direct mode has no desktop app to probe: readiness is a saved key for
   * API-key providers, or an available Copilot model for Copilot. */
  private async checkDirectConnection(): Promise<boolean> {
    const provider = this.directProvider;
    const info = directProviderInfo(provider);
    if (provider === "copilot") {
      if (!lmAvailable(vscode.lm)) {
        this.setStatus("Copilot needs VS Code 1.90 or newer.", "error");
        if (this.entries.length === 0) {
          this.post({
            type: "showDirectSetup",
            title: "GitHub Copilot needs VS Code 1.90+",
            text: "Copilot mode uses VS Code's Language Model API, which needs VS Code 1.90 or newer. Update VS Code, or pick Groq, Gemini or OpenAI instead.",
            buttons: [
              { label: "Pick another provider", command: "sanremes.setDirectProvider" },
              { label: "Switch to Bot API", command: "sanremes.switchChatMode", secondary: true },
            ],
          });
        } else {
          this.append("error", "Copilot mode needs VS Code 1.90 or newer. Update VS Code, or pick another provider.");
        }
        return false;
      }
      const models = await this.refreshCopilotModels();
      if (models.length === 0) {
        this.setStatus("No Copilot model available.", "error");
        this.post({ type: "showCopilotSetup", text: `No Copilot model is available. ${COPILOT_INSTALL_HINT}` });
        this.refresh();
        return false;
      }
      this.setStatus(this.connectedStatus(), "ok");
      this.refresh();
      return true;
    }
    const key = await this.directKeys.get(provider);
    if (!key) {
      this.setStatus(`Set up needed: ${info.label} API key.`, "error");
      this.post({ type: "showKeyForm", provider, label: info.label, keyUrl: info.keyUrl });
      this.refresh();
      return false;
    }
    this.setStatus(this.connectedStatus(), "ok");
    this.refresh();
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
    await this.sessions.save({
      threadId: this.threadId,
      botId: this.sessionTag(),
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
    if (this.chatMode === "direct") {
      await this.sendDirect(trimmed);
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
      workMode: this.workMode,
      includeFormatNote: isFirstMessage,
      permissionModeLine: isFirstMessage ? permissionModeLine(this.permissionMode) : undefined,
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

  private async sendDirect(text: string): Promise<void> {
    const provider = this.directProvider;
    const ready = await this.checkDirectConnection();
    if (!ready) return;
    const { parts, missingMentions } = await this.collectContext(text);
    if (missingMentions.length > 0) {
      this.append("notice", `Could not find in this workspace: ${missingMentions.join(", ")}.`);
    }
    const isFirstMessage = !this.threadId;
    const history = this.entries
      .filter((entry) => entry.role === "user" || entry.role === "bot")
      .map((entry) => ({ role: entry.role === "user" ? ("user" as const) : ("assistant" as const), content: entry.text }));
    const messages = composeDirectMessages(text, parts, history, {
      workMode: this.workMode,
      includeFormatNote: isFirstMessage,
      permissionModeLine: isFirstMessage ? permissionModeLine(this.permissionMode) : undefined,
    });
    const beforeSnapshots = await this.snapshotWorkspace();
    this.append("user", text);
    this.setBusy(true);
    this.turnIndex += 1;
    const turnId = `turn-${this.turnIndex}`;
    try {
      if (!this.threadId) this.threadId = `direct-${provider}-${Date.now().toString(36)}`;
      const reply = await this.callDirect(provider, messages);
      this.setStatus(this.connectedStatus(), "ok");
      await this.appendBotReply(reply || "Done.", beforeSnapshots, turnId, isFirstMessage);
    } catch (error) {
      this.append("error", directErrorText(error));
    } finally {
      this.setBusy(false);
      await this.saveSession();
    }
  }

  private async callDirect(provider: DirectProvider, messages: DirectChatMessage[]): Promise<string> {
    if (provider === "copilot") {
      if (!lmAvailable(vscode.lm)) throw new Error("Copilot mode needs VS Code 1.90 or newer.");
      this.copilotToken?.cancel();
      this.copilotToken = new vscode.CancellationTokenSource();
      try {
        return await sendCopilotMessage(vscode.lm, this.directModel(), toCopilotMessages(messages), this.copilotToken.token);
      } catch (error) {
        if (error instanceof CopilotError && error.code === "no_models") {
          throw new Error(`No Copilot model is available. ${COPILOT_INSTALL_HINT}`);
        }
        throw error;
      }
    }
    const key = await this.directKeys.get(provider);
    if (!key) throw new Error(`No ${directProviderInfo(provider).label} key saved yet. Set it first (key icon above).`);
    const config: DirectConfig = { provider, model: this.directModel(), key };
    return sendDirectMessage(config, messages);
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
      this.setStatus(this.connectedStatus(), "ok");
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
      this.setStatus(this.connectedStatus(), "ok");
      await this.appendBotReply(followed.reply || "Done.", beforeSnapshots, turnId, isFirstMessage);
    } else if (followed.kind === "needs_approval") {
      this.setStatus("Needs approval — answer in the desktop app.", "working");
      this.append("notice", APPROVAL_NOTE);
    } else {
      this.setStatus(this.connectedStatus(), "ok");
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
    const autoNotes: string[] = [];
    const editBlocks = parseEditBlocks(reply);
    // What happens to a proposal depends on the work mode, not just the
    // permission mode: Chat never applies anything and shows no Apply
    // buttons; Plan offers Apply/Run buttons but never auto-applies; only
    // Build auto-applies behind the permission-mode gates.
    for (const [index, block] of editBlocks.entries()) {
      if (this.workMode === "build" && modeAllowsEdit(this.permissionMode)) {
        await this.applyEdit(JSON.stringify(block), false);
        autoNotes.push(`Applied ${block.path} automatically (${permissionModeInfo(this.permissionMode).label}).`);
      } else if (this.workMode !== "chat") {
        actions.push({ id: `apply:${turnId}-${index}`, label: `Apply ${block.path}`, data: JSON.stringify(block) });
      }
    }
    const shellBlocks = parseShellBlocks(reply);
    for (const [index, block] of shellBlocks.entries()) {
      const firstLine = block.command.split("\n")[0];
      const label = `Run: ${firstLine.length > 40 ? `${firstLine.slice(0, 37)}…` : firstLine}`;
      if (this.workMode === "build" && modeAllowsShell(this.permissionMode) && !isDestructiveShell(block.command)) {
        await this.runShellCommand(block.command);
        autoNotes.push(`Ran automatically (${permissionModeInfo(this.permissionMode).label}): ${firstLine}`);
      } else if (this.workMode !== "chat") {
        if (this.workMode === "build" && modeAllowsShell(this.permissionMode)) autoNotes.push(`Still asking, even in Full control — this command deletes or reformats: ${firstLine}`);
        actions.push({ id: `run:${turnId}-${index}`, label, data: block.command });
      }
    }
    // Documents the bot says it generated, so the person can open them
    // from the reply instead of hunting for the path.
    for (const docPath of findDocPaths(reply)) {
      const folders = this.workspaceFolders();
      const exists = folders.some((folder) => fs.existsSync(path.join(folder.uri.fsPath, docPath)));
      if (exists) actions.push({ id: `open:${turnId}:${docPath}`, label: `Open ${docPath}`, data: docPath });
    }
    if (this.workMode === "plan") actions.push({ id: `implement:${turnId}`, label: "Implement this plan" });
    this.append("bot", reply, actions.length > 0 ? actions : undefined);
    for (const note of autoNotes) this.append("notice", note);
    if (reply.includes("can only answer from what this bot already knows")) {
      this.append("notice", FENCED_NOTE);
    } else if (isFirstMessage && this.workspaceFolders().length === 0) {
      this.append(
        "notice",
        this.chatMode === "direct"
          ? "No workspace folder is open, so the provider cannot see your files. Open the folder to work in to get diffs and checkpoints."
          : "No workspace folder is open, so the bot cannot see your files. Open the folder the bot works in to get diffs and checkpoints.",
      );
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

  private async applyEdit(data: string, openDiff = true): Promise<void> {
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
    if (openDiff) {
      await vscode.commands.executeCommand("vscode.diff", beforeUri(checkpointId, block.path), target, `${block.path} (before edit) ↔ ${block.path}`);
    }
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

  private chatTranscriptText(): string {
    return this.entries
      .filter((entry) => entry.role === "user" || entry.role === "bot")
      .map((entry) => `${entry.role === "user" ? "You" : "SanRemes"}:\n${entry.text}`)
      .join("\n\n");
  }

  private async openGeneratedDoc(relativePath: string): Promise<void> {
    const folders = this.workspaceFolders();
    if (folders.length === 0) {
      this.append("error", "Open a workspace folder first.");
      return;
    }
    const target = vscode.Uri.file(path.join(folders[0].uri.fsPath, relativePath));
    if (!fs.existsSync(target.fsPath)) {
      this.append("error", `Could not find ${relativePath} in this workspace.`);
      return;
    }
    if (relativePath.toLowerCase().endsWith(".pdf")) {
      await vscode.commands.executeCommand("vscode.open", target);
      return;
    }
    await vscode.commands.executeCommand("revealFileInOS", target);
    this.append("notice", `${relativePath} is ready — VS Code has no built-in Word or PowerPoint editor, so it is shown in your file manager.`);
  }

  private async saveDocBytes(bytes: Buffer | Uint8Array, defaultName: string): Promise<vscode.Uri | undefined> {
    const folder = this.workspaceFolders()[0]?.uri.fsPath ?? os.homedir();
    const target = await vscode.window.showSaveDialog({ defaultUri: vscode.Uri.file(path.join(folder, defaultName)) });
    if (!target) return undefined;
    await vscode.workspace.fs.writeFile(target, bytes instanceof Buffer ? bytes : Buffer.from(bytes));
    return target;
  }

  async makeDocumentFromChat(): Promise<void> {
    const transcript = this.chatTranscriptText();
    if (!transcript.trim()) {
      this.append("notice", "Nothing to put in a document yet — chat first, then make one.");
      return;
    }
    const picked = await vscode.window.showQuickPick(
      [
        { label: "PDF", description: "A paginated .pdf of this chat", format: "pdf" as const },
        { label: "Word document", description: "A .docx of this chat", format: "docx" as const },
      ],
      { placeHolder: "Make a document from this chat" },
    );
    if (!picked) return;
    const stamp = new Date().toISOString().slice(0, 10);
    try {
      const bytes =
        picked.format === "pdf"
          ? await generatePdfBytes("SanRemes chat", markdownToBlocks(transcript))
          : await generateDocxBytes("SanRemes chat", markdownToBlocks(transcript));
      const saved = await this.saveDocBytes(bytes, `sanremes-chat-${stamp}.${picked.format}`);
      if (!saved) return;
      this.append("notice", `Saved ${vscode.workspace.asRelativePath(saved, false)}.`);
      if (picked.format === "pdf") await vscode.commands.executeCommand("vscode.open", saved);
      else await vscode.commands.executeCommand("revealFileInOS", saved);
    } catch (error) {
      this.append("error", `Could not make the document: ${error instanceof Error ? error.message : "unknown error"}`);
    }
  }

  async convertDocument(): Promise<void> {
    const picked = await vscode.window.showOpenDialog({
      canSelectMany: false,
      filters: { Documents: ["docx", "pdf", "doc"] },
      title: "Pick a document to convert",
    });
    const file = picked?.[0];
    if (!file) return;
    const kind = docKindFor(file.fsPath);
    if (kind === "doc") {
      this.append("error", "That is a legacy .doc (binary Word). It cannot be converted here — LibreOffice would be needed. Save it as .docx in Word first, then convert it.");
      return;
    }
    if (kind === null) {
      this.append("error", "Only .docx and .pdf convert here.");
      return;
    }
    try {
      const buffer = Buffer.from(await vscode.workspace.fs.readFile(file));
      const targetFormat = kind === "docx" ? "pdf" : "docx";
      const bytes = kind === "docx" ? await docxToPdfBytes(buffer) : await pdfToDocxBytes(buffer);
      const base = path.basename(file.fsPath).replace(/\.(docx|pdf)$/i, "");
      const saved = await this.saveDocBytes(bytes, `${base}.${targetFormat}`);
      if (!saved) return;
      this.append("notice", `Converted to ${vscode.workspace.asRelativePath(saved, false)}. The words carry over; the original layout, fonts and images do not.`);
      if (targetFormat === "pdf") await vscode.commands.executeCommand("vscode.open", saved);
      else await vscode.commands.executeCommand("revealFileInOS", saved);
    } catch (error) {
      this.append("error", `Could not convert that document: ${error instanceof Error ? error.message : "unknown error"}`);
    }
  }

  async editDocument(): Promise<void> {
    const picked = await vscode.window.showOpenDialog({
      canSelectMany: false,
      filters: { Documents: ["docx", "pdf"] },
      title: "Pick a document to edit as text",
    });
    const file = picked?.[0];
    if (!file) return;
    const kind = docKindFor(file.fsPath);
    if (kind !== "docx" && kind !== "pdf") {
      this.append("error", "Only .docx and .pdf edit as text here.");
      return;
    }
    const format = await vscode.window.showQuickPick(
      [
        { label: "Save back as .docx", format: "docx" as const },
        { label: "Save back as .pdf", format: "pdf" as const },
      ],
      { placeHolder: "Save the edited text back as…" },
    );
    if (!format) return;
    try {
      const buffer = Buffer.from(await vscode.workspace.fs.readFile(file));
      const text = kind === "docx" ? await extractDocxText(buffer) : await extractPdfText(buffer);
      const document = await vscode.workspace.openTextDocument({ content: text, language: "markdown" });
      await vscode.window.showTextDocument(document);
      this.pendingDocEdit = { documentUri: document.uri.toString(), kind, format: format.format };
      const base = path.basename(file.fsPath);
      this.append(
        "notice",
        `Editing ${base} as text. Change what you need, then save it back as .${format.format} — the words carry over; the original layout, fonts and images do not.${kind === "pdf" ? " A regenerated PDF is a new layout, not the old one with edits in place." : ""}`,
        [{ id: "save-doc-edit", label: `Save as .${format.format}` }],
      );
    } catch (error) {
      this.append("error", `Could not read that document: ${error instanceof Error ? error.message : "unknown error"}`);
    }
  }

  async saveDocEdit(): Promise<void> {
    const pending = this.pendingDocEdit;
    if (!pending) {
      this.append("error", "No document edit is open.");
      return;
    }
    const document = vscode.workspace.textDocuments.find((item) => item.uri.toString() === pending.documentUri);
    if (!document) {
      this.append("error", "That edited text is no longer open.");
      return;
    }
    try {
      const bytes =
        pending.format === "docx"
          ? await generateDocxBytes("Edited document", markdownToBlocks(document.getText()))
          : await generatePdfBytes("Edited document", markdownToBlocks(document.getText()));
      const saved = await this.saveDocBytes(bytes, `edited-document.${pending.format}`);
      if (!saved) return;
      this.pendingDocEdit = null;
      this.append("notice", `Saved ${vscode.workspace.asRelativePath(saved, false)}.`);
      if (pending.format === "pdf") await vscode.commands.executeCommand("vscode.open", saved);
      else await vscode.commands.executeCommand("revealFileInOS", saved);
    } catch (error) {
      this.append("error", `Could not save that document: ${error instanceof Error ? error.message : "unknown error"}`);
    }
  }

  async analyseVideo(): Promise<void> {
    const folders = this.workspaceFolders();
    if (folders.length === 0) {
      this.append("error", "Open a workspace folder first — the video is copied there so the bot can reach it.");
      return;
    }
    const picked = await vscode.window.showOpenDialog({
      canSelectMany: false,
      filters: { Video: ["mp4", "webm", "mov"] },
      title: "Pick a video to analyse",
    });
    const file = picked?.[0];
    if (!file || !isVideoFile(file.fsPath)) return;
    const folder = folders[0].uri.fsPath;
    const videoDir = path.join(folder, VIDEO_DIR);
    fs.mkdirSync(videoDir, { recursive: true });
    const stem = path.basename(file.fsPath).replace(/\.(mp4|webm|mov)$/i, "");
    const extension = path.extname(file.fsPath).slice(1);
    let targetName = path.basename(file.fsPath);
    let counter = 1;
    while (fs.existsSync(path.join(videoDir, targetName))) {
      targetName = `${stem}-${counter}.${extension}`;
      counter += 1;
    }
    const target = path.join(videoDir, targetName);
    const relativePath = `${VIDEO_DIR}/${targetName}`;
    try {
      fs.copyFileSync(file.fsPath, target);
    } catch (error) {
      this.append("error", `Could not copy the video into the workspace: ${error instanceof Error ? error.message : "unknown error"}`);
      return;
    }
    const ffmpegAvailable = detectFfmpeg((command, args) => spawnSync(command, [...args], { encoding: "utf8" }));
    let durationSeconds: number | undefined;
    let width: number | undefined;
    let height: number | undefined;
    let frameTimes: number[] = [];
    const frameUris: Array<{ at: number; uri: string }> = [];
    if (ffmpegAvailable) {
      try {
        const probed = spawnSync("ffprobe", ffprobeArgs(target), { encoding: "utf8" });
        const probe = parseFfprobeProbe(probed.stdout ?? "");
        durationSeconds = probe.durationSeconds;
        width = probe.width;
        height = probe.height;
      } catch {
        // The facts stay unknown; the brief says so.
      }
      if (durationSeconds) {
        frameTimes = keyframeTimes(durationSeconds, VIDEO_FRAME_COUNT);
        const framesDir = path.join(videoDir, `${stem}-frames`);
        fs.mkdirSync(framesDir, { recursive: true });
        for (const [index, at] of frameTimes.entries()) {
          const outPath = path.join(framesDir, `frame-${index}.jpg`);
          const ran = spawnSync("ffmpeg", ffmpegFrameArgs(target, at, outPath), { encoding: "utf8" });
          if (ran.status === 0 && fs.existsSync(outPath) && this.view) {
            frameUris.push({ at, uri: this.view.webview.asWebviewUri(vscode.Uri.file(outPath)).toString() });
          }
        }
      }
    }
    const facts: VideoFacts = {
      fileName: path.basename(file.fsPath),
      relativePath,
      durationSeconds,
      width,
      height,
      frameTimes,
      ffmpegAvailable,
    };
    if (frameUris.length > 0) {
      this.post({ type: "showFrames", file: facts.fileName, frames: frameUris });
    }
    if (!ffmpegAvailable) {
      this.append("notice", "ffmpeg is not installed on this machine, so no duration or keyframes were read. Install ffmpeg to get them, or carry on with the file alone.");
    }
    const direct = this.chatMode === "direct";
    this.append("notice", direct ? DIRECT_VIDEO_LIMIT_NOTE : VIDEO_LIMIT_NOTE);
    await this.send(videoBrief(facts, direct));
  }

  private async implementPlan(): Promise<void> {
    await this.setWorkMode("build", false);
    this.setStatus(this.connectedStatus(), "ok");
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
      case "chat":
        await this.setWorkMode("chat", true);
        return;
      case "plan":
        await this.setWorkMode("plan", true);
        return;
      case "build":
        await this.setWorkMode("build", true);
        return;
      case "history":
        await this.showHistory();
        return;
      case "mode":
        await this.pickPermissionMode();
        return;
      case "doc":
        await this.makeDocumentFromChat();
        return;
      case "model": {
        if (this.chatMode === "direct") {
          const provider = this.directProvider;
          if (provider === "copilot") {
            const models = await this.refreshCopilotModels();
            this.append(
              "notice",
              models.length > 0
                ? `Direct mode — GitHub Copilot, model ${this.directModel()}. Available models: ${models.map((model) => model.family || model.name).join(", ")}. Use SanRemes: Set Direct Model to change it.`
                : `Direct mode — GitHub Copilot, but no model is available. ${COPILOT_INSTALL_HINT}`,
            );
          } else {
            const info = directProviderInfo(provider);
            const saved = await this.directKeys.get(provider);
            this.append(
              "notice",
              `Direct mode — ${info.label}, model ${this.directModel()}. Key saved: ${saved ? maskKey(saved) : "(none)"}. Use SanRemes: Set Direct Model to change it, SanRemes: Set Direct API Key to change the key.`,
            );
          }
          return;
        }
        const settings = vscode.workspace.getConfiguration("sanremes");
        const botId = settings.get<string>("botId") ?? "";
        this.append(
          "notice",
          `The model is the bot's own setting in the desktop app — the Bot API has no model picker. This panel is talking to bot ${botId || "(not set)"}. Use SanRemes: Switch Bot to talk to a different bot.`,
        );
        return;
      }
      case "usage": {
        if (this.chatMode === "direct") {
          const provider = this.directProvider;
          this.append(
            "notice",
            [
              `Direct mode — ${directProviderInfo(provider).label}, model ${this.directModel()}.`,
              `Thread: ${this.threadId ?? "(none yet)"}.`,
              provider === "copilot" ? "Copilot usage follows your GitHub Copilot plan." : "Calls are billed by the provider on your own API key — the Bot API's 10-calls-a-minute limit does not apply here.",
              "Answers arrive whole, not streamed, except Copilot, which streams and is collected into one reply.",
            ].join("\n"),
          );
          return;
        }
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
    const tag = this.sessionTag();
    const legacy = this.legacySessionTag();
    const sessions = this.sessions.list().filter((session) => !session.botId || session.botId === tag || session.botId === legacy);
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
    this.setStatus(this.connectedStatus(), "ok");
    this.refresh();
  }

  async togglePlan(): Promise<void> {
    await this.setWorkMode(this.workMode === "plan" ? "build" : "plan", true);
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
    if (this.chatMode === "direct") {
      this.append("notice", "Switch Bot is for Bot API mode. Pick a provider with SanRemes: Set Direct Provider, or switch to Bot API mode with SanRemes: Switch Chat Mode.");
      return;
    }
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
    this.copilotToken?.cancel();
    this.threadId = undefined;
    this.entries = [];
    this.checkpoints = [];
    this.pendingDiagnostics = [];
    this.setStatus(this.connectedStatus(), "ok");
    this.post({ type: "showEmpty" });
    if (this.view) this.refresh();
  }
}

export function activate(context: vscode.ExtensionContext): void {
  const provider = new ChatProvider(context);
  const hubIcons: Record<string, string> = {};
  for (const name of [
    "bot",
    "shield",
    "layers",
    "bell",
    "plug",
    "image",
    "brain",
    "wallet",
    "eye",
    "video",
    "briefcase",
    "monitor",
    "refresh-cw",
    "download",
    "check-circle",
    "external-link",
  ]) {
    try {
      hubIcons[name] = fs.readFileSync(path.join(context.extensionPath, "media", "icons", `${name}.svg`), "utf8");
    } catch {
      hubIcons[name] = "";
    }
  }
  const hub = new HubProvider(context, () => provider.botConfig(), hubIcons);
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
    vscode.window.registerWebviewViewProvider("sanremes.hub", hub, { webviewOptions: { retainContextWhenHidden: true } }),
    vscode.commands.registerCommand("sanremes.openHub", () => vscode.commands.executeCommand("sanremes.hub.focus")),
    vscode.commands.registerCommand("sanremes.refreshHub", () => hub.refresh()),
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
    vscode.commands.registerCommand("sanremes.switchChatMode", () => provider.pickChatMode()),
    vscode.commands.registerCommand("sanremes.setDirectProvider", () => provider.pickDirectProvider()),
    vscode.commands.registerCommand("sanremes.setupDirect", (providerArg: unknown) => provider.startDirectSetup(parseDirectProvider(providerArg))),
    vscode.commands.registerCommand("sanremes.setDirectKey", () => provider.setDirectKey()),
    vscode.commands.registerCommand("sanremes.setDirectModel", () => provider.pickDirectModel()),
    vscode.commands.registerCommand("sanremes.testDirectConnection", () => provider.testDirectConnection()),
    vscode.commands.registerCommand("sanremes.clearDirectKey", () => provider.clearDirectKey()),
    vscode.commands.registerCommand("sanremes.openCopilotChat", () => provider.openCopilotChat()),
    vscode.commands.registerCommand("sanremes.showHistory", () => provider.showHistory()),
    vscode.commands.registerCommand("sanremes.togglePlan", () => provider.togglePlan()),
    vscode.commands.registerCommand("sanremes.attachFile", () => provider.attachFile()),
    vscode.commands.registerCommand("sanremes.attachProblems", () => provider.attachProblems()),
    vscode.commands.registerCommand("sanremes.setPermissionMode", () => provider.pickPermissionMode()),
    vscode.commands.registerCommand("sanremes.makeDocument", () => provider.makeDocumentFromChat()),
    vscode.commands.registerCommand("sanremes.convertDocument", () => provider.convertDocument()),
    vscode.commands.registerCommand("sanremes.editDocument", () => provider.editDocument()),
    vscode.commands.registerCommand("sanremes.saveDocument", () => provider.saveDocEdit()),
    vscode.commands.registerCommand("sanremes.analyseVideo", () => provider.analyseVideo()),
  );
}

export function deactivate(): void {}
