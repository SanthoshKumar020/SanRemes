import * as fs from "fs";
import * as path from "path";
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
import { chatHtml } from "./webview";

/** SecretStorage key for the Bot API key. The key is shown once on the desktop
 * app's Bot API card; VS Code keeps it in the OS credential store. */
const SECRET_KEY = "sanremes.botApiKey";

type Entry = { role: "user" | "bot" | "notice" | "error"; text: string };

const APPROVAL_NOTE =
  "That needs your approval. Open SanRemes on your laptop and approve it in the thread, then send your message again.";
const STILL_WORKING_NOTE =
  "Still working on it — the answer will be in the SanRemes thread on your laptop. Send another message to check again.";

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

class ChatProvider implements vscode.WebviewViewProvider {
  private view?: vscode.WebviewView;
  private entries: Entry[] = [];
  private threadId?: string;
  private busy = false;
  private abort?: AbortController;
  private icons: Record<string, string>;

  constructor(private readonly context: vscode.ExtensionContext) {
    this.icons = {};
    for (const name of ["bot", "send", "refresh-cw", "plus", "triangle-alert", "key-round", "message-square"]) {
      try {
        this.icons[name] = fs.readFileSync(path.join(context.extensionPath, "media", "icons", `${name}.svg`), "utf8");
      } catch {
        this.icons[name] = "";
      }
    }
  }

  resolveWebviewView(view: vscode.WebviewView): void {
    this.view = view;
    view.webview.options = { enableScripts: true, localResourceRoots: [this.context.extensionUri] };
    const nonce = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");
    view.webview.html = chatHtml(this.icons, nonce);
    view.webview.onDidReceiveMessage((message: { type: string; text?: string; command?: string }) => {
      if (message.type === "ready") void this.checkConnection();
      else if (message.type === "send" && message.text) void this.send(message.text);
      else if (message.type === "command" && message.command) void vscode.commands.executeCommand(message.command);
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

  private append(role: Entry["role"], text: string): void {
    this.entries.push({ role, text });
    this.post({ type: "append", role, text });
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
    this.setStatus("Connected.", "ok");
    if (this.entries.length === 0) this.post({ type: "showEmpty" });
    else this.refresh();
    return true;
  }

  async send(text: string): Promise<void> {
    if (this.busy) return;
    const trimmed = text.slice(0, MAX_MESSAGE_CHARS).trim();
    if (!trimmed) return;
    const { config } = await this.config();
    if (!config) {
      this.post({ type: "showSetup" });
      return;
    }
    this.append("user", trimmed);
    this.setBusy(true);
    this.abort = new AbortController();
    try {
      const first = await sendMessage(config, trimmed, { thread: this.threadId, waitSeconds: DEFAULT_WAIT_SECONDS });
      await this.handleResult(config, first);
    } catch (error) {
      this.append("error", errorText(error));
      if (error instanceof BotApiError && error.code === "unreachable") this.setStatus("SanRemes isn't running.", "error");
    } finally {
      this.setBusy(false);
      this.abort = undefined;
    }
  }

  private async handleResult(config: BotApiConfig, result: BotApiResult): Promise<void> {
    this.threadId = result.thread || this.threadId;
    if (result.kind === "reply") {
      this.setStatus("Connected.", "ok");
      this.append("bot", result.reply || "Done.");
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
      this.setStatus("Connected.", "ok");
      this.append("bot", followed.reply || "Done.");
    } else if (followed.kind === "needs_approval") {
      this.setStatus("Needs approval — answer in the desktop app.", "working");
      this.append("notice", APPROVAL_NOTE);
    } else {
      this.setStatus("Connected.", "ok");
      this.append("notice", STILL_WORKING_NOTE);
    }
  }

  newChat(): void {
    this.abort?.abort();
    this.threadId = undefined;
    this.entries = [];
    this.setStatus("Connected.", "ok");
    this.post({ type: "showEmpty" });
    if (this.view) this.refresh();
  }
}

export function activate(context: vscode.ExtensionContext): void {
  const provider = new ChatProvider(context);
  context.subscriptions.push(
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
  );
}

export function deactivate(): void {}
