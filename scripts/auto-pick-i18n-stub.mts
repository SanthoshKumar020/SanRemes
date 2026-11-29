// Stand-in for the client-only "@/lib/i18n" import in src/lib/ready-bots.ts, used only so the
// auto-pick catalog generator can read the ready-made bot list. The generator never calls the
// translation helpers: it only reads READY_BOTS data, whose text is plain English.
export const t = (key: string): string => key;

export function tFromServer(key: string | undefined, fallback: string | undefined): string | undefined {
  return fallback ?? key;
}
