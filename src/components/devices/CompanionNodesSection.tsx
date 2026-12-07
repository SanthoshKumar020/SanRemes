// Settings → Devices → Companion nodes: a paired phone that opted in as an
// agent node, what it last reported, and the actions waiting for the owner's
// approval. Nothing here runs on the phone by itself: every action is asked
// for here, approved here, and only then collected by the phone.
import { useCallback, useEffect, useState } from "react";
import { Smartphone } from "lucide-react";
import { t } from "@/lib/i18n";
import { kindFromLabel, type SignedInDevice } from "@/lib/devices";
import { relativeTime } from "@/lib/memory";
import { api } from "@/state/api";
import type { CompanionNode, CompanionNodeAction, CompanionNodeActionKind } from "../../../packages/phone-protocol/src/companion-node.ts";
import { COMPANION_NODE_ACTION_KINDS } from "../../../packages/phone-protocol/src/companion-node.ts";

const POLL_MS = 10_000;

interface NodesResponse {
  nodes?: CompanionNode[];
}

interface NodeResponse {
  node?: CompanionNode;
  actions?: CompanionNodeAction[];
}

interface SessionsResponse {
  sessions?: SignedInDevice[];
}

interface ActionResponse {
  action?: CompanionNodeAction;
}

const KIND_LABEL: Record<CompanionNodeActionKind, Parameters<typeof t>[0]> = {
  report: "companionNodes.kind.report",
  ping: "companionNodes.kind.ping",
  notify: "companionNodes.kind.notify",
  vibrate: "companionNodes.kind.vibrate",
};

const STATUS_LABEL: Record<CompanionNodeAction["status"], Parameters<typeof t>[0]> = {
  "awaiting-approval": "companionNodes.status.awaiting-approval",
  approved: "companionNodes.status.approved",
  denied: "companionNodes.status.denied",
  dispatched: "companionNodes.status.dispatched",
  done: "companionNodes.status.done",
  failed: "companionNodes.status.failed",
  expired: "companionNodes.status.expired",
};

const INPUT_CLASS = "min-w-0 flex-1 rounded-lg border border-hairline/40 bg-inset px-3 py-2 text-[13px] text-ink placeholder:text-ink-secondary focus:outline-none [color-scheme:dark]";

function nodeLine(node: CompanionNode, now: number): string {
  const parts = [node.enabled ? t("companionNodes.on") : t("companionNodes.off")];
  parts.push(node.lastSeenAt ? t("companionNodes.lastSeen", { when: relativeTime(node.lastSeenAt, now) }) : t("companionNodes.neverSeen"));
  if (node.lastReport?.batteryLevel !== undefined) parts.push(t("companionNodes.battery", { percent: Math.round(node.lastReport.batteryLevel * 100) }));
  if (node.lastReport && !node.lastReport.online) parts.push(t("companionNodes.offline"));
  return parts.join(" · ");
}

