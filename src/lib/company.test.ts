import { describe, expect, it } from "vitest";
import {
  COMPANY_PACKS,
  activeGrants,
  buildProposal,
  canRoleUseConnection,
  companyDefaultName,
  companyNextAction,
  companyPack,
  companySlug,
  companyToolStanding,
  coordinatorEntry,
  defaultWorkspaceDisplay,
  grantForApp,
  matchPack,
  missingRequiredTools,
  openToolRequests,
  splitCompanyTools,
  toolRequestText,
  toolRoles,
  workspaceFolderNeeded,
} from "./company";

describe("company packs", () => {
  it("ships exactly the five starter packs", () => {
    expect(COMPANY_PACKS.map((pack) => pack.id)).toEqual(["software", "data", "marketing", "student", "small-business"]);
  });

  it("gives the software pack five roles starting with the Coordinator", () => {
    expect(companyPack("software").roles.map((role) => role.role)).toEqual(["Coordinator", "Developer", "QA", "DevOps", "Designer"]);
    expect(companyPack("software").tools.map((entry) => entry.slug)).toContain("github");
  });

  it("gives the data pack four roles and Google Sheets first, BigQuery optional", () => {
    expect(companyPack("data").roles.map((role) => role.role)).toEqual(["Coordinator", "Data Engineer", "Analyst", "QA"]);
    expect(companyPack("data").tools[0]).toEqual({ slug: "googlesheets", label: "Google Sheets", required: true });
    expect(companyPack("data").tools.find((entry) => entry.slug === "bigquery")?.required).toBe(false);
  });

  it("gives the marketing pack five roles and Notion first, Analytics optional", () => {
    expect(companyPack("marketing").roles.map((role) => role.role)).toEqual(["Coordinator", "Strategist", "Copywriter", "Designer", "Analyst"]);
    expect(companyPack("marketing").tools[0]).toEqual({ slug: "notion", label: "Notion", required: true });
    expect(companyPack("marketing").tools.find((entry) => entry.slug === "googleanalytics")?.required).toBe(false);
  });

  it("gives the student pack four roles and Google Docs first", () => {
    expect(companyPack("student").roles.map((role) => role.role)).toEqual(["Resume Reviewer", "Study Planner", "Research Assistant", "Application Writer"]);
    expect(companyPack("student").tools[0]).toEqual({ slug: "googledocs", label: "Google Docs", required: true });
    expect(companyPack("student").blurb).toBeTruthy();
    expect(companyPack("student").firstMilestone).toBeTruthy();
  });

  it("gives the small-business pack four roles and Stripe first", () => {
    expect(companyPack("small-business").roles.map((role) => role.role)).toEqual(["Invoicing", "Social Media", "Bookkeeping Assistant", "Customer Support Writer"]);
    expect(companyPack("small-business").tools[0]).toEqual({ slug: "stripe", label: "Stripe", required: true });
    expect(companyPack("small-business").blurb).toBeTruthy();
    expect(companyPack("small-business").firstMilestone).toBeTruthy();
  });

  it("gives every role a focus line", () => {
    for (const pack of COMPANY_PACKS) {
      for (const role of pack.roles) expect(role.focus.trim()).toBeTruthy();
    }
  });

  it("marks exactly one required tool per pack", () => {
    for (const pack of COMPANY_PACKS) expect(pack.tools.filter((entry) => entry.required)).toHaveLength(1);
  });

  it("never requires an experimental or broken tool on first run", () => {
    for (const pack of COMPANY_PACKS) {
      for (const entry of pack.tools) {
        const standing = companyToolStanding(entry.slug);
        if (standing === "experimental" || standing === "broken") {
          expect(entry.required, `${pack.id}/${entry.slug}`).toBe(false);
        }
      }
    }
    expect(companyToolStanding("vercel")).toBe("experimental");
    expect(companyToolStanding("bigquery")).toBe("experimental");
    expect(companyToolStanding("googleanalytics")).toBe("experimental");
    expect(companyToolStanding("figma")).toBe("broken");
    expect(companyToolStanding("github")).toBeNull();
    expect(companyToolStanding("notion")).toBeNull();
  });

  it("labels every limited tool, including the limited required ones, safe to skip", () => {
    for (const slug of ["sentry", "slack", "googlesheets", "googledocs", "googledrive", "gmail", "stripe"]) {
      expect(companyToolStanding(slug), slug).toBe("limited");
    }
    const limitedRequired = COMPANY_PACKS.flatMap((pack) => pack.tools)
      .filter((entry) => entry.required && companyToolStanding(entry.slug) === "limited")
      .map((entry) => entry.slug);
    expect([...new Set(limitedRequired)].sort()).toEqual(["googledocs", "googlesheets", "stripe"]);
  });

  it("keeps Figma out of the software pack entirely, optional in marketing", () => {
    expect(companyPack("software").tools.map((entry) => entry.slug)).not.toContain("figma");
    expect(companyPack("marketing").tools.find((entry) => entry.slug === "figma")?.required).toBe(false);
  });
});

