import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, describe, expect, it, vi } from "vitest";
import type { CompanyRecord } from "../../../shared/company";

vi.hoisted(() => {
  vi.stubGlobal("window", {});
});
vi.mock("@/state/store", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/state/store")>();
  return { ...original, useStore: () => ({ state: { ...original.initialState, bots: [], groups: [] }, dispatch: vi.fn() }) };
});
vi.mock("@/lib/company-client", () => ({
  connectAppUrl: vi.fn(),
  grantCompanyConnection: vi.fn(),
  resolveToolRequest: vi.fn(),
  revokeCompanyConnection: vi.fn(),
  updateCompany: vi.fn(),
  listWorkspaceProposals: vi.fn(async () => []),
}));
vi.mock("@/lib/connected-apps", () => ({
  preloadConnectedApps: vi.fn(async () => ({ services: {}, authoritative: true })),
}));

const { CompanyOverview } = await import("./CompanyOverview");
afterAll(() => vi.unstubAllGlobals());

const company: CompanyRecord = {
  id: "co", name: "Booking app", goal: "Ship it", packId: "software", status: "active",
  proposal: {
    mission: "Run a software company.",
    roles: [{ role: "Coordinator", focus: "Owns the mission." }],
    tools: [
      { slug: "github", label: "GitHub", required: true },
      { slug: "vercel", label: "Vercel", required: false },
    ],
    firstMilestone: "First version.",
  },
  workspaceRoot: "~/SanRemes/Companies/co-booking/",
  bots: [{ role: "Coordinator", botId: "b1" }],
  groupId: null,
  connections: [],
  toolRequests: [],
  audit: [],
  createdAt: 1,
  updatedAt: 1,
};

describe("CompanyOverview missing tools", () => {
  it("keeps a persistent strip for required tools left unconnected, with connect and skip", () => {
    const html = renderToStaticMarkup(createElement(CompanyOverview, { company, onChanged: vi.fn() }));
    expect(html).toContain("data-missing-tools");
    expect(html).toContain("Missing required tools");
    expect(html).toContain("Connect GitHub");
    expect(html).toContain("Skip for now");
    expect(html).not.toContain("Connect Vercel");
  });

  it("leads with Meet, Assign, Activity and Workspace CTAs", () => {
    const html = renderToStaticMarkup(createElement(CompanyOverview, { company, onChanged: vi.fn() }));
    const ctas = html.slice(html.indexOf("data-company-ctas"), html.indexOf("data-company-ctas") + 4000);
    expect(ctas).toContain("Meet the team");
    expect(ctas).toContain("Assign work");
    expect(ctas).toContain("View activity");
    expect(ctas).toContain("Workspace");
  });

  it("gives a blocked bot's Needs-you item one-click connect, fallback and skip", () => {
    const blocked: CompanyRecord = {
      ...company,
      toolRequests: [{ id: "req1", at: 2, app: "github", appLabel: "GitHub", botId: "b1", purpose: "open the PR", status: "open" }],
    };
    const html = renderToStaticMarkup(createElement(CompanyOverview, { company: blocked, onChanged: vi.fn() }));
    expect(html).toContain('data-blocker="req1"');
    expect(html).toContain("Connect GitHub");
    expect(html).toContain("Do this another way");
    expect(html).toContain(">Skip<");
  });

  it("offers one clear connect CTA when nothing is connected and no tool is required", () => {
    const optionalOnly: CompanyRecord = {
      ...company,
      proposal: { ...company.proposal, tools: [{ slug: "vercel", label: "Vercel", required: false }] },
    };
    const html = renderToStaticMarkup(createElement(CompanyOverview, { company: optionalOnly, onChanged: vi.fn() }));
    expect(html).toContain("data-no-connections");
    expect(html).toContain("No connections yet.");
    expect(html).toContain("Connect Vercel");
  });

  it("offers the free route first and the Apps route as advanced secondary", () => {
    const html = renderToStaticMarkup(createElement(CompanyOverview, { company, onChanged: vi.fn() }));
    expect(html).toContain('data-connect-path="free-mcp"');
    expect(html).toContain("Connect GitHub free");
    expect(html).toContain('data-connect-path="advanced"');
    expect(html).toContain("Advanced: connect GitHub in Apps");
  });

  it("labels a limited required tool safe to skip", () => {
    const limited: CompanyRecord = {
      ...company,
      packId: "small-business",
      proposal: { ...company.proposal, tools: [{ slug: "stripe", label: "Stripe", required: true }] },
    };
    const html = renderToStaticMarkup(createElement(CompanyOverview, { company: limited, onChanged: vi.fn() }));
    expect(html).toContain('data-tool-standing="limited"');
    expect(html).toContain("Limited: extra setup needed, safe to skip for now");
    expect(html).toContain("Connect Stripe");
    expect(html).not.toContain("Connect Stripe free");
  });

  it("drops the strip once the required tool is granted", () => {
    const granted: CompanyRecord = {
      ...company,
      connections: [{ app: "github", appLabel: "GitHub", allowedRoles: ["Coordinator"], grantedAt: 2 }],
    };
    const html = renderToStaticMarkup(createElement(CompanyOverview, { company: granted, onChanged: vi.fn() }));
    expect(html).not.toContain("data-missing-tools");
  });
});
