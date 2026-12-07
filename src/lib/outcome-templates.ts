export type TemplateInputKind = "file" | "folder" | "app";

/** One thing the job needs before its opening prompt goes out: a file, a folder, or a connected app. */
export interface TemplateInput {
  id: string;
  kind: TemplateInputKind;
  label: string;
  /** The connected app this input needs, for kind "app". */
  app?: string;
  /** False when the job can start without it: the CSV job ships with a sample file. Defaults to true. */
  required?: boolean;
}

export interface OutcomeTemplate {
  id: string;
  name: string;
  /** What the person gets when the job is done. */
  outcome: string;
  kind: "bot" | "system";
  /** A ready bot id, or a prebuilt System id. */
  targetId: string;
  /** The first step, already written: sent as the opening message when the job starts. */
  firstTask: string;
  sampleFile?: { name: string; url: string };
  /** The first line the bundled sample must start with; a template without one accepts any CSV first line. */
  sampleHeader?: string;
  firstTaskWithoutSample?: string;
  requires?: "postiz";
  /** What the bot will do with the inputs. */
  does?: string;
  /** What the job needs before it starts; empty when it needs nothing. */
  inputs?: TemplateInput[];
}

/** Complete jobs, not just bots: each one names its team or bot and its first step, so starting it lands the
 * person in a working chat instead of an empty one. */
export const OUTCOME_TEMPLATES: readonly OutcomeTemplate[] = [
  {
    id: "ship-feature",
    name: "Ship a feature",
    outcome: "A scoped feature, built and reviewed, with a clear call on whether it is ready to release.",
    kind: "system",
    targetId: "system-engineering-team",
    firstTask: "Plan and build the next small feature in this project: scope it first, implement it, then review it and tell me what shipped and what still needs checking.",
    does: "Scopes the next small feature, builds it, then reviews it.",
  },
  {
    id: "weekly-finance-review",
    name: "Weekly finance review",
    outcome: "A review of this week's spending against your budget, with what changed and one thing to fix.",
    kind: "system",
    targetId: "system-personal-finance",
    firstTask: "Review my spending this week against my budget: what changed, what is over budget, and one thing I should fix.",
    does: "Reads your budget file and compares this week's spending against it.",
    inputs: [{ id: "budget", kind: "file", label: "A budget file" }],
  },
  {
    id: "launch-campaign",
    name: "Launch a campaign",
    outcome: "A campaign plan with sharp positioning, the assets to make, and where to share them.",
    kind: "system",
    targetId: "system-100x-marketing",
    firstTask: "Plan a launch campaign for my product: sharp positioning, the assets I need, where to share them, and when to stop or scale.",
    does: "Works out the positioning, then lists the assets and where to share them.",
  },
  {
    id: "clean-csv",
    name: "Clean up a messy CSV",
    outcome: "A tidy table from your messy file, with a list of what was wrong.",
    kind: "bot",
    targetId: "agency-data-engineer",
    firstTask: "Here's a sample messy sales file I attached. Clean it up and give me back a tidy table, and tell me what was wrong with it.",
    sampleFile: { name: "messy-sales.csv", url: "/samples/messy-sales.csv" },
    sampleHeader: "order_id,",
    firstTaskWithoutSample: "I have a messy CSV to clean. Ask me to attach it, then tell me what is in it and what is messy before you change anything.",
    does: "Reads your file, tidies it into a table, and lists what was wrong.",
    inputs: [{ id: "csv", kind: "file", label: "A CSV file", required: false }],
  },
  {
    id: "weekly-review",
    name: "Weekly review of what your bots did",
    outcome: "A weekly review: what finished, what needs you, and the decisions you made.",
    kind: "bot",
    targetId: "ops",
    firstTask: "Review what my bots did this week: what finished, what needs me, and the decisions I made.",
    does: "Goes through the week's bot activity and pulls out what finished and what needs you.",
  },
  {
    id: "weekly-posts",
    name: "Plan next week's posts",
    outcome: "Next week's posts planned and saved as drafts for you to review.",
    kind: "bot",
    targetId: "social",
    firstTask: "Plan next week's posts from my notes and add them to Postiz as drafts for me to review.",
    requires: "postiz",
    does: "Plans next week's posts and saves them as drafts in Postiz.",
    inputs: [{ id: "postiz", kind: "app", label: "Postiz", app: "postiz" }],
  },
  {
    id: "review-resume",
    name: "Review my resume",
    outcome: "A resume review: what's strong, what to fix first, and a rewritten summary.",
    kind: "bot",
    targetId: "writer",
    firstTask: "Review the resume I attached: what's strong, what to fix first, and rewrite my summary in plain words.",
    does: "Reads your resume and lists what's strong, what to fix first, and a rewritten summary.",
    inputs: [{ id: "resume", kind: "file", label: "A resume file" }],
  },
  {
    id: "make-invoice",
    name: "Make an invoice",
    outcome: "A ready-to-send invoice with your details, the items, and the total.",
    kind: "bot",
    targetId: "writer",
    firstTask: "Make me an invoice. Ask me for my business name, the client, the items and amounts, and the due date if I haven't given them, then draft the invoice.",
    does: "Asks for the missing details, then drafts the invoice.",
  },
  {
    id: "study-plan",
    name: "Plan my study week",
    outcome: "A study plan for the week: what to cover each day, and a quiz at the end.",
    kind: "bot",
    targetId: "study",
    firstTask: "Make me a study plan for this week: ask me what I'm studying and when my exam is, then plan each day and quiz me at the end.",
    does: "Plans each day's study around your exam and quizzes you at the end.",
  },
  {
    id: "write-social-posts",
    name: "Write social posts",
    outcome: "Three ready-to-post social posts in your voice, for the channel you pick.",
    kind: "bot",
    targetId: "writer",
    firstTask: "Write three social posts about my business: ask me the topic and channel first, then write them in my voice.",
    does: "Writes three posts in your voice for the channel you pick.",
  },
  {
    id: "review-code",
    name: "Review my code",
    outcome: "A review with file and line references, and what to fix first.",
    kind: "system",
    targetId: "system-code-review",
    firstTask: "Review the recent changes in this project for correctness, security, and the repo's own rules, with file and line references.",
    does: "Reads the project folder and reviews the recent changes for correctness and security.",
    inputs: [{ id: "project", kind: "folder", label: "A project folder" }],
  },
];

export function outcomeTemplate(id: string): OutcomeTemplate | undefined {
  return OUTCOME_TEMPLATES.find((template) => template.id === id);
}
