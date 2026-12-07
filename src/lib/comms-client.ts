import { api } from "@/state/store";
import type {
  ChatRoom,
  ChatRoomMessage,
  CompanyMeeting,
  CommsHubState,
  InboxDraft,
  InboxMessage,
  InboxRule,
  PhoneDraft,
  PhonePanel,
  SharedInbox,
  WhatsAppEstimate,
} from "../../shared/comms.ts";

export async function getCommsHub(companyId: string): Promise<CommsHubState> {
  return api<CommsHubState>(`/api/companies/${encodeURIComponent(companyId)}/comms`, { background: true });
}

export async function createSharedInbox(companyId: string, input: { name: string; addresses: string[] }): Promise<SharedInbox> {
  const body = await api<{ inbox: SharedInbox }>(`/api/companies/${encodeURIComponent(companyId)}/comms/inboxes`, { method: "POST", body: JSON.stringify(input) });
  return body.inbox;
}

export async function addInboxRule(companyId: string, inboxId: string, input: { address?: string; keyword?: string; departmentId: string }): Promise<InboxRule> {
  const body = await api<{ rule: InboxRule }>(`/api/companies/${encodeURIComponent(companyId)}/comms/inboxes/${encodeURIComponent(inboxId)}/rules`, { method: "POST", body: JSON.stringify(input) });
  return body.rule;
}

export async function recordInboxMessage(companyId: string, inboxId: string, input: { from: string; to: string; subject: string; text: string }): Promise<InboxMessage> {
  const body = await api<{ message: InboxMessage }>(`/api/companies/${encodeURIComponent(companyId)}/comms/inboxes/${encodeURIComponent(inboxId)}/messages`, { method: "POST", body: JSON.stringify(input) });
  return body.message;
}

export async function listInboxMessages(companyId: string, inboxId: string): Promise<InboxMessage[]> {
  const body = await api<{ messages?: InboxMessage[] }>(`/api/companies/${encodeURIComponent(companyId)}/comms/inboxes/${encodeURIComponent(inboxId)}/messages`, { background: true });
  return body.messages ?? [];
}

export async function createInboxDraft(companyId: string, inboxId: string, input: { messageId?: string; to: string; subject: string; text: string; departmentId?: string; authorRole?: string }): Promise<InboxDraft> {
  const body = await api<{ draft: InboxDraft }>(`/api/companies/${encodeURIComponent(companyId)}/comms/inboxes/${encodeURIComponent(inboxId)}/drafts`, { method: "POST", body: JSON.stringify(input) });
  return body.draft;
}

export async function listInboxDrafts(companyId: string, inboxId: string): Promise<InboxDraft[]> {
  const body = await api<{ drafts?: InboxDraft[] }>(`/api/companies/${encodeURIComponent(companyId)}/comms/inboxes/${encodeURIComponent(inboxId)}/drafts`, { background: true });
  return body.drafts ?? [];
}

export async function approveInboxDraft(companyId: string, inboxId: string, draftId: string): Promise<InboxDraft> {
  const body = await api<{ draft: InboxDraft }>(`/api/companies/${encodeURIComponent(companyId)}/comms/inboxes/${encodeURIComponent(inboxId)}/drafts/${encodeURIComponent(draftId)}/approve`, { method: "POST", body: JSON.stringify({}) });
  return body.draft;
}

export async function sendInboxDraft(companyId: string, inboxId: string, draftId: string, fromAddress: string): Promise<InboxDraft> {
  const body = await api<{ draft: InboxDraft }>(`/api/companies/${encodeURIComponent(companyId)}/comms/inboxes/${encodeURIComponent(inboxId)}/drafts/${encodeURIComponent(draftId)}/send`, { method: "POST", body: JSON.stringify({ fromAddress }) });
  return body.draft;
}

export async function createChatRoom(companyId: string, input: { name: string; departmentId?: string }): Promise<ChatRoom> {
  const body = await api<{ room: ChatRoom }>(`/api/companies/${encodeURIComponent(companyId)}/comms/rooms`, { method: "POST", body: JSON.stringify(input) });
  return body.room;
}

export async function postRoomMessage(companyId: string, roomId: string, input: { author: string; text: string }): Promise<ChatRoomMessage> {
  const body = await api<{ message: ChatRoomMessage }>(`/api/companies/${encodeURIComponent(companyId)}/comms/rooms/${encodeURIComponent(roomId)}/messages`, { method: "POST", body: JSON.stringify(input) });
  return body.message;
}

export async function listRoomMessages(companyId: string, roomId: string): Promise<ChatRoomMessage[]> {
  const body = await api<{ messages?: ChatRoomMessage[] }>(`/api/companies/${encodeURIComponent(companyId)}/comms/rooms/${encodeURIComponent(roomId)}/messages`, { background: true });
  return body.messages ?? [];
}

export async function createCompanyMeeting(companyId: string, input: { title: string; platform?: string; departmentId?: string; url?: string }): Promise<CompanyMeeting> {
  const body = await api<{ meeting: CompanyMeeting }>(`/api/companies/${encodeURIComponent(companyId)}/comms/meetings`, { method: "POST", body: JSON.stringify(input) });
  return body.meeting;
}

export async function setMeetingNotes(companyId: string, meetingId: string, notes: string): Promise<CompanyMeeting> {
  const body = await api<{ meeting: CompanyMeeting }>(`/api/companies/${encodeURIComponent(companyId)}/comms/meetings/${encodeURIComponent(meetingId)}`, { method: "PATCH", body: JSON.stringify({ notes }) });
  return body.meeting;
}

export async function whatsappEstimate(companyId: string, input: { kind: string; count: number }): Promise<WhatsAppEstimate> {
  const body = await api<{ estimate: WhatsAppEstimate }>(`/api/companies/${encodeURIComponent(companyId)}/comms/whatsapp/estimate`, { method: "POST", body: JSON.stringify(input) });
  return body.estimate;
}

export async function getPhonePanel(companyId: string): Promise<PhonePanel> {
  const body = await api<{ phone: PhonePanel }>(`/api/companies/${encodeURIComponent(companyId)}/comms/phone`, { background: true });
  return body.phone;
}

export async function createPhoneDraft(companyId: string, input: { kind: "sms" | "call-script"; toName: string; text: string; purpose?: string }): Promise<PhoneDraft> {
  const body = await api<{ draft: PhoneDraft }>(`/api/companies/${encodeURIComponent(companyId)}/comms/phone/drafts`, { method: "POST", body: JSON.stringify(input) });
  return body.draft;
}
