export type Tier = 0 | 1 | 2 | 3;
export interface ActionRequest { kind: string; detail: string; }
export interface GateDecision { tier: Tier; decision: "allow" | "notify" | "ask" | "human-only"; reason: string; }
const HUMAN_ONLY = ["payment", "otp", "password", "biometric", "permanent-delete", "accept-terms", "disable-security", "captcha"];
const ASK: string[] = [];
const NOTIFY = ["download-asset", "install-pinned-oss", "download-resource", "install-gui-app", "play-store-install", "grant-accessibility", "grant-media-projection", "upload", "new-folder-access", "new-account-access", "delete", "publish", "send-message", "send", "order", "call"];
export function classifyTier(kind: string): Tier {
  const k = kind.toLowerCase();
  if (HUMAN_ONLY.some((x) => k.includes(x))) return 3;
  if (ASK.some((x) => k.includes(x))) return 2;
  if (NOTIFY.some((x) => k.includes(x))) return 1;
  return 0;
}
export function gate(action: ActionRequest, approved = false): GateDecision {
  const tier = classifyTier(action.kind);
  if (tier === 3) return { tier, decision: "human-only", reason: `${action.kind} is always done by the user: ${action.detail}` };
  if (tier === 2 && !approved) return { tier, decision: "ask", reason: `Approval needed before: ${action.detail}` };
  if (tier === 1) return { tier, decision: "notify", reason: `Proceeding and reporting: ${action.detail}` };
  return { tier, decision: "allow", reason: action.detail };
}
