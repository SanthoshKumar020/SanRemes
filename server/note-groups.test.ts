import { describe, expect, it } from "vitest";

import { formatGroupedNotes, groupNotes } from "./note-groups.ts";

const NOTES = `
# Launch plan
- [ ] Ship the landing page (owner: Santhoshkumar) (due: Friday)
- TODO: Write the launch post @Priya
- Decide the price

# Hiring
- Kavya: Reply to the recruiter
- [x] Send the resume (owner: Santhoshkumar)
- Book interview slot (due: Monday)
`;

const MEETING_NOTES = `
Attendees: Santhoshkumar, Priya
Decisions: Ship on Friday.
Action items: Priya to write the post.
Transcript: ...
`;

describe("note-groups", () => {
  it("groups lines under their headings", () => {
    const grouped = groupNotes(NOTES);
    expect(grouped?.groups.map((group) => group.title)).toEqual(["Launch plan", "Hiring"]);
    expect(grouped?.groups[0]?.items.map((item) => item.text)).toEqual([
      "Ship the landing page",
      "Write the launch post",
      "Decide the price",
    ]);
  });

  it("reads owners from markers, @mentions and name prefixes", () => {
    const grouped = groupNotes(NOTES);
    const items = grouped?.groups.flatMap((group) => group.items) ?? [];
    expect(items[0]).toMatchObject({ owner: "Santhoshkumar", due: "Friday", done: false, action: true });
    expect(items[1]).toMatchObject({ owner: "Priya", action: true });
    expect(items[3]).toMatchObject({ owner: "Kavya", text: "Reply to the recruiter", action: true });
    expect(items[2]).toMatchObject({ owner: null, action: false });
  });

  it("keeps done items and reads due dates", () => {
    const grouped = groupNotes(NOTES);
    const items = grouped?.groups.flatMap((group) => group.items) ?? [];
    expect(items[4]).toMatchObject({ text: "Send the resume", done: true, action: true });
    expect(items[5]).toMatchObject({ due: "Monday", owner: null, action: false });
  });

  it("flags actions nobody owns", () => {
    const grouped = groupNotes(NOTES);
    expect(grouped?.needsOwner.map((item) => item.text)).toEqual([]);
    const unowned = groupNotes("# Odds\n- TODO: File the expense claim\n- A plain note\n");
    expect(unowned?.needsOwner.map((item) => item.text)).toEqual(["File the expense claim"]);
  });

  it("puts lines before the first heading in Ungrouped", () => {
    const grouped = groupNotes("- Buy milk\n# Later\n- Call back\n");
    expect(grouped?.groups[0]).toMatchObject({ title: "Ungrouped" });
    expect(grouped?.groups[0]?.items.map((item) => item.text)).toEqual(["Buy milk"]);
  });

  it("refuses meeting notes and points at the companion instead", () => {
    expect(groupNotes(MEETING_NOTES)).toBeNull();
  });

  it("renders groups as Markdown with owners and due dates inline", () => {
    const grouped = groupNotes(NOTES);
    expect(grouped).not.toBeNull();
    const rendered = formatGroupedNotes(grouped!);
    expect(rendered).toContain("## Launch plan");
    expect(rendered).toContain("- [ ] Ship the landing page (Santhoshkumar) — due Friday");
    expect(rendered).toContain("- [x] Send the resume (Santhoshkumar)");
  });
});