describe("companySlug and workspace folders", () => {
  it("slugs a name to folder-safe dashes", () => {
    expect(companySlug("Acme Tools!")).toBe("acme-tools");
    expect(companySlug("  spaced   name  ")).toBe("spaced-name");
    expect(companySlug("!!!")).toBe("company");
    expect(companySlug("a".repeat(60))).toHaveLength(40);
  });

  it("shows the default folder under ~/SanRemes/Companies", () => {
    expect(defaultWorkspaceDisplay("abc-123", "Acme Tools")).toBe("~/SanRemes/Companies/abc-123-acme-tools/");
  });

  it("asks software and data teams for a folder, and skips marketing, student and small-business", () => {
    expect(workspaceFolderNeeded("software")).toBe(true);
    expect(workspaceFolderNeeded("data")).toBe(true);
    expect(workspaceFolderNeeded("marketing")).toBe(false);
    expect(workspaceFolderNeeded("student")).toBe(false);
    expect(workspaceFolderNeeded("small-business")).toBe(false);
  });
});

describe("matchPack", () => {
  it("matches a data goal to the data pack", () => {
    expect(matchPack("Build a daily sales dashboard from our warehouse data")).toBe("data");
  });

  it("matches a marketing goal to the marketing pack", () => {
    expect(matchPack("Launch a social campaign for our new brand")).toBe("marketing");
  });

  it("matches a software goal to the software pack", () => {
    expect(matchPack("Build a web app for booking appointments")).toBe("software");
  });

  it("matches a student goal to the student pack", () => {
    expect(matchPack("Review my resume and plan my study schedule for the exams")).toBe("student");
  });

  it("matches a small-business goal to the small-business pack", () => {
    expect(matchPack("Send invoices and write social posts for my shop")).toBe("small-business");
  });

  it("still matches a social campaign to marketing, not small-business", () => {
    expect(matchPack("Launch a social campaign for our new brand")).toBe("marketing");
  });

  it("returns null when the goal matches no pack, so the person picks", () => {
    expect(matchPack("Help me think")).toBeNull();
  });
});

describe("buildProposal", () => {
  it("keeps the goal in the mission and copies the pack roster and tools", () => {
    const proposal = buildProposal("ship a booking app", "software");
    expect(proposal.mission).toContain("ship a booking app");
    expect(proposal.roles).toHaveLength(5);
    expect(proposal.tools.some((entry) => entry.slug === "github" && entry.required)).toBe(true);
    expect(proposal.firstMilestone).toBeTruthy();
  });

  it("does not share references with the pack, so edits stay local", () => {
    const proposal = buildProposal("ship a booking app", "software");
    proposal.roles.pop();
    expect(companyPack("software").roles).toHaveLength(5);
  });

  it("builds a proposal from the student pack with its four roles", () => {
    const proposal = buildProposal("review my resume", "student");
    expect(proposal.roles.map((role) => role.role)).toEqual(["Resume Reviewer", "Study Planner", "Research Assistant", "Application Writer"]);
    expect(proposal.tools.some((entry) => entry.slug === "googledocs" && entry.required)).toBe(true);
  });

  it("builds a proposal from the small-business pack with its four roles", () => {
    const proposal = buildProposal("send invoices for my shop", "small-business");
    expect(proposal.roles.map((role) => role.role)).toEqual(["Invoicing", "Social Media", "Bookkeeping Assistant", "Customer Support Writer"]);
    expect(proposal.tools.some((entry) => entry.slug === "stripe" && entry.required)).toBe(true);
  });
});

describe("companyDefaultName", () => {
  it("leads with the goal's first words", () => {
    expect(companyDefaultName("ship a booking app for vets", "software")).toContain("ship a booking app");
  });
});

describe("toolRequestText", () => {
  it("names the tool and the purpose, never a password", () => {
    expect(toolRequestText("GitHub", "open the PR")).toBe("I need GitHub to open the PR.");
  });
});

describe("toolRoles", () => {
  it("gives GitHub to the code seats only", () => {
    expect(toolRoles(companyPack("software"), "github")).toEqual(["Developer", "QA", "DevOps"]);
  });
  it("gives Figma to the Designer only", () => {
    expect(toolRoles(companyPack("software"), "figma")).toEqual(["Designer"]);
  });
  it("gives an unmapped tool to every seat", () => {
    expect(toolRoles(companyPack("data"), "slack")).toEqual(["Coordinator", "Data Engineer", "Analyst", "QA"]);
  });
  it("gives Stripe to the invoicing and bookkeeping seats only", () => {
    expect(toolRoles(companyPack("small-business"), "stripe")).toEqual(["Invoicing", "Bookkeeping Assistant"]);
  });
  it("gives Google Sheets to the bookkeeping seats in the small-business pack and the data seats in the data pack", () => {
    expect(toolRoles(companyPack("small-business"), "googlesheets")).toEqual(["Invoicing", "Bookkeeping Assistant"]);
    expect(toolRoles(companyPack("data"), "googlesheets")).toEqual(["Data Engineer", "Analyst"]);
  });
});

