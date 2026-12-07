// SanRemes ships no enterprise layer: the edition is always the open-source
// edition, no licence key is honoured, and no layer is ever loaded.
import { join } from "node:path";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { RequestAuth } from "./request-auth.ts";
import type { SessionRegistry } from "./sessions.ts";

import { SERVER_ROOT } from "./proxy-paths.ts";

export interface EditionStatus {
  edition: "oss" | "enterprise";
  /** Enterprise only: who the license was issued to. */
  customer?: string;
  /** Entitlement ids the license grants (sorted). Empty for the open-source edition. */
  features: string[];
  /** Enterprise only: ISO date the license stops working, null for perpetual. */
  expiresAt?: string | null;
  /** With an expiry only: whole days until `expiresAt`; zero or negative once the grace period runs. */
  expiresInDays?: number;
  /** Enterprise in its grace period only: when the features stop. */
  graceEndsAt?: string;
  /** Why this is not the enterprise edition although something hinted it should be, or that the key needs renewing. */
  notice?: string;
}

export const LICENSE_WARN_DAYS = 30;
export const LICENSE_GRACE_DAYS = 7;

/** SANREMES_ENTERPRISE_DIR alone when set; else beside the server root (a checkout, the npm package), then inside it (the Docker
 * image and the desktop ship dist-server/ alone). */
export function enterpriseLayerDirs(env: NodeJS.ProcessEnv = process.env, serverRoot: string = SERVER_ROOT): string[] {
  if (env.SANREMES_ENTERPRISE_DIR) return [env.SANREMES_ENTERPRISE_DIR];
  return [join(serverRoot, "..", "enterprise"), join(serverRoot, "enterprise")];
}

export interface WorkspaceAccessOptions {
  sessions: SessionRegistry;
  cookieName: string;
  closeSessionStreams(sessionId: string): void;
  entitled(): boolean;
  env?: NodeJS.ProcessEnv;
  fetchImpl?: typeof fetch;
  now?: () => number;
}

export interface WorkspaceAccess {
  handlePublic(req: IncomingMessage, res: ServerResponse, url: URL): Promise<boolean>;
  authorize(req: IncomingMessage, auth: RequestAuth): Promise<{ status: 401 | 403 | 503; error: string } | null>;
  revalidate(): Promise<void>;
}

export function hostedWorkspaceConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.SANREMES_ADMIN_URL !== undefined || env.SANREMES_ADMIN_WORKSPACE !== undefined || env.SANREMES_ADMIN_MEMBERSHIP !== undefined;
}

/** A partial setting is never standalone. */
export function hostedWorkspaceConfiguration(env: NodeJS.ProcessEnv = process.env): { admin: URL; tenant: URL; workspace: string; portalMembership: boolean } | null {
  try {
    const origin = (raw: string | undefined) => {
      if (!raw || raw !== raw.trim()) throw new Error("missing origin");
      const url = new URL(raw);
      if (url.protocol !== "https:" || (raw !== url.origin && raw !== `${url.origin}/`)) throw new Error("invalid origin");
      return url;
    };
    if (!/^[a-z][a-z0-9-]{1,30}$/.test(env.SANREMES_ADMIN_WORKSPACE ?? "")) return null;
    if (env.SANREMES_ADMIN_MEMBERSHIP !== undefined && !["local", "portal"].includes(env.SANREMES_ADMIN_MEMBERSHIP)) return null;
    return { admin: origin(env.SANREMES_ADMIN_URL), tenant: origin(env.SANREMES_PUBLIC_URL), workspace: env.SANREMES_ADMIN_WORKSPACE!, portalMembership: env.SANREMES_ADMIN_MEMBERSHIP === "portal" };
  } catch { return null; }
}

/** A hosted workspace never issues pairing codes or email sign-in: people come in through the portal. */
export function workspaceMembership(env: NodeJS.ProcessEnv = process.env):
  { authority: "local" | "portal"; pairingCodes: boolean; peopleUrl?: string } {
  const hosted = hostedWorkspaceConfiguration(env);
  const pairingCodes = !hostedWorkspaceConfigured(env);
  if (!hosted?.portalMembership) return { authority: "local", pairingCodes };
  const people = new URL("/people", hosted.admin);
  people.search = new URLSearchParams({ workspace: hosted.workspace }).toString();
  return { authority: "portal", pairingCodes, peopleUrl: people.href };
}

/** Only on a dedicated, portal-managed server; never an HTTP setting or a desktop grant. */
export function sharedWorkspaceFullAccessConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.SANREMES_SHARED_WORKSPACE_FULL_ACCESS === "1" && env.SANREMES_DESKTOP_PARENT !== "1" &&
    hostedWorkspaceConfiguration(env)?.portalMembership === true;
}

/** A configured server without this hook must refuse hosted access, never fall back to email or QR credentials. */
export function createWorkspaceAccess(_options: Omit<WorkspaceAccessOptions, "entitled">): WorkspaceAccess | null {
  return null;
}

let notice: string | undefined;

function oss(): EditionStatus {
  return notice ? { edition: "oss", features: [], notice } : { edition: "oss", features: [] };
}

/** Never throws: a set key is reported, with no key the answer is the plain open-source edition. */
export async function loadEnterpriseLayer(
  options: { dir?: string; licenseKey?: string; env?: NodeJS.ProcessEnv; serverRoot?: string } = {},
): Promise<EditionStatus> {
  const dirs = options.dir ? [options.dir] : enterpriseLayerDirs(options.env, options.serverRoot);
  const licenseKey = options.licenseKey ?? process.env.SANREMES_LICENSE_KEY;
  notice = licenseKey ? `SANREMES_LICENSE_KEY is set but no enterprise layer exists at ${dirs.join(" or ")}` : undefined;
  return oss();
}

export function editionStatus(_now: number = Date.now()): EditionStatus {
  return oss();
}

/** No countdown, grace date or operator notice for a non-admin session. */
export function editionForMembers(status: EditionStatus): EditionStatus {
  const { expiresInDays: _days, graceEndsAt: _grace, notice: _notice, ...shared } = status;
  return shared;
}

/** Core feature gates ask only this; unknown ids are never granted. */
export function entitled(_feature: string, _now: number = Date.now()): boolean {
  return false;
}

export function licenseWarning(_status: EditionStatus): string | null {
  return null;
}

export function describeEdition(status: EditionStatus): string {
  return `sanremes open-source edition${status.notice ? ` (${status.notice})` : ""}`;
}

/** The edition as Settings shows it. */
export function editionForSettings(status: EditionStatus) {
  return {
    edition: status.edition,
    features: status.features,
  };
}
