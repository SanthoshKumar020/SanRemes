import { useCallback, useEffect, useRef, useState } from "react";
import {
  addPlaybookBullet, decideProposal, deletePlaybookBullet, ImprovementUnavailable,
  loadImprovementConfig, loadImprovementSettings, loadImprovementSummary, loadPlaybook,
  loadProposals, reflectNow, rollbackImprovementConfig, saveImprovementSettings,
  updatePlaybookBullet,
  type ImprovementConfig, type ImprovementProposal, type ImprovementSettings as Settings,
  type ImprovementSummary, type ImprovementTier, type PlaybookBullet,
} from "@/lib/improvement";
import { t } from "@/lib/i18n";
import { SETTINGS_INPUT, SettingsField, SettingsGroup, SettingsRows, SettingsTag } from "./SettingsPrimitives";

type Phase = "loading" | "unavailable" | "ready";

const TIERS: Array<{ tier: ImprovementTier; title: string; line: string }> = [
  { tier: 0, title: "Off", line: "Nothing is collected. This is the default." },
  {
    tier: 1,
    title: "Metrics only",
    line: "Counts only — rage clicks, dead clicks, abandoned flows. No message text, no names, no content of any kind.",
  },
  {
    tier: 2,
    title: "Redacted traces",
    line: "Metrics plus redacted step traces, so a suggestion can say which step felt slow. Content is stripped before anything is stored.",
  },
];

const messageOf = (cause: unknown): string =>
  cause instanceof Error && cause.message ? cause.message : "That did not work. Try again.";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2 px-4 py-3">
      <h3 className="text-[13px] font-semibold leading-[18px] text-ink">{title}</h3>
      {children}
    </div>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="text-[13px] leading-[18px] text-ink-secondary">{children}</p>;
}