export function CompanionNodesSection() {
  const [nodes, setNodes] = useState<CompanionNode[] | null>(null);
  const [actionsByNode, setActionsByNode] = useState<Record<string, CompanionNodeAction[]>>({});
  const [phones, setPhones] = useState<SignedInDevice[] | null>(null);
  const [notifyText, setNotifyText] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [hidden, setHidden] = useState(false);
  const now = Date.now();

  const read = useCallback(async () => {
    try {
      const [listed, sessions] = await Promise.all([
        api<NodesResponse>("/api/companion-nodes", { background: true }),
        api<SessionsResponse>("/api/auth/sessions", { background: true }).catch(() => null),
      ]);
      const next = Array.isArray(listed.nodes) ? listed.nodes : [];
      setNodes(next);
      setPhones(sessions && Array.isArray(sessions.sessions) ? sessions.sessions.filter((session) => kindFromLabel(session.label) === "phone") : null);
      const actions: Record<string, CompanionNodeAction[]> = {};
      await Promise.all(next.map(async (node) => {
        try {
          const readNode = await api<NodeResponse>(`/api/companion-nodes/${encodeURIComponent(node.id)}`, { background: true });
          if (Array.isArray(readNode.actions)) actions[node.id] = readNode.actions;
        } catch { /* one node's actions failing hides nothing else */ }
      }));
      setActionsByNode(actions);
      setError(null);
    } catch (caught) {
      if (caught instanceof Error && /403|401/.test(caught.message)) { setHidden(true); return; }
      setError(caught instanceof Error ? caught.message : String(caught));
    }
  }, []);

  useEffect(() => {
    void read();
    const timer = window.setInterval(() => { if (document.visibilityState === "visible") void read(); }, POLL_MS);
    return () => window.clearInterval(timer);
  }, [read]);

  const act = async (run: () => Promise<unknown>) => {
    setError(null);
    try {
      await run();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
      return;
    }
    await read();
  };

  if (hidden) return null;
  if (nodes === null && !error) return null;
  const unregistered = (phones ?? []).filter((phone) => !(nodes ?? []).some((node) => node.id === phone.id));
  return <section data-companion-nodes="" className="px-4 py-3" aria-label={t("companionNodes.title")}>
    <h2 className="flex items-center gap-2 text-[15px] font-semibold leading-[20px]"><Smartphone size={16} />{t("companionNodes.title")}</h2>
    <p className="mt-1 text-[13px] leading-[18px] text-ink-secondary">{t("companionNodes.blurb")}</p>
    {error && <p role="alert" className="mt-2 text-[13px] leading-[18px] text-danger">{error}</p>}
    {nodes?.length === 0 && unregistered.length === 0 && <p className="mt-2 text-[13px] leading-[18px] text-ink-secondary">{t("companionNodes.empty")}</p>}
    {nodes?.map((node) => {
      const actions = actionsByNode[node.id] ?? [];
      const awaiting = actions.filter((action) => action.status === "awaiting-approval");
      const latest = actions[actions.length - 1];
      return <div key={node.id} data-companion-node={node.id} className="mt-3 rounded-lg border border-hairline/40 bg-inset p-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <span className="text-[14px] font-medium leading-[19px]">{node.label}</span>
          <span className="text-[12px] leading-[16px] text-ink-secondary">{nodeLine(node, now)}</span>
        </div>
        {latest && latest.status !== "awaiting-approval" && <p className="mt-1 text-[12px] leading-[16px] text-ink-secondary">
          {t("companionNodes.lastAction", { kind: t(KIND_LABEL[latest.kind]), status: t(STATUS_LABEL[latest.status]), when: relativeTime(latest.completedAt ?? latest.requestedAt, now) })}
        </p>}
        {awaiting.map((action) => <div key={action.id} data-companion-action={action.id} className="mt-2 flex flex-wrap items-center gap-2 rounded-md bg-raised/50 px-2 py-2">
          <span className="text-[13px] leading-[18px]">{t("companionNodes.awaiting", { kind: t(KIND_LABEL[action.kind]) })}{action.detail ? ` — “${action.detail}”` : ""}</span>
          <span className="ms-auto flex gap-2">
            <button type="button" className="ui-button ui-button-primary ui-button-sm" onClick={() => void act(() => api(`/api/companion-nodes/${encodeURIComponent(node.id)}/actions/${encodeURIComponent(action.id)}/approve`, { method: "POST" }))}>{t("companionNodes.approve")}</button>
            <button type="button" className="ui-button ui-button-sm" onClick={() => void act(() => api(`/api/companion-nodes/${encodeURIComponent(node.id)}/actions/${encodeURIComponent(action.id)}/deny`, { method: "POST" }))}>{t("companionNodes.deny")}</button>
          </span>
        </div>)}
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {COMPANION_NODE_ACTION_KINDS.map((kind) => kind === "notify" ? null : <button key={kind} type="button" className="ui-button ui-button-sm" disabled={!node.enabled}
            onClick={() => void act(() => api<ActionResponse>(`/api/companion-nodes/${encodeURIComponent(node.id)}/actions`, { method: "POST", body: JSON.stringify({ kind }) }))}>{t(KIND_LABEL[kind])}</button>)}
          <button type="button" className="ui-button ui-button-sm" onClick={() => void act(() => api(`/api/companion-nodes/${encodeURIComponent(node.id)}/enable`, { method: "POST", body: JSON.stringify({ enabled: !node.enabled }) }))}>
            {node.enabled ? t("companionNodes.turnOff") : t("companionNodes.turnOn")}
          </button>
          <button type="button" className="ui-button ui-button-sm" onClick={() => void act(() => api(`/api/companion-nodes/${encodeURIComponent(node.id)}/unregister`, { method: "POST" }))}>{t("companionNodes.remove")}</button>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <input value={notifyText[node.id] ?? ""} maxLength={200} disabled={!node.enabled} aria-label={t("companionNodes.notifyText")}
            placeholder={t("companionNodes.notifyText")} className={INPUT_CLASS}
            onChange={(event) => setNotifyText((current) => ({ ...current, [node.id]: event.target.value }))} />
          <button type="button" className="ui-button ui-button-sm" disabled={!node.enabled || !(notifyText[node.id] ?? "").trim()}
            onClick={() => void act(async () => { await api<ActionResponse>(`/api/companion-nodes/${encodeURIComponent(node.id)}/actions`, { method: "POST", body: JSON.stringify({ kind: "notify", detail: (notifyText[node.id] ?? "").trim() }) }); setNotifyText((current) => ({ ...current, [node.id]: "" })); })}>{t("companionNodes.kind.notify")}</button>
        </div>
      </div>;
    })}
    {unregistered.map((phone) => <div key={phone.id} className="mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-hairline/40 bg-inset p-3">
      <span className="text-[14px] leading-[19px]">{phone.label}</span>
      <span className="text-[12px] leading-[16px] text-ink-secondary">{t("companionNodes.notNode")}</span>
      <button type="button" className="ui-button ui-button-sm ms-auto" onClick={() => void act(() => api(`/api/companion-nodes/${encodeURIComponent(phone.id)}/register`, { method: "POST" }))}>{t("companionNodes.useAsNode")}</button>
    </div>)}
  </section>;
}
