import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { CompanyCockpit } from "../../../shared/company-cockpit.ts";
import { CompanyCockpitView } from "./CompanyCockpit";

const cockpit = (overrides: Partial<CompanyCockpit> = {}): CompanyCockpit => ({
  companyId: "co-shop",
  companyName: "Kumar Stores",
  mission: "Sell groceries to the neighbourhood and never run out of stock.",
  fieldLabel: "Shop / retail",
  customerPlural: "customers",
  needsYou: { approvals: 1, blocked: 1, openToolRequests: 0, unroutedMessages: 1 },
  departments: [
    {
      id: "dept-sales", name: "Sales & Stock", lead: "Store Lead",
      goal: "Sell today, never run out of stock.", status: "doing",
      currentWork: "Weekend offer: rice 25kg", doing: 1, done: 1, blocked: 0, goalProgress: 0.5,
      latest: "Marketing → Sales & Stock: Check stock for the weekend offer",
      kpiLabels: ["Today's sales (₹)", "Bills today"],
    },
    {
      id: "dept-fin", name: "Finance", lead: "Finance Lead",
      goal: "Cash in and out, reconciled daily.", status: "blocked",
      doing: 0, done: 0, blocked: 1, goalProgress: null, latest: null,
      kpiLabels: ["Cash in today"],
    },
  ],
  kpis: [
    { label: "Today's sales (₹)", hint: "Sales so far today", value: null },
    { label: "Bills today", hint: "Bills raised today", value: null },
  ],
  deployments: [{ projectName: "shop-site", url: "https://shop-preview.vercel.app", status: "READY", updatedAt: 1000 }],
  risks: ["Finance is blocked.", "1 draft waiting for approval."],
  watches: ["Stock below reorder point", "GST filing due"],
  meetingsRecorded: 0,
  firstGoal: "First weekend offer live.",
  firstGoalDueAt: null,
  nextStandupAt: 1_765_000_000_000,
  ...overrides,
});

describe("CompanyCockpitView", () => {
  it("renders live department counts and the needs-you strip", () => {
    const html = renderToStaticMarkup(<CompanyCockpitView cockpit={cockpit()} />);
    expect(html).toContain("Kumar Stores");
    expect(html).toContain("Approvals (1) · Blocked (1) · Tool requests (0) · Unrouted (1)");
    expect(html).toContain("Sales &amp; Stock");
    expect(html).toContain("Doing 1 · Done 1 · Blocked 0");
    expect(html).toContain("50% of handoffs done");
    expect(html).toContain("Finance");
    expect(html).toContain("No handoffs yet");
    expect(html).toContain("First goal: First weekend offer live.");
    expect(html).toContain("shop-preview.vercel.app");
    expect(html).toContain("READY");
    expect(html).toContain("Finance is blocked.");
  });

  it("shows a dash, never an invented figure, for KPIs with no data", () => {
    const html = renderToStaticMarkup(<CompanyCockpitView cockpit={cockpit()} />);
    expect(html).toContain("Today&#x27;s sales (₹)");
    expect(html).toContain("No data yet");
    expect(html).not.toMatch(/₹\s?\d/);
    expect(html).not.toMatch(/revenue/i);
  });

  it("collapses the needs strip when nothing needs the founder", () => {
    const html = renderToStaticMarkup(<CompanyCockpitView cockpit={cockpit({
      needsYou: { approvals: 0, blocked: 0, openToolRequests: 0, unroutedMessages: 0 },
      risks: [],
    })} />);
    expect(html).toContain("Nothing needs you right now.");
    expect(html).not.toContain("Risks");
  });
});
