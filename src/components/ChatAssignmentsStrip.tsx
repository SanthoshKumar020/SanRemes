import { useCallback, useEffect, useState } from "react";

import { ASSIGNMENTS_CHANGED, tasksAssignedFrom, type Task } from "@/lib/tasks";
import { t } from "@/lib/i18n";
import { useStoreSelector } from "@/state/store-select";

/** The tasks assigned from this chat, as one quiet line each: what it is, who has it, and how far it got. */
export function ChatAssignmentsStrip({ threadId }: { threadId: string }) {
  const bots = useStoreSelector((state) => state.bots);
  const [tasks, setTasks] = useState<Task[] | null>(null);
  const load = useCallback(() => {
    tasksAssignedFrom(threadId).then(setTasks).catch(() => setTasks([]));
  }, [threadId]);
  useEffect(() => {
    load();
    window.addEventListener(ASSIGNMENTS_CHANGED, load);
    return () => window.removeEventListener(ASSIGNMENTS_CHANGED, load);
  }, [load]);
  if (!tasks?.length) return null;
  return (
    <ul data-testid="chat-assignments" className="flex flex-col gap-0.5 pl-12 text-[13px] text-ink-secondary">
      {tasks.map((task) => {
        const assignee = task.assigneeBotId ? bots.find((bot) => bot.id === task.assigneeBotId) : undefined;
        return (
          <li key={task.id} className="min-w-0 truncate">
            <span dir="auto">{task.title}</span>
            {assignee ? ` · ${t("task.assign.assignedTo", { name: assignee.name })}` : ""}
            {` · ${t(`jobs.page.taskState.${task.state}`)}`}
          </li>
        );
      })}
    </ul>
  );
}
