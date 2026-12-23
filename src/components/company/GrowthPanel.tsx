import { useState, type FormEvent } from "react";
import { RefreshCw, TriangleAlert } from "lucide-react";
import { t } from "@/lib/i18n";
import { usePowerMode } from "@/lib/interface-mode";
import { SettingsTag } from "../SettingsPrimitives";
import {
  approveDraft,
  getGrowthUrl,
  getMetrics,
  hasGrowthToken,
  listDrafts,
  listLeads,
  rejectDraft,
  setGrowthToken,
  setGrowthUrl,
  type GrowthDraft,
  type GrowthLead,
  type GrowthMetrics,
} from "@/lib/growth-client";

const INPUT_CLASS =
  "min-w-0 flex-1 rounded-lg border border-hairline bg-inset px-3 py-1.5 text-[13px] leading-[18px] text-ink placeholder:text-ink-tertiary focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus";

/** Growth drafts, metrics, and leads from the growth service. Approval only
 * marks a draft ready for Buffer export — nothing is posted or sent here. */
export function GrowthPanel() {
  const power = usePowerMode();
  const [setupOpen, setSetupOpen] = useState(false);
  const [url, setUrl] = useState(getGrowthUrl);
  const [token, setToken] = useState("");
  const [tokenSaved, setTokenSaved] = useState(hasGrowthToken);
  const [configured, setConfigured] = useState(() => getGrowthUrl() !== "");
  const [drafts, setDrafts] = useState<GrowthDraft[]>([]);
  const [metrics, setMetrics] = useState<GrowthMetrics | null>(null);
  const [leads, setLeads] = useState<GrowthLead[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState("");

  const load = async () => {
    if (!getGrowthUrl()) {
      setConfigured(false);
      setLoaded(false);
      return;
    }
    setConfigured(true);
    setLoading(true);
    setError("");
    const [draftsResult, metricsResult, leadsResult] = await Promise.allSettled([
      listDrafts(),
      getMetrics(),
      listLeads(),
    ]);
    if (draftsResult.status === "fulfilled") setDrafts(draftsResult.value);
    if (metricsResult.status === "fulfilled") setMetrics(metricsResult.value);
    if (leadsResult.status === "fulfilled") setLeads(leadsResult.value);
    const failure = [draftsResult, metricsResult, leadsResult]
      .find((result): result is PromiseRejectedResult => result.status === "rejected");
    if (failure) {
      setError(failure.reason instanceof Error ? failure.reason.message : String(failure.reason));
    }
    setLoaded(true);
    setLoading(false);
  };

  const save = (event: FormEvent) => {
    event.preventDefault();
    setGrowthUrl(url);
    setUrl(getGrowthUrl());
    if (token.trim()) setGrowthToken(token);
    setToken("");
    setTokenSaved(hasGrowthToken());
    setNotice("");
    void load();
  };

  const decide = async (draft: GrowthDraft, action: "approve" | "reject") => {
    setBusy(`${draft.id}:${action}`);
    setError("");
    setNotice("");
    try {
      const updated = action === "approve" ? await approveDraft(draft.id) : await rejectDraft(draft.id);
      setDrafts((current) => current.map((one) => (one.id === draft.id
        ? updated ?? { ...one, status: action === "approve" ? "approved" : "rejected" }
        : one)));
      setNotice(action === "approve"
        ? "Approved — ready for Buffer export. Nothing was posted."
        : "Draft rejected.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy("");
    }
  };

  const connectionForm = (
    <form onSubmit={save} className="flex flex-col gap-2">
      <label className="flex items-center gap-2 text-[12px] font-medium leading-4 text-ink-tertiary">
        <span className="w-20 shrink-0">Service URL</span>
        <input value={url} onChange={(event) => setUrl(event.target.value)} placeholder="https://growth.example.com"
          autoComplete="off" inputMode="url" required className={INPUT_CLASS} />
      </label>
      <label className="flex items-center gap-2 text-[12px] font-medium leading-4 text-ink-tertiary">
        <span className="w-20 shrink-0">Admin token</span>
        <input value={token} onChange={(event) => setToken(event.target.value)} type="password"
          placeholder={tokenSaved ? "Saved — enter to replace" : "Admin token"}
          autoComplete="off" className={INPUT_CLASS} />
      </label>
      <div className="flex flex-wrap gap-2">
        <button type="submit" className="ui-button ui-button-sm ui-button-primary touch:min-h-10" disabled={loading}>
          {loading ? "Loading…" : "Save & load"}
        </button>
        {configured && (
          <button type="button" className="ui-button ui-button-sm touch:min-h-10" disabled={loading}
            onClick={() => void load()}>
            <RefreshCw size={14} aria-hidden="true" />Refresh
          </button>
        )}
      </div>
    </form>
  );

  const pending = drafts.filter((draft) => draft.status === "pending").length;

  // Unconfigured, this experimental stack is Power-mode only, and even there
  // it is one setup card — no drafts, metrics or leads until a URL is saved.
  if (!configured && !power) return null;
  if (!configured) {
    return (
      <section data-growth-panel data-growth-setup className="rounded-xl border border-hairline bg-card px-3 py-2.5">
        <p className="flex items-center gap-1.5 text-[13px] font-medium leading-[18px] text-ink">
          Growth <SettingsTag>{t("settings.experimental.tag")}</SettingsTag>
        </p>
        <p className="mt-0.5 text-[12px] leading-4 text-ink-secondary">
          Optional. Connect a growth service to review its drafts, metrics, and leads here.
        </p>
        {setupOpen ? connectionForm : (
          <button type="button" className="ui-button ui-button-sm mt-2 touch:min-h-10" onClick={() => setSetupOpen(true)}>
            Set up Growth
          </button>
        )}
      </section>
    );
  }

  return (
    <details
      data-growth-panel
      className="rounded-xl border border-hairline bg-card px-3 py-2"
      onToggle={(event) => {
        if (event.currentTarget.open && !loaded && !loading) void load();
      }}
    >
      <summary className="cursor-pointer text-[13px] font-medium leading-[18px] text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus">
        <span className="inline-flex items-center gap-1.5">Growth{loaded && pending > 0 ? ` · ${pending} waiting` : ""} <SettingsTag>{t("settings.experimental.tag")}</SettingsTag></span>
      </summary>
      <div className="mt-2 flex flex-col gap-3">
        <p className="text-[12px] leading-4 text-ink-secondary">
          Review growth drafts here. Approval only marks a draft ready for Buffer export — nothing is posted or sent.
        </p>

        <details>
          <summary className="cursor-pointer text-[12px] font-medium leading-4 text-ink-secondary focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus">Connection</summary>
          <div className="mt-2">{connectionForm}</div>
        </details>

        {loading && <p role="status" className="text-[13px] leading-[18px] text-ink-secondary">Loading growth data…</p>}
        {notice && <p role="status" className="text-[13px] font-medium leading-[18px] text-success">{notice}</p>}
        {error && (
          <div>
            <p role="alert" className="text-[13px] leading-[18px] text-danger">{error}</p>
            <button type="button" className="ui-button ui-button-sm ui-button-primary mt-2 touch:min-h-10"
              disabled={loading} onClick={() => void load()}>
              Retry
            </button>
          </div>
        )}

        {loaded && metrics && (
          <dl className="grid grid-cols-4 gap-2">
            {(Object.entries(metrics.summary) as [string, number][]).map(([label, value]) => (
              <div key={label} className="rounded-lg bg-ink/[0.04] px-2 py-1.5 text-center">
                <dd className="text-[15px] font-semibold leading-5 text-ink">{value}</dd>
                <dt className="text-[12px] capitalize leading-4 text-ink-tertiary">{label}</dt>
              </div>
            ))}
          </dl>
        )}

        {loaded && (
          <section aria-label="Growth drafts">
            <h3 className="text-[13px] font-medium leading-[18px] text-ink">Drafts · {drafts.length}</h3>
            {drafts.length === 0 ? (
              <p className="mt-1 text-[13px] leading-[18px] text-ink-secondary">No drafts waiting for review.</p>
            ) : (
              <ul className="mt-2 flex flex-col gap-2">
                {drafts.map((draft) => (
                  <li key={draft.id} className="rounded-lg border border-hairline px-3 py-2">
                    <p dir="auto" className="text-[13px] font-medium leading-[18px] text-ink">{draft.title}</p>
                    <p className="text-[12px] leading-4 text-ink-tertiary">
                      {draft.kind} · {draft.status} ·{" "}
                      {Number.isNaN(Date.parse(draft.createdAt))
                        ? draft.createdAt
                        : new Date(draft.createdAt).toLocaleDateString()}
                    </p>
                    <p dir="auto" className="mt-1 line-clamp-3 text-[13px] leading-[18px] text-ink-secondary">{draft.body}</p>
                    {draft.claimFlags.length > 0 && (
                      <p className="mt-1 flex items-center gap-1 text-[12px] font-medium leading-4 text-warning">
                        <TriangleAlert size={13} aria-hidden="true" />
                        Check claims: {draft.claimFlags.join(", ")}
                      </p>
                    )}
                    {draft.status === "pending" ? (
                      <div className="mt-2 flex flex-wrap gap-2">
                        <button type="button" className="ui-button ui-button-sm ui-button-primary touch:min-h-10"
                          disabled={busy !== ""} onClick={() => void decide(draft, "approve")}>
                          {busy === `${draft.id}:approve` ? "Approving…" : "Approve for Buffer"}
                        </button>
                        <button type="button" className="ui-button ui-button-sm touch:min-h-10"
                          disabled={busy !== ""} onClick={() => void decide(draft, "reject")}>
                          {busy === `${draft.id}:reject` ? "Rejecting…" : "Reject"}
                        </button>
                      </div>
                    ) : draft.status === "approved" ? (
                      <p className="mt-1 text-[12px] font-medium leading-4 text-success">Approved — ready for Buffer export.</p>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {loaded && (
          <section aria-label="Growth leads">
            <h3 className="text-[13px] font-medium leading-[18px] text-ink">Leads · {leads.length}</h3>
            {leads.length === 0 ? (
              <p className="mt-1 text-[13px] leading-[18px] text-ink-secondary">No leads yet.</p>
            ) : (
              <ul className="mt-1 flex flex-col gap-1">
                {leads.slice(0, 5).map((lead) => (
                  <li key={lead.id} dir="auto" className="text-[12px] leading-4 text-ink-secondary">
                    {lead.name} · score {lead.score} · {lead.stage}
                  </li>
                ))}
                {leads.length > 5 && (
                  <li className="text-[12px] leading-4 text-ink-tertiary">+{leads.length - 5} more</li>
                )}
              </ul>
            )}
          </section>
        )}
      </div>
    </details>
  );
}
