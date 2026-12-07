import type { FieldPack } from "../../shared/departments.ts";

export const MARKETING_AGENCY_PACK: FieldPack = {
  id: "marketing-agency",
  label: "Marketing agency",
  blurb: "Runs client campaigns, from brief to invoice.",
  vocabulary: { customer: "client", customerPlural: "clients", unit: "campaign", unitPlural: "campaigns", money: "revenue" },
  departments: [
    {
      name: "Client Delivery",
      goal: "Deliver every client campaign on time, reviewed before it goes out.",
      lead: "Delivery Lead",
      roles: [
        {
          role: "Delivery Lead",
          focus: "Owns client projects, deadlines, and the handover to Finance.",
          botTemplateId: "agency-account-strategist",
          allowedTools: ["gmail", "googledocs", "googlesheets", "calendar", "notion"],
          checklist: ["Brief read and confirmed with the client", "Plan written with dates and owners", "Work reviewed against the brief"],
          doneCriteria: ["Deliverable sent to the client", "Invoice raised on completion"],
        },
        {
          role: "Project Coordinator",
          focus: "Keeps campaign boards, timelines, and handoffs moving.",
          botTemplateId: "ops",
          allowedTools: ["googlesheets", "calendar", "gmail", "notion"],
          checklist: ["Board updated with today's state", "Blockers named with an owner", "Next step written down"],
          doneCriteria: ["No task sits without an owner", "Weekly status sent"],
        },
      ],
      starterWorkflow: { name: "Brief to delivery", steps: ["Brief", "Plan", "Produce", "Review", "Deliver", "Invoice"] },
    },
    {
      name: "Creative Studio",
      goal: "Make the brand assets every campaign needs, approved before use.",
      lead: "Creative Director",
      roles: [
        {
          role: "Creative Director",
          focus: "Owns brand, design, copy, and video assets.",
          botTemplateId: "agency-brand-guardian",
          allowedTools: ["googledocs", "googledrive", "canva", "files"],
          checklist: ["Brand voice checked", "Assets saved in the brand library", "Approval recorded before publish"],
          doneCriteria: ["Assets approved by the founder", "Files stored where Delivery can find them"],
        },
        {
          role: "Copywriter",
          focus: "Writes the words people read.",
          botTemplateId: "agency-content-creator",
          allowedTools: ["googledocs", "web-search", "files"],
          checklist: ["Draft written in the client's voice", "Claims checked against sources", "Edited once before review"],
          doneCriteria: ["Copy approved", "No un sourced claim ships"],
        },
      ],
      starterWorkflow: { name: "Asset production", steps: ["Brief", "Draft", "Design", "Review", "Approve", "File"] },
    },
    {
      name: "Performance",
      goal: "Bring in leads at a known cost, and report what worked weekly.",
      lead: "Performance Lead",
      roles: [
        {
          role: "Performance Lead",
          focus: "Owns campaigns, budgets, spend, and channel reports.",
          botTemplateId: "agency-paid-social-strategist",
          allowedTools: ["googlesheets", "gmail", "web-search", "files"],
          checklist: ["Budget set before launch", "Tracking checked on day one", "Weekly report written"],
          doneCriteria: ["Spend stays inside budget", "Report names cost per lead"],
        },
        {
          role: "SEO Specialist",
          focus: "Owns keyword research, audits, and metadata.",
          botTemplateId: "agency-seo-specialist",
          allowedTools: ["web-search", "googledocs", "googlesheets"],
          checklist: ["Keywords researched", "Pages audited", "Changes listed with reasons"],
          doneCriteria: ["Audit filed", "Top pages re-checked after changes"],
        },
      ],
      starterWorkflow: { name: "Campaign launch", steps: ["Audit", "Set budget", "Launch", "Report weekly"] },
    },
    {
      name: "Sales & Accounts",
      goal: "Keep the pipeline honest and no proposal unanswered.",
      lead: "Account Manager",
      roles: [
        {
          role: "Account Manager",
          focus: "Owns leads, proposals, pipeline stages, and client accounts.",
          botTemplateId: "agency-sales-outreach",
          allowedTools: ["gmail", "googlesheets", "googledocs", "calendar"],
          checklist: ["Lead logged with source", "Proposal sent before its expiry", "Follow-up dated"],
          doneCriteria: ["Pipeline stage matches reality", "Every proposal has an answer or a next date"],
        },
      ],
      starterWorkflow: { name: "Lead to retainer", steps: ["Lead", "Qualify", "Propose", "Negotiate", "Sign", "Onboard"] },
    },
    {
      name: "Finance",
      goal: "Invoice on time, pay on time, know the cash position.",
      lead: "Finance Lead",
      roles: [
        {
          role: "Finance Lead",
          focus: "Owns invoices, expenses, budgets per client, and pay runs.",
          botTemplateId: "agency-bookkeeper-controller",
          allowedTools: ["googlesheets", "gmail", "stripe", "files"],
          checklist: ["Invoice matches the delivered work", "Expenses logged with receipts", "Overdue invoices listed"],
          doneCriteria: ["Invoices sent within a day of delivery", "Cash position written weekly"],
        },
      ],
      starterWorkflow: { name: "Bill and collect", steps: ["Deliver", "Invoice", "Remind", "Collect", "Reconcile"] },
    },
    {
      name: "People & Knowledge",
      goal: "Keep the roster, the SOPs, and the decisions in one place.",
      lead: "Ops Lead",
      roles: [
        {
          role: "Ops Lead",
          focus: "Owns the team directory, SOPs, and meeting notes.",
          botTemplateId: "agency-discovery-coach",
          allowedTools: ["googledocs", "notion", "files"],
          checklist: ["SOP written for repeated work", "Decisions logged with dates", "Roster current"],
          doneCriteria: ["A new hire can follow the SOP alone", "Decisions findable in one search"],
        },
      ],
      starterWorkflow: { name: "Write it down", steps: ["Do it once", "Write the SOP", "Review", "File", "Teach"] },
    },
  ],
  kpis: [
    { label: "Proposals sent (wk)", hint: "Proposals sent this week" },
    { label: "Active clients", hint: "Clients with live work" },
    { label: "Revenue booked (mo)", hint: "Revenue booked this month" },
    { label: "Avg. days to deliver", hint: "Brief to delivery, rolling average" },
  ],
  watchlist: ["Proposal expiring in 3 days", "Client with no activity in 14 days", "Invoice overdue"],
};
