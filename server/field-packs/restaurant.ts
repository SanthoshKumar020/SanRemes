import type { FieldPack } from "../../shared/departments.ts";

export const RESTAURANT_PACK: FieldPack = {
  id: "restaurant",
  label: "Restaurant / café",
  blurb: "Full tables, a kitchen that keeps up, and food cost under control.",
  vocabulary: { customer: "diner", customerPlural: "diners", unit: "cover", unitPlural: "covers", money: "sales" },
  departments: [
    {
      name: "Kitchen & Service",
      goal: "Every ticket out on time, every table turned without rushing a diner.",
      lead: "Head Chef",
      roles: [
        {
          role: "Head Chef",
          focus: "Owns the menu, prep lists, ticket times, and service notes.",
          botTemplateId: "ops",
          allowedTools: ["googlesheets", "googledocs", "files"],
          checklist: ["Prep list written before service", "Tickets timed and tracked", "Wastage noted per service"],
          doneCriteria: ["Prep done before doors open", "Ticket times reported after service"],
        },
        {
          role: "Floor Lead",
          focus: "Owns reservations, seating, service standards, and table turnover.",
          botTemplateId: "agency-hospitality-guest-services",
          allowedTools: ["calendar", "gmail", "googlesheets", "files"],
          checklist: ["Reservations confirmed", "Tables set before service", "Complaints logged with a next step"],
          doneCriteria: ["No reservation lost", "Every complaint has an owner"],
        },
      ],
      starterWorkflow: { name: "Plan menu to close", steps: ["Plan menu", "Prep", "Service", "Close", "Review tickets"] },
    },
    {
      name: "Menu & Inventory",
      goal: "Know the food cost of every plate, and never run out mid-service.",
      lead: "Inventory Lead",
      roles: [
        {
          role: "Inventory Lead",
          focus: "Owns stock, supplier orders, wastage, expiry, and recipe costing.",
          botTemplateId: "agency-finance-tracker",
          allowedTools: ["googlesheets", "gmail", "files"],
          checklist: ["Stock counted weekly", "Recipes costed", "Supplier orders checked on arrival"],
          doneCriteria: ["Food cost % reported weekly", "No menu item stocked out without a substitute"],
        },
      ],
      starterWorkflow: { name: "Count to costed menu", steps: ["Count stock", "Cost menu", "Order", "Receive", "Check wastage"] },
    },
    {
      name: "Customers & Reviews",
      goal: "Every diner heard, every review answered within a day.",
      lead: "Guest Lead",
      roles: [
        {
          role: "Guest Lead",
          focus: "Owns reservations, loyalty, online reviews and replies, and feedback.",
          botTemplateId: "agency-customer-service",
          allowedTools: ["gmail", "googlesheets", "web-search", "files"],
          checklist: ["Reviews checked daily", "Reply drafted for approval", "Feedback logged, not just read"],
          doneCriteria: ["No review unreplied for more than a day", "Repeat diners counted monthly"],
        },
      ],
      starterWorkflow: { name: "Visit to return visit", steps: ["Reserve", "Serve", "Ask", "Reply", "Invite back"] },
    },
    {
      name: "Marketing & Promotions",
      goal: "Fill the quiet hours with offers that still make money.",
      lead: "Marketing Lead",
      roles: [
        {
          role: "Marketing Lead",
          focus: "Owns social posts, offers, events, and delivery-platform listings.",
          botTemplateId: "agency-social-media-strategist",
          allowedTools: ["postiz", "googledocs", "canva", "googlesheets", "web-search"],
          checklist: ["Offer priced with food cost checked", "Post drafted and approved before it goes out", "Listings match the live menu"],
          doneCriteria: ["Offer live with correct prices", "Covers counted against the offer"],
        },
      ],
      starterWorkflow: { name: "Offer to full tables", steps: ["Pick dishes", "Price it", "Draft the post", "Publish", "Measure"] },
    },
    {
      name: "Finance",
      goal: "Daily sales reconciled, food and labour cost watched weekly.",
      lead: "Finance Lead",
      roles: [
        {
          role: "Finance Lead",
          focus: "Owns daily sales, payment mix, food and labour cost, P&L, and the day-end report.",
          botTemplateId: "agency-bookkeeper-controller",
          allowedTools: ["googlesheets", "gmail", "stripe", "files"],
          checklist: ["Sales totalled by payment mode", "Food cost % computed weekly", "Supplier bills matched"],
          doneCriteria: ["Day-end report written", "Cash in hand matches the books"],
        },
      ],
      starterWorkflow: { name: "Serve to books", steps: ["Sell", "Record", "Reconcile", "Cost", "Report"] },
    },
    {
      name: "People & Compliance",
      goal: "Rota covers the rush, licences current, hygiene checklists done.",
      lead: "Ops Lead",
      roles: [
        {
          role: "Ops Lead",
          focus: "Owns the staff rota, training, FSSAI and food licences, and hygiene checklists.",
          botTemplateId: "agency-compliance-auditor",
          allowedTools: ["googlesheets", "calendar", "googledocs", "files"],
          checklist: ["Rota covers peak hours", "Hygiene checklist signed daily", "Licence dates checked monthly"],
          doneCriteria: ["No peak hour understaffed", "No licence expires unnoticed"],
        },
      ],
      starterWorkflow: { name: "Week of service", steps: ["Plan rota", "Train", "Serve", "Clean", "Review"] },
    },
  ],
  kpis: [
    { label: "Covers today", hint: "Diners served today" },
    { label: "Avg. bill (₹)", hint: "Average bill per cover" },
    { label: "Food cost % (wk)", hint: "Food cost as a share of sales, this week" },
    { label: "Latest rating", hint: "Most recent review rating" },
  ],
  watchlist: ["Food cost % above target", "Negative review unreplied more than 24 hours", "Stock-out on a menu item", "Licence renewal due"],
};
