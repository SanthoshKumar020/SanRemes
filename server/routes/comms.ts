// Company Comms Hub routes, listed in the route table (server/routes/
// table.ts) so server/index.ts stays untouched: a shared inbox per company
// with department routing and approval-before-send, department chat rooms,
// Jitsi meetings with notes, WhatsApp cost-before-send with a hard stop,
// and the phone panel — which never shows a number, because the company
// owns none. Outgoing mail goes through the real server/email/ SMTP path;
// with no connected mailbox the send is refused and says exactly why.
import { randomUUID } from "node:crypto";

import {
  GMAIL_SEND_CAP_PER_DAY,
  M365_BASIC_INR_PER_USER_MONTH,
  OUTLOOK_SEND_CAP_PER_DAY,
  PLIVO_CALL_INR_PER_MIN,
  PLIVO_NUMBER_INR_PER_MONTH,
  TELEGRAM_BRIDGE_WEBHOOK_URL,
  TWILIO_CALL_INDIA_USD_PER_MIN,
  TWILIO_NUMBER_USD_PER_MONTH,
  TWILIO_SMS_INDIA_USD,
  WHATSAPP_AUTH_INR,
  WHATSAPP_BRIDGE_WEBHOOK_URL,
  WHATSAPP_FREE_SERVICE_REPLIES_PER_MONTH,
  WHATSAPP_MARKETING_INR,
  WHATSAPP_UTILITY_INR,
  WORKSPACE_BASE_INR_PER_USER_MONTH,
  ZOHO_FREE,
  type CommsHubState,
  type WhatsAppMessageKind,
} from "../../shared/comms.ts";
import { BotApiManager } from "../bot-api.ts";
import { MEET_ALTERNATIVES, jitsiRoomName, jitsiRoomUrl, meetLinkMatches, routeInboxMessage, telegramSetupSteps, whatsappEstimate, whatsappSetupSteps } from "../comms.ts";
import { CommsStore } from "../comms-store.ts";
import { CompanyStore } from "../company-store.ts";
import { DATA_DIR } from "../config.ts";
import { DepartmentStore } from "../departments.ts";
import { openGuard, sendMessage } from "../email/client.ts";
import { EmailStore } from "../email/store.ts";
import { PASS, type RouteHandler } from "./table.ts";

export interface CommsRouteDeps {
  companies: CompanyStore;
  departments: DepartmentStore;
  store: CommsStore;
  dataDir: string;
  /** The desktop Telegram notifier chat id, when the env var sets one. */
  telegramChatId?: string;
  botApi?: BotApiManager;
  /** Sends one message from a connected mailbox. Tests inject a fake; the
   * default is the real server/email/ SMTP send. */
  sendMail?: (from: string, to: string, subject: string, text: string) => Promise<{ ok: true; messageId: string } | { ok: false; error: string }>;
}

