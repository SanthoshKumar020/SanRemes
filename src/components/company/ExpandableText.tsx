import { useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";

const EXPAND_AFTER = 48;

/** A line that truncates like any other row, but never hides its meaning:
 * long text keeps its full value in `title` and gains a control that
 * reveals it in place. Short text renders as a plain span. */
export function ExpandableText({ text, mono = false, className }: { text: string; mono?: boolean; className?: string }) {
  const [expanded, setExpanded] = useState(false);
  if (text.length <= EXPAND_AFTER) {
    return (
      <span dir="auto" title={text} className={cn("min-w-0 truncate", mono && "font-mono", className)}>
        {text}
      </span>
    );
  }
  return (
    <span className={cn("flex min-w-0 items-start gap-1", className)}>
      <span dir="auto" title={text} className={cn("min-w-0", expanded ? "whitespace-pre-wrap break-all" : "truncate", mono && "font-mono")}>
        {text}
      </span>
      <button
        type="button"
        aria-expanded={expanded}
        aria-label={expanded ? t("workspace.showLess") : t("workspace.showFull")}
        title={expanded ? t("workspace.showLess") : t("workspace.showFull")}
        onClick={() => setExpanded((current) => !current)}
        className="shrink-0 rounded-md p-0.5 text-ink-tertiary hover:bg-ink/[0.06] hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus touch:min-h-6 touch:min-w-6"
      >
        {expanded ? <ChevronUp size={14} aria-hidden="true" /> : <ChevronDown size={14} aria-hidden="true" />}
      </button>
    </span>
  );
}
