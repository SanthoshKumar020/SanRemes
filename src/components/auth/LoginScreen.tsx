import { useState, type FormEvent } from "react";
import { productName } from "@/lib/brand";
import { t } from "@/lib/i18n";
import { useAccount } from "./useAccount";

const INPUT =
  "w-full rounded-lg border border-edge bg-inset px-3 py-2 text-[14px] text-ink outline-none placeholder:text-ink-tertiary focus:border-accent";
const PRIMARY =
  "w-full rounded-lg bg-accent px-3 py-2 text-[14px] font-medium text-white transition-transform duration-150 active:scale-[0.98] disabled:opacity-50";
const SECONDARY =
  "w-full rounded-lg border border-edge bg-control px-3 py-2 text-[14px] font-medium text-ink transition-transform duration-150 active:scale-[0.98] disabled:opacity-50";

export function LoginScreen() {
  const account = useAccount();
  const [mode, setMode] = useState<"signIn" | "signUp">("signIn");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!account.client || busy) return;
    setError(null);
    setNotice(null);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError(t("auth.emailInvalid"));
      return;
    }
    if (password.length < 8) {
      setError(t("auth.passwordShort"));
      return;
    }
    setBusy(true);
    try {
      if (mode === "signUp") {
        const result = await account.client.signUp(email, password);
        if (result.needsConfirmation) setNotice(t("auth.confirmEmail"));
      } else {
        await account.client.signIn(email, password);
      }
      await account.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("auth.working"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-dvh items-center justify-center bg-app p-4 text-ink">
      <section className="w-full max-w-[380px] rounded-2xl border border-edge bg-panel p-6">
        <h1 className="text-[20px] font-semibold leading-7">{t("auth.title", { app: productName() })}</h1>
        <p className="mt-1 text-[13px] leading-5 text-ink-secondary">{t("auth.subtitle")}</p>

        {account.loading ? (
          <p className="mt-6 text-[13px] text-ink-secondary" role="status">{t("auth.working")}</p>
        ) : account.session ? (
          <div className="mt-6 flex flex-col gap-3">
            <p className="text-[14px]">{t("auth.signedInAs", { email: account.session.user.email ?? "" })}</p>
            <a className={`${PRIMARY} text-center`} href="/">{t("auth.openApp", { app: productName() })}</a>
            <a className={`${SECONDARY} text-center`} href="/pricing">{t("auth.seePlans")}</a>
            <button type="button" className={SECONDARY} onClick={() => void account.signOut()}>
              {t("auth.signOut")}
            </button>
          </div>
        ) : !account.client ? (
          <div className="mt-6 flex flex-col gap-3">
            <p className="text-[13px] leading-5 text-ink-secondary">{t("auth.notSetUp", { app: productName() })}</p>
            <a className={`${PRIMARY} text-center`} href="/">{t("auth.guest")}</a>
            <p className="text-center text-[12px] text-ink-tertiary">{t("auth.guestNote")}</p>
            <a className="text-center text-[13px] text-accent-text" href="/pricing">{t("auth.seePlans")}</a>
          </div>
        ) : (
          <>
            <button
              type="button"
              className={`${SECONDARY} mt-6`}
              disabled={busy}
              onClick={() => {
                window.location.assign(account.client!.googleSignInUrl(`${window.location.origin}/login`));
              }}
            >
              {t("auth.google")}
            </button>
            <p className="my-4 text-center text-[12px] text-ink-tertiary" aria-hidden="true">{t("auth.or")}</p>
            <form className="flex flex-col gap-3" onSubmit={(event) => void submit(event)}>
              <label className="flex flex-col gap-1 text-[13px] font-medium">
                {t("auth.email")}
                <input
                  className={INPUT}
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                />
              </label>
              <label className="flex flex-col gap-1 text-[13px] font-medium">
                {t("auth.password")}
                <input
                  className={INPUT}
                  type="password"
                  autoComplete={mode === "signUp" ? "new-password" : "current-password"}
                  required
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                />
              </label>
              {error ? <p className="text-[13px] text-danger" role="alert">{error}</p> : null}
              {notice ? <p className="text-[13px] text-success" role="status">{notice}</p> : null}
              <button type="submit" className={PRIMARY} disabled={busy}>
                {busy ? t("auth.working") : mode === "signUp" ? t("auth.signUp") : t("auth.signIn")}
              </button>
            </form>
            <button
              type="button"
              className="mt-4 w-full text-center text-[13px] text-accent-text"
              onClick={() => {
                setMode(mode === "signUp" ? "signIn" : "signUp");
                setError(null);
                setNotice(null);
              }}
            >
              {mode === "signUp" ? t("auth.haveAccount") : t("auth.newHere")}
            </button>
            <div className="mt-6 border-t border-edge pt-4">
              <a className={`${SECONDARY} block text-center`} href="/">{t("auth.guest")}</a>
              <p className="mt-2 text-center text-[12px] text-ink-tertiary">{t("auth.guestNote")}</p>
            </div>
          </>
        )}
      </section>
    </main>
  );
}
