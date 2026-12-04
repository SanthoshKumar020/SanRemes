import type { ReactNode } from "react";
import { Loader2 } from "lucide-react";

import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";

/** One Connect button for every surface that starts an OAuth sign-in: the Company wizard, the Apps panel, Settings
 * and bot grants. It opens the browser and waits; the caller polls the inventory and refreshes it on success. */
export function ConnectButton({ label, connectingLabel, connecting, disabled, onConnect, onCancel, className, icon }: {
  label: string;
  connectingLabel: string;
  connecting: boolean;
  disabled?: boolean;
  onConnect: () => void;
  onCancel?: () => void;
  className?: string;
  icon?: ReactNode;
}) {
  if (connecting) {
    return (
      <span className={cn("inline-flex items-center gap-2", className)}>
        <Loader2 size={14} className="animate-spin" aria-hidden="true" />
        <span className="text-[13px] text-ink-secondary">{connectingLabel}</span>
        {onCancel && <button type="button" onClick={onCancel} className="text-[13px] font-medium text-ink-secondary underline-offset-2 hover:text-ink hover:underline">{t("mcp.auth.cancel")}</button>}
      </span>
    );
  }
  return (
    <button type="button" disabled={disabled} onClick={onConnect} className={className}>
      {label}
      {icon}
    </button>
  );
}
