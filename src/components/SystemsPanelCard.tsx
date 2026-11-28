import { attachThread, setBotDefault, systemFor, useSystems, type SystemRecord } from "@/lib/systems";
import { SYSTEMS_STRINGS as S } from "@/lib/systems-strings";
import type { Bot } from "@/state/store";
import { SidebarPopoverMenu, type SidebarMenuItem } from "./SidebarPopoverMenu";
import { Card, ItemRow } from "./bot-panel/rows";

/** The System this chat runs inside, shown beside the chat in the bot panel:
 * the chat's own attachment, else the bot's default, else none. */
export function SystemsPanelCard({ bot }: { bot: Bot }) {
  const { systems, botDefaults, threadAttachments, loading } = useSystems();
  const data = { systems, botDefaults, threadAttachments };
  const attached = threadAttachments[bot.threadId];
  const current = systemFor(bot.id, bot.threadId, data);
  const defaultSystem = botDefaults[bot.id] ? systems.find((system) => system.id === botDefaults[bot.id]) : undefined;

  const attachItems: SidebarMenuItem[] = systems.map((system: SystemRecord) => ({
    key: system.id,
    label: system.name,
    subtitle: system.description,
    checked: attached === system.id,
    onSelect: () => { void attachThread(bot.threadId, system.id); },
  }));

  const defaultItems: SidebarMenuItem[] = systems.map((system: SystemRecord) => ({
    key: system.id,
    label: system.name,
    subtitle: system.description,
    checked: defaultSystem?.id === system.id,
    onSelect: () => { void setBotDefault(bot.id, system.id); },
  }));

  const hint = loading
    ? "Loading…"
    : current
      ? attached ? S.currentChat : `${S.defaultFor} ${bot.name}`
      : S.noSystem;

  return (
    <Card label={S.systemForChat} anchor="system">
      <ItemRow title={current?.name ?? S.noSystem} hint={hint} data-panel-row="system">
        <span className="flex shrink-0 items-center gap-2">
          <SidebarPopoverMenu items={attachItems} ariaLabel={S.attachMenuLabel} align="end" placement="below"
            triggerClassName="ui-button ui-button-sm touch:min-h-10"
            renderTrigger={() => <span>{S.attach}</span>} />
          {attached && (
            <button type="button" className="ui-button ui-button-sm touch:min-h-10"
              onClick={() => { void attachThread(bot.threadId, null); }}>
              {S.detach}
            </button>
          )}
        </span>
      </ItemRow>
      <ItemRow title={S.systemForBot} hint={defaultSystem?.name ?? S.noSystem} data-panel-row="system-default">
        <span className="flex shrink-0 items-center gap-2">
          <SidebarPopoverMenu items={defaultItems} ariaLabel={S.defaultMenuLabel} align="end" placement="below"
            triggerClassName="ui-button ui-button-sm touch:min-h-10"
            renderTrigger={() => <span>{S.setAsDefault}</span>} />
          {defaultSystem && (
            <button type="button" className="ui-button ui-button-sm touch:min-h-10"
              onClick={() => { void setBotDefault(bot.id, null); }}>
              {S.removeDefault}
            </button>
          )}
        </span>
      </ItemRow>
      {!current && !defaultSystem && (
        <p className="px-3.5 pb-3 text-[12px] leading-4 text-ink-tertiary">{S.setDefaultHint}</p>
      )}
    </Card>
  );
}
