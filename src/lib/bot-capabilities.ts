import { useEffect, useState } from "react";

import { approvalModeFor } from "../../shared/approval-mode";
import { loadAppCards } from "@/lib/app-catalog-cache";
import type { OutcomeTemplate } from "@/lib/outcome-templates";
import type { ReadyBot } from "@/lib/ready-bots";
import { slugLabel } from "@/components/bot-settings/useBotApps";
import type { ConfigStatus } from "@/state/config-status";

export type CapabilityBadge =
  | { kind: "files" }
  | { kind: "app"; slug: string; label: string; required: boolean }
  | { kind: "ask" };

export interface CapabilitySource {
  configuredApps?: ReadonlySet<string>;
  appLabels?: ReadonlyMap<string, string>;
  /** The bot the job would run with, when it already exists: only then is its approval mode known. */
  bot?: Parameters<typeof approvalModeFor>[0];
}

/** The app slugs the workspace has connected, from the config status: any entry carrying `configured: true`. */
export function configuredAppSlugs(config: ConfigStatus | null | undefined): Set<string> {
  const slugs = new Set<string>();
  if (!config) return slugs;
  for (const [slug, value] of Object.entries(config)) {
    if (typeof value === "object" && value !== null && "configured" in value && value.configured === true) slugs.add(slug);
  }
  return slugs;
}

function appLabel(source: CapabilitySource, slug: string): string {
  return source.appLabels?.get(slug) ?? slugLabel(slug);
}

function appConfigured(source: CapabilitySource, slug: string): boolean {
  return source.configuredApps?.has(slug) ?? false;
}

function askBadge(source: CapabilitySource): CapabilityBadge[] {
  return source.bot && approvalModeFor(source.bot) === "ask" ? [{ kind: "ask" }] : [];
}

/** What a template's job can actually use: a file or folder it reads, an app it needs connected, and
 * whether the bot it runs with asks before editing. An app badge only shows while the app is not
 * connected; a connected app needs no warning. A new bot's approval mode is not known yet, so no ask
 * badge is shown for one. */
export function templateBadges(template: OutcomeTemplate, source: CapabilitySource): CapabilityBadge[] {
  const badges: CapabilityBadge[] = [];
  if (template.inputs?.some((input) => input.kind === "file" || input.kind === "folder")) badges.push({ kind: "files" });
  for (const input of template.inputs ?? []) {
    if (input.kind !== "app" || !input.app || appConfigured(source, input.app)) continue;
    badges.push({ kind: "app", slug: input.app, label: appLabel(source, input.app), required: true });
  }
  return [...badges, ...askBadge(source)];
}

/** What a suggested bot can actually use: the apps it works best with, while each one is not connected.
 * Suggested apps are never required, so the badge says so. */
export function readyBotBadges(bot: ReadyBot, source: CapabilitySource): CapabilityBadge[] {
  return (bot.apps ?? [])
    .filter((slug) => !appConfigured(source, slug))
    .map((slug): CapabilityBadge => ({ kind: "app", slug, label: appLabel(source, slug), required: false }));
}

/** The catalog's app labels, loaded once: the badge text names the app, not its slug. */
export function useAppLabels(): ReadonlyMap<string, string> {
  const [labels, setLabels] = useState<ReadonlyMap<string, string>>(() => new Map());
  useEffect(() => {
    let alive = true;
    loadAppCards()
      .then((cards) => {
        if (!alive) return;
        setLabels(new Map([...cards].map(([slug, card]) => [slug, card.label] as const)));
      })
      .catch(() => undefined);
    return () => { alive = false; };
  }, []);
  return labels;
}
