/** Host for the Hub view: loads each section and posts {type:'hubState'}
 * back. Fifteen sections come from the desktop over the Bot API; a route
 * the installed desktop does not have yet (v0.1.12 has none of these)
 * posts status "needs-server", never a crash. The Dev bots tab is bundled
 * data, loaded locally with no desktop. OAuth authorisation opens in the
 * browser; generated files are saved only through the workspace save
 * dialog, on the person's click. Hand-offs and the panel audit log are
 * local to this workspace — the host reads them through the callbacks the
 * chat provider supplies, never over the network. */

import * as crypto from "node:crypto";
import * as path from "node:path";
import * as vscode from "vscode";
import {
  answerApproval,
  askVision,
  attachSystem,
  authorizeApp,
  BotApiError,
  createBot,
  createGoal,
  deleteBot,
  downloadDesktopFile,
  downloadVisionModel,
  duplicateBot,
  generateImage,
  generateMotion,
  getBotMemory,
  getBotMemoryFile,
  getJobsState,
  getJobsTracker,
  getUsage,
  imageFileUrl,
  imageStatus,
  isNeedsNewerServer,
  listApprovals,
  listArtifacts,
  listAdminActivity,
  listBotMcpServers,
  listBotPresets,
  listBots,
  listComputers,
  listConnectedApps,
  listConnectorCatalog,
  listGoals,
  listJobRuns,
  listMcpServers,
  listNeedsYou,
  listSavedSteps,
  listSystems,
  motionStatus,
  pauseJobRun,
  resumeJobRun,
  setMcpServerEnabled,
  stopJobRun,
  updateBotModel,
  updateGoal,
  type BotApiConfig,
} from "./botApi";
import { type AuditRow } from "./auditLog";
import { handoffToBotPrompt, type HandoffNote } from "./sharedMemory";
import { HUB_SECTIONS, hubHtml } from "./hubView";
import { DEV_BOTS, devBotById } from "./devBots";

type HubStatus = "loading" | "ready" | "empty" | "needs-server" | "offline" | "error";

interface HubMessage {
  type?: string;
  action?: string;
  section?: string;
  requestId?: string;
  behavior?: "allow" | "deny" | "answer";
  message?: string;
  always?: boolean;
  systemId?: string;
  slug?: string;
  prompt?: string;
  modelId?: string;
  file?: string;
  downloadUrl?: string;
  botId?: string;
  goalId?: string;
  status?: "active" | "done" | "paused";
  title?: string;
  url?: string;
  runId?: string;
  from?: string;
  to?: string;
  groupBy?: string;
  enabled?: boolean;
  id?: string;
  name?: string;
}

export interface HubLocalData {
  listHandoffs: () => HandoffNote[];
  removeHandoff: (id: string) => Promise<void>;
  listAuditRows: () => AuditRow[];
  clearAudit: () => Promise<void>;
  /** Start a chat with a built-in development bot (bundled data — no desktop). */
  chatDevBot: (id: string) => Promise<void>;
}

function errorStatus(error: unknown): { status: HubStatus; message: string } {
  if (isNeedsNewerServer(error)) return { status: "needs-server", message: (error as Error).message };
  if (error instanceof BotApiError && error.code === "unreachable") return { status: "offline", message: error.message };
  if (error instanceof BotApiError && error.code === "invalid_key") {
    return { status: "error", message: "The Bot API key was rejected. Set the key from the bot's Bot API card again." };
  }
  return { status: "error", message: error instanceof Error ? error.message : "Something went wrong." };
}

