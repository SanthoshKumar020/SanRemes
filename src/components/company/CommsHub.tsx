import { useCallback, useEffect, useState } from "react";
import type { CompanyRecord } from "../../../shared/company";
import type { ChatRoomMessage, CommsHubState, InboxDraft, InboxMessage, MeetingPlatform, WhatsAppEstimate, WhatsAppMessageKind } from "../../../shared/comms";
import {
  approveInboxDraft,
  createChatRoom,
  createCompanyMeeting,
  createInboxDraft,
  createPhoneDraft,
  createSharedInbox,
  getCommsHub,
  listInboxDrafts,
  listInboxMessages,
  listRoomMessages,
  postRoomMessage,
  recordInboxMessage,
  sendInboxDraft,
  setMeetingNotes,
  whatsappEstimate,
} from "@/lib/comms-client";

const PLATFORMS: Array<{ id: MeetingPlatform; label: string }> = [
  { id: "jitsi", label: "Jitsi (free, no time limit)" },
  { id: "meet", label: "Google Meet (link-out)" },
  { id: "teams", label: "Microsoft Teams (link-out)" },
  { id: "zoom", label: "Zoom (link-out)" },
];

/** The company's Comms Hub: a shared inbox with department routing and
 * approval-before-send, Telegram/WhatsApp bridge status, Jitsi meetings,
 * department chat rooms, and the phone panel — which never shows a number,
 * because the company owns none. */
