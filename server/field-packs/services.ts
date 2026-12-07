import type { FieldPack } from "../../shared/departments.ts";

export const SERVICES_PACK: FieldPack = {
  id: "services",
  label: "Services / consultancy",
  blurb: "Jobs booked, delivered, and paid for — salon, repair, consultancy, or agency of one.",
  vocabulary: { customer: "client", customerPlural: "clients", unit: "job", unitPlural: "jobs", money: "collections" },
  departments: [
    {
      name: "Bookings & Delivery",
      goal: "Every job scheduled, done, and handed over cleanly.",
      lead: "Service Lead",
      roles: [
        {
          role: "Service Lead",
          focus: "Owns appointments and jobs, today's schedule, job cards, and handover.",
          botTemplateId: "ops",
          allowedTools: ["calendar", "gmail", "googlesheets", "files"],
          checklist: ["Job card written before the visit", "Work checked against the card", "Handover note written"],
          doneCriteria: ["Job completed and handed over", "No job without a next date"],
        },
      ],
      starterWorkflow: { name: "Book to handover", steps: ["Book", "Prepare", "Deliver", "Check", "Hand over"] },
    },
    {
      name: "Clients & Sales",
      goal: "Quotes out fast, follow-ups never dropped, clients kept.",
      lead: "Sales Lead",
      roles: [
        {
          role: "Sales Lead",
          focus: "Owns leads, quotes and proposals, client accounts, and follow-ups.",
          botTemplateId: "agency-sales-outreach",
          allowedTools: ["gmail", "googledocs", "googlesheets", "calendar"],
          checklist: ["Quote sent within a day of asking", "Follow-up dated on every lead", "Price matches the rate card"],
          doneCriteria: ["No quote without an answer or a next date", "Client list current"],
        },
      ],
      starterWorkflow: { name: "Lead to booked job", steps: ["Lead", "Quote", "Follow up", "Book", "Deliver"] },
    },
    {
      name: "Marketing",
      goal: "Reviews and referrals that bring the next client in.",
      lead: "Marketing Lead",
      roles: [
        {
          role: "Marketing Lead",
          focus: "Owns social, reviews, referrals, and local listings.",
          botTemplateId: "agency-social-media-strategist",
          allowedTools: ["postiz", "googledocs", "canva", "web-search", "googlesheets"],
          checklist: ["Post drafted and approved before it goes out", "Reviews checked weekly", "Listings match the real service"],
          doneCriteria: ["No review unanswered for a week", "Referrals asked for after good work"],
        },
      ],
      starterWorkflow: { name: "Work to word of mouth", steps: ["Deliver", "Ask for review", "Share", "Refer", "Repeat"] },
    },
    {
      name: "Finance",
      goal: "Invoiced on delivery, dues chased, books straight.",
      lead: "Finance Lead",
      roles: [
        {
          role: "Finance Lead",
          focus: "Owns invoices, expenses, dues, and P&L.",
          botTemplateId: "agency-bookkeeper-controller",
          allowedTools: ["googlesheets", "gmail", "stripe", "files"],
          checklist: ["Invoice sent on delivery", "Expenses logged", "Dues listed weekly"],
          doneCriteria: ["No delivered job uninvoiced", "Cash position written weekly"],
        },
      ],
      starterWorkflow: { name: "Deliver to paid", steps: ["Deliver", "Invoice", "Remind", "Collect", "Reconcile"] },
    },
    {
      name: "People & Knowledge",
      goal: "Whoever helps — staff or freelancer — works from the same SOPs.",
      lead: "Ops Lead",
      roles: [
        {
          role: "Ops Lead",
          focus: "Owns staff and freelancers, SOPs, checklists, and the decisions log.",
          botTemplateId: "agency-discovery-coach",
          allowedTools: ["googledocs", "notion", "files"],
          checklist: ["SOP written for repeated work", "Decisions logged", "Roster current"],
          doneCriteria: ["A helper can follow the SOP alone", "Decisions findable in one search"],
        },
      ],
      starterWorkflow: { name: "Write it down", steps: ["Do it once", "Write the SOP", "Review", "File", "Teach"] },
    },
  ],
  kpis: [
    { label: "Jobs today", hint: "Jobs scheduled today" },
    { label: "Quotes sent (wk)", hint: "Quotes sent this week" },
    { label: "Collections (mo)", hint: "Money collected this month" },
    { label: "Repeat-client rate", hint: "Share of clients who came back" },
  ],
  watchlist: ["Quote expiring", "Job overdue", "Client with no follow-up in 14 days"],
};
