// Comment-keyword lead magnets: viewer comments a keyword, gets a free pack.
// Original SanRemes implementation. Sending always needs founder approval.
export interface LeadMagnet { keyword: string; title: string; packUrl: string; promise: string; }
export const LEAD_MAGNETS: LeadMagnet[] = [
  { keyword: "AUDIT", title: "Free automation audit", packUrl: "https://santhoshkumar020.github.io/sanremes-website/", promise: "We map your repetitive work and show what an AI employee can draft first." },
  { keyword: "PACK", title: "10 AI employee starter prompts", packUrl: "https://santhoshkumar020.github.io/sanremes-website/services.html", promise: "Ten copy-ready prompts for support, sales, finance and ops drafts." },
  { keyword: "VIDEO", title: "UGC presenter video checklist", packUrl: "https://santhoshkumar020.github.io/sanremes-website/", promise: "Hook, same-face clips, captions, audio check, AI disclosure." },
  { keyword: "STUDENT", title: "Student project guidance list", packUrl: "https://santhoshkumar020.github.io/sanremes-website/", promise: "Build-with-you project ideas you can defend in viva." },
];
export function matchKeyword(comment: string): LeadMagnet | null {
  const word = comment.trim().toUpperCase().replace(/[^A-Z ]/g, "").split(/\s+/)[0];
  return LEAD_MAGNETS.find((m) => m.keyword === word) ?? null;
}
export function draftReply(m: LeadMagnet): { text: string; approvalRequired: true } {
  return { text: `Thanks! Here is your free ${m.title}: ${m.packUrl} — ${m.promise} Want us to set it up for your business? Reply AUDIT.`, approvalRequired: true };
}
// Carousel listicle: 10 ideas, one per slide, keyword CTA on last slide.
export function carouselSlides(topic: string, ideas: string[], keyword: string): string[] {
  if (ideas.length !== 10) throw new Error("carousel needs exactly 10 ideas");
  return [`${topic} — 10 ideas`, ...ideas.map((s, i) => `${i + 1}. ${s}`), `Comment "${keyword}" for the free pack`];
}
