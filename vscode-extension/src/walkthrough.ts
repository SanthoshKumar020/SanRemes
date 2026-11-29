/** Walkthrough content: the first-run tour, as data. The
 * contributes.walkthroughs JSON in package.json points at these steps; the
 * host wires the completion events to the matching commands. */

export interface WalkthroughStep {
  id: string;
  title: string;
  description: string;
  /** Command ids the step completes on; empty when the step is read-only. */
  completionEvents: string[];
}

export const WALKTHROUGH_ID = "sanremes.getStarted";

export const WALKTHROUGH_STEPS: readonly WalkthroughStep[] = [
  {
    id: "open-panel",
    title: "Open the SanRemes panel",
    description: "Click the SanRemes icon in the Activity Bar. The chat panel opens in the side bar — that is where every conversation lives.",
    completionEvents: ["onView:sanremes.chat"],
  },
  {
    id: "copilot-sign-in",
    title: "Sign in with GitHub Copilot",
    description: "The fastest way in: pick GitHub Copilot on the setup screen, install Copilot Chat if asked, and sign in with GitHub. No API key to paste.",
    completionEvents: ["onCommand:sanremes.setupDirect"],
  },
  {
    id: "free-groq",
    title: "Or start free with Groq",
    description: "No GitHub account handy? Get a free key at console.groq.com/keys, pick Groq on the setup screen, and paste it in. It lives in VS Code's SecretStorage, never in a file.",
    completionEvents: ["onCommand:sanremes.setupDirect"],
  },
  {
    id: "first-chat",
    title: "Send your first chat",
    description: "Type a question and send it. Mention a file with @path, or let the panel attach the open file and your selection automatically.",
    completionEvents: ["onCommand:sanremes.newChat"],
  },
  {
    id: "plan-mode",
    title: "Plan before you build",
    description: "Switch the composer to Plan when a change is big: the bot writes a step-by-step plan and changes nothing until you press Implement this plan.",
    completionEvents: ["onCommand:sanremes.togglePlan"],
  },
  {
    id: "checkpoints",
    title: "Every turn is undoable",
    description: "The panel snapshots the workspace before each turn. Changed files get Diff and Undo buttons, and Rewind restores the whole turn.",
    completionEvents: [],
  },
  {
    id: "hub",
    title: "Open the Hub for the rest",
    description: "Approvals, systems, memory, goals, usage and the Job Bot live in the Hub view — open it from the SanRemes: Open Hub command.",
    completionEvents: ["onCommand:sanremes.openHub"],
  },
];
