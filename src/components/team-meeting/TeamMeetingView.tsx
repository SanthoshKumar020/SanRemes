import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Code, Loader2, MicOff, Monitor, User, Volume2, VolumeX, X } from "lucide-react";

import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";
import { closeTeamMeeting } from "@/lib/room-panel";
import {
  currentTaskText,
  lastBotMessage,
  meetingTranscript,
  memberLiveStatus,
  routeMeetingQuestion,
  statusRoundOrder,
  statusRoundPrompt,
  type MemberLiveStatus,
} from "@/lib/team-meeting";
import { speaker } from "@/lib/tts";
import { useSpeech } from "@/lib/tts/useSpeech";
import { formatTime } from "@/lib/clock-time";
import { normalizeState } from "@/lib/mascot";
import { useStore, type Bot, type Group, type Message } from "@/state/store";
import { listCompanies } from "@/lib/company-client";
import type { CompanyRecord } from "../../../shared/company";
import { CompanyWorkspaceView } from "../company/CompanyWorkspaceView";
import { BotAvatar } from "../Avatar";

const ROUND_WAIT_MS = 120_000;

interface RoundState {
  queue: string[];
  index: number;
  waitingFor: string | null;
  skipped: string[];
  done: boolean;
}

const STATUS_DOT: Record<MemberLiveStatus | "speaking", string> = {
  working: "bg-success",
  speaking: "bg-accent",
  waiting: "bg-warning",
  held: "bg-ink-tertiary",
  idle: "bg-ink-tertiary",
  unavailable: "bg-danger",
};

function StatusPill({ status }: { status: MemberLiveStatus | "speaking" }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-ink/[0.04] px-2 py-0.5 text-[12px] text-ink-secondary">
      <span aria-hidden="true" className={cn("size-2 rounded-full", STATUS_DOT[status])} />
      {t(`teamMeeting.status.${status}`)}
    </span>
  );
}

function BotTile({
  bot,
  group,
  speaking,
}: {
  bot: Bot;
  group: Group;
  speaking: boolean;
}) {
  const status: MemberLiveStatus | "speaking" = speaking ? "speaking" : memberLiveStatus(bot, group);
  const last = lastBotMessage(group.messages, bot.id);
  const currentTask = currentTaskText(bot, group);
  return (
    <article
      data-meeting-tile={bot.id}
      aria-label={`${bot.name}, ${t(`teamMeeting.status.${status}`)}`}
      className={cn(
        "min-w-0 rounded-xl border border-hairline bg-card p-3",
        speaking && "ring-2 ring-accent/50",
      )}
    >
      <div className="flex items-start gap-2.5">
        <BotAvatar bot={bot} state={normalizeState(bot.mascotExpression) ?? "happy"} size={40} animated={false} />
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-[13px] font-medium leading-[18px] text-ink">
            {bot.name}
            {bot.chiefOfStaff && (
              <span className="ms-1.5 rounded-full bg-ink/[0.06] px-1.5 py-px text-[11px] font-normal text-ink-secondary">
                {t("teamMeeting.chief")}
              </span>
            )}
          </h3>
          <p className="truncate text-[12px] leading-[16px] text-ink-tertiary">{bot.title}</p>
        </div>
      </div>
      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
        <StatusPill status={status} />
        <span className="inline-flex items-center gap-1 text-[12px] text-ink-tertiary">
          <MicOff size={12} aria-hidden="true" />
          {t("teamMeeting.voiceOnly")}
        </span>
      </div>
      {currentTask && (
        <p dir="auto" data-current-task className="mt-2 truncate text-[12px] font-medium leading-4 text-ink-secondary">
          {t("teamMeeting.currentTask", { task: currentTask })}
        </p>
      )}
      {last?.text && (
        <p dir="auto" className="mt-2 line-clamp-2 text-[13px] leading-[18px] text-ink-secondary">
          {last.text}
        </p>
      )}
    </article>
  );
}

function TranscriptRow({ message, members }: { message: Message; members: Bot[] }) {
  const bot = message.from?.botId ? members.find((member) => member.id === message.from?.botId) : undefined;
  const name = message.role === "user" ? t("teamMeeting.host") : (message.from?.name ?? bot?.name ?? "");
  return (
    <div className="flex flex-col gap-0.5 rounded-xl border border-hairline bg-card px-3 py-2">
      <div className="flex items-baseline justify-between gap-2">
        <span
          className={cn("truncate text-[13px] font-semibold", bot ? "bot-identity" : "text-ink-secondary")}
          data-bot-color={bot ? bot.color : undefined}
        >
          {name}
        </span>
        <time className="shrink-0 text-[12px] font-medium text-ink-tertiary">{formatTime(message.at)}</time>
      </div>
      <p dir="auto" className="whitespace-pre-wrap break-words text-[13px] leading-[18px] text-ink">
        {message.text}
      </p>
    </div>
  );
}

