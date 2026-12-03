export type ManagedMessageCode = "clearFailed" | "disconnected" | "runtimeRunning" | "portalUnreachable" | "confirmStopped" | "expired" | "accessEnded"
  | "retrying" | "codeExpired" | "denied" | "completeFailed" | "removed" | "restoreFailed" | "startFailed";
export declare const MANAGED_TEXT: Readonly<Record<ManagedMessageCode, string>>;
export interface ManagedDesktopState {
  /** license-expired: the organisation's Admin licence lapsed. Not a
   * revocation; the connection resumes by itself once it is renewed. */
  status: "signed-out" | "connecting" | "connected" | "reauth-required" | "unavailable" | "license-expired";
  message?: string;
  /** `message` as the codes of its sentences, in order, for the window to say in its own language. */
  messageCodes?: ManagedMessageCode[];
  /** A sign-in attempt found the Admin's licence expired. */
  notice?: "license-expired";
  enrollment?: { userCode: string; verificationUri: string; expiresAt: number };
  organization?: { id: string; name: string };
  email?: string;
  deviceId?: string;
  expiresAt?: number;
  providers?: Array<{ id: string; configured: boolean; models: string[] }>;
  cloudBackups?: boolean;
  branding?: import("./organization-branding.mjs").OrganizationBranding;
  /** The Admin portal this install signs in to, when one is configured (a signed-in connection's own portal wins);
   * absent otherwise, and then the sign-in row stays hidden instead of opening any address. */
  portalOrigin?: string;
}
export interface ManagedDesktopBridge {
  settingsOpened?(): Promise<boolean>;
  state(): Promise<ManagedDesktopState>;
  begin(input: { portalOrigin: string }): Promise<ManagedDesktopState>;
  /** Reopens the pending sign-in page; takes no address from the renderer. */
  reopen?(): Promise<ManagedDesktopState>;
  cancelEnrollment(): Promise<ManagedDesktopState>;
  refresh(): Promise<ManagedDesktopState>;
  disconnect(): Promise<ManagedDesktopState>;
  onState(callback: (state: ManagedDesktopState) => void): () => void;
}
export function managedPortalOrigin(value: string): string;
/** The organization's Admin portal from SANREMES_ADMIN_ORIGIN, or "" when none is configured or it is not an exact address. */
export function managedAdminOrigin(env?: Record<string, string | undefined>): string;