export function CommsHub({ company }: { company: CompanyRecord }) {
  const [hub, setHub] = useState<CommsHubState | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [inboxId, setInboxId] = useState("");
  const [messages, setMessages] = useState<InboxMessage[]>([]);
  const [drafts, setDrafts] = useState<InboxDraft[]>([]);
  const [newInboxName, setNewInboxName] = useState("");
  const [newInboxAddress, setNewInboxAddress] = useState("");
  const [msgFrom, setMsgFrom] = useState("");
  const [msgSubject, setMsgSubject] = useState("");
  const [msgText, setMsgText] = useState("");
  const [draftTo, setDraftTo] = useState("");
  const [draftSubject, setDraftSubject] = useState("");
  const [draftText, setDraftText] = useState("");
  const [meetingTitle, setMeetingTitle] = useState("");
  const [meetingPlatform, setMeetingPlatform] = useState<MeetingPlatform>("jitsi");
  const [meetingUrl, setMeetingUrl] = useState("");
  const [notesDraft, setNotesDraft] = useState<Record<string, string>>({});
  const [joinInApp, setJoinInApp] = useState("");
  const [roomName, setRoomName] = useState("");
  const [roomText, setRoomText] = useState<Record<string, string>>({});
  const [roomMessages, setRoomMessages] = useState<Record<string, ChatRoomMessage[]>>({});
  const [waKind, setWaKind] = useState<WhatsAppMessageKind>("marketing");
  const [waCount, setWaCount] = useState("100");
  const [waEstimate, setWaEstimate] = useState<WhatsAppEstimate | null>(null);
  const [phoneKind, setPhoneKind] = useState<"sms" | "call-script">("sms");
  const [phoneTo, setPhoneTo] = useState("");
  const [phoneText, setPhoneText] = useState("");

  const load = useCallback(async () => {
    try {
      const next = await getCommsHub(company.id);
      setHub(next);
      if (!inboxId && next.email.inboxes.length > 0) setInboxId(next.email.inboxes[0]!.id);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load comms.");
    }
  }, [company.id, inboxId]);
  useEffect(() => { void load(); }, [load]);

  const loadInbox = useCallback(async (id: string) => {
    try {
      setMessages(await listInboxMessages(company.id, id));
      setDrafts(await listInboxDrafts(company.id, id));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load the inbox.");
    }
  }, [company.id]);
  useEffect(() => { if (inboxId) void loadInbox(inboxId); }, [inboxId, loadInbox]);

  const inbox = hub?.email.inboxes.find((entry) => entry.id === inboxId);
  const sendable = hub?.email.mailboxes.find((entry) => entry.canSend);

  const createInbox = async () => {
    if (!newInboxName.trim() || !newInboxAddress.trim()) return;
    setBusy("inbox");
    setError("");
    try {
      const created = await createSharedInbox(company.id, { name: newInboxName.trim(), addresses: [newInboxAddress.trim()] });
      setNewInboxName("");
      setNewInboxAddress("");
      await load();
      setInboxId(created.id);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not create the inbox.");
    } finally {
      setBusy("");
    }
  };

  const recordMessage = async () => {
    if (!inboxId || !msgFrom.trim() || !msgSubject.trim()) return;
    setBusy("message");
    setError("");
    try {
      await recordInboxMessage(company.id, inboxId, {
        from: msgFrom.trim(),
        to: inbox?.addresses[0] ?? "",
        subject: msgSubject.trim(),
        text: msgText.trim(),
      });
      setMsgFrom("");
      setMsgSubject("");
      setMsgText("");
      await loadInbox(inboxId);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not record the message.");
    } finally {
      setBusy("");
    }
  };

  const createDraft = async () => {
    if (!inboxId || !draftTo.trim() || !draftText.trim()) return;
    setBusy("draft");
    setError("");
    try {
      await createInboxDraft(company.id, inboxId, { to: draftTo.trim(), subject: draftSubject.trim(), text: draftText.trim() });
      setDraftTo("");
      setDraftSubject("");
      setDraftText("");
      await loadInbox(inboxId);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not draft the reply.");
    } finally {
      setBusy("");
    }
  };

  const approve = async (draft: InboxDraft) => {
    setBusy(`approve-${draft.id}`);
    setError("");
    try {
      await approveInboxDraft(company.id, draft.inboxId, draft.id);
      await loadInbox(draft.inboxId);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not approve the draft.");
    } finally {
      setBusy("");
    }
  };

  const send = async (draft: InboxDraft) => {
    if (!sendable) return;
    setBusy(`send-${draft.id}`);
    setError("");
    try {
      await sendInboxDraft(company.id, draft.inboxId, draft.id, sendable.address);
      await loadInbox(draft.inboxId);
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not send the draft.");
      await loadInbox(draft.inboxId);
    } finally {
      setBusy("");
    }
  };

  const createMeeting = async () => {
    if (!meetingTitle.trim()) return;
    setBusy("meeting");
    setError("");
    try {
      await createCompanyMeeting(company.id, {
        title: meetingTitle.trim(),
        platform: meetingPlatform,
        ...(meetingPlatform !== "jitsi" && meetingUrl.trim() ? { url: meetingUrl.trim() } : {}),
      });
      setMeetingTitle("");
      setMeetingUrl("");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not create the meeting.");
    } finally {
      setBusy("");
    }
  };

  const saveNotes = async (meetingId: string) => {
    const notes = notesDraft[meetingId]?.trim();
    if (!notes) return;
    setBusy(`notes-${meetingId}`);
    try {
      await setMeetingNotes(company.id, meetingId, notes);
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save the notes.");
    } finally {
      setBusy("");
    }
  };

  const createRoom = async () => {
    if (!roomName.trim()) return;
    setBusy("room");
    setError("");
    try {
      await createChatRoom(company.id, { name: roomName.trim() });
      setRoomName("");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not create the room.");
    } finally {
      setBusy("");
    }
  };

  const postMessage = async (roomId: string) => {
    const text = roomText[roomId]?.trim();
    if (!text) return;
    setBusy(`room-${roomId}`);
    try {
      await postRoomMessage(company.id, roomId, { author: "Founder", text });
      setRoomText((prev) => ({ ...prev, [roomId]: "" }));
      const listed = await listRoomMessages(company.id, roomId);
      setRoomMessages((prev) => ({ ...prev, [roomId]: listed }));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not post the message.");
    } finally {
      setBusy("");
    }
  };

  const estimate = async () => {
    const count = Number(waCount);
    if (!Number.isFinite(count) || count < 1) return;
    setBusy("estimate");
    setError("");
    try {
      setWaEstimate(await whatsappEstimate(company.id, { kind: waKind, count: Math.floor(count) }));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not estimate the cost.");
    } finally {
      setBusy("");
    }
  };

  const createPhone = async () => {
    if (!phoneTo.trim() || !phoneText.trim()) return;
    setBusy("phone");
    setError("");
    try {
      await createPhoneDraft(company.id, { kind: phoneKind, toName: phoneTo.trim(), text: phoneText.trim() });
      setPhoneTo("");
      setPhoneText("");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not draft it.");
    } finally {
      setBusy("");
    }
  };

  if (!hub) return <p className="text-[13px] leading-[18px] text-ink-tertiary">Loading comms…</p>;
  return (
    <div className="flex flex-col gap-3">
      {error && <p role="alert" className="text-[12px] leading-4 text-danger">{error}</p>}

      <div className="rounded-xl border border-hairline bg-card px-3 py-2.5">
        <h4 className="text-[13px] font-medium text-ink">Company email — shared inbox</h4>
        {hub.email.mailboxes.length === 0 ? (
          <p className="mt-1 text-[12px] leading-4 text-ink-secondary">
            No mailbox connected. Connect one in Connected apps (your own Gmail/Outlook, per-user OAuth) — then the Inbox bot triages real mail here. Gmail sends at most {hub.email.gmailSendCapPerDay}/day; Outlook.com {hub.email.outlookSendCapPerDay}/day.
          </p>
        ) : (
          <ul className="mt-1 flex flex-col gap-1">
            {hub.email.mailboxes.map((mailbox) => (
              <li key={mailbox.address} className="text-[12px] leading-4 text-ink-secondary">
                {mailbox.address} · {mailbox.canSend ? "can send" : `cannot send: ${mailbox.sendingProblem ?? "no outgoing server"}`}
              </li>
            ))}
          </ul>
        )}
        <p className="mt-1 text-[12px] leading-4 text-ink-tertiary">
          Custom-domain inbox: Zoho Mail Forever Free is ₹0 (1 domain, up to 5 users, 5 GB each) but web-only — no IMAP, so SanRemes links out to Zoho webmail. Paid: Google Workspace from ₹{hub.email.workspaceBaseInrPerUserMonth}/user/month, Microsoft 365 Basic from ₹{hub.email.m365BasicInrPerUserMonth}/user/month, plus GST.
        </p>
        <div className="mt-2 flex gap-2">
          <input value={newInboxName} onChange={(event) => setNewInboxName(event.target.value)} placeholder="Inbox name, e.g. Support" autoComplete="off"
            className="min-w-0 flex-1 rounded-lg border border-hairline bg-background px-2 py-1.5 text-[12px] text-ink" />
          <input value={newInboxAddress} onChange={(event) => setNewInboxAddress(event.target.value)} placeholder="support@example.com" autoComplete="off"
            className="min-w-0 flex-1 rounded-lg border border-hairline bg-background px-2 py-1.5 text-[12px] text-ink" />
          <button type="button" className="ui-button ui-button-sm shrink-0" disabled={busy === "inbox" || !newInboxName.trim() || !newInboxAddress.trim()} onClick={() => void createInbox()}>Create inbox</button>
        </div>
        {hub.email.inboxes.length > 0 && (
          <>
            <div className="mt-2 flex flex-wrap gap-1">
              {hub.email.inboxes.map((entry) => (
                <button key={entry.id} type="button" onClick={() => setInboxId(entry.id)}
                  className={`rounded-full px-2 py-0.5 text-[11px] leading-4 ${inboxId === entry.id ? "bg-accent text-white" : "bg-ink/[0.05] text-ink-secondary"}`}>
                  {entry.name} ({entry.addresses.join(", ")})
                </button>
              ))}
            </div>
            {inbox && (
              <div className="mt-2">
                <p className="text-[12px] leading-4 text-ink-tertiary">Routing rules send mail to departments by address or keyword — add them from the API for now. Messages below labelled “test” were typed in here, not real mail.</p>
                {messages.length === 0 ? (
                  <p className="mt-1 text-[12px] leading-4 text-ink-secondary">No messages yet.</p>
                ) : (
                  <ul className="mt-1 flex flex-col gap-1">
                    {messages.map((message) => (
                      <li key={message.id} className="rounded-lg border border-hairline bg-inset px-2.5 py-2 text-[12px] leading-4">
                        <span className="text-ink">{message.subject}</span>
                        <span className="text-ink-secondary"> · from {message.from} · {message.routed ? `routed to ${message.departmentName}` : "unrouted"} · {message.source === "manual-test" ? "test" : "mailbox"}</span>
                        <span className="block text-ink-tertiary">{message.text}</span>
                      </li>
                    ))}
                  </ul>
                )}
                <div className="mt-2 flex flex-col gap-2">
                  <input value={msgFrom} onChange={(event) => setMsgFrom(event.target.value)} placeholder="From (test message)" autoComplete="off"
                    className="w-full rounded-lg border border-hairline bg-background px-2 py-1.5 text-[12px] text-ink" />
                  <input value={msgSubject} onChange={(event) => setMsgSubject(event.target.value)} placeholder="Subject" autoComplete="off"
                    className="w-full rounded-lg border border-hairline bg-background px-2 py-1.5 text-[12px] text-ink" />
                  <textarea value={msgText} onChange={(event) => setMsgText(event.target.value)} placeholder="Message text" rows={2}
                    className="w-full rounded-lg border border-hairline bg-background px-2 py-1.5 text-[12px] text-ink" />
                  <div>
                    <button type="button" className="ui-button ui-button-sm" disabled={busy === "message" || !msgFrom.trim() || !msgSubject.trim()} onClick={() => void recordMessage()}>Record test message</button>
                  </div>
                </div>
                <div className="mt-2 flex flex-col gap-2 border-t border-hairline pt-2">
                  <p className="text-[12px] leading-4 text-ink-secondary">Draft a reply — it sends only after you approve it, and only from a connected mailbox.</p>
                  <input value={draftTo} onChange={(event) => setDraftTo(event.target.value)} placeholder="To" autoComplete="off"
                    className="w-full rounded-lg border border-hairline bg-background px-2 py-1.5 text-[12px] text-ink" />
                  <input value={draftSubject} onChange={(event) => setDraftSubject(event.target.value)} placeholder="Subject" autoComplete="off"
                    className="w-full rounded-lg border border-hairline bg-background px-2 py-1.5 text-[12px] text-ink" />
                  <textarea value={draftText} onChange={(event) => setDraftText(event.target.value)} placeholder="Reply text" rows={2}
                    className="w-full rounded-lg border border-hairline bg-background px-2 py-1.5 text-[12px] text-ink" />
                  <div>
                    <button type="button" className="ui-button ui-button-sm" disabled={busy === "draft" || !draftTo.trim() || !draftText.trim()} onClick={() => void createDraft()}>Draft reply</button>
                  </div>
                  {drafts.length > 0 && (
                    <ul className="flex flex-col gap-1">
                      {drafts.map((draft) => (
                        <li key={draft.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-hairline bg-inset px-2.5 py-2 text-[12px] leading-4">
                          <span className="min-w-0 flex-1">
                            <span className="text-ink">{draft.subject}</span>
                            <span className="text-ink-secondary"> → {draft.to} · {draft.status}</span>
                            {draft.sendError && <span className="block text-danger">{draft.sendError}</span>}
                          </span>
                          {draft.status === "draft" && (
                            <button type="button" className="ui-button ui-button-sm shrink-0" disabled={busy === `approve-${draft.id}`} onClick={() => void approve(draft)}>Approve</button>
                          )}
                          {draft.status === "approved" && (
                            <button type="button" className="ui-button ui-button-sm ui-button-primary shrink-0" disabled={busy === `send-${draft.id}`} onClick={() => void send(draft)}>
                              {sendable ? `Send from ${sendable.address}` : "No mailbox to send from"}
                            </button>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            )}
          </>
        )}
      </div>

      <div className="rounded-xl border border-hairline bg-card px-3 py-2.5">
        <h4 className="text-[13px] font-medium text-ink">Chat bridges — Telegram &amp; WhatsApp</h4>
        <p className="mt-1 text-[12px] leading-4 text-ink-secondary">
          Telegram: {hub.telegram.notifierConfigured ? `desktop notices on (chat ${hub.telegram.notifierChatId})` : "desktop notices off"} · Bot API {hub.telegram.botApiEnabled ? "on" : "off"}{hub.telegram.actsAsOwner ? ", acts-as-owner on" : ""}. The bridge lives in sanremes-web; the desktop app cannot verify its Vercel variables.
        </p>
        <ul className="mt-1 flex flex-col gap-1">
          {hub.telegram.steps.map((step) => (
            <li key={step.label} className="text-[12px] leading-4 text-ink-secondary">
              {step.done ? "✓" : "○"} {step.label} — {step.detail}
            </li>
          ))}
        </ul>
        <p className="mt-2 text-[12px] leading-4 text-ink-secondary">
          WhatsApp (official Cloud API only): marketing ₹{hub.whatsapp.rates.marketingInr}/message, utility &amp; auth ₹{hub.whatsapp.rates.utilityInr}/message, first {hub.whatsapp.rates.freeServiceRepliesPerMonth} service replies/month free. Unofficial automation is never wired — it can permanently ban the number.
        </p>
        <div className="mt-2 flex gap-2">
          <select value={waKind} onChange={(event) => setWaKind(event.target.value as WhatsAppMessageKind)}
            className="rounded-lg border border-hairline bg-background px-2 py-1.5 text-[12px] text-ink">
            <option value="marketing">Marketing</option>
            <option value="utility">Utility</option>
            <option value="auth">Auth</option>
          </select>
          <input value={waCount} onChange={(event) => setWaCount(event.target.value)} inputMode="numeric" placeholder="Count" autoComplete="off"
            className="w-24 rounded-lg border border-hairline bg-background px-2 py-1.5 text-[12px] text-ink" />
          <button type="button" className="ui-button ui-button-sm shrink-0" disabled={busy === "estimate"} onClick={() => void estimate()}>Show cost</button>
        </div>
        {waEstimate && (
          <p className="mt-1 text-[12px] leading-4 text-ink-secondary">
            {waEstimate.count} {waEstimate.kind} message{waEstimate.count === 1 ? "" : "s"}: ₹{waEstimate.totalInr.toFixed(4)} ({waEstimate.note})
          </p>
        )}
        <p className="mt-1 text-[12px] leading-4 text-warning">{hub.whatsapp.blockedReason}</p>
      </div>

      <div className="rounded-xl border border-hairline bg-card px-3 py-2.5">
        <h4 className="text-[13px] font-medium text-ink">Meet / video call</h4>
        <p className="mt-1 text-[12px] leading-4 text-ink-secondary">
          Jitsi is free with no time limit and opens inside the app. Google Meet and Teams are link-out (free group calls up to 60 min); Zoom is link-out (40 min cap). This PC has no mic or camera: join muted, camera off, screen-share and text chat only.
        </p>
        <div className="mt-2 flex flex-wrap gap-2">
          <input value={meetingTitle} onChange={(event) => setMeetingTitle(event.target.value)} placeholder="Meeting title" autoComplete="off"
            className="min-w-0 flex-1 rounded-lg border border-hairline bg-background px-2 py-1.5 text-[12px] text-ink" />
          <select value={meetingPlatform} onChange={(event) => setMeetingPlatform(event.target.value as MeetingPlatform)}
            className="rounded-lg border border-hairline bg-background px-2 py-1.5 text-[12px] text-ink">
            {PLATFORMS.map((entry) => <option key={entry.id} value={entry.id}>{entry.label}</option>)}
          </select>
          {meetingPlatform !== "jitsi" && (
            <input value={meetingUrl} onChange={(event) => setMeetingUrl(event.target.value)} placeholder="Paste your Meet/Teams/Zoom link" autoComplete="off"
              className="min-w-0 flex-1 rounded-lg border border-hairline bg-background px-2 py-1.5 text-[12px] text-ink" />
          )}
          <button type="button" className="ui-button ui-button-sm shrink-0" disabled={busy === "meeting" || !meetingTitle.trim()} onClick={() => void createMeeting()}>Create meeting</button>
        </div>
        {hub.meet.meetings.length > 0 && (
          <ul className="mt-2 flex flex-col gap-2">
            {hub.meet.meetings.map((meeting) => (
              <li key={meeting.id} className="rounded-lg border border-hairline bg-inset px-2.5 py-2">
                <div className="flex flex-wrap items-center gap-2 text-[12px] leading-4">
                  <span className="min-w-0 flex-1">
                    <span className="text-ink">{meeting.title}</span>
                    <span className="text-ink-secondary"> · {meeting.platform}{meeting.departmentName ? ` · ${meeting.departmentName}` : ""}</span>
                  </span>
                  {meeting.url ? (
                    <a href={meeting.url} target="_blank" rel="noreferrer" className="shrink-0 font-mono text-accent hover:underline">Open link</a>
                  ) : (
                    <span className="shrink-0 text-ink-tertiary">No link yet</span>
                  )}
                  {meeting.platform === "jitsi" && meeting.url && (
                    <button type="button" className="shrink-0 text-accent hover:underline" onClick={() => setJoinInApp(joinInApp === meeting.id ? "" : meeting.id)}>
                      {joinInApp === meeting.id ? "Close in-app" : "Join in app"}
                    </button>
                  )}
                </div>
                {joinInApp === meeting.id && meeting.url && (
                  <iframe title={`Jitsi meeting: ${meeting.title}`} src={meeting.url} allow="camera; microphone; display-capture; fullscreen"
                    className="mt-2 h-80 w-full rounded-lg border border-hairline bg-black" />
                )}
                <div className="mt-2 flex gap-2">
                  <input value={notesDraft[meeting.id] ?? meeting.notes ?? ""} onChange={(event) => setNotesDraft((prev) => ({ ...prev, [meeting.id]: event.target.value }))}
                    placeholder="Notes from the call…" autoComplete="off"
                    className="min-w-0 flex-1 rounded-lg border border-hairline bg-background px-2 py-1.5 text-[12px] text-ink" />
                  <button type="button" className="ui-button ui-button-sm shrink-0" disabled={busy === `notes-${meeting.id}`} onClick={() => void saveNotes(meeting.id)}>Save notes</button>
                </div>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-2 text-[12px] leading-4 text-ink-tertiary">
          {hub.meet.alternatives.map((entry) => `${entry.label}: ${entry.limit}`).join(" ")}
        </p>
      </div>

      <div className="rounded-xl border border-hairline bg-card px-3 py-2.5">
        <h4 className="text-[13px] font-medium text-ink">Department chat rooms</h4>
        <div className="mt-2 flex gap-2">
          <input value={roomName} onChange={(event) => setRoomName(event.target.value)} placeholder="Room name, e.g. Support room" autoComplete="off"
            className="min-w-0 flex-1 rounded-lg border border-hairline bg-background px-2 py-1.5 text-[12px] text-ink" />
          <button type="button" className="ui-button ui-button-sm shrink-0" disabled={busy === "room" || !roomName.trim()} onClick={() => void createRoom()}>Create room</button>
        </div>
        {hub.rooms.length > 0 && (
          <ul className="mt-2 flex flex-col gap-2">
            {hub.rooms.map((room) => (
              <li key={room.id} className="rounded-lg border border-hairline bg-inset px-2.5 py-2">
                <p className="text-[13px] font-medium text-ink">{room.name}{room.departmentName ? <span className="font-normal text-ink-tertiary"> · {room.departmentName}</span> : ""}</p>
                {(roomMessages[room.id] ?? []).map((message) => (
                  <p key={message.id} className="mt-1 text-[12px] leading-4 text-ink-secondary">
                    <span className="text-ink">{message.author}:</span> {message.text}
                  </p>
                ))}
                <div className="mt-2 flex gap-2">
                  <input value={roomText[room.id] ?? ""} onChange={(event) => setRoomText((prev) => ({ ...prev, [room.id]: event.target.value }))}
                    placeholder="Message the room…" autoComplete="off"
                    className="min-w-0 flex-1 rounded-lg border border-hairline bg-background px-2 py-1.5 text-[12px] text-ink" />
                  <button type="button" className="ui-button ui-button-sm shrink-0" disabled={busy === `room-${room.id}`} onClick={() => void postMessage(room.id)}>Post</button>
                  <button type="button" className="shrink-0 text-[12px] text-accent hover:underline" onClick={() => void (async () => { const listed = await listRoomMessages(company.id, room.id); setRoomMessages((prev) => ({ ...prev, [room.id]: listed })); })()}>Refresh</button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="rounded-xl border border-hairline bg-card px-3 py-2.5">
        <h4 className="text-[13px] font-medium text-ink">Phone number — not included</h4>
        <p className="mt-1 text-[12px] leading-4 text-ink-secondary">{hub.phone.note}</p>
        <p className="mt-1 text-[12px] leading-4 text-ink-secondary">
          Paid upgrade: Plivo India number ₹{hub.phone.upgrade.plivo.numberInrPerMonth}/month + ₹{hub.phone.upgrade.plivo.callInrPerMin}/min. {hub.phone.upgrade.plivo.sms} {hub.phone.upgrade.plivo.checklist.join(" ")}
        </p>
        <p className="mt-1 text-[12px] leading-4 text-ink-secondary">
          Twilio: from ${hub.phone.upgrade.twilio.numberUsdPerMonth}/month for an international number, ${hub.phone.upgrade.twilio.callIndiaUsdPerMin}/min to Indian mobiles, ${hub.phone.upgrade.twilio.smsIndiaUsd}/SMS. {hub.phone.upgrade.twilio.note}
        </p>
        <p className="mt-1 text-[12px] leading-4 text-ink-secondary">{hub.phone.upgrade.googleVoice} {hub.phone.upgrade.textNow}</p>
        <div className="mt-2 flex flex-col gap-2 border-t border-hairline pt-2">
          <p className="text-[12px] leading-4 text-ink-secondary">Instead: draft the SMS or call script here, then send it from your own phone.</p>
          <div className="flex gap-2">
            <select value={phoneKind} onChange={(event) => setPhoneKind(event.target.value as "sms" | "call-script")}
              className="rounded-lg border border-hairline bg-background px-2 py-1.5 text-[12px] text-ink">
              <option value="sms">SMS draft</option>
              <option value="call-script">Call script</option>
            </select>
            <input value={phoneTo} onChange={(event) => setPhoneTo(event.target.value)} placeholder="To (name)" autoComplete="off"
              className="min-w-0 flex-1 rounded-lg border border-hairline bg-background px-2 py-1.5 text-[12px] text-ink" />
          </div>
          <textarea value={phoneText} onChange={(event) => setPhoneText(event.target.value)} placeholder="What should it say?" rows={2}
            className="w-full rounded-lg border border-hairline bg-background px-2 py-1.5 text-[12px] text-ink" />
          <div>
            <button type="button" className="ui-button ui-button-sm" disabled={busy === "phone" || !phoneTo.trim() || !phoneText.trim()} onClick={() => void createPhone()}>Save draft</button>
          </div>
          {hub.phone.drafts.length > 0 && (
            <ul className="flex flex-col gap-1">
              {hub.phone.drafts.map((draft) => (
                <li key={draft.id} className="rounded-lg border border-hairline bg-inset px-2.5 py-2 text-[12px] leading-4">
                  <span className="text-ink">{draft.kind === "sms" ? "SMS" : "Call script"} → {draft.toName}</span>
                  <span className="block text-ink-secondary">{draft.text}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
