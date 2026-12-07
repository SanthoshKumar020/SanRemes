import type { LucideIcon } from "lucide-react";

/** A surface with nothing in it yet: what it is for, what to do first, and the one action that starts it. */
export function EmptyState({ icon: Icon, title, body, firstStep, action, className }: {
  icon: LucideIcon;
  title: string;
  body: string;
  firstStep?: string;
  action?: { label: string; onClick: () => void };
  className?: string;
}) {
  return (
    <div className={className ?? "flex flex-col items-start gap-2"}>
      <div className="flex items-center gap-2">
        <Icon size={16} aria-hidden="true" className="shrink-0 text-ink-secondary" />
        <p className="text-[13px] font-medium text-ink">{title}</p>
      </div>
      <p className="text-[13px] leading-[18px] text-ink-secondary">{body}</p>
      {firstStep && <p className="text-[13px] leading-[18px] text-ink-secondary">{firstStep}</p>}
      {action && (
        <button type="button" onClick={action.onClick} className="ui-button ui-button-sm">
          {action.label}
        </button>
      )}
    </div>
  );
}
