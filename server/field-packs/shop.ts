import type { FieldPack } from "../../shared/departments.ts";

export const SHOP_PACK: FieldPack = {
  id: "shop",
  label: "Shop / retail",
  blurb: "Sells today, never runs out of stock, closes the day reconciled.",
  vocabulary: { customer: "customer", customerPlural: "customers", unit: "bill", unitPlural: "bills", money: "sales" },
  departments: [
    {
      name: "Sales & Stock",
      goal: "Sell today, never run out of stock, know what moved.",
      lead: "Store Lead",
      roles: [
        {
          role: "Store Lead",
          focus: "Owns today's bills, top products, stock levels, and reorder flags.",
          botTemplateId: "agency-retail-customer-returns",
          allowedTools: ["googlesheets", "gmail", "files", "web-search"],
          checklist: ["Opening stock counted", "Low-stock list checked", "Day-end sales counted"],
          doneCriteria: ["Day-end digest written", "Cash, UPI, and card split reconciled"],
        },
        {
          role: "Sales Assistant",
          focus: "Serves customers, handles returns, and keeps the shelves right.",
          botTemplateId: "agency-customer-service",
          allowedTools: ["gmail", "googlesheets", "files"],
          checklist: ["Customer served and billed", "Return logged with reason", "Shelf gaps reported"],
          doneCriteria: ["Every sale has a bill", "Returns filed the same day"],
        },
      ],
      starterWorkflow: { name: "Open to close", steps: ["Open", "Sell", "Count cash", "Reorder low stock", "Close (day-end)"] },
    },
    {
      name: "Purchasing & Suppliers",
      goal: "Order before the shelf empties, pay only for what arrived.",
      lead: "Purchase Lead",
      roles: [
        {
          role: "Purchase Lead",
          focus: "Owns the supplier directory, payment terms, purchase orders, and supplier bills.",
          botTemplateId: "agency-accounts-payable-agent",
          allowedTools: ["googlesheets", "gmail", "files"],
          checklist: ["Low-stock items listed", "Purchase order raised", "Delivery checked against the order"],
          doneCriteria: ["Order received and counted", "Supplier bill matches the delivery"],
        },
      ],
      starterWorkflow: { name: "Check stock to paid", steps: ["Check stock", "Raise PO", "Receive", "Pay supplier"] },
    },
    {
      name: "Customers & Udhaar",
      goal: "Know who owes what, and collect it kindly and on time.",
      lead: "Customer Lead",
      roles: [
        {
          role: "Customer Lead",
          focus: "Owns the customer ledger, credit limits, udhaar collections, and reminders.",
          botTemplateId: "agency-customer-success-manager",
          allowedTools: ["googlesheets", "gmail", "files"],
          checklist: ["Ledger updated after every credit sale", "Overdue list reviewed weekly", "Reminder sent before it is overdue"],
          doneCriteria: ["No credit sale without a ledger entry", "Overdue accounts have a next date"],
        },
      ],
      starterWorkflow: { name: "Credit to collected", steps: ["Sell on credit", "Record", "Remind", "Collect", "Receipt"] },
    },
    {
      name: "Marketing & Promotions",
      goal: "Bring repeat customers in with offers that still make money.",
      lead: "Marketing Lead",
      roles: [
        {
          role: "Marketing Lead",
          focus: "Owns seasonal campaigns, discounts, pricing accuracy, and loyalty.",
          botTemplateId: "agency-social-media-strategist",
          allowedTools: ["postiz", "googledocs", "googlesheets", "canva", "web-search"],
          checklist: ["Offer priced with margin checked", "Post drafted and approved before it goes out", "Prices on the shelf match the offer"],
          doneCriteria: ["Offer live with correct prices", "Repeat customers counted after the offer"],
        },
      ],
      starterWorkflow: { name: "Offer to repeat visit", steps: ["Pick items", "Price it", "Draft the post", "Publish", "Measure"] },
    },
    {
      name: "Finance",
      goal: "Every rupee in or out is recorded, GST-ready, and reconciled daily.",
      lead: "Finance Lead",
      roles: [
        {
          role: "Finance Lead",
          focus: "Owns cash in and out by day, GST invoices, expenses, P&L, and the day-end digest.",
          botTemplateId: "agency-bookkeeper-controller",
          allowedTools: ["googlesheets", "gmail", "stripe", "files"],
          checklist: ["Bills totalled by payment mode", "Expenses logged with bills", "GST fields filled where needed"],
          doneCriteria: ["Day-end digest written", "Cash in hand matches the books"],
        },
      ],
      starterWorkflow: { name: "Bill to books", steps: ["Bill", "Record", "Reconcile", "File GST", "Report"] },
    },
    {
      name: "People & Store Ops",
      goal: "Staffed every hour the shop is open, licences current.",
      lead: "Ops Lead",
      roles: [
        {
          role: "Ops Lead",
          focus: "Owns the staff rota, store tasks, maintenance, and licence renewals.",
          botTemplateId: "ops",
          allowedTools: ["googlesheets", "calendar", "gmail", "files"],
          checklist: ["Rota covers opening hours", "Maintenance tasks listed", "Licence dates checked monthly"],
          doneCriteria: ["No hour uncovered", "No licence expires unnoticed"],
        },
      ],
      starterWorkflow: { name: "Week of running the shop", steps: ["Plan rota", "Open", "Serve", "Close", "Review"] },
    },
  ],
  kpis: [
    { label: "Today's sales (₹)", hint: "Sales so far today" },
    { label: "Bills today", hint: "Bills raised today" },
    { label: "UPI share", hint: "Share of sales paid by UPI" },
    { label: "Low-stock items", hint: "Items at or below reorder level" },
  ],
  watchlist: ["Stock below reorder point", "Item expiring in 7 days", "Udhaar overdue more than 30 days", "GST filing due"],
};
