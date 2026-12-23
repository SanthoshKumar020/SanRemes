import { randomUUID } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

import {
  validateConfigBundle,
  validateImprovementEvent,
  type ConfigBundle,
  type ImprovementEvent,
  type ImprovementProposal,
  type ImprovementSettings,
  type PlaybookBullet,
} from "../../shared/rsi.ts";
import { writeFileAtomic } from "../atomic.ts";

export const MAX_EVENT_LOG_BYTES = 1_048_576;
export const MAX_EVENT_LINES = 5000;

export function defaultImprovementDir(env: NodeJS.ProcessEnv = process.env): string {
  return env.SANREMES_RSI_DIR || join(homedir(), ".sanremes", "improvement");
}

/** Local-first persistence. Everything lives on this machine unless the owner raises the tier. */
export class ImprovementStore {
  readonly dir: string;

  constructor(dir: string = defaultImprovementDir()) {
    this.dir = dir;
  }

  private path(name: string): string {
    return join(this.dir, name);
  }

  private ensureDir(): void {
    mkdirSync(this.dir, { recursive: true });
  }

  private readJson<T>(name: string): T | null {
    try {
      return JSON.parse(readFileSync(this.path(name), "utf8")) as T;
    } catch {
      return null;
    }
  }

  private writeJson(name: string, value: unknown): void {
    this.ensureDir();
    writeFileAtomic(this.path(name), `${JSON.stringify(value, null, 2)}\n`);
  }

  settings(): ImprovementSettings {
    const raw = this.readJson<Partial<ImprovementSettings>>("settings.json");
    return {
      tier: raw?.tier === 1 || raw?.tier === 2 ? raw.tier : 0,
      ...(raw?.configUrl ? { configUrl: raw.configUrl } : {}),
      ...(raw?.ingestUrl ? { ingestUrl: raw.ingestUrl } : {}),
      installId: typeof raw?.installId === "string" && raw.installId ? raw.installId : this.persistInstallId(),
    };
  }

  private persistInstallId(): string {
    const installId = randomUUID();
    try {
      this.writeJson("settings.json", { tier: 0, installId });
    } catch {
      // A read-only home still gets a session install id; canary just re-rolls next launch.
    }
    return installId;
  }

  saveSettings(patch: Partial<Omit<ImprovementSettings, "installId">>): ImprovementSettings {
    const next: ImprovementSettings = { ...this.settings(), ...patch };
    if (!next.configUrl) delete next.configUrl;
    if (!next.ingestUrl) delete next.ingestUrl;
    this.writeJson("settings.json", next);
    return next;
  }

  appendEvent(event: ImprovementEvent): void {
    this.ensureDir();
    const file = this.path("events.jsonl");
    appendFileSync(file, `${JSON.stringify(event)}\n`, "utf8");
    this.rotateEvents(file);
  }

  private rotateEvents(file: string): void {
    try {
      if (statSync(file).size <= MAX_EVENT_LOG_BYTES) return;
      const lines = readFileSync(file, "utf8").split("\n").filter(Boolean);
      const kept = lines.slice(-Math.floor(MAX_EVENT_LINES / 2));
      const tmp = `${file}.rotate`;
      writeFileAtomic(tmp, `${kept.join("\n")}\n`);
      renameSync(tmp, file);
    } catch {
      // Rotation is housekeeping; a failed rotate must not lose the event just appended.
    }
  }

  readEvents(limit = MAX_EVENT_LINES): ImprovementEvent[] {
    let text: string;
    try {
      text = readFileSync(this.path("events.jsonl"), "utf8");
    } catch {
      return [];
    }
    const events: ImprovementEvent[] = [];
    for (const line of text.split("\n").filter(Boolean).slice(-limit)) {
      try {
        const parsed = validateImprovementEvent(JSON.parse(line));
        if (parsed.ok) events.push(parsed.value);
      } catch {
        // Skip a torn line rather than failing the whole summary.
      }
    }
    return events;
  }

  eventSummary(): { total: number; byName: Record<string, number>; byConnector: Record<string, number>; lastTs: number | null } {
    const events = this.readEvents();
    const byName: Record<string, number> = {};
    const byConnector: Record<string, number> = {};
    for (const e of events) {
      byName[e.name] = (byName[e.name] ?? 0) + 1;
      if (e.connectorId) byConnector[e.connectorId] = (byConnector[e.connectorId] ?? 0) + 1;
    }
    return { total: events.length, byName, byConnector, lastTs: events.at(-1)?.ts ?? null };
  }

  playbook(): PlaybookBullet[] {
    const raw = this.readJson<unknown>("playbook.json");
    return Array.isArray(raw) ? (raw as PlaybookBullet[]) : [];
  }

  savePlaybook(bullets: PlaybookBullet[]): void {
    this.writeJson("playbook.json", bullets);
  }

  proposals(): ImprovementProposal[] {
    const raw = this.readJson<unknown>("proposals.json");
    return Array.isArray(raw) ? (raw as ImprovementProposal[]) : [];
  }

  saveProposals(proposals: ImprovementProposal[]): void {
    this.writeJson("proposals.json", proposals.slice(-200));
  }

  currentConfig(): ConfigBundle | null {
    const raw = this.readJson<unknown>("config-current.json");
    if (!raw) return null;
    const parsed = validateConfigBundle(raw);
    return parsed.ok ? parsed.value : null;
  }

  lastKnownGoodConfig(): ConfigBundle | null {
    const raw = this.readJson<unknown>("config-last-known-good.json");
    if (!raw) return null;
    const parsed = validateConfigBundle(raw);
    return parsed.ok ? parsed.value : null;
  }

  /** Applying a bundle demotes the previous current bundle to last-known-good. */
  applyConfig(bundle: ConfigBundle): void {
    const previous = this.currentConfig();
    if (previous && previous.bundleVersion !== bundle.bundleVersion) {
      this.writeJson("config-last-known-good.json", previous);
    }
    this.writeJson("config-current.json", bundle);
  }

  rollbackConfig(): ConfigBundle | null {
    const lkg = this.lastKnownGoodConfig();
    if (!lkg) return null;
    const current = this.currentConfig();
    this.writeJson("config-current.json", lkg);
    if (current) this.writeJson("config-last-known-good.json", current);
    return lkg;
  }

  configEtag(): string | null {
    const raw = this.readJson<{ etag?: string }>("config-meta.json");
    return raw?.etag ?? null;
  }

  saveConfigEtag(etag: string | null): void {
    this.writeJson("config-meta.json", { etag });
  }

  hasPlaybookFile(): boolean {
    return existsSync(this.path("playbook.json"));
  }
}
