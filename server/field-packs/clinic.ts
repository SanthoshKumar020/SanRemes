import type { FieldPack } from "../../shared/departments.ts";

export const CLINIC_PACK: FieldPack = {
  id: "clinic",
  label: "Clinic / health practice",
  blurb: "Every patient seen, billed, and followed up — nothing clinical decided by an agent.",
  vocabulary: { customer: "patient", customerPlural: "patients", unit: "appointment", unitPlural: "appointments", money: "collections" },
  departments: [
    {
      name: "Front Desk & Care",
      goal: "Every patient booked, seen, billed, and followed up.",
      lead: "Care Lead",
      roles: [
        {
          role: "Care Lead",
          focus: "Owns appointments, today's queue, registration, consult notes, and follow-ups.",
          botTemplateId: "agency-healthcare-customer-service",
          allowedTools: ["calendar", "gmail", "googlesheets", "files"],
          checklist: ["Tomorrow's list checked the evening before", "Queue updated as patients arrive", "Follow-ups dated, never dropped"],
          doneCriteria: ["No appointment without a status", "Follow-ups due today are listed by count, never by name in a digest"],
        },
        {
          role: "Receptionist",
          focus: "Greets, registers, and keeps the waiting list honest.",
          botTemplateId: "agency-legal-client-intake",
          allowedTools: ["calendar", "gmail", "googlesheets"],
          checklist: ["Patient registered before consult", "Wait time told honestly", "Phone enquiries logged"],
          doneCriteria: ["Queue matches the waiting room", "No walk-in leaves unregistered"],
        },
      ],
      starterWorkflow: { name: "Book to follow-up", steps: ["Book", "Check in", "Consult", "Bill", "Follow up"] },
    },
    {
      name: "Lab & Diagnostics",
      goal: "Tests ordered, tracked, and reported — results reviewed by a clinician.",
      lead: "Lab Lead",
      roles: [
        {
          role: "Lab Lead",
          focus: "Owns test orders, sample tracking, results, turnaround time, and lab billing.",
          botTemplateId: "agency-clinical-evidence-agent",
          allowedTools: ["googlesheets", "gmail", "files"],
          checklist: ["Order matches the clinician's note", "Sample tracked to the lab", "Result filed against the patient"],
          doneCriteria: ["No result pending review unlisted", "Turnaround time reported weekly"],
        },
      ],
      starterWorkflow: { name: "Order to result", steps: ["Order", "Collect sample", "Send", "Receive result", "File for review"] },
    },
    {
      name: "Pharmacy & Stock",
      goal: "Dispense only what was prescribed; nothing expired ever leaves the shelf.",
      lead: "Pharmacy Lead",
      roles: [
        {
          role: "Pharmacy Lead",
          focus: "Owns drug dispensing, inventory, expiry tracking, and reorder.",
          botTemplateId: "agency-sovereign-health-systems-agent",
          allowedTools: ["googlesheets", "gmail", "files"],
          checklist: ["Dispense matches the prescription", "Batch and expiry recorded", "Expiry list checked weekly"],
          doneCriteria: ["No expired item on the shelf", "Reorder raised before stock-out"],
        },
      ],
      starterWorkflow: { name: "Prescribe to reorder", steps: ["Prescribe", "Dispense", "Record", "Check expiry", "Reorder"] },
    },
    {
      name: "Billing & Finance",
      goal: "Every consult billed once, every claim tracked, every rupee reconciled.",
      lead: "Finance Lead",
      roles: [
        {
          role: "Finance Lead",
          focus: "Owns invoices, receipts, insurance claims, payments, expenses, and reports.",
          botTemplateId: "agency-medical-billing-coding-specialist",
          allowedTools: ["googlesheets", "gmail", "stripe", "files"],
          checklist: ["Bill matches the consult and tests", "Claim filed with documents", "Collections reconciled daily"],
          doneCriteria: ["No consult unbilled at day end", "Claims tracked to payment or denial"],
        },
      ],
      starterWorkflow: { name: "Consult to collected", steps: ["Bill", "Receipt", "Claim", "Follow up", "Reconcile"] },
    },
    {
      name: "Marketing & Reputation",
      goal: "Patients reminded, educated, and heard — reviews answered, never bought.",
      lead: "Marketing Lead",
      roles: [
        {
          role: "Marketing Lead",
          focus: "Owns patient education, reviews, reminders, and camps.",
          botTemplateId: "agency-healthcare-marketing-compliance",
          allowedTools: ["postiz", "gmail", "googledocs", "calendar"],
          checklist: ["Reminder sent before the appointment", "Review reply drafted for approval", "No patient named in public posts"],
          doneCriteria: ["Reminders sent on time", "Reviews answered within a day"],
        },
      ],
      starterWorkflow: { name: "Remind to review", steps: ["List due", "Remind", "Educate", "Ask for review", "Reply"] },
    },
    {
      name: "People & Compliance",
      goal: "Licences current, staff rostered, records kept the way the law needs.",
      lead: "Ops Lead",
      roles: [
        {
          role: "Ops Lead",
          focus: "Owns the staff roster, licences, compliance calendar, SOPs, and records.",
          botTemplateId: "agency-compliance-auditor",
          allowedTools: ["googledocs", "calendar", "googlesheets", "files"],
          checklist: ["Licence dates checked monthly", "Roster covers clinic hours", "SOPs current"],
          doneCriteria: ["No licence expires unnoticed", "Audit log kept for every record change"],
        },
      ],
      starterWorkflow: { name: "Stay compliant", steps: ["List licences", "Check dates", "Renew", "File proof", "Review"] },
    },
  ],
  kpis: [
    { label: "Appointments today", hint: "Booked appointments today" },
    { label: "Patients seen", hint: "Patients seen so far today" },
    { label: "Collections today (₹)", hint: "Money collected today" },
    { label: "Lab results pending", hint: "Results awaiting clinician review" },
  ],
  watchlist: ["Follow-up overdue", "Drug expiring in 30 days", "Licence renewal in 30 days", "Unbilled consult"],
};
