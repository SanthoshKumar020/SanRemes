import { useMemo, useState } from "react";
import { ListChecks } from "lucide-react";

import { effectiveDefaultResponder } from "@/lib/group-routing";
import { ASSIGNMENTS_CHANGED, createTask } from "@/lib/tasks";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/cn";
import type { Bot, Group } from "@/state/store";
import { useStoreSelector } from "@/state/store-select";
import type { MessageMenuItem } from "./MessageActions";
import { ACTION_ICON } from "./MessageActions";
import { BotAvatar } from "./Avatar";
import { ChatDialog } from "./ChatDialog";

export function assignTaskMenuItem(onSelect: () => void): MessageMenuItem {
  return {
    key: "assign-task",
    icon: <ListChecks {...ACTION_ICON} />,
    label: t("task.assign.menu"),
    onSelect,
  };
}

interface AssigneeOption {
  key: string;
  botId: string;
  label: string;
  sublabel?: string;
  bot?: Bot;
}

function roomLeadBot(group: Group, bots: readonly Bot[]): Bot | undefined {
  const members = group.memberIds.map((id) => bots.find((bot) => bot.id === id)).filter((bot): bot is Bot => Boolean(bot));
  const responder = effectiveDefaultResponder(group, members);
  if (responder.kind === "member") return members.find((member) => member.id === responder.botId);
  if (responder.kind === "auto" && responder.fallbackBotId) return members.find((member) => member.id === responder.fallbackBotId);
  return members[0];
}

function firstLine(text: string): string {
  return text.split("\n").map((line) => line.trim()).filter(Boolean)[0]?.slice(0, 80) ?? "";
}

/** Assigning a task from inside a chat: who does it, and what it is. The assignment stays on the queue
 * with the chat it came from, so the work links back here. */
export function AssignTaskDialog({ sourceKind, sourceOwnerId, sourceThreadId, sourceThreadTitle, contextText, onClose }: {
  sourceKind: "bot" | "group";
  sourceOwnerId: string;
  sourceThreadId: string;
  sourceThreadTitle: string;
  contextText: string;
  onClose: () => void;
}) {
  const bots = useStoreSelector((state) => state.bots);
  const groups = useStoreSelector((state) => state.groups);
  const options = useMemo<AssigneeOption[]>(() => [
    ...bots.map((bot) => ({ key: `bot:${bot.id}`, botId: bot.id, label: bot.name, bot })),
    ...groups.map((group): AssigneeOption | null => {
      const lead = roomLeadBot(group, bots);
      if (!lead) return null;
      return { key: `group:${group.id}`, botId: lead.id, label: group.name, sublabel: lead.name, bot: lead };
    }).filter((option): option is AssigneeOption => option !== null),
  ], [bots, groups]);
  const [assigneeKey, setAssigneeKey] = useState("");
  const [title, setTitle] = useState(() => firstLine(contextText));
  const [goal, setGoal] = useState(() => contextText.trim().slice(0, 5000));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const assignee = options.find((option) => option.key === assigneeKey);
  const ready = Boolean(assignee) && title.trim() !== "" && !saving;

  const assign = async () => {
    if (!assignee || title.trim() === "" || saving) return;
    setSaving(true);
    setError(null);
    try {
      await createTask({
        title: title.trim(),
        goal: goal.trim() || undefined,
        assigneeBotId: assignee.botId,
        sourceThreadId,
        sourceThreadTitle,
        sourceKind,
        sourceOwnerId,
      });
      window.dispatchEvent(new Event(ASSIGNMENTS_CHANGED));
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setSaving(false);
    }
  };

  return (
    <ChatDialog
      title={t("task.assign.title")}
      onClose={onClose}
      footer={<>
        <button type="button" onClick={onClose} className="ui-button ui-button-md">{t("common.cancel")}</button>
        <button type="button" onClick={() => void assign()} disabled={!ready} className="ui-button ui-button-md ui-button-primary disabled:opacity-50">
          {t("task.assign.send")}
        </button>
      </>}
    >
      <div className="flex flex-col gap-4">
        <fieldset>
          <legend className="mb-1.5 text-[13px] font-medium text-ink">{t("task.assign.toLabel")}</legend>
          <div className="flex max-h-56 flex-col gap-1 overflow-y-auto" role="radiogroup" aria-label={t("task.assign.toLabel")}>
            {options.map((option) => (
              <button
                key={option.key}
                type="button"
                role="radio"
                aria-checked={assigneeKey === option.key}
                onClick={() => setAssigneeKey(option.key)}
                className={cn("flex items-center gap-2 rounded-lg border px-3 py-2 text-left text-[14px]",
                  assigneeKey === option.key ? "border-accent/60 bg-raised text-ink" : "border-hairline/60 text-ink-secondary hover:bg-raised")}
              >
                {option.bot && <BotAvatar bot={option.bot} state="happy" size={24} animated={false} />}
                <span dir="auto" className="min-w-0 truncate">{option.label}</span>
                {option.sublabel && <span dir="auto" className="min-w-0 truncate text-[12px] text-ink-tertiary">· {option.sublabel}</span>}
              </button>
            ))}
          </div>
        </fieldset>
        <label className="flex flex-col gap-1.5 text-[13px] font-medium text-ink">
          {t("task.assign.titleLabel")}
          <input
            autoFocus
            value={title}
            maxLength={300}
            onChange={(event) => setTitle(event.target.value)}
            className="w-full rounded-lg border border-hairline/60 bg-inset px-3 py-2 text-[14px] font-normal text-ink outline-none placeholder:text-ink-tertiary focus:border-accent"
          />
        </label>
        <label className="flex flex-col gap-1.5 text-[13px] font-medium text-ink">
          {t("task.assign.goalLabel")}
          <textarea
            value={goal}
            rows={3}
            maxLength={5000}
            onChange={(event) => setGoal(event.target.value)}
            placeholder={t("task.assign.goalPlaceholder")}
            className="w-full rounded-lg border border-hairline/60 bg-inset px-3 py-2 text-[14px] font-normal leading-relaxed text-ink outline-none placeholder:text-ink-tertiary focus:border-accent"
          />
        </label>
        {error && <p role="alert" className="text-[13px] text-danger">{error}</p>}
      </div>
    </ChatDialog>
  );
}
