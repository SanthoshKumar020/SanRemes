// Wire types for the company Comms Hub: a shared inbox per company, chat
// bridges, meet/call, and the honest phone-number alternative. Prices are
// the list figures from research_notes/personal-comms-20261207 (checked
// 7 Dec 2026, before GST, and they change without notice); the UI shows
// them as list prices, never as a quote.

/** WhatsApp Cloud API, India, per delivered message (Meta rate card). */
export const WHATSAPP_MARKETING_INR = 0.8631;
export const WHATSAPP_UTILITY_INR = 0.115;
export const WHATSAPP_AUTH_INR = 0.115;
/** Service replies free per number per month (from 1 Oct 2026). */
export const WHATSAPP_FREE_SERVICE_REPLIES_PER_MONTH = 1000;

export type WhatsAppMessageKind = "marketing" | "utility" | "auth";

/** Plivo India number, the cheapest real path to a callable Indian number. */
export const PLIVO_NUMBER_INR_PER_MONTH = 200;
export const PLIVO_CALL_INR_PER_MIN = 0.38;
/** Twilio lists no Indian number; these are its international-number figures. */
export const TWILIO_NUMBER_USD_PER_MONTH = 1.15;
export const TWILIO_CALL_INDIA_USD_PER_MIN = 0.0496;
export const TWILIO_SMS_INDIA_USD = 0.0832;

export const GMAIL_SEND_CAP_PER_DAY = 500;
export const OUTLOOK_SEND_CAP_PER_DAY = 300;

export const JITSI_BASE_URL = "https://meet.jit.si";
export const TELEGRAM_BRIDGE_WEBHOOK_URL = "https://sanremes-web.vercel.app/api/telegram/webhook";
export const WHATSAPP_BRIDGE_WEBHOOK_URL = "https://sanremes-web.vercel.app/api/whatsapp/webhook";

/** Zoho Mail Forever Free: the only verified ₹0 custom-domain mailbox,
 * and it is webmail-only — no IMAP, so SanRemes cannot read it natively. */
export const ZOHO_FREE = {
  priceInr: 0,
  domains: 1,
  users: 5,
  storageGbPerUser: 5,
  imap: false,
  note: "Webmail + Zoho mobile app only. No IMAP/POP, so SanRemes links out to Zoho webmail instead of reading it in-app.",
} as const;

export const WORKSPACE_BASE_INR_PER_USER_MONTH = 99;
export const M365_BASIC_INR_PER_USER_MONTH = 170;

export interface CommsMailboxView {
  address: string;
  canSend: boolean;
  sendingProblem?: string;
}

export interface CommsBridgeStep {
  label: string;
  detail: string;
  done: boolean;
  /** False when the desktop app cannot verify the step itself. */
  verifiable: boolean;
}

export interface TelegramBridgeStatus {
  /** The desktop notifier (SANREMES_TELEGRAM_CHAT_ID) is set. */
  notifierConfigured: boolean;
  notifierChatId: string | null;
  /** The Bot API is on for the company's main bot (bot-api.json). */
  botApiEnabled: boolean;
  actsAsOwner: boolean;
  webhookUrl: string;
  steps: CommsBridgeStep[];
}

export interface WhatsAppStatus {
  /** False until the Meta + Vercel setup is done and recorded; the desktop
   * app cannot verify Meta's side, so nothing here claims it is. */
  configured: boolean;
  rates: { marketingInr: number; utilityInr: number; authInr: number; freeServiceRepliesPerMonth: number };
  webhookUrl: string;
  setupSteps: CommsBridgeStep[];
  blockedReason: string;
}

export interface MeetAlternative {
  id: "jitsi" | "meet" | "teams" | "zoom";
  label: string;
  limit: string;
  embeddable: boolean;
}

export interface PhonePanel {
  /** The company owns no phone number: this is always null. */
  number: null;
  note: string;
  upgrade: {
    plivo: { numberInrPerMonth: number; callInrPerMin: number; sms: string; checklist: string[] };
    twilio: { numberUsdPerMonth: number; callIndiaUsdPerMin: number; smsIndiaUsd: number; note: string };
    googleVoice: string;
    textNow: string;
  };
  drafts: PhoneDraft[];
}

