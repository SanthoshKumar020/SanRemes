// Company comms live in one JSON file next to companies.json
// (`comms.json`): shared inboxes with routing rules, the messages routed
// into them, drafts with their approval state, department chat rooms, Jitsi
// meetings with notes, and phone drafts. No phone number is ever stored:
// the company owns none.
import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type {
  ChatRoom,
  ChatRoomMessage,
  CompanyMeeting,
  InboxDraft,
  InboxMessage,
  InboxRule,
  MeetingPlatform,
  PhoneDraft,
  SharedInbox,
} from "../shared/comms.ts";
import { writeFileAtomic } from "./atomic.ts";

const FILE = "comms.json";
const ID = /^[A-Za-z0-9_-]{1,128}$/;
const ADDRESS = /^[^\s@<>()",;:]{1,200}@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/iu;
const PLATFORMS: readonly MeetingPlatform[] = ["jitsi", "meet", "teams", "zoom"];
const DRAFT_STATUSES: readonly InboxDraft["status"][] = ["draft", "approved", "sent", "blocked"];

export interface CommsStoreDeps {
  dataDir: string;
  now?: () => number;
}

interface StoredFile {
  inboxes: SharedInbox[];
  rules: InboxRule[];
  messages: InboxMessage[];
  drafts: InboxDraft[];
  rooms: ChatRoom[];
  roomMessages: ChatRoomMessage[];
  meetings: CompanyMeeting[];
  phoneDrafts: PhoneDraft[];
}

const emptyFile = (): StoredFile => ({
  inboxes: [],
  rules: [],
  messages: [],
  drafts: [],
  rooms: [],
  roomMessages: [],
  meetings: [],
  phoneDrafts: [],
});

const isRecord = (value: unknown, fields: readonly string[]): value is Record<string, unknown> => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const record = value as Partial<Record<string, unknown>>;
  return fields.every((field) => typeof record[field] === "string");
};

const isFile = (value: unknown): value is StoredFile => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const file = value as Partial<StoredFile>;
  return Array.isArray(file.inboxes) && file.inboxes.every((entry) => isRecord(entry, ["id", "companyId", "name"]))
    && Array.isArray(file.rules) && file.rules.every((entry) => isRecord(entry, ["id", "inboxId", "departmentId", "departmentName"]))
    && Array.isArray(file.messages) && file.messages.every((entry) => isRecord(entry, ["id", "inboxId", "from", "to", "subject", "text"]))
    && Array.isArray(file.drafts) && file.drafts.every((entry) => isRecord(entry, ["id", "inboxId", "to", "subject", "text"]))
    && Array.isArray(file.rooms) && file.rooms.every((entry) => isRecord(entry, ["id", "companyId", "name"]))
    && Array.isArray(file.roomMessages) && file.roomMessages.every((entry) => isRecord(entry, ["id", "roomId", "author", "text"]))
    && Array.isArray(file.meetings) && file.meetings.every((entry) => isRecord(entry, ["id", "companyId", "title", "platform", "url"]))
    && Array.isArray(file.phoneDrafts) && file.phoneDrafts.every((entry) => isRecord(entry, ["id", "companyId", "kind", "toName", "text"]));
};

export class CommsStore {
  private readonly dir: string;
  private readonly now: () => number;
  private cache: StoredFile | null = null;

  constructor(deps: CommsStoreDeps) {
    this.dir = deps.dataDir;
    this.now = deps.now ?? Date.now;
  }

  private path(): string {
    return join(this.dir, FILE);
  }

  private read(): StoredFile {
    if (this.cache) return this.cache;
    let parsed: unknown = null;
    try {
      parsed = JSON.parse(readFileSync(this.path(), "utf8")) as unknown;
    } catch {
      parsed = null;
    }
    const file = isFile(parsed) ? parsed : emptyFile();
    this.cache = file;
    return file;
  }

