import { useRef, useState } from "react";
import { MoreHorizontal, Plus } from "lucide-react";

import { attachThread, createSystem, deleteSystem, duplicateSystem, setBotDefault, systemUsage, updateSystem, useSystems, type SystemInput, type SystemRecord } from "@/lib/systems";
import { downloadSystemFile, parseSystemImport, systemExportText, systemShareFilename } from "@/lib/system-share";
import { SYSTEMS_STRINGS as S } from "@/lib/systems-strings";
import { useStore, type Bot } from "@/state/store";
import { SystemsBuilder } from "./SystemsBuilder";
import { SidebarPopoverMenu, type SidebarMenuItem } from "./SidebarPopoverMenu";

function botThreadTitle(bot: Bot): string {
  return bot.tasks?.find((task) => task.threadId === bot.threadId)?.title ?? "";
}

export function SystemsLibrary() {
  const { state } = useStore();
  const { systems, botDefaults, threadAttachments, loading, error, refresh } = useSystems();
  const [editing, setEditing] = useState<SystemRecord | "new" | null>(null);
  const [deleted, setDeleted] = useState<SystemRecord | null>(null);
  const [actionError, setActionError] = useState("");
  const importInput = useRef<HTMLInputElement>(null);

  /** A shared file imports as a new System: its name and instructions, never the sender's id or version. */
  const importFile = async (file: File) => {
    const input = parseSystemImport(await file.text());
    if (!input) {
      setActionError(S.importFailed);
      return;
    }
    await run(() => createSystem(input));
  };
  const bots = state.bots.filter((bot) => !bot.hidden);
  const data = { systems, botDefaults, threadAttachments };

  const run = async (work: () => Promise<unknown>) => {
    setActionError("");
    try {
      await work();
    } catch {
      setActionError(S.saveFailed);
    }
  };

  const save = async (input: SystemInput) => {
    if (editing === "new" || editing === null) await createSystem(input);
    else await updateSystem(editing.id, input);
    setEditing(null);
  };

  const undoDelete = async () => {
    if (!deleted) return;
    const record = deleted;
    setDeleted(null);
    await run(async () => {
      await createSystem({
        id: record.id,
        name: record.name,
        description: record.description,
        objective: record.objective,
        instructions: record.instructions,
        contextSources: record.contextSources,
        outputFormat: record.outputFormat,
        allowedTools: record.allowedTools,
        ...(record.model ? { model: record.model } : {}),
      });
    });
  };

  const attachItems = (system: SystemRecord): SidebarMenuItem[] => bots.map((bot) => ({
    key: bot.id,
    label: bot.name,
    subtitle: botThreadTitle(bot),
    onSelect: () => { void run(() => attachThread(bot.threadId, system.id)); },
  }));

  const defaultItems = (system: SystemRecord): SidebarMenuItem[] => bots.map((bot) => ({
    key: bot.id,
    label: bot.name,
    checked: botDefaults[bot.id] === system.id,
    onSelect: () => { void run(() => setBotDefault(bot.id, system.id)); },
  }));

  const rowItems = (system: SystemRecord): SidebarMenuItem[] => [
    { key: "edit", label: S.edit, onSelect: () => setEditing(system) },
    { key: "duplicate", label: S.duplicate, onSelect: () => { void run(() => duplicateSystem(system.id)); } },
    { key: "export", label: S.exportSystem, onSelect: () => downloadSystemFile(systemShareFilename(system.name), systemExportText(system)) },
    {
      key: "default",
      label: S.setAsDefault,
      submenu: defaultItems(system),
      chevron: true,
      onSelect: () => {},
    },
    {
      key: "delete",
      label: S.delete,
      attention: true,
      attentionTone: "danger",
      separatorBefore: true,
      onSelect: () => {
        setDeleted(system);
        void run(() => deleteSystem(system.id));
      },
    },
  ];

  if (loading) {
    return <p className="text-[13px] leading-[18px] text-ink-secondary">Loading…</p>;
  }
  if (error) {
    return (
      <div className="flex flex-col items-start gap-3">
        <p className="text-[13px] leading-[18px] text-danger">{S.loadFailed}</p>
        <button type="button" className="ui-button touch:min-h-10" onClick={() => void refresh()}>{S.retry}</button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-[17px] font-semibold leading-6 text-ink">{S.systemsTitle}</h2>
        <span className="flex items-center gap-2">
          <button type="button" className="ui-button ui-button-pill touch:min-h-10" onClick={() => importInput.current?.click()}>
            {S.importSystem}
          </button>
          <input ref={importInput} type="file" accept=".json,application/json" className="hidden" aria-label={S.importSystem}
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) void importFile(file);
            }} />
          <button type="button" className="ui-button ui-button-primary ui-button-pill touch:min-h-10" onClick={() => setEditing("new")}>
            <Plus size={16} aria-hidden="true" />
            {S.newSystem}
          </button>
        </span>
      </div>
      {actionError && <p className="text-[13px] leading-[18px] text-danger">{actionError}</p>}
      {deleted && (
        <p role="status" className="flex items-center gap-3 text-[13px] leading-[18px] text-ink-secondary">
          {S.deleted}
          <button type="button" className="ui-button ui-button-sm touch:min-h-10" onClick={() => void undoDelete()}>{S.undo}</button>
        </p>
      )}
      {systems.length === 0 ? (
        <div className="flex flex-col items-start gap-3">
          <p className="text-[13px] leading-[18px] text-ink-secondary">{S.empty}</p>
          <button type="button" className="ui-button touch:min-h-10" onClick={() => setEditing("new")}>{S.newSystem}</button>
        </div>
      ) : (
        <ul className="flex flex-col">
          {systems.map((system) => {
            const usage = systemUsage(system.id, data);
            const meta = [
              `${S.version} ${system.version}`,
              ...(system.builtin ? [S.builtin] : []),
              ...(usage.botIds.length > 0 ? [`${S.defaultFor} ${usage.botIds.length} ${usage.botIds.length === 1 ? "bot" : "bots"}`] : []),
              ...(usage.threadIds.length > 0 ? [`${S.attachedTo} ${usage.threadIds.length} ${usage.threadIds.length === 1 ? "chat" : "chats"}`] : []),
            ].join(" · ");
            return (
              <li key={system.id} className="flex w-full min-w-0 items-center gap-3 rounded-xl px-3 py-2 hover:bg-ink/[0.06]">
                <span className="min-w-0 flex-1">
                  <span dir="auto" className="block truncate text-[13px] font-medium leading-[18px] text-ink">{system.name}</span>
                  {system.description && (
                    <span dir="auto" className="block truncate text-[12px] leading-4 text-ink-secondary">{system.description}</span>
                  )}
                  <span className="block truncate text-[12px] leading-4 text-ink-tertiary">{meta}</span>
                </span>
                <span className="flex shrink-0 items-center gap-2">
                  <SidebarPopoverMenu items={attachItems(system)} ariaLabel={S.attachMenuLabel} align="end" placement="below"
                    triggerClassName="ui-button ui-button-sm touch:min-h-10"
                    renderTrigger={() => <span>{S.attach}</span>} />
                  <SidebarPopoverMenu items={rowItems(system)} ariaLabel={system.name} align="end" placement="below"
                    triggerClassName="flex shrink-0 rounded-md p-1.5 text-ink-secondary hover:bg-ink/[0.06] hover:text-ink"
                    triggerTitle={system.name}
                    renderTrigger={() => <MoreHorizontal size={16} aria-hidden="true" />} />
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {editing && (
        <SystemsBuilder
          initial={editing === "new" ? undefined : editing}
          onSave={save}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}
