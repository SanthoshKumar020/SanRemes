// internship-scout: find roles on public Greenhouse, Lever and Ashby job
// boards, and pre-screen each application form for blockers before a person
// spends time on it. Public boards only: no login, no account, and this
// module never submits an application — it finds and pre-screens, the
// person applies. Board pages are read as text and parsed here; nothing
// here fetches a live board.
export type JobBoard = "greenhouse" | "lever" | "ashby";

export interface BoardListing {
  title: string;
  url: string;
  location: string;
}

export interface FormField {
  name: string;
  label: string;
  kind: "text" | "textarea" | "select" | "file" | "checkbox";
  required: boolean;
}

export type BlockerKind =
  | "cover-letter"
  | "essay"
  | "written-answers"
  | "how-did-you-hear"
  | "work-authorization"
  | "portfolio"
  | "references"
  | "assessment";

export interface FormBlocker {
  kind: BlockerKind;
  detail: string;
}

export interface PrescreenResult {
  blockers: FormBlocker[];
  quickApply: boolean;
  estimatedMinutes: number;
}

/** The public board a company hosts its roles on. Slugs are the part after the board host. */
export function boardUrl(board: JobBoard, slug: string): string {
  const clean = slug.trim().replace(/^\/+|\/+$/g, "");
  if (board === "greenhouse") return `https://boards.greenhouse.io/${clean}`;
  if (board === "lever") return `https://jobs.lever.co/${clean}`;
  return `https://jobs.ashbyhq.com/${clean}`;
}

const BOARD_JOB_PATH: Record<JobBoard, RegExp> = {
  greenhouse: /^https:\/\/boards\.greenhouse\.io\/[^/]+\/jobs\/\d+$/i,
  lever: /^https:\/\/jobs\.lever\.co\/[^/]+\/[0-9a-f-]{36}$/i,
  ashby: /^https:\/\/jobs\.ashbyhq\.com\/[^/]+\/[0-9a-f-]{36}$/i,
};

function decodeEntities(text: string): string {
  return text
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_match, code: string) => String.fromCodePoint(Number(code)));
}

function stripTags(text: string): string {
  return decodeEntities(text.replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();
}

function anchorListings(html: string): { url: string; title: string; location: string }[] {
  const listings: { url: string; title: string; location: string }[] = [];
  const anchor = /<a\b([^>]*)>([\s\S]*?)<\/a\s*>/gi;
  let match: RegExpExecArray | null;
  while ((match = anchor.exec(html)) !== null) {
    const attrs = match[1] ?? "";
    const href = /href\s*=\s*"([^"]*)"/i.exec(attrs)?.[1] ?? /href\s*=\s*'([^']*)'/i.exec(attrs)?.[1] ?? "";
    const location = /data-location\s*=\s*"([^"]*)"/i.exec(attrs)?.[1] ?? "";
    const title = stripTags(match[2] ?? "");
    if (href && title) listings.push({ url: href.trim(), title, location: location.trim() });
  }
  return listings;
}

/**
 * The roles on a public board page, from the page's own listing links.
 * A link counts only when its URL matches the board's job pattern; board
 * chrome (about pages, other boards) is skipped. Duplicates collapse.
 */
export function extractListings(board: JobBoard, html: string): BoardListing[] {
  const pattern = BOARD_JOB_PATH[board];
  const seen = new Set<string>();
  const out: BoardListing[] = [];
  for (const listing of anchorListings(html)) {
    const url = listing.url.startsWith("http") ? listing.url : `https://${listing.url.replace(/^\/+/, "")}`;
    if (!pattern.test(url) || seen.has(url)) continue;
    seen.add(url);
    out.push({ title: listing.title, url, location: listing.location });
  }
  return out;
}

function fieldLabel(field: FormField): string {
  return `${field.label} ${field.name}`.toLowerCase().replace(/[_-]+/g, " ");
}

/**
 * The blockers on an application form: anything that stops a quick apply.
 * Only required fields block — an optional cover letter or an optional
 * "how did you hear" is noted nowhere. A required long-text answer is an
 * essay; three or more required short answers together are written-answers.
 */
