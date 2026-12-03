// note-groups: turn free-form notes into groups, owners and actions. The
// Hermes Whiteboard pattern, as a deterministic parser: headings become
// groups, marked lines become actions with owners and due dates, and an
// action nobody owns is flagged instead of silently assigned. Meeting
// transcripts are not this module's job — the meeting companion
// (server/meetings/companion.ts) already records decisions, action items
// with owners and open questions from meetings, and the meeting-follow-up
// skill extracts them. Notes that look like meeting notes are refused
// here and pointed there.
export interface NoteItem {
  text: string;
  owner: string | null;
  due: string | null;
  done: boolean;
  action: boolean;
}

export interface NoteGroup {
  title: string;
  items: NoteItem[];
}

export interface GroupedNotes {
  groups: NoteGroup[];
  needsOwner: NoteItem[];
}

const MAX_LINE_CHARS = 500;
const MAX_GROUPS = 50;
const MAX_ITEMS = 500;

function headingOf(line: string): string | null {
  const hash = /^#{1,3}\s+(.+?)\s*$/.exec(line);
  if (hash) return hash[1]!;
  const topic = /^(?:topic|group|theme)\s*:\s*(.+?)\s*$/i.exec(line);
  if (topic) return topic[1]!;
  return null;
}

function isMeetingNotes(text: string): boolean {
  const lines = text.split(/\r?\n/).map((line) => line.trim().toLowerCase());
  const has = (prefix: string): boolean => lines.some((line) => line.startsWith(prefix));
  return has("attendees:") && (has("decisions:") || has("action items:") || has("transcript:"));
}

function ownerOf(text: string): { text: string; owner: string | null } {
  const marked = /(?:\(|\[)owner\s*:\s*([^)\]]+)(?:\)|\])/i.exec(text);
  if (marked) return { text: text.replace(marked[0], "").replace(/\s+/g, " ").trim(), owner: marked[1]!.trim() };
  const at = /(?:^|\s)@([A-Za-z][A-Za-z .'-]{0,39}?)(?:\s*[.,;:)]|$)/.exec(text);
  if (at) return { text: text.replace(at[0], " ").replace(/\s+/g, " ").trim(), owner: at[1]!.trim() };
  const prefix = /^([A-Z][A-Za-z .'-]{0,39}?)\s*:\s+(.+)$/.exec(text);
  if (prefix && !/^(todo|action|note|idea|question|decision)$/i.test(prefix[1]!)) {
    return { text: prefix[2]!.trim(), owner: prefix[1]!.trim() };
  }
  return { text, owner: null };
}

function dueOf(text: string): { text: string; due: string | null } {
  const marked = /(?:\(|\[)due\s*:\s*([^)\]]+)(?:\)|\])/i.exec(text);
  if (!marked) return { text, due: null };
  return { text: text.replace(marked[0], "").replace(/\s+/g, " ").trim(), due: marked[1]!.trim() };
}

function parseItem(raw: string): NoteItem | null {
  let line = raw.trim().replace(/^[-*•]\s+/, "");
  if (!line) return null;
  let done = false;
  const check = /^\[( |x|X)\]\s+/.exec(line);
  if (check) {
    done = check[1]!.toLowerCase() === "x";
    line = line.slice(check[0].length);
  }
  let action = done || check !== null;
  const marker = /^(todo|action)\s*:\s*/i.exec(line);
  if (marker) {
    action = true;
    line = line.slice(marker[0].length);
  }
  const withDue = dueOf(line);
  const withOwner = ownerOf(withDue.text);
  if (withOwner.owner) action = true;
  const text = withOwner.text.slice(0, MAX_LINE_CHARS);
  if (!text) return null;
  return { text, owner: withOwner.owner, due: withDue.due, done, action };
}

/**
 * Group notes under their headings; lines before the first heading land in
 * an "Ungrouped" group. Returns null for meeting notes — those belong to
 * the meeting companion, not here.
 */
export function groupNotes(text: string): GroupedNotes | null {
  if (isMeetingNotes(text)) return null;
  const groups: NoteGroup[] = [];
  let current: NoteGroup | null = null;
  const ensureCurrent = (): NoteGroup => {
    if (!current) {
      current = { title: "Ungrouped", items: [] };
      groups.push(current);
    }
    return current;
  };
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const heading = headingOf(line);
    if (heading) {
      if (groups.length >= MAX_GROUPS) continue;
      current = { title: heading.slice(0, 120), items: [] };
      groups.push(current);
      continue;
    }
    const item = parseItem(line);
    if (!item) continue;
    if (ensureCurrent().items.length >= MAX_ITEMS) continue;
    ensureCurrent().items.push(item);
  }
  const needsOwner = groups.flatMap((group) => group.items).filter((item) => item.action && !item.done && !item.owner);
  return { groups, needsOwner };
}

/** The grouped notes as Markdown: one section per group, owners and due dates inline. */
export function formatGroupedNotes(grouped: GroupedNotes): string {
  const parts: string[] = [];
  for (const group of grouped.groups) {
    if (group.items.length === 0) continue;
    parts.push(`## ${group.title}`);
    for (const item of group.items) {
      const box = item.action ? (item.done ? "- [x] " : "- [ ] ") : "- ";
      const owner = item.owner ? ` (${item.owner})` : "";
      const due = item.due ? ` — due ${item.due}` : "";
      parts.push(`${box}${item.text}${owner}${due}`);
    }
    parts.push("");
  }
  if (grouped.needsOwner.length > 0) {
    parts.push("## Needs an owner");
    for (const item of grouped.needsOwner) parts.push(`- ${item.text}`);
    parts.push("");
  }
  return parts.join("\n").trimEnd();
}
