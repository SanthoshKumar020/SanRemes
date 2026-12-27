/**
 * Plans, prices and what each plan unlocks. Prices are shown per country
 * (India INR, UK GBP, Europe EUR, rest USD); checkout is not open yet and
 * nothing here charges anyone. The database row (supabase/migrations) is the source of truth for
 * a person's plan — this module only interprets it.
 */

export type PlanId = "free" | "pro" | "founder";

export interface Plan {
  id: PlanId;
  name: string;
  /** Monthly price in INR; 0 for Free, null for the one-time Founder plan. */
  monthlyInr: number | null;
  /** Yearly price in INR, when the plan is sold by the year. */
  yearlyInr: number | null;
  /** One-time price in INR, when the plan is sold once. */
  oneTimeInr: number | null;
  /** How many of this plan will ever be sold; null means no cap. */
  seatCap: number | null;
  tagline: string;
  features: readonly string[];
}

export const TRIAL_DAYS = 14;

export const PLANS: readonly Plan[] = [
  {
    id: "free",
    name: "Free",
    monthlyInr: 0,
    yearlyInr: 0,
    oneTimeInr: null,
    seatCap: null,
    tagline: "Your team of bots on this computer, with the free local AI.",
    features: [
      "SanRemes LLM (free, local) as the default AI",
      "Bots, chats and files stay on this computer",
      "Bring your own AI key or sign-in",
      "No account needed",
    ],
  },
  {
    id: "pro",
    name: "Pro",
    monthlyInr: 399,
    yearlyInr: 2_999,
    oneTimeInr: null,
    seatCap: null,
    tagline: "Everything in Free, plus the account features.",
    features: [
      "Everything in Free",
      "Account sign-in and profile sync",
      "Priority access to new features",
      "Support from the founder",
    ],
  },
  {
    id: "founder",
    name: "Founder Lifetime",
    monthlyInr: null,
    yearlyInr: null,
    oneTimeInr: 4_999,
    seatCap: 100,
    tagline: "Pro for life, for the first 100 people who back SanRemes.",
    features: [
      "Everything in Pro, for life",
      "One payment, no renewal",
      "Founder number on your profile",
      "First 100 only",
    ],
  },
];

export function planById(id: PlanId): Plan {
  return PLANS.find((plan) => plan.id === id) ?? PLANS[0];
}

/** Price region shown to the user; checkout currency follows the same region. */
export type PriceRegion = "IN" | "UK" | "EU" | "GLOBAL";

export interface RegionPricing {
  region: PriceRegion;
  label: string;
  currency: "INR" | "GBP" | "EUR" | "USD";
  symbol: string;
  proMonthly: number;
  proYearly: number;
  founderOneTime: number;
}

export const REGION_PRICING: readonly RegionPricing[] = [
  { region: "IN", label: "India (₹ INR)", currency: "INR", symbol: "₹", proMonthly: 399, proYearly: 2_999, founderOneTime: 4_999 },
  { region: "UK", label: "United Kingdom (£ GBP)", currency: "GBP", symbol: "£", proMonthly: 19, proYearly: 149, founderOneTime: 149 },
  { region: "EU", label: "Europe (€ EUR)", currency: "EUR", symbol: "€", proMonthly: 19, proYearly: 149, founderOneTime: 149 },
  { region: "GLOBAL", label: "Rest of world ($ USD)", currency: "USD", symbol: "$", proMonthly: 19, proYearly: 149, founderOneTime: 149 },
];

const EU_TIMEZONES = new Set([
  "Europe/Amsterdam", "Europe/Athens", "Europe/Berlin", "Europe/Brussels", "Europe/Bucharest",
  "Europe/Budapest", "Europe/Copenhagen", "Europe/Dublin", "Europe/Helsinki", "Europe/Lisbon",
  "Europe/Ljubljana", "Europe/Luxembourg", "Europe/Madrid", "Europe/Malta", "Europe/Nicosia",
  "Europe/Paris", "Europe/Prague", "Europe/Riga", "Europe/Rome", "Europe/Sofia",
  "Europe/Stockholm", "Europe/Tallinn", "Europe/Vienna", "Europe/Vilnius", "Europe/Warsaw",
  "Europe/Zagreb", "Europe/Zurich", "Europe/Oslo",
]);

