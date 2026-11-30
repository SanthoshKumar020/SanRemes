import type { ManagedDesktopState, ManagedMessageCode } from "../../electron/managed-desktop.mjs";
import { t } from "@/lib/i18n";
import type { LocaleKey } from "@/locales";

/** The managed desktop's own status words, one per code: a newer desktop's codes the app does not know yet fall
 * back to the message the desktop sent. */
const STATUS_TEXT: Record<ManagedMessageCode, LocaleKey> = {
  clearFailed: "organization.status.clearFailed",
  disconnected: "organization.status.disconnected",
  runtimeRunning: "organization.status.runtimeRunning",
  portalUnreachable: "organization.status.portalUnreachable",
  confirmStopped: "organization.status.confirmStopped",
  expired: "organization.status.expired",
  accessEnded: "organization.status.accessEnded",
  retrying: "organization.status.retrying",
  codeExpired: "organization.status.codeExpired",
  denied: "organization.status.denied",
  completeFailed: "organization.status.completeFailed",
  removed: "organization.status.removed",
  restoreFailed: "organization.status.restoreFailed",
  startFailed: "organization.status.startFailed",
};

export function connectionMessage(connection: Pick<ManagedDesktopState, "message" | "messageCodes">): string | undefined {
  const codes = connection.messageCodes;
  if (!codes?.length || !codes.every((code) => Object.hasOwn(STATUS_TEXT, code))) return connection.message;
  return codes.map((code) => t(STATUS_TEXT[code])).join(" ");
}