describe("connection grants", () => {
  const grant = { app: "github", appLabel: "GitHub", allowedRoles: ["Developer", "QA"], grantedAt: 1 };
  it("lets a named role use a live grant", () => {
    expect(canRoleUseConnection(grant, "Developer")).toBe(true);
  });
  it("refuses a role the grant does not name", () => {
    expect(canRoleUseConnection(grant, "Designer")).toBe(false);
  });
  it("refuses every role once revoked", () => {
    expect(canRoleUseConnection({ ...grant, revokedAt: 2 }, "Developer")).toBe(false);
  });
  it("lists only live grants and finds one by app", () => {
    const company = { connections: [grant, { ...grant, app: "slack", appLabel: "Slack", revokedAt: 2 }] };
    expect(activeGrants(company)).toHaveLength(1);
    expect(grantForApp(company, "github")?.app).toBe("github");
    expect(grantForApp(company, "slack")).toBeUndefined();
  });
});

describe("overview helpers", () => {
  const proposal = buildProposal("ship a booking app", "software");
  const base = {
    status: "active" as const,
    packId: "software" as const,
    workspaceRoot: "~/SanRemes/Companies/x/",
    proposal,
    connections: [{ app: "github", appLabel: "GitHub", allowedRoles: ["Developer"], grantedAt: 1 }],
    toolRequests: [] as Array<{ id: string; at: number; app: string; appLabel: string; botId: string; purpose: string; status: "open" | "skipped" }>,
  };

  it("splits required tools from the optional ones that never block setup", () => {
    const { required, optional } = splitCompanyTools(proposal.tools);
    expect(required.map((entry) => entry.slug)).toEqual(["github"]);
    expect(optional.map((entry) => entry.slug)).toContain("vercel");
  });

  it("finds the Coordinator seat, falling back to the first bot", () => {
    expect(coordinatorEntry({ bots: [{ role: "Developer", botId: "d" }, { role: "Coordinator", botId: "c" }] })?.botId).toBe("c");
    expect(coordinatorEntry({ bots: [{ role: "Developer", botId: "d" }] })?.botId).toBe("d");
    expect(coordinatorEntry({ bots: [] })).toBeUndefined();
  });

  it("counts only open tool requests as blockers", () => {
    const company = { toolRequests: [
      { ...base.toolRequests[0], id: "1", at: 1, app: "github", appLabel: "GitHub", botId: "d", purpose: "open the PR", status: "open" as const },
      { ...base.toolRequests[0], id: "2", at: 2, app: "slack", appLabel: "Slack", botId: "d", purpose: "post", status: "skipped" as const },
    ] };
    expect(openToolRequests(company).map((request) => request.id)).toEqual(["1"]);
  });

  it("names a required tool with no live grant as missing", () => {
    expect(missingRequiredTools(base)).toEqual([]);
    expect(missingRequiredTools({ ...base, connections: [] }).map((entry) => entry.slug)).toEqual(["github"]);
    expect(missingRequiredTools({ ...base, connections: [{ ...base.connections[0]!, revokedAt: 2 }] })).toHaveLength(1);
  });

  it("picks one next action, blockers first and meeting the team last", () => {
    expect(companyNextAction(base)).toEqual({ kind: "meet-team" });
    expect(companyNextAction({ ...base, connections: [] })).toMatchObject({ kind: "connect-required" });
    expect(companyNextAction({ ...base, workspaceRoot: undefined, connections: [] })).toEqual({ kind: "bind-folder" });
    expect(companyNextAction({ ...base, status: "accepted", workspaceRoot: undefined })).toEqual({ kind: "finish-setup" });
    expect(companyNextAction({ ...base, toolRequests: [{ id: "1", at: 1, app: "github", appLabel: "GitHub", botId: "d", purpose: "open the PR", status: "open" }] }))
      .toEqual({ kind: "needs-you" });
  });

  it("never asks a marketing company for a workspace folder", () => {
    const marketing = { ...base, packId: "marketing" as const, workspaceRoot: undefined, proposal: buildProposal("launch it", "marketing"),
      connections: [{ app: "notion", appLabel: "Notion", allowedRoles: ["Analyst"], grantedAt: 1 }] };
    expect(companyNextAction(marketing)).toEqual({ kind: "meet-team" });
  });
});
