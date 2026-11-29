/** Host for the Hub view: loads each section and posts {type:'hubState'}
 * back. The Hub is local-only: the Dev bots tab is bundled data, and
 * Hand-offs and the panel audit log live in this workspace — the host reads
 * them through the callbacks the chat provider supplies, never over the
 * network. There is no desktop connection and no server state. */

import * as crypto from "node:crypto";
import * as vscode from "vscode";
import { type AuditRow } from "./auditLog";
import { handoffToBotPrompt, type HandoffNote } from "./sharedMemory";
import { HUB_SECTIONS, hubHtml } from "./hubView";
import { DEV_BOTS, devBotById } from "./devBots";

type HubStatus = "loading" | "ready" | "empty" | "error";

interface HubMessage {
  type?: string;
  action?: string;
  section?: string;
  id?: string;
}

export interface HubLocalData {
  listHandoffs: () => HandoffNote[];
  removeHandoff: (id: string) => Promise<void>;
  listAuditRows: () => AuditRow[];
  clearAudit: () => Promise<void>;
  /** Start a chat with a built-in development bot (bundled data — no desktop). */
  chatDevBot: (id: string) => Promise<void>;
}

export class HubProvider implements vscode.WebviewViewProvider {
  private view?: vscode.WebviewView;
  private section = "devbots";

  constructor(
    private readonly context: vscode.ExtensionContext,
    private readonly icons: Record<string, string>,
    private readonly localData?: HubLocalData,
  ) {}

  resolveWebviewView(view: vscode.WebviewView): void {
    this.view = view;
    view.webview.options = { enableScripts: true, localResourceRoots: [this.context.extensionUri] };
    const nonce = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");
    view.webview.html = hubHtml(this.icons, nonce, view.webview.cspSource);
    view.webview.onDidReceiveMessage((message: HubMessage) => {
      if (message.type === "hub") void this.onMessage(message);
    });
    view.onDidDispose(() => {
      this.view = undefined;
    });
  }

  private post(message: unknown): void {
    void this.view?.webview.postMessage(message);
  }

  private postState(section: string, status: HubStatus, data: Record<string, unknown> = {}, message?: string): void {
    this.post({ type: "hubState", section, status, data, ...(message ? { message } : {}) });
  }

  private notice(text: string, kind: "note" | "error" = "note"): void {
    this.post({ type: "hubNotice", text, kind });
  }

  /** Reloads whatever section is showing. */
  async refresh(): Promise<void> {
    await this.loadSection(this.section);
  }

  /** Jump the Hub to a section (from a command, e.g. the audit log). The
   * view loads the section when it is ready; if it is already live, the
   * hubSelect message switches it at once. */
  showSection(section: string): void {
    if (!HUB_SECTIONS.some((entry) => entry.id === section)) return;
    this.section = section;
    this.post({ type: "hubSelect", section });
  }

  /** Loads a section and posts its state. Called on ready, on tab switch
   * and on Refresh. */
  async loadSection(section: string): Promise<void> {
    this.section = section;
    switch (section) {
      case "devbots":
        this.postState(section, "ready", { bots: DEV_BOTS });
        return;
      case "handoffs": {
        const notes = this.localData?.listHandoffs() ?? [];
        this.postState(section, notes.length === 0 ? "empty" : "ready", { notes });
        return;
      }
      case "audit": {
        const rows = this.localData?.listAuditRows() ?? [];
        this.postState(section, rows.length === 0 ? "empty" : "ready", { rows });
        return;
      }
      default:
        this.postState(section, "error", {}, "Unknown section.");
        return;
    }
  }

  private async onMessage(message: HubMessage): Promise<void> {
    const action = message.action ?? "";
    if (action === "ready" || action === "refresh") {
      await this.loadSection(this.section);
      return;
    }
    if (action === "select" && message.section && HUB_SECTIONS.some((entry) => entry.id === message.section)) {
      await this.loadSection(message.section);
      return;
    }
    if (action === "chatDevBot" && message.id) {
      const bot = devBotById(message.id);
      if (!bot) {
        this.notice("That development bot is gone.", "error");
        return;
      }
      if (this.localData?.chatDevBot) {
        await this.localData.chatDevBot(message.id);
      } else {
        this.notice("Open the chat and run SanRemes: Chat with a development bot.", "error");
      }
      return;
    }
    try {
      await this.runAction(message);
    } catch (error) {
      this.notice(error instanceof Error ? error.message : "Something went wrong.", "error");
    }
  }

  private async runAction(message: HubMessage): Promise<void> {
    switch (message.action) {
      case "copyHandoff": {
        if (!message.id) return;
        const note = this.localData?.listHandoffs().find((item) => item.id === message.id);
        if (!note) {
          this.notice("That hand-off is gone.", "error");
          return;
        }
        await vscode.env.clipboard.writeText(handoffToBotPrompt(note));
        this.notice(`Copied “${note.title}” — paste it into a chat to hand it over.`);
        return;
      }
      case "deleteHandoff": {
        if (!message.id) return;
        await this.localData?.removeHandoff(message.id);
        this.notice("Hand-off deleted.");
        await this.loadSection("handoffs");
        return;
      }
      case "clearAudit": {
        await this.localData?.clearAudit();
        this.notice("Audit log cleared.");
        await this.loadSection("audit");
        return;
      }
      default:
        return;
    }
  }
}
