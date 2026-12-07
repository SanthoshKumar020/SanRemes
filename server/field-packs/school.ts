import type { FieldPack } from "../../shared/departments.ts";

export const SCHOOL_PACK: FieldPack = {
  id: "school",
  label: "School / coaching institute",
  blurb: "Enquiries to enrolments, classes taught, fees collected.",
  vocabulary: { customer: "student", customerPlural: "students", unit: "enrolment", unitPlural: "enrolments", money: "fees" },
  departments: [
    {
      name: "Admissions & Teaching",
      goal: "Every enquiry answered, every student placed in the right class.",
      lead: "Academic Lead",
      roles: [
        {
          role: "Academic Lead",
          focus: "Owns enquiries to enrolments, class lists, timetables, and teacher plans.",
          botTemplateId: "agency-corporate-training-designer",
          allowedTools: ["googlesheets", "calendar", "gmail", "googledocs"],
          checklist: ["Enquiry answered within a day", "Demo class scheduled", "Student placed after assessment"],
          doneCriteria: ["No enquiry without a next date", "Timetable published before the week"],
        },
        {
          role: "Teacher",
          focus: "Teaches the class and keeps the lesson plan honest.",
          botTemplateId: "study",
          allowedTools: ["googledocs", "googlesheets", "files", "web-search"],
          checklist: ["Lesson plan written before class", "Attendance marked", "Homework set and checked"],
          doneCriteria: ["Syllabus on track", "Every class has attendance"],
        },
      ],
      starterWorkflow: { name: "Enquire to enrolled", steps: ["Enquire", "Counsel", "Enrol", "Place in class", "Collect fee"] },
    },
    {
      name: "Student Services",
      goal: "Students and parents always know where they stand.",
      lead: "Student Lead",
      roles: [
        {
          role: "Student Lead",
          focus: "Owns attendance, welfare, parent communication, and activities.",
          botTemplateId: "agency-customer-service",
          allowedTools: ["gmail", "googlesheets", "calendar", "files"],
          checklist: ["Attendance chased the same day", "Parents told of tests a week ahead", "Concerns logged with a next step"],
          doneCriteria: ["No absence unchased", "Parents hear results before they ask"],
        },
      ],
      starterWorkflow: { name: "Attend to report", steps: ["Mark attendance", "Teach", "Test", "Report", "Follow up"] },
    },
    {
      name: "Marketing & Outreach",
      goal: "Fill the next batch with demo classes and results parents trust.",
      lead: "Marketing Lead",
      roles: [
        {
          role: "Marketing Lead",
          focus: "Owns campaigns, open days and demos, partner relations, and social content.",
          botTemplateId: "agency-social-media-strategist",
          allowedTools: ["postiz", "googledocs", "canva", "googlesheets", "web-search"],
          checklist: ["Demo class scheduled and promoted", "Results shared only with permission", "Post drafted and approved before it goes out"],
          doneCriteria: ["Demo classes run on schedule", "Enquiries counted per campaign"],
        },
      ],
      starterWorkflow: { name: "Demo to batch", steps: ["Plan demo", "Promote", "Run demo", "Follow up", "Enrol"] },
    },
    {
      name: "Finance",
      goal: "Fees invoiced, reminded, collected, and receipted — dues never drift.",
      lead: "Finance Lead",
      roles: [
        {
          role: "Finance Lead",
          focus: "Owns fees, invoices, dues and reminders, expenses, budgets, and pay runs.",
          botTemplateId: "agency-bookkeeper-controller",
          allowedTools: ["googlesheets", "gmail", "stripe", "files"],
          checklist: ["Invoice raised on enrolment", "Reminder sent before the due date", "Receipt issued on payment"],
          doneCriteria: ["Dues list current", "No fee overdue without a reminder sent"],
        },
      ],
      starterWorkflow: { name: "Raise fee to receipt", steps: ["Raise fee invoice", "Send reminder", "Record payment", "Report dues"] },
    },
    {
      name: "People & Compliance",
      goal: "Teachers rostered, affiliations current, records inspection-ready.",
      lead: "Ops Lead",
      roles: [
        {
          role: "Ops Lead",
          focus: "Owns the teacher roster, onboarding, training, licences and affiliations, and the compliance calendar.",
          botTemplateId: "agency-compliance-auditor",
          allowedTools: ["googledocs", "calendar", "googlesheets", "files"],
          checklist: ["Roster covers the timetable", "Affiliation dates checked monthly", "Teacher files complete"],
          doneCriteria: ["No class without a teacher", "No affiliation expires unnoticed"],
        },
      ],
      starterWorkflow: { name: "Stay ready", steps: ["List affiliations", "Check dates", "Renew", "File proof", "Review"] },
    },
    {
      name: "Knowledge & Exams",
      goal: "Curriculum, papers, and results — ready before the exam, not after.",
      lead: "Academic Ops Lead",
      roles: [
        {
          role: "Academic Ops Lead",
          focus: "Owns the curriculum, lesson plans, exam schedules, results, and SOPs.",
          botTemplateId: "agency-discovery-coach",
          allowedTools: ["googledocs", "googlesheets", "files"],
          checklist: ["Papers ready a week before the exam", "Results compiled within a week", "SOPs current"],
          doneCriteria: ["No exam without papers ready", "Results shared with parents on time"],
        },
      ],
      starterWorkflow: { name: "Teach to results", steps: ["Plan", "Teach", "Set papers", "Examine", "Report results"] },
    },
  ],
  kpis: [
    { label: "Enquiries (wk)", hint: "New enquiries this week" },
    { label: "Enrolments (mo)", hint: "New enrolments this month" },
    { label: "Fees collected (mo)", hint: "Fees collected this month" },
    { label: "Fees due (₹)", hint: "Fees still outstanding" },
  ],
  watchlist: ["Fee overdue more than 15 days", "Class below minimum strength", "Exam in 7 days, papers not ready"],
};
