import { useState } from "react";
import { ArrowLeftRight } from "lucide-react";

import { buildRoomHandoffText, HANDOFF_CONTEXT_CHARS } from "@/lib/room-handoff";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/cn";
import type { Bot, Message } from "@/state/store";
import { useStoreDispatch } from "@/state/store-select";
import type { MessageMenuItem } from "./MessageActions";
import { ACTION_ICON } from "./MessageActions";
import { BotAvatar } from "./Avatar";
import { ChatDialog } from "./ChatDialog";

export function handoffMenuItem(onSelect: () => void): MessageMenuItem {
  return {
    key: "handoff",
    icon: <ArrowLeftRight {...ACTION_ICON} />,
    label: t("room.handoff.menu"),
    onSelect,
  };
}

/** Handing a room thread to one of its bots: who takes it, and a note saying what is done, what remains,
 * and anything to watch out for. The handoff is one message in this same thread, so the bot that takes
 * it carries on here with the whole conversation behind it. */
export function HandoffDialog({ groupId, threadId, members, contextMessage, onClose }: {
  groupId: string;
  threadId: string;
  members: readonly Bot[];
  contextMessage: Message | null;
  onClose: () => void;
}) {
  const dispatch = useStoreDispatch();
  const [recipientId, setRecipientId] = useState(members.length === 1 ? members[0]!.id : "");
  const [note, setNote] = useState("");
  const recipient = members.find((member) => member.id === recipientId);
  const context = contextMessage?.text?.trim().slice(0, HANDOFF_CONTEXT_CHARS) ?? "";
  const ready = Boolean(recipient) && note.trim() !== "";

  const send = () => {
    if (!recipient || note.trim() === "") return;
    dispatch({
      type: "sendGroup",
      groupId,
      threadId,
      text: buildRoomHandoffText({ recipientName: recipient.name, note, context }),
      mentions: [recipient.id],
    });
    onClose();
  };

  return (
    <ChatDialog
      title={t("room.handoff.title")}
      onClose={onClose}
      footer={<>
        <button type="button" onClick={onClose} className="ui-button ui-button-md">{t("common.cancel")}</button>
        <button type="button" onClick={send} disabled={!ready} className="ui-button ui-button-md ui-button-primary disabled:opacity-50">
          {t("room.handoff.send")}
        </button>
      </>}
    >
      <div className="flex flex-col gap-4">
        <fieldset>
          <legend className="mb-1.5 text-[13px] font-medium text-ink">{t("room.handoff.recipientLabel")}</legend>
          <div className="flex flex-col gap-1" role="radiogroup" aria-label={t("room.handoff.recipientLabel")}>
            {members.map((member) => (
              <button
                key={member.id}
                type="button"
                role="radio"
                aria-checked={recipientId === member.id}
                onClick={() => setRecipientId(member.id)}
                className={cn("flex items-center gap-2 rounded-lg border px-3 py-2 text-left text-[14px]",
                  recipientId === member.id ? "border-accent/60 bg-raised text-ink" : "border-hairline/60 text-ink-secondary hover:bg-raised")}
              >
                <BotAvatar bot={member} state="happy" size={24} animated={false} />
                <span dir="auto" className="min-w-0 truncate">{member.name}</span>
              </button>
            ))}
          </div>
        </fieldset>
        <label className="flex flex-col gap-1.5 text-[13px] font-medium text-ink">
          {t("room.handoff.noteLabel", { name: recipient?.name ?? t("room.queue.aTeammate") })}
          <textarea
            autoFocus
            value={note}
            rows={4}
            maxLength={2000}
            onChange={(event) => setNote(event.target.value)}
            placeholder={t("room.handoff.notePlaceholder")}
            className="w-full rounded-lg border border-hairline/60 bg-inset px-3 py-2 text-[14px] font-normal leading-relaxed text-ink outline-none placeholder:text-ink-tertiary focus:border-accent"
          />
        </label>
        {context && (
          <p className="rounded-lg bg-inset px-3 py-2 text-[13px] leading-relaxed text-ink-secondary">
            {t("room.handoff.contextLabel")}: <span dir="auto">“{context}”</span>
          </p>
        )}
      </div>
    </ChatDialog>
  );
}
