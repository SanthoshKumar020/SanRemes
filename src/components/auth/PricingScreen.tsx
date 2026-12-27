import { useState } from "react";
import { Check } from "lucide-react";
import {
  detectPriceRegion, formatPrice, PLANS, pricingForRegion, REGION_PRICING,
  type Plan, type PriceRegion, type RegionPricing,
} from "@/lib/entitlements";
import { productName } from "@/lib/brand";
import { t } from "@/lib/i18n";
import { useAccount, type Account } from "./useAccount";

function priceLine(plan: Plan, pricing: RegionPricing): { amount: string; note: string } {
  if (plan.id === "free") return { amount: t("pricing.free"), note: t("pricing.forever") };
  if (plan.id === "founder") return { amount: formatPrice(pricing.founderOneTime, pricing), note: t("pricing.oneTime") };
  return {
    amount: `${formatPrice(pricing.proMonthly, pricing)} ${t("pricing.perMonth")}`,
    note: t("pricing.perYear", { price: formatPrice(pricing.proYearly, pricing) }),
  };
}

function PlanCard({ plan, pricing, account, onTrial, trialBusy, trialError }: {
  plan: Plan;
  pricing: RegionPricing;
  account: Account;
  onTrial: () => void;
  trialBusy: boolean;
  trialError: string | null;
}) {
  const price = priceLine(plan, pricing);
  const entitlement = account.entitlement;
  const isCurrent =
    (plan.id === "free" && (entitlement.kind === "guest" || entitlement.kind === "free")) ||
    (plan.id === "pro" && (entitlement.kind === "pro" || entitlement.kind === "trial")) ||
    (plan.id === "founder" && entitlement.kind === "founder");

  return (
    <section
      aria-label={plan.name}
      className={`flex flex-col rounded-2xl border bg-panel p-5 ${plan.id === "pro" ? "border-accent" : "border-edge"}`}
    >
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-[16px] font-semibold">{plan.name}</h2>
        {isCurrent ? (
          <span className="rounded-full bg-control px-2 py-0.5 text-[11px] font-medium text-ink-secondary">
            {t("pricing.current")}
          </span>
        ) : null}
      </div>
      <p className="mt-2 text-[22px] font-semibold leading-7">{price.amount}</p>
      <p className="text-[12px] text-ink-tertiary">{price.note}</p>
      <p className="mt-2 text-[13px] leading-5 text-ink-secondary">{plan.tagline}</p>
      <ul className="mt-4 flex flex-col gap-2">
        {plan.features.map((feature) => (
          <li key={feature} className="flex gap-2 text-[13px] leading-5">
            <Check size={15} className="mt-0.5 shrink-0 text-success" aria-hidden="true" />
            <span>{feature}</span>
          </li>
        ))}
      </ul>

      <div className="mt-auto pt-5">
        {plan.id === "pro" && entitlement.kind === "trial" ? (
          <p className="text-[13px] text-success" role="status">
            {t("pricing.trialRunning", { days: entitlement.daysLeft })}
          </p>
        ) : plan.id === "pro" && entitlement.kind === "free" && entitlement.trialAvailable ? (
          <>
            <button
              type="button"
              disabled={trialBusy}
              onClick={onTrial}
              className="w-full rounded-lg bg-accent px-3 py-2 text-[14px] font-medium text-white transition-transform duration-150 active:scale-[0.98] disabled:opacity-50"
            >
              {trialBusy ? t("auth.working") : t("pricing.startTrial")}
            </button>
            <p className="mt-2 text-[12px] leading-4 text-ink-tertiary">{t("pricing.trialNote")}</p>
            {trialError ? <p className="mt-2 text-[13px] text-danger" role="alert">{trialError}</p> : null}
          </>
        ) : plan.id === "pro" && entitlement.kind === "free" ? (
          <p className="text-[13px] text-ink-secondary">{t("pricing.trialUsed")}</p>
        ) : plan.id === "pro" && entitlement.kind === "guest" ? (
          <a
            href="/login"
            className="block w-full rounded-lg bg-accent px-3 py-2 text-center text-[14px] font-medium text-white transition-transform duration-150 active:scale-[0.98]"
          >
            {t("pricing.signInFirst")}
          </a>
        ) : plan.id === "founder" && entitlement.kind === "founder" && entitlement.founderNumber !== null ? (
          <p className="text-[13px] text-success">{t("pricing.founderNumber", { number: entitlement.founderNumber })}</p>
        ) : null}
      </div>
    </section>
  );
}

export function PricingScreen() {
  const account = useAccount();
  const [region, setRegion] = useState<PriceRegion>(() => detectPriceRegion());
  const pricing = pricingForRegion(region);
  const [trialBusy, setTrialBusy] = useState(false);
  const [trialError, setTrialError] = useState<string | null>(null);

  async function startTrial() {
    setTrialBusy(true);
    setTrialError(null);
    try {
      await account.startTrial();
    } catch (cause) {
      setTrialError(cause instanceof Error ? cause.message : t("auth.working"));
    } finally {
      setTrialBusy(false);
    }
  }

  return (
    <main className="min-h-dvh bg-app p-4 text-ink sm:p-8">
      <div className="mx-auto w-full max-w-[960px]">
        <h1 className="text-[24px] font-semibold leading-8">{t("pricing.title")}</h1>
        <p className="mt-1 text-[14px] text-ink-secondary">{t("pricing.subtitle")}</p>
        <label className="mt-4 flex items-center gap-2 text-[13px] text-ink-secondary">
          {t("pricing.country")}
          <select
            value={region}
            onChange={(event) => setRegion(event.target.value as PriceRegion)}
            className="rounded-lg border border-edge bg-panel px-2 py-1.5 text-[13px] text-ink"
          >
            {REGION_PRICING.map((entry) => (
              <option key={entry.region} value={entry.region}>{entry.label}</option>
            ))}
          </select>
        </label>
        <div className="mt-6 grid gap-4 md:grid-cols-3">
          {PLANS.map((plan) => (
            <PlanCard
              key={plan.id}
              plan={plan}
              pricing={pricing}
              account={account}
              onTrial={() => void startTrial()}
              trialBusy={trialBusy}
              trialError={trialError}
            />
          ))}
        </div>
        <p className="mt-6 text-[12px] leading-5 text-ink-tertiary">{t("pricing.checkoutSoon")}</p>
        <a className="mt-4 inline-block text-[13px] text-accent-text" href="/">
          {t("pricing.back", { app: productName() })}
        </a>
      </div>
    </main>
  );
}