/** Detect the price region from the device timezone/locale; India defaults to INR. */
export function detectPriceRegion(
  timeZone: string = Intl.DateTimeFormat().resolvedOptions().timeZone ?? "",
  locale: string = typeof navigator !== "undefined" ? navigator.language : "en-IN",
): PriceRegion {
  if (timeZone === "Asia/Kolkata" || timeZone === "Asia/Calcutta" || /-IN$/i.test(locale)) return "IN";
  if (timeZone === "Europe/London" || /-GB$/i.test(locale)) return "UK";
  if (EU_TIMEZONES.has(timeZone)) return "EU";
  return "GLOBAL";
}

export function pricingForRegion(region: PriceRegion): RegionPricing {
  return REGION_PRICING.find((entry) => entry.region === region) ?? REGION_PRICING[0];
}

export function formatPrice(amount: number, pricing: RegionPricing): string {
  return `${pricing.symbol}${amount.toLocaleString(pricing.region === "IN" ? "en-IN" : "en-GB")}`;
}

/** The profiles row as the client reads it; every field may be absent on an old or partial row. */
export interface ProfileRow {
  id?: string;
  email?: string | null;
  display_name?: string | null;
  plan?: string | null;
  trial_started_at?: string | null;
  trial_ends_at?: string | null;
  founder_number?: number | null;
}

export type Entitlement =
  | { kind: "guest" }
  | { kind: "free"; trialAvailable: boolean }
  | { kind: "trial"; daysLeft: number; endsAt: Date }
  | { kind: "pro" }
  | { kind: "founder"; founderNumber: number | null };

const DAY_MS = 24 * 60 * 60 * 1000;

function parseDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** When a trial started now would end. The database sets the real dates; this mirrors it for display. */
export function trialEndsAt(startedAt: Date): Date {
  return new Date(startedAt.getTime() + TRIAL_DAYS * DAY_MS);
}

/**
 * What a person gets right now. No profile (signed out, or accounts not set
 * up) is a guest: the free local app, no account features. A trial counts
 * only inside its window; an expired trial falls back to Free and cannot be
 * started again.
 */
export function entitlementFor(profile: ProfileRow | null | undefined, now: Date = new Date()): Entitlement {
  if (!profile) return { kind: "guest" };
  if (profile.plan === "founder") {
    return { kind: "founder", founderNumber: typeof profile.founder_number === "number" ? profile.founder_number : null };
  }
  if (profile.plan === "pro") return { kind: "pro" };
  const trialEnd = parseDate(profile.trial_ends_at);
  const trialStart = parseDate(profile.trial_started_at);
  if (trialEnd && trialStart && now.getTime() < trialEnd.getTime()) {
    const daysLeft = Math.max(1, Math.ceil((trialEnd.getTime() - now.getTime()) / DAY_MS));
    return { kind: "trial", daysLeft, endsAt: trialEnd };
  }
  return { kind: "free", trialAvailable: !profile.trial_started_at && !profile.trial_ends_at };
}

/** Pro-level features: a paid plan, Founder Lifetime, or a trial still running. */
export function hasPro(entitlement: Entitlement): boolean {
  return entitlement.kind === "pro" || entitlement.kind === "founder" || entitlement.kind === "trial";
}

/** Account features need a signed-in person; guests keep the free local app only. */
export function hasAccount(entitlement: Entitlement): boolean {
  return entitlement.kind !== "guest";
}

export function formatInr(amount: number): string {
  return `₹${amount.toLocaleString("en-IN")}`;
}
