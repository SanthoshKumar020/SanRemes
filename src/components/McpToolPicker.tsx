import { useState } from "react";
import { Loader2 } from "lucide-react";

import { t } from "@/lib/i18n";
import { toolFilterBody, visibleToolNames, type McpToolFilter } from "@/lib/mcp-tool-filter";

import type { McpServerListing } from "./mcp-draft";

/** Which of a connected server's tools the agent sees: ticked tools are saved as an include list, patterns hide the
 * rest. All ticked with no patterns clears the filter. */
export function McpToolPicker({ server, tools, busy, onSave, onCancel }: {
  server: McpServerListing;
  tools: Array<{ name: string; description?: string }>;
  busy: boolean;
  onSave: (tools: McpToolFilter) => void;
  onCancel: () => void;
}) {
  const names = tools.map((tool) => tool.name);
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set(visibleToolNames(names, server.tools)));
  const [exclude, setExclude] = useState((server.tools?.exclude ?? []).join(", "));
  const [error, setError] = useState<string | null>(null);
  const toggle = (name: string) => setSelected((current) => {
    const next = new Set(current);
    if (next.has(name)) next.delete(name); else next.add(name);
    return next;
  });
  const save = () => {
    const body = toolFilterBody(names, selected, exclude);
    if (!body.ok) { setError(body.error); return; }
    setError(null);
    onSave(body.tools);
  };
  return (
    <div className="mt-3 rounded-lg border border-hairline/60 bg-raised/40 px-3 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-[13px] font-medium text-ink">{t("mcp.tools.title")}</div>
        <div className="flex gap-1">
          <button type="button" disabled={busy} onClick={() => setSelected(new Set(names))} className="rounded-lg px-2 py-1 text-[12px] text-ink-secondary hover:bg-raised hover:text-ink disabled:opacity-40">{t("mcp.tools.all")}</button>
          <button type="button" disabled={busy} onClick={() => setSelected(new Set())} className="rounded-lg px-2 py-1 text-[12px] text-ink-secondary hover:bg-raised hover:text-ink disabled:opacity-40">{t("mcp.tools.none")}</button>
        </div>
      </div>
      <p className="mt-1 text-[12px] leading-relaxed text-ink-secondary">{t("mcp.tools.hint")}</p>
      <div className="mt-2 max-h-56 space-y-0.5 overflow-y-auto pr-1">
        {tools.map((tool) => (
          <label key={tool.name} className="flex cursor-pointer items-start gap-2 rounded-lg px-2 py-1.5 hover:bg-raised/60">
            <input type="checkbox" checked={selected.has(tool.name)} disabled={busy} onChange={() => toggle(tool.name)} className="mt-0.5 shrink-0 accent-accent" />
            <span className="min-w-0">
              <span className="block truncate font-mono text-[12px] text-ink">{tool.name}</span>
              {tool.description && <span className="block truncate text-[11px] text-ink-secondary">{tool.description}</span>}
            </span>
          </label>
        ))}
      </div>
      <label className="mt-3 block">
        <span className="text-[12px] font-medium text-ink-secondary">{t("mcp.tools.exclude")}</span>
        <input value={exclude} disabled={busy} spellCheck={false} placeholder="admin_*, debug.?" onChange={(event) => setExclude(event.target.value)}
          className="mt-1 w-full rounded-lg border border-hairline bg-inset px-3 py-2 font-mono text-[12px] text-ink outline-none focus:border-accent" />
        <span className="mt-1 block text-[11px] text-ink-secondary">{t("mcp.tools.excludeHint")}</span>
      </label>
      {selected.size === 0 && <p className="mt-2 text-[12px] text-warning">{t("mcp.tools.noneSelected")}</p>}
      {error && <p role="alert" className="mt-2 text-[12px] text-danger">{t("mcp.tools.excludeInvalid", { pattern: error })}</p>}
      <div className="mt-3 flex justify-end gap-2">
        <button type="button" disabled={busy} onClick={onCancel} className="rounded-lg px-3 py-2 text-[13px] text-ink-secondary hover:bg-raised disabled:opacity-40">{t("mcp.cancel")}</button>
        <button type="button" disabled={busy} onClick={save} className="flex items-center gap-1.5 rounded-lg bg-accent px-3.5 py-2 text-[13px] font-medium text-white disabled:opacity-50">
          {busy && <Loader2 size={13} className="animate-spin" />} {t("mcp.tools.save", { count: selected.size, total: names.length })}
        </button>
      </div>
    </div>
  );
}
