/** First-run onboarding: which of the three setup cards to show, and what state
 * each is in. Pure state logic; the panel renders the cards from this model.
 * Copilot is the primary path: no key, VS Code owns the GitHub session. */

export type OnboardingCardId = "copilot" | "groq" | "bot";

export type OnboardingCardState = "ready" | "needs_setup" | "unavailable";

export interface OnboardingCard {
  id: OnboardingCardId;
  title: string;
  description: string;
  /** True for the card the panel leads with. */
  primary: boolean;
  state: OnboardingCardState;
  /** Why the card is not ready, in the panel's own words. */
  reason?: string;
  /** Command the panel's button runs for this card. */
  command: string;
  /** Argument passed with the command, when the command takes one. */
  arg?: string;
}

export interface OnboardingState {
  /** VS Code version, for example "1.90.0"; null when unknown. */
  vscodeVersion: string | null;
  /** Whether at least one Copilot model answered selectChatModels. */
  copilotModelsAvailable: boolean;
  /** Whether a Groq key is saved in SecretStorage. */
  groqKeySet: boolean;
  /** Whether a Bot API key and a bot ID are both configured. */
  botConfigured: boolean;
}

/** Copilot mode uses vscode.lm.selectChatModels, which stabilized in VS Code
 * 1.90. Below that the API does not exist. */
export const COPILOT_MIN_VSCODE = "1.90.0";

export function vscodeAtLeast(version: string | null, minimum: string): boolean {
  if (!version) return false;
  const parse = (value: string): number[] => value.split(".").map((part) => Number(part) || 0);
  const have = parse(version);
  const need = parse(minimum);
  for (let i = 0; i < Math.max(have.length, need.length); i += 1) {
    const a = have[i] ?? 0;
    const b = need[i] ?? 0;
    if (a !== b) return a > b;
  }
  return true;
}

/** The three first-run cards, Copilot first and primary. A card is ready when
 * its path can chat immediately; needs_setup when one step is missing;
 * unavailable only when the machine cannot do it at all. */
export function onboardingCards(state: OnboardingState): OnboardingCard[] {
  const copilotTooOld = !vscodeAtLeast(state.vscodeVersion, COPILOT_MIN_VSCODE);
  const copilot: OnboardingCard = {
    id: "copilot",
    title: "Sign in with GitHub Copilot",
    description: "Chat with Copilot's models, signed in with GitHub. No API key to paste.",
    primary: true,
    state: copilotTooOld ? "unavailable" : state.copilotModelsAvailable ? "ready" : "needs_setup",
    reason: copilotTooOld
      ? "Copilot needs VS Code 1.90 or newer — update VS Code, or use the free Groq key below."
      : state.copilotModelsAvailable
        ? undefined
        : "Install the GitHub Copilot Chat extension and sign in with GitHub.",
    command: "sanremes.setupDirect",
    arg: "copilot",
  };
  const groq: OnboardingCard = {
    id: "groq",
    title: "Use a free Groq key",
    description: "Fast, free-tier chat straight from a Groq API key — no desktop app, no bot setup.",
    primary: false,
    state: state.groqKeySet ? "ready" : "needs_setup",
    reason: state.groqKeySet ? undefined : "Get a free key at console.groq.com/keys and paste it in.",
    command: "sanremes.setupDirect",
    arg: "groq",
  };
  const bot: OnboardingCard = {
    id: "bot",
    title: "Connect an existing SanRemes bot",
    description: "Chat with a bot on your laptop through the desktop app's Bot API.",
    primary: false,
    state: state.botConfigured ? "ready" : "needs_setup",
    reason: state.botConfigured ? undefined : "Mint a key on the bot's Bot API card and copy the bot ID shown there.",
    command: "sanremes.setApiKey",
  };
  return [copilot, groq, bot];
}

/** True when every path still needs a step: the panel shows onboarding. */
export function needsOnboarding(cards: OnboardingCard[]): boolean {
  return !cards.some((card) => card.state === "ready");
}

/** Chats are filed under direct:<provider>:<mode>, so a Copilot chat never
 * resumes as another provider's or mode's chat. */
export function copilotSessionTag(mode: string): string {
  return `direct:copilot:${mode}`;
}

export function isCopilotSession(tag: string | undefined): boolean {
  return typeof tag === "string" && tag.startsWith("direct:copilot:");
}
