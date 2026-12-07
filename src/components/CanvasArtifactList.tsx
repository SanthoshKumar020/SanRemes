import { FileText, Globe, Table2 } from "lucide-react";

import { cn } from "@/lib/cn";
import { openFilePreview } from "@/lib/file-preview";
import { t } from "@/lib/i18n";
import type { TurnArtifact, TurnArtifactKind } from "@/lib/turn-artifacts";

const KIND_ICON: Record<TurnArtifactKind, typeof FileText> = { html: Globe, markdown: FileText, table: Table2 };

export function CanvasArtifactList({ artifacts, selectedPath, row = false }: {
  artifacts: readonly TurnArtifact[];
  selectedPath: string | undefined;
  row?: boolean;
}) {
  if (artifacts.length === 0) return <p className="p-3 text-[13px] text-ink-secondary">{t("canvas.empty")}</p>;
  return (
    <ul aria-label={t("canvas.listLabel")} className={row ? "flex gap-1 overflow-x-auto pb-1" : "flex flex-col gap-0.5 overflow-y-auto p-2"}>
      {artifacts.map((artifact) => {
        const Icon = KIND_ICON[artifact.kind];
        const selected = artifact.path === selectedPath;
        return (
          <li key={artifact.path} className={row ? "shrink-0" : undefined}>
            <button
              type="button"
              aria-current={selected || undefined}
              title={artifact.name}
              onClick={(event) => openFilePreview({ ...artifact, opener: event.currentTarget })}
              className={cn(
                "flex min-w-0 items-center gap-2 rounded-lg px-2 py-1.5 text-start text-[13px] hover:bg-raised",
                row && "max-w-44",
                selected ? "bg-raised font-medium text-ink" : "text-ink-secondary",
              )}
            >
              <Icon size={14} className="shrink-0" aria-hidden="true" />
              <span className="truncate">{artifact.name}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
