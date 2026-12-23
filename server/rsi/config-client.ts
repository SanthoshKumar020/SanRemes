import { createHash, createPublicKey, verify as cryptoVerify } from "node:crypto";

import {
  canonicalBundleBytes,
  compareVersions,
  validateConfigBundle,
  type ConfigBundle,
} from "../../shared/rsi.ts";
import { COST_CAPS, evaluateProposal } from "./eval.ts";
import type { ImprovementStore } from "./store.ts";

/** Deterministic canary bucket 0-99 for one install and bundle line. */
export function canaryBucket(installId: string, cohort: string): number {
  const digest = createHash("sha256").update(`${installId}:${cohort}`).digest();
  return digest.readUInt32BE(0) % 100;
}

export function inCanary(installId: string, bundle: Pick<ConfigBundle, "cohort" | "canaryPercent">): boolean {
  const percent = bundle.canaryPercent ?? 100;
  if (percent >= 100) return true;
  if (percent <= 0) return false;
  return canaryBucket(installId, bundle.cohort) < percent;
}

/** Ed25519 verification; the public key is PEM (SPKI) from SANREMES_RSI_PUBLIC_KEY. */
export function verifyBundleSignature(bundle: ConfigBundle, publicKeyPem: string): boolean {
  if (!bundle.signature) return false;
  try {
    const key = createPublicKey(publicKeyPem.replace(/\\n/g, "\n"));
    return cryptoVerify(null, Buffer.from(canonicalBundleBytes(bundle), "utf8"), key, Buffer.from(bundle.signature, "base64"));
  } catch {
    return false;
  }
}

function isAllowedUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || (parsed.protocol === "http:" && ["localhost", "127.0.0.1"].includes(parsed.hostname));
  } catch {
    return false;
  }
}

export type ConfigFetchResult =
  | { status: "applied"; bundle: ConfigBundle; etag: string | null; unsignedDev: boolean }
  | { status: "not-modified" }
  | { status: "rejected"; reasons: string[] }
  | { status: "not-in-canary"; bundleVersion: number }
  | { status: "expired"; bundleVersion: number }
  | { status: "error"; error: string };

export interface ConfigClientDeps {
  store: ImprovementStore;
  installId: string;
  appVersion: string;
  env?: NodeJS.ProcessEnv;
  fetchFn?: typeof fetch;
  now?: () => number;
}

/**
 * One poll: ETag revalidation, schema + signature + canary + expiry + eval
 * gates, then apply with last-known-good retained for rollback. Any gate
 * failure leaves the current bundle untouched.
 */
export async function pollConfigBundle(deps: ConfigClientDeps, urlOverride?: string): Promise<ConfigFetchResult> {
  const env = deps.env ?? process.env;
  const url = urlOverride || deps.store.settings().configUrl || env.SANREMES_RSI_CONFIG_URL;
  if (!url) return { status: "error", error: "no config URL configured" };
  if (!isAllowedUrl(url)) return { status: "rejected", reasons: ["config URL must be https (http only for localhost)"] };
  const fetchFn = deps.fetchFn ?? fetch;
  const now = deps.now?.() ?? Date.now();
  let response: Response;
  try {
    const etag = deps.store.configEtag();
    response = await fetchFn(url, {
      headers: { accept: "application/json", ...(etag ? { "if-none-match": etag } : {}) },
      signal: AbortSignal.timeout(10_000),
    });
  } catch (error) {
    return { status: "error", error: error instanceof Error ? error.message : "fetch failed" };
  }
  if (response.status === 304) return { status: "not-modified" };
  if (!response.ok) return { status: "error", error: `config fetch HTTP ${response.status}` };
  const text = await response.text().catch(() => "");
  if (text.length > COST_CAPS.maxBundleBytes) return { status: "rejected", reasons: ["bundle too large"] };
  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(text);
  } catch {
    return { status: "rejected", reasons: ["bundle is not JSON"] };
  }
  const parsed = validateConfigBundle(parsedJson);
  if (!parsed.ok) return { status: "rejected", reasons: parsed.errors };
  const bundle = parsed.value;

  const publicKey = env.SANREMES_RSI_PUBLIC_KEY;
  let unsignedDev = false;
  if (publicKey) {
    if (!verifyBundleSignature(bundle, publicKey)) return { status: "rejected", reasons: ["signature verification failed"] };
  } else {
    // No pinned key: https transport is the only integrity, so mark it clearly.
    unsignedDev = true;
  }
  if (Date.parse(bundle.expiresAt) <= now) {
    // Expiry fallback: keep serving the current/last-known-good bundle locally.
    return { status: "expired", bundleVersion: bundle.bundleVersion };
  }
  if (compareVersions(deps.appVersion, bundle.minAppVersion) < 0) {
    return { status: "rejected", reasons: [`needs app >= ${bundle.minAppVersion}`] };
  }
  if (!inCanary(deps.installId, bundle)) return { status: "not-in-canary", bundleVersion: bundle.bundleVersion };
  const current = deps.store.currentConfig();
  if (current && bundle.bundleVersion <= current.bundleVersion) return { status: "not-modified" };
  const evalResult = evaluateProposal(
    { id: `bundle-${bundle.bundleVersion}`, kind: "config", status: "pending", createdAt: now, source: "remote-bundle", bundle },
    now,
  );
  if (!evalResult.pass) return { status: "rejected", reasons: evalResult.reasons };

  deps.store.applyConfig(bundle);
  const etag = response.headers.get("etag");
  deps.store.saveConfigEtag(etag);
  return { status: "applied", bundle, etag, unsignedDev };
}

export interface ConfigPoller {
  start(): void;
  stop(): void;
  pollNow(): Promise<ConfigFetchResult>;
}

export function createConfigPoller(deps: ConfigClientDeps, intervalMs = COST_CAPS.configPollMinIntervalMs): ConfigPoller {
  let timer: NodeJS.Timeout | null = null;
  const pollNow = () => pollConfigBundle(deps).catch((error): ConfigFetchResult => ({ status: "error", error: String(error) }));
  return {
    start() {
      if (timer) return;
      void pollNow();
      timer = setInterval(() => void pollNow(), Math.max(intervalMs, COST_CAPS.configPollMinIntervalMs));
      timer.unref?.();
    },
    stop() {
      if (timer) clearInterval(timer);
      timer = null;
    },
    pollNow,
  };
}