export function TeamMeetingView({ group, members }: { group: Group; members: Bot[] }) {
  const { dispatch } = useStore();
  const speech = useSpeech();
  const startedAt = useRef(Date.now());
  const [question, setQuestion] = useState("");
  const [sendError, setSendError] = useState<string | null>(null);
  const [round, setRoundState] = useState<RoundState | null>(null);
  const [showWorkspace, setShowWorkspace] = useState(false);
  const [workspaceNotice, setWorkspaceNotice] = useState("");
  const [voiceOn, setVoiceOn] = useState(true);
  const voiceOnRef = useRef(true);
  const [workspaceCompany, setWorkspaceCompany] = useState<CompanyRecord | null>(null);
  const roundRef = useRef<RoundState | null>(null);
  const spokenRef = useRef<Set<string> | null>(null);
  if (spokenRef.current === null) {
    spokenRef.current = new Set(group.messages.map((message) => message.id));
  }

  const transcript = useMemo(
    () => meetingTranscript(group.messages, startedAt.current),
    [group.messages],
  );
  const speakingBot = speech.status === "speaking" && speech.botId
    ? members.find((member) => member.id === speech.botId)
    : undefined;
  const roomBusy = Boolean(group.working || group.busyBotId);
  const roundRunning = round !== null && !round.done;
  /** Only bots without an explicit computer take the grant; cloud, VM and off keep their own choice. */
  const grantable = members.filter((member) => member.computer === undefined || member.computer === "browser");
  const withComputer = members.filter((member) => member.computer === "local").length;

  const grantComputer = () => {
    for (const member of grantable) {
      dispatch({ type: "updateBot", botId: member.id, patch: { computer: "local" } });
    }
  };

  const setRound = (next: RoundState | null) => {
    roundRef.current = next;
    setRoundState(next);
  };

  const sendToBot = (bot: Pick<Bot, "id">, text: string) => {
    dispatch({
      type: "sendGroup",
      groupId: group.id,
      text,
      mentions: [bot.id],
      threadId: group.threadId,
      onError: () => setSendError(t("teamMeeting.sendError")),
    });
  };

  const advanceRound = (skippedId?: string) => {
    const current = roundRef.current;
    if (!current || current.done) return;
    const skipped = skippedId ? [...current.skipped, skippedId] : current.skipped;
    const nextIndex = current.index + 1;
    if (nextIndex >= current.queue.length) {
      setRound({ ...current, index: nextIndex, waitingFor: null, skipped, done: true });
      return;
    }
    const next = members.find((member) => member.id === current.queue[nextIndex]);
    setRound({ ...current, index: nextIndex, waitingFor: current.queue[nextIndex] ?? null, skipped, done: false });
    if (next) sendToBot(next, statusRoundPrompt(next));
  };
  const advanceRoundRef = useRef(advanceRound);
  advanceRoundRef.current = advanceRound;

  const startRound = () => {
    if (roundRunning || roomBusy || members.length === 0) return;
    const order = statusRoundOrder(members);
    const first = order[0];
    if (!first) return;
    setSendError(null);
    setRound({ queue: order.map((bot) => bot.id), index: 0, waitingFor: first.id, skipped: [], done: false });
    sendToBot(first, statusRoundPrompt(first));
  };

  useEffect(() => {
    const spoken = spokenRef.current ?? new Set<string>();
    spokenRef.current = spoken;
    for (const message of group.messages) {
      if (
        message.kind !== "text" || !message.text || message.role !== "bot"
        || message.at < startedAt.current || spoken.has(message.id)
      ) continue;
      spoken.add(message.id);
      if (voiceOnRef.current) void speaker.speak(message.text, { botId: message.from?.botId, messageId: message.id });
      const waitingFor = roundRef.current?.waitingFor;
      if (waitingFor && message.from?.botId === waitingFor) advanceRoundRef.current();
    }
  }, [group.messages]);

  useEffect(() => {
    const waitingFor = round?.waitingFor;
    if (!waitingFor) return;
    const timer = setTimeout(() => {
      if (roundRef.current?.waitingFor === waitingFor) advanceRoundRef.current(waitingFor);
    }, ROUND_WAIT_MS);
    return () => clearTimeout(timer);
  }, [round?.waitingFor]);

  useEffect(() => () => speaker.stop(), []);

  const ask = (event: FormEvent) => {
    event.preventDefault();
    const routed = routeMeetingQuestion(question, members, group);
    if (!routed) return;
    if (!routed.target) {
      setSendError(t("teamMeeting.ambiguous"));
      return;
    }
    setSendError(null);
    dispatch({
      type: "sendGroup",
      groupId: group.id,
      text: routed.addressedText,
      mentions: [routed.target.id],
      threadId: group.threadId,
      onError: () => setSendError(t("teamMeeting.sendError")),
    });
    setQuestion("");
  };

  const endMeeting = () => {
    speaker.stop();
    setRound(null);
    closeTeamMeeting();
  };

  const caption = speech.status === "speaking" && speech.caption
    ? speech.caption
    : t("teamMeeting.captionIdle");

  if (members.length === 0) {
    return (
      <main data-look="chat" className="flex h-full min-w-0 flex-1 flex-col bg-app">
        <div className="flex flex-1 flex-col items-center justify-center gap-3 px-5 py-24 text-center">
          <h1 className="text-[17px] font-semibold text-ink">{t("teamMeeting.empty.title")}</h1>
          <p className="max-w-[380px] text-[14px] text-ink-secondary">{t("teamMeeting.empty.detail")}</p>
          <button type="button" onClick={endMeeting} className="ui-button">
            {t("teamMeeting.endMeeting")}
          </button>
        </div>
      </main>
    );
  }

  return (
    <main data-look="chat" data-testid="team-meeting" className="flex h-full min-w-0 flex-1 flex-col bg-app">
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 px-5 pb-2 pt-3">
        <div className="min-w-0">
          <h1 className="truncate text-[17px] font-semibold leading-6 text-ink">
            {group.name} · {t("teamMeeting.title")}
          </h1>
          <p className="truncate text-[12px] leading-4 text-ink-secondary">{t("teamMeeting.openHint")}</p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            aria-pressed={voiceOn}
            onClick={() => {
              const next = !voiceOn;
              voiceOnRef.current = next;
              setVoiceOn(next);
              if (!next) speaker.stop();
            }}
            className="ui-button ui-button-sm"
          >
            {voiceOn ? <Volume2 size={14} aria-hidden="true" /> : <VolumeX size={14} aria-hidden="true" />}
            {t(voiceOn ? "teamMeeting.voiceOn" : "teamMeeting.voiceOff")}
          </button>
          <button
            type="button"
            onClick={startRound}
            disabled={roundRunning || roomBusy}
            title={roomBusy ? t("teamMeeting.status.working") : undefined}
            className="ui-button ui-button-sm"
          >
            {roundRunning && <Loader2 size={14} className="animate-spin" aria-hidden="true" />}
            {t(roundRunning ? "teamMeeting.statusRound.running" : "teamMeeting.statusRound")}
          </button>
          <button type="button" className="ui-button ui-button-sm" disabled={showWorkspace}
            onClick={() => {
              setWorkspaceNotice("");
              void listCompanies()
                .then((companies) => {
                  const found = companies.find((company) => company.groupId === group.id && company.workspaceRoot) ?? null;
                  if (!found) { setWorkspaceNotice(t("teamMeeting.noWorkspace")); return; }
                  setWorkspaceCompany(found);
                  setShowWorkspace(true);
                })
                .catch(() => setWorkspaceNotice(t("company.loadError")));
            }}>
            <Code size={14} aria-hidden="true" />
            {t("teamMeeting.showCode")}
          </button>
          <button type="button" onClick={endMeeting} className="ui-button ui-button-sm">
            <X size={14} aria-hidden="true" />
            {t("teamMeeting.endMeeting")}
          </button>
        </div>
      </header>

      {workspaceNotice && (
        <p role="alert" className="mx-5 mb-2 rounded-lg border border-warning/40 bg-warning/5 px-3 py-2 text-[13px] leading-[18px] text-ink">{workspaceNotice}</p>
      )}

      {showWorkspace && workspaceCompany && (
        <aside aria-label={t("workspace.title")} className="fixed inset-y-0 right-0 z-40 w-full max-w-[560px] overflow-y-auto border-s border-edge bg-panel p-4 shadow-2xl">
          <div className="flex items-start justify-between gap-3">
            <h2 dir="auto" className="min-w-0 truncate text-[17px] font-semibold leading-6 text-ink">{workspaceCompany.name}</h2>
            <button type="button" aria-label={t("botSettings.simple.close")} onClick={() => setShowWorkspace(false)}
              className="flex size-8 shrink-0 items-center justify-center rounded-full text-ink-secondary hover:bg-ink/[0.06] hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus">
              <X size={16} aria-hidden="true" />
            </button>
          </div>
          <div className="mt-3">
            <CompanyWorkspaceView company={workspaceCompany} onChanged={setWorkspaceCompany} />
          </div>
        </aside>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" role="list" aria-label={t("teamMeeting.title")}>
          <article data-meeting-tile="host" className="min-w-0 rounded-xl border border-hairline bg-card p-3">
            <div className="flex items-start gap-2.5">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-raised text-ink-secondary" aria-hidden="true">
                <User size={20} />
              </span>
              <div className="min-w-0 flex-1">
                <h3 className="truncate text-[13px] font-medium leading-[18px] text-ink">{t("teamMeeting.host")}</h3>
                <p className="truncate text-[12px] leading-[16px] text-ink-tertiary">{t("teamMeeting.hostHint")}</p>
              </div>
            </div>
          </article>
          {members.map((bot) => (
            <BotTile key={bot.id} bot={bot} group={group} speaking={speech.status === "speaking" && speech.botId === bot.id} />
          ))}
        </div>

        {grantable.length > 0 && (
        <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-hairline bg-card px-3 py-2">
          <p className="text-[13px] text-ink-secondary">
            {t("teamMeeting.computerCount", { have: withComputer, total: members.length })}
          </p>
          <button
            type="button"
            onClick={grantComputer}
            disabled={grantable.length === 0}
            className="ui-button ui-button-sm shrink-0"
          >
            <Monitor size={14} aria-hidden="true" />
            {t("teamMeeting.computerGrant")}
          </button>
        </div>
        )}
        <div
          role="status"
          aria-live="polite"
          className="mt-3 min-h-[3rem] rounded-xl border border-hairline bg-card px-3 py-2 text-center text-[15px] leading-relaxed text-ink"
        >
          {speakingBot && (
            <span className="me-2 text-[13px] font-semibold text-ink-secondary">{speakingBot.name}</span>
          )}
          <span dir="auto">{caption}</span>
          {speech.error && <span className="mt-1 block text-[13px] text-danger">{speech.error}</span>}
          {speech.status === "speaking" && (
            <button
              type="button"
              onClick={() => speaker.stop()}
              className="ms-3 rounded-full border border-hairline px-2.5 py-0.5 text-[12px] text-ink-secondary hover:bg-raised hover:text-ink"
            >
              {t("teamMeeting.stopSpeaking")}
            </button>
          )}
        </div>

        <h2 className="mb-2 mt-4 text-[13px] font-medium text-ink-secondary">{t("teamMeeting.transcript")}</h2>
        <div role="log" aria-label={t("teamMeeting.transcript")} className="flex flex-col gap-2">
          {transcript.length === 0 && (
            <div className="flex flex-col items-start gap-2">
              <p className="text-[13px] text-ink-tertiary">{t("teamMeeting.captionIdle")}</p>
              <button type="button" className="ui-button ui-button-sm" disabled={roundRunning || roomBusy} onClick={startRound}>
                {t("teamMeeting.statusRound")}
              </button>
            </div>
          )}
          {transcript.map((message) => (
            <TranscriptRow key={message.id} message={message} members={members} />
          ))}
          {round?.skipped.map((botId) => {
            const bot = members.find((member) => member.id === botId);
            return bot ? (
              <p key={`skipped-${botId}`} className="px-1 text-[13px] text-ink-tertiary">
                {t("teamMeeting.noReply", { name: bot.name })}
              </p>
            ) : null;
          })}
          {round?.done && (
            <p role="status" className="px-1 text-[13px] text-ink-secondary">
              {t("teamMeeting.statusRound.done")}
            </p>
          )}
        </div>
      </div>

      <form data-ask-team onSubmit={ask} className="shrink-0 border-t border-hairline bg-panel px-5 pb-4 pt-3">
        <label htmlFor="team-meeting-ask" className="mb-1.5 block text-[15px] font-semibold leading-[22px] text-ink">
          {t("teamMeeting.askLabel")}
        </label>
        <div className="flex gap-2">
          <input
            id="team-meeting-ask"
            dir="auto"
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            placeholder={t("teamMeeting.askPlaceholder")}
            autoComplete="off"
            className="min-w-0 flex-1 rounded-lg border border-hairline bg-inset px-3 py-2 text-[15px] leading-[22px] text-ink placeholder:text-ink-tertiary focus:border-accent focus:outline-none"
          />
          <button type="submit" disabled={!question.trim()} className="ui-button ui-button-lg ui-button-primary shrink-0 touch:min-h-12">
            {t("teamMeeting.ask")}
          </button>
        </div>
        {sendError && (
          <p role="alert" className="mt-2 text-[13px] text-danger">{sendError}</p>
        )}
      </form>
    </main>
  );
}