  private write(file: StoredFile): void {
    mkdirSync(this.dir, { recursive: true });
    writeFileAtomic(this.path(), `${JSON.stringify(file, null, 2)}\n`);
    this.cache = file;
  }

  createInbox(companyId: string, body: { name: string; addresses: string[] }): SharedInbox | { error: string } {
    const name = body.name.trim();
    if (!name) return { error: "name must be a non-empty string" };
    if (name.length > 100) return { error: "name must be at most 100 characters" };
    const addresses = [...new Set(body.addresses.map((entry) => entry.trim().toLowerCase()))].filter(Boolean);
    if (!addresses.length) return { error: "addresses must name at least one address" };
    if (addresses.length > 10) return { error: "an inbox holds at most 10 addresses" };
    if (!addresses.every((entry) => ADDRESS.test(entry))) return { error: "addresses must be email addresses like support@example.com" };
    const at = this.now();
    const inbox: SharedInbox = { id: randomUUID(), companyId, name, addresses, createdAt: at, updatedAt: at };
    const file = this.read();
    file.inboxes.push(inbox);
    this.write(file);
    return structuredClone(inbox);
  }

  listInboxes(companyId: string): SharedInbox[] {
    return this.read().inboxes.filter((entry) => entry.companyId === companyId).map((entry) => structuredClone(entry));
  }

  getInbox(companyId: string, inboxId: string): SharedInbox | null {
    if (!ID.test(inboxId)) return null;
    const found = this.read().inboxes.find((entry) => entry.companyId === companyId && entry.id === inboxId);
    return found ? structuredClone(found) : null;
  }

  addRule(inboxId: string, body: { address?: string; keyword?: string; departmentId: string; departmentName: string }): InboxRule | { error: string } {
    const address = typeof body.address === "string" ? body.address.trim().toLowerCase() : "";
    const keyword = typeof body.keyword === "string" ? body.keyword.trim() : "";
    if (!address && !keyword) return { error: "a rule needs an address or a keyword" };
    if (address && !ADDRESS.test(address)) return { error: "address must be an email address" };
    if (keyword && keyword.length > 100) return { error: "keyword must be at most 100 characters" };
    const rule: InboxRule = {
      id: randomUUID(),
      inboxId,
      ...(address ? { address } : {}),
      ...(keyword ? { keyword } : {}),
      departmentId: body.departmentId,
      departmentName: body.departmentName,
    };
    const file = this.read();
    file.rules.push(rule);
    this.write(file);
    return structuredClone(rule);
  }

  listRules(inboxId: string): InboxRule[] {
    return this.read().rules.filter((entry) => entry.inboxId === inboxId).map((entry) => structuredClone(entry));
  }

  recordMessage(
    inboxId: string,
    body: { from: string; to: string; subject: string; text: string; source: "manual-test" | "mailbox" },
    routed: { departmentId: string; departmentName: string } | null,
  ): InboxMessage | { error: string } {
    const from = body.from.trim();
    const to = body.to.trim();
    if (!from || !to) return { error: "from and to must be non-empty strings" };
    if (from.length > 320 || to.length > 320) return { error: "from and to must be at most 320 characters" };
    if (body.subject.length > 500) return { error: "subject must be at most 500 characters" };
    if (body.text.length > 200_000) return { error: "text must be at most 200,000 characters" };
    const message: InboxMessage = {
      id: randomUUID(),
      inboxId,
      from,
      to,
      subject: body.subject,
      text: body.text,
      at: this.now(),
      source: body.source,
      ...(routed ? { departmentId: routed.departmentId, departmentName: routed.departmentName } : {}),
      routed: routed !== null,
    };
    const file = this.read();
    file.messages.push(message);
    this.write(file);
    return structuredClone(message);
  }

  listMessages(inboxId: string): InboxMessage[] {
    return this.read().messages.filter((entry) => entry.inboxId === inboxId).map((entry) => structuredClone(entry));
  }

  getMessage(inboxId: string, messageId: string): InboxMessage | null {
    if (!ID.test(messageId)) return null;
    const found = this.read().messages.find((entry) => entry.inboxId === inboxId && entry.id === messageId);
    return found ? structuredClone(found) : null;
  }