function isoDaysAgo(days: number): string {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export class HubProvider implements vscode.WebviewViewProvider {
  private view?: vscode.WebviewView;
  private section = "approvals";
  private imageResult: unknown = null;
  private videoResult: unknown = null;
  private visionResult: unknown = null;
  private visionImage: { base64: string; mime: string; name: string } | null = null;
  private usageParams: { from: string; to: string; groupBy: string } = {
    from: isoDaysAgo(30),
    to: isoDaysAgo(0),
    groupBy: "bot",
  };

  constructor(
    private readonly context: vscode.ExtensionContext,
    private readonly resolveConfig: () => Promise<BotApiConfig | null>,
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
    if (section === "devbots") {
      this.postState(section, "ready", { bots: DEV_BOTS });
      return;
    }
    this.postState(section, "loading");
    const config = await this.resolveConfig();
    if (!config) {
      this.postState(section, "error", {}, "Set up needed: add the Bot API key and bot ID first (key icon in the Chat view, or the SanRemes commands).");
      return;
    }
    try {
      const data = await this.loadData(config, section);
      const empty = this.isEmpty(section, data);
      this.postState(section, empty ? "empty" : "ready", data);
    } catch (error) {
      const mapped = errorStatus(error);
      this.postState(section, mapped.status, {}, mapped.message);
    }
  }

  private isEmpty(section: string, data: Record<string, unknown>): boolean {
    switch (section) {
      case "approvals":
        return (data.approvals as unknown[] | undefined)?.length === 0;
      case "needs-you":
        return (data.items as unknown[] | undefined)?.length === 0;
      case "handoffs":
        return (data.notes as unknown[] | undefined)?.length === 0;
      case "audit":
        return (data.rows as unknown[] | undefined)?.length === 0 && data.serverRows === undefined;
      default:
        return false;
    }
  }

  private async loadData(config: BotApiConfig, section: string): Promise<Record<string, unknown>> {
    switch (section) {
      case "approvals":
        return { approvals: await listApprovals(config) };
      case "systems":
        return { systems: await listSystems(config), presets: await listBotPresets(config) };
      case "needs-you":
        return { items: await listNeedsYou(config) };
      case "apps": {
        const [services, catalog] = await Promise.all([listConnectedApps(config), listConnectorCatalog(config)]);
        return { services, cards: (catalog.cards ?? []) as unknown[] };
      }
      case "image":
        return { status: await imageStatus(config), result: this.imageResult };
      case "bots":
        return { bots: await listBots(config) };
      case "memory": {
        const [memory, goals, artifacts] = await Promise.all([
          getBotMemory(config),
          listGoals(config),
          listArtifacts(config),
        ]);
        let memoryFile: string | undefined;
        try {
          memoryFile = await getBotMemoryFile(config);
        } catch {
          memoryFile = undefined;
        }
        return { memory, memoryFile, goals, artifacts };
      }
      case "usage": {
        const usage = await getUsage(config, { ...this.usageParams });
        return { usage, ...this.usageParams };
      }
      case "vision":
        return { result: this.visionResult };
      case "video":
        return { status: await motionStatus(config), result: this.videoResult };
      case "jobs": {
        const [state, tracker, runs] = await Promise.all([
          getJobsState(config),
          getJobsTracker(config).catch(() => null),
          listJobRuns(config).catch(() => [] as unknown[]),
        ]);
        return { state, tracker, runs };
      }
      case "computer":
        return { recipes: await listSavedSteps(config), computers: await listComputers(config) };
      case "mcp": {
        const [servers, botServers] = await Promise.all([
          listMcpServers(config),
          listBotMcpServers(config).catch(() => [] as unknown[]),
        ]);
        return { servers, botServers };
      }
      case "handoffs":
        return { notes: this.localData?.listHandoffs() ?? [] };
      case "audit": {
        const rows = this.localData?.listAuditRows() ?? [];
        let serverRows: unknown;
        try {
          serverRows = await listAdminActivity(config, { limit: 50 });
        } catch {
          serverRows = undefined;
        }
        return { rows, serverRows };
      }
      default:
        return {};
    }
  }

  private workspaceFolder(): string | undefined {
    return vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
  }

  private async saveBytes(fileName: string, bytes: Uint8Array, label: string): Promise<void> {
    const folder = this.workspaceFolder();
    const target = await vscode.window.showSaveDialog({
      defaultUri: vscode.Uri.file(path.join(folder ?? "", fileName)),
      title: `Save ${label} to workspace`,
    });
    if (!target) return;
    await vscode.workspace.fs.writeFile(target, Buffer.from(bytes));
    this.notice(`Saved ${vscode.workspace.asRelativePath(target, false)}.`);
    if (/\.(png|jpe?g|webp|gif)$/i.test(target.fsPath)) {
      await vscode.commands.executeCommand("vscode.open", target);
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
    const config = await this.resolveConfig();
    if (!config) {
      this.notice("Set up needed: add the Bot API key and bot ID first (key icon in the Chat view, or the SanRemes commands).", "error");
      return;
    }
    try {
      await this.runAction(config, message);
    } catch (error) {
      const mapped = errorStatus(error);
      if (mapped.status === "needs-server" || mapped.status === "offline") {
        this.postState(this.section, mapped.status, {}, mapped.message);
      } else {
        this.notice(mapped.message, "error");
      }
    }
  }

  private async runAction(config: BotApiConfig, message: HubMessage): Promise<void> {
    switch (message.action) {
      case "answerApproval": {
        if (!message.requestId || !message.behavior) return;
        const outcome = await answerApproval(config, message.requestId, {
          behavior: message.behavior,
          ...(message.message ? { message: message.message } : {}),
          ...(message.always ? { always: true } : {}),
        });
        this.notice(`Approval answered: ${outcome.outcome ?? message.behavior}.`);
        await this.loadSection("approvals");
        return;
      }
      case "attachSystem": {
        if (!message.systemId) return;
        await attachSystem(config, message.systemId);
        this.notice("System attached to this bot.");
        return;
      }
      case "authorizeApp": {
        if (!message.slug) return;
        const url = await authorizeApp(config, message.slug);
        if (!url) {
          this.notice("The desktop did not return an authorisation URL for that app.", "error");
          return;
        }
        await vscode.env.openExternal(vscode.Uri.parse(url));
        this.notice("Authorisation opened in your browser — sign in there; the extension never sees your credentials.");
        return;
      }
      case "generateImage": {
        if (!message.prompt?.trim()) {
          this.notice("Write a prompt first.", "error");
          return;
        }
        const result = await generateImage(config, {
          prompt: message.prompt.trim(),
          ...(message.modelId ? { modelId: message.modelId } : {}),
        });
        this.imageResult = result;
        await this.loadSection("image");
        return;
      }
      case "saveImage": {
        if (!message.file) return;
        const url = message.downloadUrl ?? imageFileUrl(config, message.file);
        const bytes = await downloadDesktopFile(config, url);
        await this.saveBytes(message.file, bytes, "image");
        return;
      }
      case "createBot": {
        const presets = await listBotPresets(config).catch(() => []);
        const picked = await vscode.window.showQuickPick(
          [
            { label: "Blank bot", description: "No preset", preset: undefined as string | undefined },
            ...presets.map((preset) => ({ label: preset.name, description: preset.description ?? "", preset: preset.id })),
          ],
          { placeHolder: "Create a bot — pick a preset, or blank" },
        );
        if (!picked) return;
        const name = await vscode.window.showInputBox({
          title: "New bot name",
          prompt: "A name for the new bot.",
          ignoreFocusOut: true,
        });
        if (!name?.trim()) return;
        const created = await createBot(config, {
          name: name.trim(),
          ...(picked.preset ? { preset: picked.preset } : {}),
        });
        this.notice(`Created bot ${created.name ?? created.id}.`);
        await this.loadSection("bots");
        return;
      }
      case "duplicateBot": {
        if (!message.botId) return;
        const clone = await duplicateBot(config, message.botId);
        this.notice(`Duplicated as ${clone.name ?? clone.id}.`);
        await this.loadSection("bots");
        return;
      }
      case "editBotModel": {
        if (!message.botId) return;
        const model = await vscode.window.showInputBox({
          title: "Bot model",
          prompt: "The model ID for this bot (blank clears it to the bot's default).",
          ignoreFocusOut: true,
        });
        if (model === undefined) return;
        await updateBotModel(config, message.botId, model.trim() || undefined);
        this.notice("Bot model updated.");
        await this.loadSection("bots");
        return;
      }
      case "deleteBot": {
        if (!message.botId) return;
        const picked = await vscode.window.showWarningMessage(
          `Delete bot ${message.botId}? This cannot be undone.`,
          { modal: true },
          "Delete bot",
        );
        if (picked !== "Delete bot") return;
        await deleteBot(config, message.botId);
        this.notice("Bot deleted.");
        await this.loadSection("bots");
        return;
      }
      case "createGoal": {
        if (!message.title?.trim()) {
          this.notice("Write a goal title first.", "error");
          return;
        }
        await createGoal(config, { title: message.title.trim() });
        this.notice("Goal added.");
        await this.loadSection("memory");
        return;
      }
      case "updateGoal": {
        if (!message.goalId || !message.status) return;
        await updateGoal(config, message.goalId, { status: message.status });
        this.notice(`Goal ${message.status}.`);
        await this.loadSection("memory");
        return;
      }
      case "loadUsage": {
        if (message.from) this.usageParams.from = message.from;
        if (message.to) this.usageParams.to = message.to;
        if (message.groupBy) this.usageParams.groupBy = message.groupBy;
        await this.loadSection("usage");
        return;
      }
      case "pickVisionImage": {
        const picked = await vscode.window.showOpenDialog({
          canSelectMany: false,
          filters: { Images: ["png", "jpg", "jpeg", "webp", "gif"] },
          title: "Pick an image for Vision",
        });
        const file = picked?.[0];
        if (!file) return;
        const bytes = await vscode.workspace.fs.readFile(file);
        const ext = path.extname(file.fsPath).toLowerCase();
        const mime = ext === ".png" ? "image/png" : ext === ".webp" ? "image/webp" : ext === ".gif" ? "image/gif" : "image/jpeg";
        this.visionImage = { base64: Buffer.from(bytes).toString("base64"), mime, name: path.basename(file.fsPath) };
        this.post({ type: "hubVisionImage", name: this.visionImage.name });
        return;
      }
      case "askVision": {
        if (!this.visionImage) {
          this.notice("Pick an image file first.", "error");
          return;
        }
        this.visionResult = await askVision(config, {
          imageBase64: this.visionImage.base64,
          mime: this.visionImage.mime,
          ...(message.prompt?.trim() ? { prompt: message.prompt.trim() } : {}),
        });
        await this.loadSection("vision");
        return;
      }
      case "downloadVision": {
        this.notice("Downloading the vision model (363 MB) — this takes a while. The panel will say when it is done.");
        const result = await downloadVisionModel(config);
        this.notice(result.already ? "The vision model is already downloaded." : "Vision model downloaded.");
        return;
      }
      case "generateVideo": {
        if (!message.prompt?.trim()) {
          this.notice("Write a prompt first.", "error");
          return;
        }
        this.notice("Generating video… the desktop answers when it is done.");
        this.videoResult = await generateMotion(config, { prompt: message.prompt.trim() });
        await this.loadSection("video");
        return;
      }
      case "saveVideo": {
        if (!message.file) return;
        const url = message.downloadUrl ?? imageFileUrl(config, message.file);
        const bytes = await downloadDesktopFile(config, url);
        await this.saveBytes(message.file, bytes, "video");
        return;
      }
      case "pauseRun": {
        if (!message.runId) return;
        await pauseJobRun(config, message.runId);
        this.notice("Run paused.");
        await this.loadSection("jobs");
        return;
      }
      case "resumeRun": {
        if (!message.runId) return;
        await resumeJobRun(config, message.runId);
        this.notice("Run resumed.");
        await this.loadSection("jobs");
        return;
      }
      case "stopRun": {
        if (!message.runId) return;
        await stopJobRun(config, message.runId);
        this.notice("Run stopped.");
        await this.loadSection("jobs");
        return;
      }
      case "openExternal": {
        if (!message.url) return;
        await vscode.env.openExternal(vscode.Uri.parse(message.url));
        return;
      }
      case "setMcpServer": {
        if (!message.name || message.enabled === undefined) return;
        const updated = await setMcpServerEnabled(config, message.name, message.enabled);
        this.notice(updated ? `${updated.name} is now ${updated.enabled ? "enabled" : "disabled"}.` : "That server is gone from the desktop list.");
        await this.loadSection("mcp");
        return;
      }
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
