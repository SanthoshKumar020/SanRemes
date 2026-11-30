// Scores one role 1–5 against the stored CV, in the shape career-ops uses: scan a board,
// score each role before applying, tailor for the good matches, track the rest. The pattern
// is adapted from career-ops (MIT — see THIRD_PARTY_NOTICES.md); this implementation is
// SanRemes's own. A score never adds a skill, employer, salary or certificate: it only
// counts what the CV already says against what the posting lists.
import type { JobsJob, JobsProfile } from "../shared/jobs.ts";

/** Only roles at or above this score are applied on their own; lower scores stay listed for approval. */
export const MIN_APPLY_SCORE = 3;

export type RoleScore = 1 | 2 | 3 | 4 | 5;

export interface RoleScoreResult {
  score: RoleScore;
  /** Profile skills the posting lists, in profile order. */
  matched: string[];
  /** Posting keywords no profile skill covers. */
  missing: string[];
  /** Plain-words reasons, most important first. */
  reasons: string[];
}

type ScoreInputProfile = Pick<JobsProfile, "skills" | "title" | "location">;
type ScoreInputJob = Pick<JobsJob, "title" | "location" | "jdKeywords" | "jdText">;

const clean = (values: readonly string[]): string[] => {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const value of values) {
    const trimmed = value.trim();
    if (!trimmed) continue;
    const lower = trimmed.toLowerCase();
    if (seen.has(lower)) continue;
    seen.add(lower);
    out.push(trimmed);
  }
  return out;
};

/** Words worth comparing in a title or location: short words ("of", "in") never match on their own. */
function contentWords(text: string): string[] {
  return text.toLowerCase().split(/[^a-z0-9]+/u).filter((word) => word.length >= 3);
}

function sharesWord(a: string, b: string): boolean {
  const aWords = new Set(contentWords(a));
  return contentWords(b).some((word) => aWords.has(word));
}

function band(ratio: number): RoleScore {
  if (ratio >= 0.8) return 5;
  if (ratio >= 0.6) return 4;
  if (ratio >= 0.4) return 3;
  if (ratio >= 0.2) return 2;
  return 1;
}

/** Scores one role against the CV: keyword overlap sets the band, a title that names a different kind of work drops it one step. */
export function scoreRole(profile: ScoreInputProfile, job: ScoreInputJob): RoleScoreResult {
  const keywords = clean(job.jdKeywords ?? []);
  const wanted = keywords.length
    ? keywords
    : clean(profile.skills.filter((skill) => skill.trim() && (job.jdText ?? "").toLowerCase().includes(skill.trim().toLowerCase())));
  const matched = profile.skills.filter((skill) => wanted.some((keyword) => keyword.trim().toLowerCase() === skill.trim().toLowerCase()));
  const missing = wanted.filter((keyword) => !matched.some((skill) => skill.trim().toLowerCase() === keyword.toLowerCase()));
  const reasons: string[] = [];
  let score: RoleScore;
  if (!wanted.length) {
    score = 3;
    reasons.push("The posting lists no skills to match.");
  } else {
    score = band(matched.length / wanted.length);
    reasons.push(`Matches ${matched.length} of ${wanted.length} listed skills.`);
  }
  if (missing.length) reasons.push(`Missing: ${missing.slice(0, 5).join(", ")}${missing.length > 5 ? ` and ${missing.length - 5} more` : ""}.`);
  const profileTitle = profile.title?.trim() ?? "";
  if (profileTitle && job.title.trim() && !sharesWord(profileTitle, job.title)) {
    score = Math.max(1, score - 1) as RoleScore;
    reasons.push("The title does not mention your current title.");
  }
  const profileLocation = profile.location?.trim() ?? "";
  if (profileLocation && job.location?.trim() && !sharesWord(profileLocation, job.location)) {
    reasons.push("The location does not match your location.");
  }
  return { score, matched, missing, reasons: reasons.slice(0, 5) };
}