  createDraft(
    inboxId: string,
    body: { messageId?: string; to: string; subject: string; text: string; departmentId?: string; departmentName?: string; authorRole?: string },
  ): InboxDraft | { error: string } {
    const to = body.to.trim();
    if (!ADDRESS.test(to)) return { error: "to must be an email address" };
    if (body.subject.length > 500) return { error: "subject must be at most 500 characters" };
    const text = body.text.trim();
    if (!text) return { error: "text must be a non-empty string" };
    if (text.length > 200_000) return { error: "text must be at most 200,000 characters" };
    const at = this.now();
    const draft: InboxDraft = {
      id: randomUUID(),
      inboxId,
      ...(body.messageId ? { messageId: body.messageId } : {}),
      to,
      subject: body.subject,
      text,
      ...(body.departmentId ? { departmentId: body.departmentId } : {}),
      ...(body.departmentName ? { departmentName: body.departmentName } : {}),
      ...(body.authorRole ? { authorRole: body.authorRole } : {}),
      status: "draft",
      createdAt: at,
      updatedAt: at,
    };
    const file = this.read();
    file.drafts.push(draft);
    this.write(file);
    return structuredClone(draft);
  }

  listDrafts(inboxId: string): InboxDraft[] {
    return this.read().drafts.filter((entry) => entry.inboxId === inboxId).map((entry) => structuredClone(entry));
  }

  getDraft(inboxId: string, draftId: string): InboxDraft | null {
    if (!ID.test(draftId)) return null;
    const found = this.read().drafts.find((entry) => entry.inboxId === inboxId && entry.id === draftId);
    return found ? structuredClone(found) : null;
  }

  setDraftStatus(
    inboxId: string,
    draftId: string,
    status: InboxDraft["status"],
    extra: { sentMessageId?: string; sendError?: string } = {},
  ): InboxDraft | { error: string } {
    if (!DRAFT_STATUSES.includes(status)) return { error: "status must be draft, approved, sent or blocked" };
    const file = this.read();
    const draft = file.drafts.find((entry) => entry.inboxId === inboxId && entry.id === draftId);
    if (!draft) return { error: "no such draft" };
    if (draft.status === "sent") return { error: "a sent draft cannot change" };
    draft.status = status;
    draft.updatedAt = this.now();
    if (status === "sent") draft.sentAt = this.now();
    if (extra.sentMessageId) draft.sentMessageId = extra.sentMessageId;
    if (extra.sendError) draft.sendError = extra.sendError;
    else delete draft.sendError;
    this.write(file);
    return structuredClone(draft);
  }

  createRoom(companyId: string, body: { name: string; departmentId?: string; departmentName?: string }): ChatRoom | { error: string } {
    const name = body.name.trim();
    if (!name) return { error: "name must be a non-empty string" };
    if (name.length > 100) return { error: "name must be at most 100 characters" };
    const room: ChatRoom = {
      id: randomUUID(),
      companyId,
      name,
      ...(body.departmentId ? { departmentId: body.departmentId } : {}),
      ...(body.departmentName ? { departmentName: body.departmentName } : {}),
      createdAt: this.now(),
    };
    const file = this.read();
    file.rooms.push(room);
    this.write(file);
    return structuredClone(room);
  }

  listRooms(companyId: string): ChatRoom[] {
    return this.read().rooms.filter((entry) => entry.companyId === companyId).map((entry) => structuredClone(entry));
  }

  getRoom(companyId: string, roomId: string): ChatRoom | null {
    if (!ID.test(roomId)) return null;
    const found = this.read().rooms.find((entry) => entry.companyId === companyId && entry.id === roomId);
    return found ? structuredClone(found) : null;
  }

