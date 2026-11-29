import { FileSearch, Plug, ShieldCheck } from "lucide-react";

import { t } from "@/lib/i18n";
import type { CapabilityBadge } from "@/lib/bot-capabilities";

function badgeLabel(badge: CapabilityBadge): string {
  if (badge.kind === "files") return t("capabilities.files");
  if (badge.kind === "app") return badge.required ? t("capabilities.needsApp", { app: badge.label }) : t("capabilities.worksBestWith", { app: badge.label });
  return t("capabilities.ask");
}

/** What the bot for a job can actually use, from its real capabilities: nothing is shown for a bot
 * whose apps are all connected and whose mode needs no warning. */
export function CapabilityBadges({ badges }: { badges: CapabilityBadge[] }) {
  if (badges.length === 0) return null;
  return (
    <span className="mt-1 flex flex-wrap gap-1">
      {badges.map((badge) => (
        <span key={badge.kind === "app" ? `app:${badge.slug}` : badge.kind}
          className="inline-flex items-center gap-1 rounded-full bg-raised px-2 py-0.5 text-[11px] leading-4 text-ink-secondary">
          {badge.kind === "files" ? <FileSearch size={11} aria-hidden="true" />
            : badge.kind === "app" ? <Plug size={11} aria-hidden="true" />
            : <ShieldCheck size={11} aria-hidden="true" />}
          {badgeLabel(badge)}
        </span>
      ))}
    </span>
  );
}