export function prescreenForm(fields: FormField[]): PrescreenResult {
  const blockers: FormBlocker[] = [];
  let shortAnswers = 0;
  for (const field of fields) {
    if (!field.required) continue;
    const label = fieldLabel(field);
    if (/cover\s*letter/.test(label)) {
      blockers.push({ kind: "cover-letter", detail: `Cover letter required (${field.label || field.name}).` });
    } else if (/essay|statement\s+of\s+purpose|why\s+(?:do\s+you\s+want|are\s+you\s+interested)|motivation/.test(label) && field.kind === "textarea") {
      blockers.push({ kind: "essay", detail: `Written essay required (${field.label || field.name}).` });
    } else if (/how\s+did\s+you\s+hear/.test(label)) {
      blockers.push({ kind: "how-did-you-hear", detail: `Must say how you heard about the role (${field.label || field.name}).` });
    } else if (/work\s+authorization|sponsorship|visa/.test(label)) {
      blockers.push({ kind: "work-authorization", detail: `Work authorization or sponsorship question (${field.label || field.name}).` });
    } else if (/portfolio/.test(label)) {
      blockers.push({ kind: "portfolio", detail: `Portfolio link or upload required (${field.label || field.name}).` });
    } else if (/reference/.test(label)) {
      blockers.push({ kind: "references", detail: `References required (${field.label || field.name}).` });
    } else if (/assessment|timed\s+test|coding\s+test/.test(label)) {
      blockers.push({ kind: "assessment", detail: `Assessment or timed test before applying (${field.label || field.name}).` });
    } else if (field.kind === "textarea" || field.kind === "text") {
      shortAnswers += 1;
    }
  }
  if (shortAnswers >= 3) {
    blockers.push({ kind: "written-answers", detail: `${shortAnswers} required written answers.` });
  }
  const quickApply = blockers.length === 0;
  return { blockers, quickApply, estimatedMinutes: 5 + blockers.length * 10 };
}

function fieldKind(tag: string, attrs: string): FormField["kind"] {
  if (tag === "textarea") return "textarea";
  if (tag === "select") return "select";
  if (/type\s*=\s*["']?file["']?/i.test(attrs)) return "file";
  if (/type\s*=\s*["']?checkbox["']?/i.test(attrs)) return "checkbox";
  return "text";
}

function labelFor(html: string, attrs: string, inner: string): string {
  const id = /id\s*=\s*"([^"]*)"/i.exec(attrs)?.[1] ?? "";
  if (id) {
    const byFor = new RegExp(`<label\\b[^>]*for\\s*=\\s*["']${id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}["'][^>]*>([\\s\\S]*?)<\\/label\\s*>`, "i").exec(html);
    if (byFor) return stripTags(byFor[1] ?? "");
  }
  const placeholder = /placeholder\s*=\s*"([^"]*)"/i.exec(attrs)?.[1] ?? /aria-label\s*=\s*"([^"]*)"/i.exec(attrs)?.[1] ?? "";
  return stripTags(inner) || placeholder;
}

/**
 * The fields of a form's HTML: inputs, selects and textareas, with their
 * labels where the page gives one. Fixture-grade parsing — it reads the
 * markup the boards publish, and anything it cannot read is left out
 * rather than guessed at.
 */
export function extractFormFields(html: string): FormField[] {
  const fields: FormField[] = [];
  const fieldTag = /<(select|textarea)\b([^>]*)>([\s\S]*?)<\/\1\s*>|<input\b([^>]*)>/gi;
  let match: RegExpExecArray | null;
  while ((match = fieldTag.exec(html)) !== null) {
    const tag = (match[1] ?? "input").toLowerCase();
    const attrs = match[2] ?? match[4] ?? "";
    const name = /name\s*=\s*"([^"]*)"/i.exec(attrs)?.[1] ?? /id\s*=\s*"([^"]*)"/i.exec(attrs)?.[1] ?? "";
    if (!name) continue;
    const label = labelFor(html, attrs, match[3] ?? "");
    fields.push({
      name,
      label,
      kind: fieldKind(tag, attrs),
      required: /\brequired\b/i.test(attrs),
    });
  }
  return fields;
}
