// Company comms, pure half: Jitsi room URLs, the WhatsApp pre-send cost,
// inbox routing, and the bridge setup steps the desktop app can and cannot
// verify. Nothing here touches the network or a secret.
import {
  JITSI_BASE_URL,
  TELEGRAM_BRIDGE_WEBHOOK_URL,
  WHATSAPP_AUTH_INR,
  WHATSAPP_BRIDGE_WEBHOOK_URL,
  WHATSAPP_FREE_SERVICE_REPLIES_PER_MONTH,
  WHATSAPP_MARKETING_INR,
  WHATSAPP_UTILITY_INR,
  type CommsBridgeStep,
  type InboxMessage,
  type InboxRule,
  type MeetAlternative,
  type WhatsAppEstimate,
  type WhatsAppMessageKind,
} from "../shared/comms.ts";

const ROOM_NAME = /^[a-z0-9][a-z0-9-]{0,63}$/;

export const MEET_ALTERNATIVES: MeetAlternative[] = [
  { id: "jitsi", label: "Jitsi (meet.jit.si)", limit: "Free, no time limit. The host needs a Jitsi account to create a room.", embeddable: true },
  { id: "meet", label: "Google Meet", limit: "Free: 1:1 up to 24 h, groups of 3+ up to 60 min, 100 people. Link-out only.", embeddable: false },
  { id: "teams", label: "Microsoft Teams", limit: "Free: 1:1 up to 30 h, groups up to 60 min, 100 people. Link-out only.", embeddable: false },
  { id: "zoom", label: "Zoom", limit: "Free: 40 min per meeting including 1:1, 100 people. Link-out only.", embeddable: false },
];

export const MEET_LINK_HOSTS: Record<Exclude<MeetAlternative["id"], "jitsi">, string[]> = {
  meet: ["meet.google.com"],
  teams: ["teams.microsoft.com", "teams.live.com"],
  zoom: ["zoom.us", "us02web.zoom.us", "us05web.zoom.us", "us06web.zoom.us"],
};

/** A Jitsi room name from a meeting title: lowercase, dashes, no spaces. */
export function jitsiRoomName(title: string, suffix: string): string {
  const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "meeting";
  const clean = suffix.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 8) || "room";
  return `${slug}-${clean}`.slice(0, 64);
}

/** The room URL for a Jitsi room name, or null when the name is not one. */
export function jitsiRoomUrl(roomName: string): string | null {
  return ROOM_NAME.test(roomName) ? `${JITSI_BASE_URL}/${roomName}` : null;
}

/** A pasted link-out URL belongs to the platform named, by host. */
export function meetLinkMatches(platform: Exclude<MeetAlternative["id"], "jitsi">, url: string): boolean {
  let host = "";
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return false;
  }
  return MEET_LINK_HOSTS[platform].some((allowed) => host === allowed || host.endsWith(`.${allowed}`));
}

const WHATSAPP_RATES: Record<WhatsAppMessageKind, number> = {
  marketing: WHATSAPP_MARKETING_INR,
  utility: WHATSAPP_UTILITY_INR,
  auth: WHATSAPP_AUTH_INR,
};

/** What a batch of WhatsApp messages costs before anything is sent.
 * Marketing has no free tier; utility and auth replies draw on the first
 * 1,000 free service replies a month. Rounded to 4 decimals: ₹0.8631 for
 * one marketing message, not ₹0.86. */
export function whatsappEstimate(
  kind: WhatsAppMessageKind,
  count: number,
  freeRemaining: number = WHATSAPP_FREE_SERVICE_REPLIES_PER_MONTH,
): WhatsAppEstimate {
  const rate = WHATSAPP_RATES[kind];
  const freeUsed = kind === "marketing" ? 0 : Math.max(0, Math.min(count, freeRemaining));
  const billable = count - freeUsed;
  const total = Math.round(billable * rate * 10_000) / 10_000;
  return {
    kind,
    count,
    freeUsed,
    billable,
    rateInr: rate,
    totalInr: total,
    note: kind === "marketing"
      ? `${count} marketing message${count === 1 ? "" : "s"} at ₹${rate} each. Marketing has no free tier.`
      : `${freeUsed} of ${count} covered by the 1,000 free service replies a month; ${billable} billable at ₹${rate} each.`,
  };
}

/** The department an incoming message belongs to: an address rule first
 * (the address it was sent to), then a keyword rule (subject or body).
 * Rules are tried in the order they were added; no match means unrouted. */
