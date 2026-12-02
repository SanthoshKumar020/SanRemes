import type { OptionCardData } from "@/state/store";
import { t } from "@/lib/i18n";

type WorkspaceApply = NonNullable<OptionCardData["workspaceApply"]>;

/** What a workspace-apply card would write: each file, whether it is new or
 * an update, and the new content itself, capped so the card stays readable. */
export function WorkspaceApplyPreview({ apply }: { apply: WorkspaceApply }) {
  return (
    <div className="mt-2 flex flex-col gap-3">
      {apply.files.map((file) => {
        const lines = file.newContent.split("\n");
        const shown = lines.slice(0, 60);
        return (
          <div key={file.path}>
            <p className="flex items-center gap-2 text-[13px] leading-[18px] text-ink">
              <span dir="auto" className="min-w-0 flex-1 truncate font-mono text-[12px]">{file.path}</span>
              <span className="shrink-0 text-[12px] leading-4 text-ink-tertiary">
                {t(file.expectedSha256 === null ? "workspace.newFile" : "workspace.updateFile")}
              </span>
            </p>
            <pre dir="auto" className="mt-1 max-h-64 overflow-auto rounded-lg border border-hairline bg-inset px-3 py-2 font-mono text-[12px] leading-5 text-ink">
              {shown.join("\n") || " "}
              {lines.length > shown.length && `\n… ${t("workspace.diffTruncated", { count: lines.length - shown.length })}`}
            </pre>
          </div>
        );
      })}
    </div>
  );
}