export interface CommsHubState {
  companyId: string;
  email: {
    mailboxes: CommsMailboxView[];
    gmailSendCapPerDay: number;
    outlookSendCapPerDay: number;
    zohoFree: typeof ZOHO_FREE;
    workspaceBaseInrPerUserMonth: number;
    m365BasicInrPerUserMonth: number;
    inboxes: SharedInbox[];
  };
  telegram: TelegramBridgeStatus;
  whatsapp: WhatsAppStatus;
  meet: { alternatives: MeetAlternative[]; meetings: CompanyMeeting[] };
  phone: PhonePanel;
  rooms: ChatRoom[];
}

export interface SharedInbox {
  id: string;
  companyId: string;
  name: string;
  addresses: string[];
  createdAt: number;
  updatedAt: number;
}

export interface InboxRule {
  id: string;
  inboxId: string;
  address?: string;
  keyword?: string;
  departmentId: string;
  departmentName: string;
}

export interface InboxMessage {
  id: string;
  inboxId: string;
  from: string;
  to: string;
  subject: string;
  text: string;
  at: number;
  /** "manual-test" is a record typed in by the founder, not real mail. */
  source: "manual-test" | "mailbox";
  departmentId?: string;
  departmentName?: string;
  routed: boolean;
}

export type InboxDraftStatus = "draft" | "approved" | "sent" | "blocked";

export interface InboxDraft {
  id: string;
  inboxId: string;
  messageId?: string;
  to: string;
  subject: string;
  text: string;
  departmentId?: string;
  departmentName?: string;
  authorRole?: string;
  status: InboxDraftStatus;
  createdAt: number;
  updatedAt: number;
  sentAt?: number;
  sentMessageId?: string;
  sendError?: string;
}

export interface ChatRoom {
  id: string;
  companyId: string;
  name: string;
  departmentId?: string;
  departmentName?: string;
  createdAt: number;
}

export interface ChatRoomMessage {
  id: string;
  roomId: string;
  author: string;
  text: string;
  at: number;
}

export type MeetingPlatform = "jitsi" | "meet" | "teams" | "zoom";

export interface CompanyMeeting {
  id: string;
  companyId: string;
  title: string;
  platform: MeetingPlatform;
  /** The room link. Empty for a link-out platform until the founder pastes one. */
  url: string;
  roomName?: string;
  departmentId?: string;
  departmentName?: string;
  notes?: string;
  createdAt: number;
  updatedAt: number;
}

export interface PhoneDraft {
  id: string;
  companyId: string;
  kind: "sms" | "call-script";
  toName: string;
  text: string;
  purpose?: string;
  createdAt: number;
}

export interface WhatsAppEstimate {
  kind: WhatsAppMessageKind;
  count: number;
  freeUsed: number;
  billable: number;
  rateInr: number;
  totalInr: number;
  note: string;
}

export interface SharedInboxBody {
  name: string;
  addresses: string[];
}

export interface InboxRuleBody {
  address?: string;
  keyword?: string;
  departmentId: string;
}

export interface InboxMessageBody {
  from: string;
  to: string;
  subject: string;
  text: string;
  source?: "manual-test" | "mailbox";
}

export interface InboxDraftBody {
  messageId?: string;
  to: string;
  subject: string;
  text: string;
  departmentId?: string;
  authorRole?: string;
}

export interface ChatRoomBody {
  name: string;
  departmentId?: string;
}

export interface ChatRoomMessageBody {
  author: string;
  text: string;
}

export interface CompanyMeetingBody {
  title: string;
  platform?: MeetingPlatform;
  departmentId?: string;
  /** The founder's own link, for Meet / Teams / Zoom. */
  url?: string;
}

export interface PhoneDraftBody {
  kind: "sms" | "call-script";
  toName: string;
  text: string;
  purpose?: string;
}