export function routeInboxMessage(
  message: Pick<InboxMessage, "to" | "subject" | "text">,
  rules: readonly InboxRule[],
): { departmentId: string; departmentName: string } | null {
  const to = message.to.toLowerCase();
  for (const rule of rules) {
    if (rule.address && to.includes(rule.address.toLowerCase())) {
      return { departmentId: rule.departmentId, departmentName: rule.departmentName };
    }
  }
  const haystack = `${message.subject}\n${message.text}`.toLowerCase();
  for (const rule of rules) {
    if (rule.keyword && haystack.includes(rule.keyword.toLowerCase())) {
      return { departmentId: rule.departmentId, departmentName: rule.departmentName };
    }
  }
  return null;
}

/** The Telegram bridge setup steps, with the ones the desktop app can
 * verify marked done. The BotFather token, the tunnel, the Vercel variables
 * and the webhook registration live outside this app and stay owed here. */
export function telegramSetupSteps(options: {
  notifierConfigured: boolean;
  botApiEnabled: boolean;
  actsAsOwner: boolean;
}): CommsBridgeStep[] {
  return [
    {
      label: "Create the bot with @BotFather",
      detail: "On your phone: send /newbot, copy the token (shown once). Send it via the secure card, never in chat.",
      done: false,
      verifiable: false,
    },
    {
      label: "Turn on the Bot API in the desktop app",
      detail: "Main bot settings → Bot API → on, mint a new key (shown once), turn acts-as-owner on.",
      done: options.botApiEnabled && options.actsAsOwner,
      verifiable: true,
    },
    {
      label: "Expose the app with a Cloudflare tunnel",
      detail: "Install cloudflared, run: cloudflared tunnel --url http://127.0.0.1:8800 — keep it running. The quick-tunnel URL changes on every restart.",
      done: false,
      verifiable: false,
    },
    {
      label: "Set the Vercel variables and redeploy sanremes-web",
      detail: "TELEGRAM_BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET, TELEGRAM_ALLOWED_CHAT_IDS, SANREMES_BOT_API_URL, SANREMES_BOT_API_KEY.",
      done: false,
      verifiable: false,
    },
    {
      label: "Register the webhook with Telegram",
      detail: `Open https://api.telegram.org/bot<token>/setWebhook?url=${TELEGRAM_BRIDGE_WEBHOOK_URL}&secret_token=<secret> — {"ok":true} means it is live.`,
      done: false,
      verifiable: false,
    },
    {
      label: "Desktop Telegram notifications",
      detail: options.notifierConfigured
        ? "SANREMES_TELEGRAM_CHAT_ID is set: turn start/done/failed notices go to Telegram."
        : "Not set: set SANREMES_TELEGRAM_CHAT_ID for turn notices (separate from the chat bridge).",
      done: options.notifierConfigured,
      verifiable: true,
    },
  ];
}

/** The WhatsApp bridge setup steps. Every step lives in Meta or Vercel, so
 * none is verifiable from the desktop app; the list is the checklist. */
export function whatsappSetupSteps(): CommsBridgeStep[] {
  return [
    {
      label: "Turn on the Bot API in the desktop app",
      detail: "Main bot settings → Bot API → on, mint a new key (shown once), turn acts-as-owner on. Shared with the Telegram bridge.",
      done: false,
      verifiable: false,
    },
    {
      label: "Expose the app with a Cloudflare tunnel",
      detail: "Install cloudflared, run: cloudflared tunnel --url http://127.0.0.1:8800 — keep it running.",
      done: false,
      verifiable: false,
    },
    {
      label: "Create a Meta Business app and migrate a number",
      detail: "developers.facebook.com → Business app → WhatsApp product. Migrating a number makes it the bot's number: it stops working in the normal WhatsApp app. Use a second number to chat with it.",
      done: false,
      verifiable: false,
    },
    {
      label: "Permanent system-user token + phone number ID",
      detail: "Business Settings → System Users → token with whatsapp_business_messaging + whatsapp_business_management. Temporary tokens expire in about a day. Copy the phone number ID from API Setup.",
      done: false,
      verifiable: false,
    },
    {
      label: "Set the Vercel variables, webhook, and redeploy sanremes-web",
      detail: `WHATSAPP_VERIFY_TOKEN, WHATSAPP_APP_SECRET, WHATSAPP_ACCESS_TOKEN, WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_ALLOWED_SENDERS, SANREMES_BOT_API_URL, SANREMES_BOT_API_KEY. Webhook callback: ${WHATSAPP_BRIDGE_WEBHOOK_URL}, subscribe to messages.`,
      done: false,
      verifiable: false,
    },
  ];
}
