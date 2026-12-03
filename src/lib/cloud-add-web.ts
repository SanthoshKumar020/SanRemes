import { track } from "@/lib/analytics";
import { openExternalLink, withSource } from "@/lib/app-links";
import type { CloudSource } from "@/lib/cloud-plan";
import { WHATS_NEW_SOURCES } from "@/lib/whats-new";

export type CloudAddRequest = { source: CloudSource; signIn?: true };

/** The desktop's own SanRemes Cloud sign-in, which Add a Cloud runs on: none in a browser or on a desktop showing another computer. */
export function cloudAccountBridge() {
  return window.ogb?.remoteClient?.active ? undefined : window.ogb?.cloudAccount;
}

export interface CloudWebHop { url: string; via: "web" | "cloud_page"; plan?: "pro" | "team" }

/** Add a Cloud where there is no Add a Cloud: on a Cloud, or to sign in, the Cloud website's own page for the account
 * (a team's, from its server, else the configured Cloud site's); anywhere else the plan's checkout on the Cloud
 * website. Null when no Cloud site is configured: nothing is opened to a placeholder address. */
export function cloudWebHop(request: CloudAddRequest, place: { cloudHome: boolean; teamCloudPage?: string; cloudSite?: string | null }): CloudWebHop | null {
  const page = place.teamCloudPage ?? (place.cloudSite ? `${place.cloudSite.replace(/\/+$/, "")}/cloud` : null);
  if (place.cloudHome || request.signIn) {
    if (!page) return null;
    return { url: withSource(page, request.source), via: "cloud_page" };
  }
  const site = place.cloudSite ?? place.teamCloudPage ?? null;
  if (!site) return null;
  const plan = request.source === WHATS_NEW_SOURCES.team ? "team" : "pro";
  const buy = new URL("/pro/buy", site);
  if (plan === "team") buy.searchParams.set("plan", plan);
  return { url: withSource(buy.href, request.source), via: "web", plan };
}

export function openCloudOnWeb(request: CloudAddRequest, place: { cloudHome: boolean; teamCloudPage?: string; cloudSite?: string | null }): void {
  const hop = cloudWebHop(request, place);
  if (!hop) return;
  void openExternalLink(hop.url).catch(() => {});
  track("cloud_checkout_opened", { ...(hop.plan ? { plan: hop.plan } : {}), source: request.source, via: hop.via });
}
