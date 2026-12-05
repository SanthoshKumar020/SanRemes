import { describe, expect, it } from "vitest";

import { boardUrl, extractFormFields, extractListings, prescreenForm, type FormField } from "./internship-scout.ts";

const GREENHOUSE_PAGE = `
<html><body>
<a href="https://boards.greenhouse.io/acme/jobs/1234567" data-location="Bengaluru, India">Data Engineer Intern</a>
<a href="https://boards.greenhouse.io/acme/jobs/1234568" data-location="Chennai, India">Software Engineer Intern</a>
<a href="https://boards.greenhouse.io/acme">About Acme</a>
<a href="https://boards.greenhouse.io/acme/jobs/1234567" data-location="Bengaluru, India">Data Engineer Intern</a>
</body></html>`;

const LEVER_PAGE = `
<html><body>
<a href="https://jobs.lever.co/acme/11111111-2222-3333-4444-555555555555" data-location="Remote">Backend Intern</a>
<a href="https://jobs.lever.co/acme/about">About</a>
</body></html>`;

const ASHBY_PAGE = `
<html><body>
<a href="https://jobs.ashbyhq.com/acme/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee" data-location="Bengaluru">Data Platform Intern</a>
</body></html>`;

const BLOCKED_FORM = `
<form>
<label for="name">Full name</label><input id="name" name="name" required>
<label for="cover">Cover letter</label><textarea id="cover" name="cover_letter" required></textarea>
<label for="hear">How did you hear about us?</label><select id="hear" name="how_heard" required><option>LinkedIn</option></select>
<label for="why">Why do you want this role?</label><textarea id="why" name="why_us" required></textarea>
<label for="auth">Are you authorized to work in India?</label><select id="auth" name="work_authorization" required><option>Yes</option></select>
<label for="portfolio">Portfolio URL</label><input id="portfolio" name="portfolio" placeholder="Portfolio URL">
</form>`;

const CLEAN_FORM = `
<form>
<label for="name">Full name</label><input id="name" name="name" required>
<label for="email">Email</label><input id="email" name="email" required>
<label for="resume">Resume</label><input id="resume" name="resume" type="file" required>
<label for="hear">How did you hear about us?</label><select id="hear" name="how_heard"><option>LinkedIn</option></select>
</form>`;

describe("internship-scout", () => {
  it("builds the public board URL for each board", () => {
    expect(boardUrl("greenhouse", "acme")).toBe("https://boards.greenhouse.io/acme");
    expect(boardUrl("lever", "acme")).toBe("https://jobs.lever.co/acme");
    expect(boardUrl("ashby", "acme")).toBe("https://jobs.ashbyhq.com/acme");
    expect(boardUrl("greenhouse", "/acme/")).toBe("https://boards.greenhouse.io/acme");
  });

  it("extracts Greenhouse listings, skips chrome links, collapses duplicates", () => {
    expect(extractListings("greenhouse", GREENHOUSE_PAGE)).toEqual([
      { title: "Data Engineer Intern", url: "https://boards.greenhouse.io/acme/jobs/1234567", location: "Bengaluru, India" },
      { title: "Software Engineer Intern", url: "https://boards.greenhouse.io/acme/jobs/1234568", location: "Chennai, India" },
    ]);
  });

  it("extracts Lever and Ashby listings by their job URL pattern", () => {
    expect(extractListings("lever", LEVER_PAGE)).toEqual([
      { title: "Backend Intern", url: "https://jobs.lever.co/acme/11111111-2222-3333-4444-555555555555", location: "Remote" },
    ]);
    expect(extractListings("ashby", ASHBY_PAGE)).toEqual([
      { title: "Data Platform Intern", url: "https://jobs.ashbyhq.com/acme/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee", location: "Bengaluru" },
    ]);
  });

  it("reads a form's fields with labels and required flags", () => {
    const fields = extractFormFields(BLOCKED_FORM);
    const cover = fields.find((field) => field.name === "cover_letter");
    expect(cover).toMatchObject({ label: "Cover letter", kind: "textarea", required: true });
    const portfolio = fields.find((field) => field.name === "portfolio");
    expect(portfolio).toMatchObject({ label: "Portfolio URL", required: false });
  });

  it("flags every blocker on a heavy form and refuses quick apply", () => {
    const result = prescreenForm(extractFormFields(BLOCKED_FORM));
    expect(result.quickApply).toBe(false);
    expect(result.blockers.map((blocker) => blocker.kind)).toEqual([
      "cover-letter",
      "how-did-you-hear",
      "essay",
      "work-authorization",
    ]);
    expect(result.estimatedMinutes).toBe(45);
  });

  it("passes a clean form as a quick apply", () => {
    const result = prescreenForm(extractFormFields(CLEAN_FORM));
    expect(result).toEqual({ blockers: [], quickApply: true, estimatedMinutes: 5 });
  });

  it("calls three or more required written answers a blocker", () => {
    const fields: FormField[] = [
      { name: "q1", label: "Favourite project", kind: "text", required: true },
      { name: "q2", label: "Hardest bug", kind: "text", required: true },
      { name: "q3", label: "A time you led", kind: "textarea", required: true },
    ];
    const result = prescreenForm(fields);
    expect(result.blockers.map((blocker) => blocker.kind)).toEqual(["written-answers"]);
    expect(result.quickApply).toBe(false);
  });

  it("ignores optional blockers entirely", () => {
    const fields: FormField[] = [
      { name: "cover_letter", label: "Cover letter", kind: "textarea", required: false },
      { name: "name", label: "Full name", kind: "text", required: true },
    ];
    expect(prescreenForm(fields).quickApply).toBe(true);
  });
});