  postRoomMessage(roomId: string, body: { author: string; text: string }): ChatRoomMessage | { error: string } {
    const author = body.author.trim();
    if (!author) return { error: "author must be a non-empty string" };
    const text = body.text.trim();
    if (!text) return { error: "text must be a non-empty string" };
    if (text.length > 10_000) return { error: "text must be at most 10,000 characters" };
    const message: ChatRoomMessage = { id: randomUUID(), roomId, author, text, at: this.now() };
    const file = this.read();
    file.roomMessages.push(message);
    this.write(file);
    return structuredClone(message);
  }

  listRoomMessages(roomId: string): ChatRoomMessage[] {
    return this.read().roomMessages.filter((entry) => entry.roomId === roomId).map((entry) => structuredClone(entry));
  }

  createMeeting(
    companyId: string,
    body: { title: string; platform: MeetingPlatform; url: string; roomName?: string; departmentId?: string; departmentName?: string },
  ): CompanyMeeting | { error: string } {
    const title = body.title.trim();
    if (!title) return { error: "title must be a non-empty string" };
    if (title.length > 120) return { error: "title must be at most 120 characters" };
    if (!PLATFORMS.includes(body.platform)) return { error: "platform must be jitsi, meet, teams or zoom" };
    if (!body.url) return { error: "a meeting needs its link" };
    const at = this.now();
    const meeting: CompanyMeeting = {
      id: randomUUID(),
      companyId,
      title,
      platform: body.platform,
      url: body.url,
      ...(body.roomName ? { roomName: body.roomName } : {}),
      ...(body.departmentId ? { departmentId: body.departmentId } : {}),
      ...(body.departmentName ? { departmentName: body.departmentName } : {}),
      createdAt: at,
      updatedAt: at,
    };
    const file = this.read();
    file.meetings.push(meeting);
    this.write(file);
    return structuredClone(meeting);
  }

  listMeetings(companyId: string): CompanyMeeting[] {
    return this.read().meetings.filter((entry) => entry.companyId === companyId).map((entry) => structuredClone(entry));
  }

  getMeeting(companyId: string, meetingId: string): CompanyMeeting | null {
    if (!ID.test(meetingId)) return null;
    const found = this.read().meetings.find((entry) => entry.companyId === companyId && entry.id === meetingId);
    return found ? structuredClone(found) : null;
  }

  setMeetingNotes(companyId: string, meetingId: string, notes: string): CompanyMeeting | { error: string } {
    const file = this.read();
    const meeting = file.meetings.find((entry) => entry.companyId === companyId && entry.id === meetingId);
    if (!meeting) return { error: "no such meeting" };
    const text = notes.trim();
    if (!text) return { error: "notes must be a non-empty string" };
    if (text.length > 4_000) return { error: "notes must be at most 4,000 characters" };
    meeting.notes = text;
    meeting.updatedAt = this.now();
    this.write(file);
    return structuredClone(meeting);
  }

  createPhoneDraft(
    companyId: string,
    body: { kind: "sms" | "call-script"; toName: string; text: string; purpose?: string },
  ): PhoneDraft | { error: string } {
    if (body.kind !== "sms" && body.kind !== "call-script") return { error: "kind must be sms or call-script" };
    const toName = body.toName.trim();
    if (!toName) return { error: "toName must be a non-empty string" };
    const text = body.text.trim();
    if (!text) return { error: "text must be a non-empty string" };
    if (text.length > 2_000) return { error: "text must be at most 2,000 characters" };
    const draft: PhoneDraft = {
      id: randomUUID(),
      companyId,
      kind: body.kind,
      toName,
      text,
      ...(typeof body.purpose === "string" && body.purpose.trim() ? { purpose: body.purpose.trim().slice(0, 200) } : {}),
      createdAt: this.now(),
    };
    const file = this.read();
    file.phoneDrafts.push(draft);
    this.write(file);
    return structuredClone(draft);
  }

  listPhoneDrafts(companyId: string): PhoneDraft[] {
    return this.read().phoneDrafts.filter((entry) => entry.companyId === companyId).map((entry) => structuredClone(entry));
  }
}
