/** The script a request is written in, judged by its own characters: Tamil (U+0B80–U+0BFF) and
 * Devanagari (U+0900–U+097F) for Hindi. Latin-script text, including romanised Tamil, has no
 * script to judge by and stays unrouted. */
export type RequestLanguage = "ta" | "hi";

const TAMIL = /[\u0B80-\u0BFF]/g;
const DEVANAGARI = /[\u0900-\u097F]/g;

function count(text: string, pattern: RegExp): number {
  return text.match(new RegExp(pattern.source, "g"))?.length ?? 0;
}

/** The script a request is mostly written in, or null when it has neither script or both in equal measure. */
export function detectRequestLanguage(text: string): RequestLanguage | null {
  const tamil = count(text, TAMIL);
  const hindi = count(text, DEVANAGARI);
  if (tamil === 0 && hindi === 0) return null;
  if (tamil === hindi) return null;
  return tamil > hindi ? "ta" : "hi";
}

/** The interface language a request routes to: the detected script's language, English otherwise. */
export function routeRequestLanguage(text: string): "ta" | "hi" | "en" {
  return detectRequestLanguage(text) ?? "en";
}
