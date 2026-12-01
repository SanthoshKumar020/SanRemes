import { useState } from "react";
import { PlugZap } from "lucide-react";
import type { NeedsYouItem } from "../../../shared/today";
import { connectAppUrl, resolveToolRequest } from "@/lib/company-client";
import { t } from "@/lib/i18n";
import { refreshNeedsYou } from "@/state/team-people";

type ToolRequestItem = Extract<NeedsYouItem, { kind: "tool-request" }>;

/** A company bot blocked on a tool: connect it, find another way, or skip.
 * Connect runs the app's own sign-in; no password is ever asked for here. */
export function CompanyToolRequestCard({ item }: { item: ToolRequestItem }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  const resolve = async (decision: "connect" | "fallback" | "skip") => {
    setBusy(decision);
    setError("");
    try {
      if (decision === "connect") {
        const url = await connectAppUrl(item.app);
        window.open(url, "_blank", "noopener");
      }
      await resolveToolRequest(item.companyId, item.id, { decision });
      setDone(true);
      refreshNeedsYou();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(null);
    }
  };

  if (done) return null;
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-warning/40 bg-warning/5 px-3 py-2.5" data-company-tool-request={item.id}>
      <div className="flex items-start gap-2">
        <span aria-hidden="true" className="flex size-7 shrink-0 items-center justify-center rounded-full bg-warning/15 text-warning">
          <PlugZap size={15} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-medium leading-[18px] text-ink">
            {t("company.toolRequestTitle", { app: item.appLabel, company: item.companyName })}
          </p>
          <p dir="auto" className="mt-0.5 text-[13px] leading-[18px] text-ink-secondary">{item.text}</p>
          <p className="mt-0.5 text-[12px] leading-4 text-ink-tertiary">{t("company.toolRequestFallback")}</p>
        </div>
      </div>
      {error && <p role="alert" className="text-[12px] leading-4 text-danger">{error}</p>}
      <div className="flex flex-wrap gap-2 ps-9">
        <button type="button" className="ui-button ui-button-sm ui-button-primary touch:min-h-10" disabled={busy !== null}
          onClick={() => void resolve("connect")}>
          {busy === "connect" ? t("company.connecting") : t("company.toolRequestConnect", { app: item.appLabel })}
        </button>
        <button type="button" className="ui-button ui-button-sm touch:min-h-10" disabled={busy !== null}
          onClick={() => void resolve("fallback")}>
          {t("company.toolRequestFallbackAction")}
        </button>
        <button type="button" className="ui-button ui-button-sm touch:min-h-10" disabled={busy !== null}
          onClick={() => void resolve("skip")}>
          {t("company.toolRequestSkip")}
        </button>
      </div>
    </div>
  );
}