const ADDRESS = /^[^\s@<>()",;:]{1,200}@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/iu;
const HUB = /^\/api\/companies\/([\w-]{1,128})\/comms$/;
const INBOXES = /^\/api\/companies\/([\w-]{1,128})\/comms\/inboxes$/;
const RULES = /^\/api\/companies\/([\w-]{1,128})\/comms\/inboxes\/([\w-]{1,128})\/rules$/;
const MESSAGES = /^\/api\/companies\/([\w-]{1,128})\/comms\/inboxes\/([\w-]{1,128})\/messages$/;
const DRAFTS = /^\/api\/companies\/([\w-]{1,128})\/comms\/inboxes\/([\w-]{1,128})\/drafts$/;
const DRAFT_ONE = /^\/api\/companies\/([\w-]{1,128})\/comms\/inboxes\/([\w-]{1,128})\/drafts\/([\w-]{1,128})\/(approve|send)$/;
const ROOMS = /^\/api\/companies\/([\w-]{1,128})\/comms\/rooms$/;
const ROOM_MESSAGES = /^\/api\/companies\/([\w-]{1,128})\/comms\/rooms\/([\w-]{1,128})\/messages$/;
const MEETINGS = /^\/api\/companies\/([\w-]{1,128})\/comms\/meetings$/;
const MEETING_ONE = /^\/api\/companies\/([\w-]{1,128})\/comms\/meetings\/([\w-]{1,128})$/;
const WHATSAPP_ESTIMATE = /^\/api\/companies\/([\w-]{1,128})\/comms\/whatsapp\/estimate$/;
const WHATSAPP_SEND = /^\/api\/companies\/([\w-]{1,128})\/comms\/whatsapp\/send$/;
const PHONE = /^\/api\/companies\/([\w-]{1,128})\/comms\/phone$/;
const PHONE_DRAFTS = /^\/api\/companies\/([\w-]{1,128})\/comms\/phone\/drafts$/;

const WHATSAPP_BLOCKED =
  "WhatsApp sending is not set up: the official Cloud API needs a Meta Business app, a migrated business number, a permanent token in the Vault, and the sanremes-web webhook. Until then SanRemes shows the cost and drafts the message — it never sends, and it never uses unofficial automation.";

const isObject = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === "object" && !Array.isArray(value);

const isJson = (req: { headers: Record<string, string | string[] | undefined> }): boolean =>
  String(req.headers["content-type"] ?? "").split(";", 1)[0]!.trim().toLowerCase() === "application/json";

async function realSendMail(
  dataDir: string,
  from: string,
  to: string,
  subject: string,
  text: string,
): Promise<{ ok: true; messageId: string } | { ok: false; error: string }> {
  const accounts = new EmailStore(dataDir);
  const account = accounts.get(from);
  if (!account) return { ok: false, error: `No mailbox ${from} is connected. Connect one in Connected apps first — nothing was sent.` };
  if (account.sendingProblem) return { ok: false, error: account.sendingProblem };
  if (!account.smtp) return { ok: false, error: `No outgoing server is set for ${from}. Check the mailbox's outgoing settings — nothing was sent.` };
  try {
    const sent = await sendMessage(account, openGuard, { to: [to], subject, text });
    return { ok: true, messageId: sent.messageId };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Sending failed." };
  }
}

function defaults(): CommsRouteDeps {
  return {
    companies: new CompanyStore({ dataDir: DATA_DIR }),
    departments: new DepartmentStore({ dataDir: DATA_DIR }),
    store: new CommsStore({ dataDir: DATA_DIR }),
    dataDir: DATA_DIR,
    telegramChatId: process.env.SANREMES_TELEGRAM_CHAT_ID,
    botApi: new BotApiManager(),
  };
}

export function createCommsRoutes(deps: CommsRouteDeps = defaults()): RouteHandler {
  const { companies, departments, store, dataDir } = deps;
  const sendMail = deps.sendMail ?? ((from: string, to: string, subject: string, text: string) => realSendMail(dataDir, from, to, subject, text));

  const hubState = (companyId: string): CommsHubState => {
    const company = companies.get(companyId)!;
    const mailboxes = new EmailStore(dataDir).list().map((account) => ({
      address: account.address,
      canSend: !account.sendingProblem && Boolean(account.smtp),
      ...(account.sendingProblem ? { sendingProblem: account.sendingProblem } : {}),
    }));
    const chatId = (deps.telegramChatId ?? "").trim();
    const botStatus = company.bots[0]?.botId && deps.botApi ? deps.botApi.status(company.bots[0].botId) : { enabled: false, actsAsOwner: false };
    return {
      companyId,
      email: {
        mailboxes,
        gmailSendCapPerDay: GMAIL_SEND_CAP_PER_DAY,
        outlookSendCapPerDay: OUTLOOK_SEND_CAP_PER_DAY,
        zohoFree: ZOHO_FREE,
        workspaceBaseInrPerUserMonth: WORKSPACE_BASE_INR_PER_USER_MONTH,
        m365BasicInrPerUserMonth: M365_BASIC_INR_PER_USER_MONTH,
        inboxes: store.listInboxes(companyId),
      },
      telegram: {
        notifierConfigured: chatId.length > 0,
        notifierChatId: chatId || null,
        botApiEnabled: botStatus.enabled,
        actsAsOwner: botStatus.actsAsOwner,
        webhookUrl: TELEGRAM_BRIDGE_WEBHOOK_URL,
        steps: telegramSetupSteps({ notifierConfigured: chatId.length > 0, botApiEnabled: botStatus.enabled, actsAsOwner: botStatus.actsAsOwner }),
      },
      whatsapp: {
        configured: false,
        rates: {
          marketingInr: WHATSAPP_MARKETING_INR,
          utilityInr: WHATSAPP_UTILITY_INR,
          authInr: WHATSAPP_AUTH_INR,
          freeServiceRepliesPerMonth: WHATSAPP_FREE_SERVICE_REPLIES_PER_MONTH,
        },
        webhookUrl: WHATSAPP_BRIDGE_WEBHOOK_URL,
        setupSteps: whatsappSetupSteps(),
        blockedReason: WHATSAPP_BLOCKED,
      },
      meet: { alternatives: MEET_ALTERNATIVES, meetings: store.listMeetings(companyId) },
      phone: {
        number: null,
        note: "There is no free phone number that receives calls/SMS in India. The company has no number until a paid one is rented — this panel never shows a number the company does not own.",
        upgrade: {
          plivo: {
            numberInrPerMonth: PLIVO_NUMBER_INR_PER_MONTH,
            callInrPerMin: PLIVO_CALL_INR_PER_MIN,
            sms: "No SMS on India-region pay-as-you-go plans.",
            checklist: ["Indian number rental needs KYC: PAN, address proof, authorised signatory ID", "Business SMS needs TRAI DLT entity + header + template registration", "140-series for promotional calls, 1600-series for service calls"],
          },
          twilio: {
            numberUsdPerMonth: TWILIO_NUMBER_USD_PER_MONTH,
            callIndiaUsdPerMin: TWILIO_CALL_INDIA_USD_PER_MIN,
            smsIndiaUsd: TWILIO_SMS_INDIA_USD,
            note: "Twilio lists no Indian local/mobile number — only international numbers, plus 18% GST.",
          },
          googleVoice: "Google Voice is not available in India — no signup, no +91 number.",
          textNow: "Free US number only, needs a VPN to register from India, reclaimed after ~30 days inactive, and most verification codes need a paid SIM. Not for OTPs or banking. Separate app — SanRemes does not embed it.",
        },
        drafts: store.listPhoneDrafts(companyId),
      },
      rooms: store.listRooms(companyId),
    };
  };

  return async ({ req, res, path, method, auth, json, readBody }) => {
    if (!path.includes("/comms")) return PASS;
    let m: RegExpMatchArray | null = null;

    m = path.match(HUB);
    if (m && method === "GET") {
      if (!companies.get(m[1]!)) return json(res, 404, { error: "no such company" });
      return json(res, 200, hubState(m[1]!));
    }

    m = path.match(PHONE);
    if (m && method === "GET") {
      if (!companies.get(m[1]!)) return json(res, 404, { error: "no such company" });
      return json(res, 200, { phone: hubState(m[1]!).phone });
    }

    m = path.match(PHONE_DRAFTS);
    if (m && method === "POST") {
      const company = companies.get(m[1]!);
      if (!company) return json(res, 404, { error: "no such company" });
      if (!isJson(req)) return json(res, 415, { error: "content-type must be application/json" });
      const body = await readBody(req);
      if (!isObject(body)) return json(res, 400, { error: "phone draft must be a JSON object" });
      const draft = store.createPhoneDraft(company.id, body as never);
      if ("error" in draft) return json(res, 400, { error: draft.error });
      return json(res, 201, { draft });
    }

    m = path.match(WHATSAPP_ESTIMATE);
    if (m && method === "POST") {
      if (!companies.get(m[1]!)) return json(res, 404, { error: "no such company" });
      if (!isJson(req)) return json(res, 415, { error: "content-type must be application/json" });
      const body = await readBody(req);
      if (!isObject(body)) return json(res, 400, { error: "estimate must be a JSON object" });
      const kind = body.kind as WhatsAppMessageKind;
      if (kind !== "marketing" && kind !== "utility" && kind !== "auth") {
        return json(res, 400, { error: "kind must be marketing, utility or auth" });
      }
      const count = typeof body.count === "number" && Number.isFinite(body.count) ? Math.floor(body.count) : 0;
      if (count < 1 || count > 100_000) return json(res, 400, { error: "count must be between 1 and 100000" });
      const freeRemaining = typeof body.freeRemaining === "number" && Number.isFinite(body.freeRemaining)
        ? Math.max(0, Math.min(WHATSAPP_FREE_SERVICE_REPLIES_PER_MONTH, Math.floor(body.freeRemaining)))
        : WHATSAPP_FREE_SERVICE_REPLIES_PER_MONTH;
      return json(res, 200, { estimate: whatsappEstimate(kind, count, freeRemaining) });
    }

    m = path.match(WHATSAPP_SEND);
    if (m && method === "POST") {
      if (!companies.get(m[1]!)) return json(res, 404, { error: "no such company" });
      const body = await readBody(req).catch(() => null);
      const estimate = isObject(body) && (body.kind === "marketing" || body.kind === "utility" || body.kind === "auth")
        && typeof body.count === "number" && body.count >= 1 && body.count <= 100_000
        ? whatsappEstimate(body.kind, Math.floor(body.count))
        : undefined;
      return json(res, 409, { error: WHATSAPP_BLOCKED, ...(estimate ? { estimate } : {}) });
    }

    m = path.match(MEETINGS);
    if (m && method === "GET") {
      if (!companies.get(m[1]!)) return json(res, 404, { error: "no such company" });
      return json(res, 200, { meetings: store.listMeetings(m[1]!) });
    }
    if (m && method === "POST") {
      const company = companies.get(m[1]!);
      if (!company) return json(res, 404, { error: "no such company" });
      if (!isJson(req)) return json(res, 415, { error: "content-type must be application/json" });
      const body = await readBody(req);
      if (!isObject(body)) return json(res, 400, { error: "meeting must be a JSON object" });
      const platform = body.platform === undefined ? "jitsi" : body.platform;
      if (platform !== "jitsi" && platform !== "meet" && platform !== "teams" && platform !== "zoom") {
        return json(res, 400, { error: "platform must be jitsi, meet, teams or zoom" });
      }
      let departmentName: string | undefined;
      if (typeof body.departmentId === "string" && body.departmentId) {
        const dept = departments.get(company.id, body.departmentId);
        if (!dept) return json(res, 400, { error: "no such department" });
        departmentName = dept.name;
      }
      const title = typeof body.title === "string" ? body.title : "";
      let url = "";
      let roomName: string | undefined;
      if (platform === "jitsi") {
        roomName = jitsiRoomName(title, randomUUID().slice(0, 8));
        url = jitsiRoomUrl(roomName) ?? "";
        if (!url) return json(res, 400, { error: "that title cannot make a Jitsi room" });
      } else {
        if (typeof body.url !== "string" || !meetLinkMatches(platform, body.url)) {
          return json(res, 400, { error: `url must be a ${platform === "meet" ? "Google Meet" : platform === "teams" ? "Teams" : "Zoom"} link` });
        }
        url = body.url;
      }
      const meeting = store.createMeeting(company.id, {
        title,
        platform,
        url,
        ...(roomName ? { roomName } : {}),
        ...(typeof body.departmentId === "string" && body.departmentId ? { departmentId: body.departmentId } : {}),
        ...(departmentName ? { departmentName } : {}),
      });
      if ("error" in meeting) return json(res, 400, { error: meeting.error });
      return json(res, 201, { meeting, joinHint: "This PC has no mic or camera: join muted, camera off, screen-share and text chat only." });
    }

    m = path.match(MEETING_ONE);
    if (m && method === "PATCH") {
      const company = companies.get(m[1]!);
      if (!company) return json(res, 404, { error: "no such company" });
      if (!isJson(req)) return json(res, 415, { error: "content-type must be application/json" });
      const body = await readBody(req);
      if (!isObject(body) || typeof body.notes !== "string") return json(res, 400, { error: "notes must be a string" });
      const updated = store.setMeetingNotes(company.id, m[2]!, body.notes);
      if ("error" in updated) return json(res, 400, { error: updated.error });
      return json(res, 200, { meeting: updated });
    }

    m = path.match(ROOMS);
    if (m && method === "GET") {
      if (!companies.get(m[1]!)) return json(res, 404, { error: "no such company" });
      return json(res, 200, { rooms: store.listRooms(m[1]!) });
    }
    if (m && method === "POST") {
      const company = companies.get(m[1]!);
      if (!company) return json(res, 404, { error: "no such company" });
      if (!isJson(req)) return json(res, 415, { error: "content-type must be application/json" });
      const body = await readBody(req);
      if (!isObject(body)) return json(res, 400, { error: "room must be a JSON object" });
      let departmentName: string | undefined;
      if (typeof body.departmentId === "string" && body.departmentId) {
        const dept = departments.get(company.id, body.departmentId);
        if (!dept) return json(res, 400, { error: "no such department" });
        departmentName = dept.name;
      }
      const room = store.createRoom(company.id, {
        name: typeof body.name === "string" ? body.name : "",
        ...(typeof body.departmentId === "string" && body.departmentId ? { departmentId: body.departmentId } : {}),
        ...(departmentName ? { departmentName } : {}),
      });
      if ("error" in room) return json(res, 400, { error: room.error });
      return json(res, 201, { room });
    }

    m = path.match(ROOM_MESSAGES);
    if (m && method === "GET") {
      if (!companies.get(m[1]!)) return json(res, 404, { error: "no such company" });
      if (!store.getRoom(m[1]!, m[2]!)) return json(res, 404, { error: "no such room" });
      return json(res, 200, { messages: store.listRoomMessages(m[2]!) });
    }
    if (m && method === "POST") {
      const company = companies.get(m[1]!);
      if (!company) return json(res, 404, { error: "no such company" });
      if (!store.getRoom(company.id, m[2]!)) return json(res, 404, { error: "no such room" });
      if (!isJson(req)) return json(res, 415, { error: "content-type must be application/json" });
      const body = await readBody(req);
      if (!isObject(body)) return json(res, 400, { error: "message must be a JSON object" });
      const posted = store.postRoomMessage(m[2]!, body as never);
      if ("error" in posted) return json(res, 400, { error: posted.error });
      return json(res, 201, { message: posted });
    }

    m = path.match(INBOXES);
    if (m && method === "GET") {
      if (!companies.get(m[1]!)) return json(res, 404, { error: "no such company" });
      return json(res, 200, { inboxes: store.listInboxes(m[1]!) });
    }
    if (m && method === "POST") {
      const company = companies.get(m[1]!);
      if (!company) return json(res, 404, { error: "no such company" });
      if (!isJson(req)) return json(res, 415, { error: "content-type must be application/json" });
      const body = await readBody(req);
      if (!isObject(body)) return json(res, 400, { error: "inbox must be a JSON object" });
      const inbox = store.createInbox(company.id, {
        name: typeof body.name === "string" ? body.name : "",
        addresses: Array.isArray(body.addresses) ? body.addresses.filter((entry) => typeof entry === "string") : [],
      });
      if ("error" in inbox) return json(res, 400, { error: inbox.error });
      return json(res, 201, { inbox });
    }

    m = path.match(RULES);
    if (m && method === "GET") {
      if (!companies.get(m[1]!)) return json(res, 404, { error: "no such company" });
      if (!store.getInbox(m[1]!, m[2]!)) return json(res, 404, { error: "no such inbox" });
      return json(res, 200, { rules: store.listRules(m[2]!) });
    }
    if (m && method === "POST") {
      const company = companies.get(m[1]!);
      if (!company) return json(res, 404, { error: "no such company" });
      if (!store.getInbox(company.id, m[2]!)) return json(res, 404, { error: "no such inbox" });
      if (!isJson(req)) return json(res, 415, { error: "content-type must be application/json" });
      const body = await readBody(req);
      if (!isObject(body)) return json(res, 400, { error: "rule must be a JSON object" });
      if (typeof body.departmentId !== "string" || !body.departmentId) return json(res, 400, { error: "departmentId must be a non-empty string" });
      const dept = departments.get(company.id, body.departmentId);
      if (!dept) return json(res, 400, { error: "no such department" });
      const rule = store.addRule(m[2]!, {
        ...(typeof body.address === "string" ? { address: body.address } : {}),
        ...(typeof body.keyword === "string" ? { keyword: body.keyword } : {}),
        departmentId: dept.id,
        departmentName: dept.name,
      });
      if ("error" in rule) return json(res, 400, { error: rule.error });
      return json(res, 201, { rule });
    }

    m = path.match(MESSAGES);
    if (m && method === "GET") {
      if (!companies.get(m[1]!)) return json(res, 404, { error: "no such company" });
      if (!store.getInbox(m[1]!, m[2]!)) return json(res, 404, { error: "no such inbox" });
      return json(res, 200, { messages: store.listMessages(m[2]!) });
    }
    if (m && method === "POST") {
      const company = companies.get(m[1]!);
      if (!company) return json(res, 404, { error: "no such company" });
      if (!store.getInbox(company.id, m[2]!)) return json(res, 404, { error: "no such inbox" });
      if (!isJson(req)) return json(res, 415, { error: "content-type must be application/json" });
      const body = await readBody(req);
      if (!isObject(body)) return json(res, 400, { error: "message must be a JSON object" });
      const source = body.source === "mailbox" ? "mailbox" : "manual-test";
      const recorded = store.recordMessage(m[2]!, {
        from: typeof body.from === "string" ? body.from : "",
        to: typeof body.to === "string" ? body.to : "",
        subject: typeof body.subject === "string" ? body.subject : "",
        text: typeof body.text === "string" ? body.text : "",
        source,
      }, routeInboxMessage({
        to: typeof body.to === "string" ? body.to : "",
        subject: typeof body.subject === "string" ? body.subject : "",
        text: typeof body.text === "string" ? body.text : "",
      }, store.listRules(m[2]!)));
      if ("error" in recorded) return json(res, 400, { error: recorded.error });
      return json(res, 201, { message: recorded });
    }

    m = path.match(DRAFTS);
    if (m && method === "GET") {
      if (!companies.get(m[1]!)) return json(res, 404, { error: "no such company" });
      if (!store.getInbox(m[1]!, m[2]!)) return json(res, 404, { error: "no such inbox" });
      return json(res, 200, { drafts: store.listDrafts(m[2]!) });
    }
    if (m && method === "POST") {
      const company = companies.get(m[1]!);
      if (!company) return json(res, 404, { error: "no such company" });
      if (!store.getInbox(company.id, m[2]!)) return json(res, 404, { error: "no such inbox" });
      if (!isJson(req)) return json(res, 415, { error: "content-type must be application/json" });
      const body = await readBody(req);
      if (!isObject(body)) return json(res, 400, { error: "draft must be a JSON object" });
      if (typeof body.messageId === "string" && body.messageId && !store.getMessage(m[2]!, body.messageId)) {
        return json(res, 400, { error: "no such message" });
      }
      let departmentName: string | undefined;
      if (typeof body.departmentId === "string" && body.departmentId) {
        const dept = departments.get(company.id, body.departmentId);
        if (!dept) return json(res, 400, { error: "no such department" });
        departmentName = dept.name;
      }
      const draft = store.createDraft(m[2]!, {
        ...(typeof body.messageId === "string" && body.messageId ? { messageId: body.messageId } : {}),
        to: typeof body.to === "string" ? body.to : "",
        subject: typeof body.subject === "string" ? body.subject : "",
        text: typeof body.text === "string" ? body.text : "",
        ...(typeof body.departmentId === "string" && body.departmentId ? { departmentId: body.departmentId } : {}),
        ...(departmentName ? { departmentName } : {}),
        ...(typeof body.authorRole === "string" && body.authorRole ? { authorRole: body.authorRole } : {}),
      });
      if ("error" in draft) return json(res, 400, { error: draft.error });
      return json(res, 201, { draft });
    }

    m = path.match(DRAFT_ONE);
    if (m && method === "POST") {
      const company = companies.get(m[1]!);
      if (!company) return json(res, 404, { error: "no such company" });
      if (!store.getInbox(company.id, m[2]!)) return json(res, 404, { error: "no such inbox" });
      const draft = store.getDraft(m[2]!, m[3]!);
      if (!draft) return json(res, 404, { error: "no such draft" });
      if (m[4] === "approve") {
        if (draft.status !== "draft") return json(res, 400, { error: `only a draft can be approved (this one is ${draft.status})` });
        const approved = store.setDraftStatus(m[2]!, m[3]!, "approved");
        if ("error" in approved) return json(res, 400, { error: approved.error });
        return json(res, 200, { draft: approved });
      }
      if (!auth.scopes.includes("admin")) return json(res, 403, { error: "Only an admin can send company mail." });
      if (draft.status !== "approved") return json(res, 400, { error: `only an approved draft can be sent (this one is ${draft.status})` });
      if (!isJson(req)) return json(res, 415, { error: "content-type must be application/json" });
      const body = await readBody(req);
      if (!isObject(body) || typeof body.fromAddress !== "string" || !ADDRESS.test(body.fromAddress)) {
        return json(res, 400, { error: "fromAddress must be a connected mailbox address" });
      }
      const sent = await sendMail(body.fromAddress, draft.to, draft.subject, draft.text);
      if (!sent.ok) {
        const blocked = store.setDraftStatus(m[2]!, m[3]!, "blocked", { sendError: sent.error });
        if ("error" in blocked) return json(res, 400, { error: blocked.error });
        return json(res, 503, { draft: blocked, error: sent.error });
      }
      const done = store.setDraftStatus(m[2]!, m[3]!, "sent", { sentMessageId: sent.messageId });
      if ("error" in done) return json(res, 400, { error: done.error });
      return json(res, 200, { draft: done });
    }

    return PASS;
  };
}
