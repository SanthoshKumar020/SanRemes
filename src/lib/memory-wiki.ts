/** One nyx fact, as the wiki reads it back from GET /api/nyx/facts. */
export interface MemoryWikiFact {
  id: string;
  subject: string;
  predicate: string;
  value: string;
  source: string;
  capturedAt: number;
}

export interface MemoryWikiSubject {
  name: string;
  facts: MemoryWikiFact[];
}

export interface MemoryWikiDay {
  date: string;
  facts: MemoryWikiFact[];
}

export interface MemoryWikiData {
  subjects: MemoryWikiSubject[];
  days: MemoryWikiDay[];
}

function dayOf(capturedAt: number): string {
  return new Date(capturedAt).toISOString().slice(0, 10);
}

function newestFirst(a: MemoryWikiFact, b: MemoryWikiFact): number {
  return b.capturedAt - a.capturedAt || a.id.localeCompare(b.id);
}

/**
 * Groups facts into subject pages and daily logs. The wiki reads the memory
 * that already exists — it stores nothing of its own, so an empty store
 * groups into empty pages and the view says so.
 */
export function buildMemoryWiki(facts: readonly MemoryWikiFact[]): MemoryWikiData {
  const bySubject = new Map<string, MemoryWikiFact[]>();
  const byDay = new Map<string, MemoryWikiFact[]>();
  for (const fact of facts) {
    const subjectFacts = bySubject.get(fact.subject) ?? [];
    subjectFacts.push(fact);
    bySubject.set(fact.subject, subjectFacts);
    const day = dayOf(fact.capturedAt);
    const dayFacts = byDay.get(day) ?? [];
    dayFacts.push(fact);
    byDay.set(day, dayFacts);
  }
  const subjects = [...bySubject.entries()]
    .map(([name, subjectFacts]) => ({ name, facts: [...subjectFacts].sort(newestFirst) }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const days = [...byDay.entries()]
    .map(([date, dayFacts]) => ({ date, facts: [...dayFacts].sort(newestFirst) }))
    .sort((a, b) => b.date.localeCompare(a.date));
  return { subjects, days };
}

/** The facts a search keeps: every token must appear in subject, predicate or value. */
export function filterMemoryWikiFacts(facts: readonly MemoryWikiFact[], query: string): MemoryWikiFact[] {
  const tokens = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return [...facts];
  return facts.filter((fact) => {
    const haystack = `${fact.subject} ${fact.predicate} ${fact.value}`.toLowerCase();
    return tokens.every((token) => haystack.includes(token));
  });
}