export function ImprovementSettings() {
  const [phase, setPhase] = useState<Phase>("loading");
  const [settings, setSettings] = useState<Settings>({ tier: 0 });
  const [configUrlDraft, setConfigUrlDraft] = useState("");
  const [summary, setSummary] = useState<ImprovementSummary | null>(null);
  const [proposals, setProposals] = useState<ImprovementProposal[]>([]);
  const [playbook, setPlaybook] = useState<PlaybookBullet[]>([]);
  const [config, setConfig] = useState<ImprovementConfig | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [newScope, setNewScope] = useState("general");
  const [newText, setNewText] = useState("");
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const refresh = useCallback(async () => {
    const [nextSettings, nextSummary, nextProposals, nextPlaybook, nextConfig] = await Promise.all([
      loadImprovementSettings(),
      loadImprovementSummary().catch(() => null),
      loadProposals().catch(() => []),
      loadPlaybook().catch(() => []),
      loadImprovementConfig(true).catch(() => null),
    ]);
    if (!mounted.current) return;
    setSettings(nextSettings);
    setConfigUrlDraft(nextSettings.configUrl ?? "");
    setSummary(nextSummary);
    setProposals(nextProposals);
    setPlaybook(nextPlaybook);
    setConfig(nextConfig);
    setPhase("ready");
  }, []);

  useEffect(() => {
    refresh().catch((cause: unknown) => {
      if (!mounted.current) return;
      if (cause instanceof ImprovementUnavailable) setPhase("unavailable");
      else {
        setPhase("ready");
        setError(messageOf(cause));
      }
    });
  }, [refresh]);

  const run = async (label: string, action: () => Promise<void>) => {
    if (busy) return;
    setBusy(label);
    setError("");
    try {
      await action();
    } catch (cause) {
      if (mounted.current) {
        if (cause instanceof ImprovementUnavailable) setPhase("unavailable");
        else setError(messageOf(cause));
      }
    } finally {
      if (mounted.current) setBusy("");
    }
  };

  const saveSettings = (next: Settings) => run("settings", async () => {
    const saved = await saveImprovementSettings(next);
    if (mounted.current) {
      setSettings(saved);
      setConfigUrlDraft(saved.configUrl ?? "");
    }
  });

  if (phase === "loading") {
    return (
      <SettingsGroup label={t("settings.improvement.title")} block="improvement" actions={<SettingsTag>{t("settings.experimental.tag")}</SettingsTag>}>
        <SettingsRows>
          <Section title={t("settings.improvement.title")}><Empty>Loading…</Empty></Section>
        </SettingsRows>
      </SettingsGroup>
    );
  }

  if (phase === "unavailable") {
    return (
      <SettingsGroup label={t("settings.improvement.title")} block="improvement" actions={<SettingsTag>{t("settings.experimental.tag")}</SettingsTag>}>
        <SettingsRows>
          <Section title={t("settings.improvement.title")}>
            <Empty>{t("settings.improvement.unavailable")}</Empty>
            <div>
              <button type="button" className="ui-button" onClick={() => { setPhase("loading"); void refresh().catch(() => setPhase("unavailable")); }}>
                {t("connectors.action.retry")}
              </button>
            </div>
          </Section>
        </SettingsRows>
      </SettingsGroup>
    );
  }

  const pending = proposals.filter((proposal) => proposal.status !== "approved" && proposal.status !== "rejected");
  const summaryRows = summary ? Object.entries(summary.counts).sort((a, b) => b[1] - a[1]) : [];

  return (
    <SettingsGroup
      label={t("settings.improvement.title")}
      block="improvement"
      actions={<SettingsTag>{t("settings.experimental.tag")}</SettingsTag>}
      description={t("settings.improvement.line")}
    >
      <SettingsRows>
        <Section title="What may be collected">
          <div role="radiogroup" aria-label="Collection level" className="flex flex-col gap-1">
            {TIERS.map(({ tier, title, line }) => (
              <label key={tier} className="flex cursor-pointer items-start gap-2.5 rounded-lg px-2 py-1.5 hover:bg-ink/[0.04]">
                <input
                  type="radio"
                  name="improvement-tier"
                  className="mt-0.5 shrink-0"
                  checked={settings.tier === tier}
                  disabled={busy !== ""}
                  onChange={() => void saveSettings({ ...settings, tier })}
                />
                <span className="min-w-0">
                  <span className="block text-[13px] font-medium leading-[18px] text-ink">{title}</span>
                  <span className="block text-[12px] leading-4 text-ink-secondary">{line}</span>
                </span>
              </label>
            ))}
          </div>
          <SettingsField
            label="Config URL"
            hint="Optional. Where approved UI config bundles are fetched from. Leave empty to use this server."
          >
            <span className="flex gap-2">
              <input
                className={SETTINGS_INPUT}
                value={configUrlDraft}
                placeholder="https://…"
                inputMode="url"
                disabled={busy !== ""}
                onChange={(event) => setConfigUrlDraft(event.target.value)}
              />
              <button
                type="button"
                className="ui-button shrink-0"
                disabled={busy !== "" || configUrlDraft.trim() === (settings.configUrl ?? "")}
                onClick={() => void saveSettings({ tier: settings.tier, configUrl: configUrlDraft.trim() || undefined })}
              >
                Save
              </button>
            </span>
          </SettingsField>
        </Section>

        <Section title="Friction so far">
          {summaryRows.length === 0 ? (
            <Empty>
              {settings.tier === 0
                ? "Collection is off, so there are no counts yet."
                : "No friction recorded yet. Counts appear here as they happen."}
            </Empty>
          ) : (
            <ul className="flex flex-col">
              {summaryRows.map(([event, count]) => (
                <li key={event} className="flex items-center justify-between gap-3 py-1">
                  <span className="text-[13px] leading-[18px] text-ink">{event.replace(/_/g, " ")}</span>
                  <span className="text-[13px] tabular-nums text-ink-secondary">{count}</span>
                </li>
              ))}
              <li className="flex items-center justify-between gap-3 border-t border-hairline/60 py-1">
                <span className="text-[13px] font-medium leading-[18px] text-ink">Total</span>
                <span className="text-[13px] font-medium tabular-nums text-ink">{summary?.total ?? 0}</span>
              </li>
            </ul>
          )}
          <div>
            <button
              type="button"
              className="ui-button"
              disabled={busy !== ""}
              onClick={() => void run("reflect", async () => {
                const next = await reflectNow();
                if (mounted.current) setProposals(next);
              })}
            >
              {busy === "reflect" ? "Reflecting…" : "Reflect now"}
            </button>
          </div>
        </Section>

        <Section title="Proposals">
          {pending.length === 0 ? (
            <Empty>No proposals waiting. Reflect now asks for suggestions from the counts above.</Empty>
          ) : (
            <ul className="flex flex-col gap-2">
              {pending.map((proposal) => (
                <li key={proposal.id} className="rounded-lg border border-hairline/60 px-3 py-2">
                  <p className="text-[13px] font-medium leading-[18px] text-ink">{proposal.title}</p>
                  {proposal.detail && (
                    <p className="mt-0.5 text-[12px] leading-4 text-ink-secondary">{proposal.detail}</p>
                  )}
                  {(proposal.kind || proposal.status) && (
                    <p className="mt-0.5 text-[12px] leading-4 text-ink-tertiary">
                      {[proposal.kind, proposal.status].filter(Boolean).join(" · ")}
                    </p>
                  )}
                  <div className="mt-2 flex gap-2">
                    <button
                      type="button"
                      className="ui-button ui-button-sm ui-button-primary"
                      disabled={busy !== ""}
                      onClick={() => void run(`approve:${proposal.id}`, async () => {
                        await decideProposal(proposal.id, "approve");
                        await refresh();
                      })}
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      className="ui-button ui-button-sm"
                      disabled={busy !== ""}
                      onClick={() => void run(`reject:${proposal.id}`, async () => {
                        await decideProposal(proposal.id, "reject");
                        if (mounted.current) setProposals((rows) => rows.filter((row) => row.id !== proposal.id));
                      })}
                    >
                      Reject
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Section>

        <Section title="Playbook">
          <Empty>
            Short notes the app may follow. Only approved notes are used; you can edit or remove any of them.
          </Empty>
          {playbook.length === 0 ? (
            <Empty>No notes yet.</Empty>
          ) : (
            <ul className="flex flex-col gap-2">
              {playbook.map((bullet) => (
                <li key={bullet.id} className="rounded-lg border border-hairline/60 px-3 py-2">
                  {editing?.id === bullet.id ? (
                    <div className="flex flex-col gap-2">
                      <textarea
                        className={`${SETTINGS_INPUT} h-auto min-h-16 py-1.5`}
                        value={editing.text}
                        aria-label="Playbook note"
                        onChange={(event) => setEditing({ id: bullet.id, text: event.target.value })}
                      />
                      <div className="flex gap-2">
                        <button
                          type="button"
                          className="ui-button ui-button-sm ui-button-primary"
                          disabled={busy !== "" || !editing.text.trim()}
                          onClick={() => void run(`edit:${bullet.id}`, async () => {
                            await updatePlaybookBullet(bullet.id, { text: editing.text.trim() });
                            setEditing(null);
                            await refresh();
                          })}
                        >
                          Save
                        </button>
                        <button type="button" className="ui-button ui-button-sm" onClick={() => setEditing(null)}>
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <p className="text-[13px] leading-[18px] text-ink">{bullet.text}</p>
                      <p className="mt-0.5 text-[12px] leading-4 text-ink-tertiary">
                        {bullet.scope} · {bullet.approved ? "approved" : "not approved"} · helpful {bullet.helpful} · harmful {bullet.harmful}
                        {bullet.source ? ` · ${bullet.source}` : ""}
                      </p>
                      <div className="mt-2 flex flex-wrap gap-2">
                        <button
                          type="button"
                          className="ui-button ui-button-sm"
                          disabled={busy !== ""}
                          onClick={() => void run(`toggle:${bullet.id}`, async () => {
                            await updatePlaybookBullet(bullet.id, { approved: !bullet.approved });
                            await refresh();
                          })}
                        >
                          {bullet.approved ? "Unapprove" : "Approve"}
                        </button>
                        <button
                          type="button"
                          className="ui-button ui-button-sm"
                          disabled={busy !== ""}
                          onClick={() => setEditing({ id: bullet.id, text: bullet.text })}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className="ui-button ui-button-sm"
                          disabled={busy !== ""}
                          onClick={() => void run(`delete:${bullet.id}`, async () => {
                            await deletePlaybookBullet(bullet.id);
                            if (mounted.current) setPlaybook((rows) => rows.filter((row) => row.id !== bullet.id));
                          })}
                        >
                          Delete
                        </button>
                      </div>
                    </>
                  )}
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-col gap-2">
            <SettingsField label="New note">
              <textarea
                className={`${SETTINGS_INPUT} h-auto min-h-16 py-1.5`}
                value={newText}
                placeholder="A short note, e.g. Keep Home actions above the fold."
                disabled={busy !== ""}
                onChange={(event) => setNewText(event.target.value)}
              />
            </SettingsField>
            <div className="flex items-end gap-2">
              <SettingsField label="Scope">
                <input
                  className={`${SETTINGS_INPUT} w-36`}
                  value={newScope}
                  disabled={busy !== ""}
                  onChange={(event) => setNewScope(event.target.value)}
                />
              </SettingsField>
              <button
                type="button"
                className="ui-button shrink-0"
                disabled={busy !== "" || !newText.trim()}
                onClick={() => void run("add", async () => {
                  await addPlaybookBullet(newScope.trim() || "general", newText.trim());
                  if (mounted.current) setNewText("");
                  await refresh();
                })}
              >
                Add note
              </button>
            </div>
          </div>
        </Section>

        <Section title="Applied UI config">
          <Empty>
            {config?.version
              ? `Version ${config.version} is applied to Home (section order, visibility, density, wording).`
              : "No config bundle is applied; Home uses its defaults."}
          </Empty>
          <div>
            <button
              type="button"
              className="ui-button"
              disabled={busy !== "" || !config?.version}
              onClick={() => void run("rollback", async () => {
                const next = await rollbackImprovementConfig();
                if (mounted.current) setConfig(next);
              })}
            >
              {busy === "rollback" ? "Rolling back…" : "Roll back"}
            </button>
          </div>
        </Section>

        {error && (
          <div className="px-4 pb-3">
            <p role="alert" className="text-[13px] leading-[18px] text-danger">{error}</p>
            <button type="button" className="ui-button ui-button-sm mt-2" disabled={busy !== ""}
              onClick={() => void run("refresh", refresh)}>
              {t("connectors.action.retry")}
            </button>
          </div>
        )}
      </SettingsRows>
    </SettingsGroup>
  );
}
