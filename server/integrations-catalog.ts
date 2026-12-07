// The 42-tool connect table (research_notes/integrations-20261207 §7) as data,
// so the Integrations Hub shows every tool with the same honest label the
// research gave it. Labels are the tool's own connect path; `sanremes` says
// what SanRemes can do with it today. Counts from these rows: 16 one-click,
// 13 token paste, 5 manual, 2 paid-only, 6 impossible. The research headline
// says 13 one-click because it groups the Google Workspace servers as one.
import type { CatalogTool, ConnectLabel } from "../shared/integrations.ts";
import freeMcp from "./free-mcp-servers.json" with { type: "json" };

export const INTEGRATION_CATALOG_UPDATED = "2026-12-07";

const tool = (
  id: string,
  name: string,
  category: "software" | "business",
  label: ConnectLabel,
  connect: string,
  cost: string,
  note: string,
  setup: string,
  sanremes: string,
  mcpUrl?: string,
): CatalogTool => ({ id, name, category, label, connect, cost, note, setup, sanremes, ...(mcpUrl ? { mcpUrl } : {}) });

export const INTEGRATION_CATALOG: readonly CatalogTool[] = [
  tool("vercel", "Vercel", "software", "one-click", "Official MCP mcp.vercel.com, OAuth", "Hobby free; commercial use needs Pro $20/mo", "Hobby is non-commercial only — a company site earning money needs Pro.", "Sign in with Vercel in the browser, or paste a token from vercel.com/account/tokens.", "Token paste in the Integrations Hub (this slice); one-click MCP OAuth is the upgrade.", "https://mcp.vercel.com"),
  tool("github", "GitHub", "software", "token", "Fine-grained PAT paste + hosted MCP api.githubcopilot.com/mcp/", "Free, all plans", "Remote OAuth needs a registered GitHub App — SanRemes has none yet; PAT is the v1 path.", "Settings → Developer settings → Personal access tokens → Fine-grained tokens; Contents: Read, Pull requests: Read, Issues: Read.", "PAT paste + gh CLI sign-in, surfaced in the Hub (this slice); local MCP binary with browser OAuth is the upgrade.", "https://api.githubcopilot.com/mcp/"),
  tool("gmail", "Gmail", "software", "one-click", "Composio managed OAuth = one click; direct = own GCP project + verification", "API free", "Reading mail directly needs Google's CASA security assessment; send-only avoids it; Composio managed sidesteps it.", "Add the official MCP server in Plugins → MCP servers, or connect through Composio.", "Manual add of the official MCP server; needs your own Google Cloud project.", "https://gmailmcp.googleapis.com/mcp/v1"),
  tool("google-calendar", "Google Calendar", "software", "one-click", "Composio managed OAuth = one click; direct = own GCP project", "API free", "Realtime triggers via Composio since Nov 2026.", "Add the official MCP server in Plugins → MCP servers, or connect through Composio.", "Manual add of the official MCP server; needs your own Google Cloud project.", "https://calendarmcp.googleapis.com/mcp/v1"),
  tool("notion", "Notion", "software", "one-click", "Official hosted MCP, OAuth; or Composio", "Free for individuals", "Local MCP is token-based instead.", "Paste the URL in Plugins → MCP servers → Add server, then sign in with Notion.", "Manual add of the official MCP server in Plugins → MCP servers.", "https://mcp.notion.com/mcp"),
  tool("slack", "Slack", "software", "one-click", "OAuth (Slack app) or Composio", "Free workspace: 90-day history, 10 integrations", "Needs a registered Slack app plus workspace admin approval; loopback redirect does not work for Slack.", "Register a Slack app, get workspace admin approval, then add the URL in Plugins → MCP servers.", "Manual add of the official MCP server, after the Slack app steps.", "https://mcp.slack.com/mcp"),
  tool("linear", "Linear", "software", "one-click", "OAuth / API key, or Composio", "Free tier: 250 issues, 2 teams", "—", "Sign in with Linear in the browser, or paste an API key.", "Via Composio once its key is set, or manual setup — not wired yet."),
  tool("stripe", "Stripe", "software", "one-click", "Official MCP mcp.stripe.com, OAuth; or restricted API key paste", "Free to connect; 2.9% + $0.30 per transaction", "Test mode is free.", "Sign in with Stripe in the browser, or paste a restricted API key.", "Via Composio once its key is set, or manual setup — not wired yet.", "https://mcp.stripe.com"),
  tool("google-drive", "Google Drive / Sheets / Docs", "software", "one-click", "OAuth; Drive/Sheets triggers are polling-only in Composio", "Free (15 GB shared)", "From 1 Feb 2027 Google requires AI agents to reach Workspace through these servers instead of the REST APIs.", "Add the official MCP server in Plugins → MCP servers, or connect through Composio.", "Manual add of the official MCP server; needs your own Google Cloud project.", "https://drivemcp.googleapis.com/mcp/v1"),
  tool("discord", "Discord", "software", "token", "Bot token paste (create app in Discord developer portal)", "Free", "Bot setup is a dashboard flow, not OAuth; community MCP servers exist.", "Create an app in the Discord developer portal, copy the bot token, paste it here.", "Via Composio once its key is set, or manual setup — not wired yet."),
  tool("telegram", "Telegram", "software", "token", "Bot token paste (BotFather)", "Free", "SanRemes already has this bridge (sanremes-web).", "Create the bot via @BotFather, copy the token (shown once), paste it here.", "Token paste — the Telegram bridge already exists."),
  tool("x", "X / Twitter", "software", "paid", "OAuth, but the API is pay-per-use", "No free tier; $0.015/post, $0.20 with a link; prepaid credits", "Cheapest post of any network, but not free — flag honestly.", "Create a developer app, add prepaid credits, then connect with OAuth.", "Not wired — paid-only, needs a prepaid balance first."),
  tool("linkedin", "LinkedIn", "software", "manual", "\"Share on LinkedIn\" OAuth for personal posts", "API free", "Company Pages need partner review (est. ~$699/mo, unverified); tokens last 60 days, refresh is partner-only.", "Sign in with LinkedIn in the browser for personal posting.", "Manual setup — personal posts only; Company Pages are partner-gated."),
  tool("youtube", "YouTube", "software", "token", "Google OAuth in own GCP project", "Free; 10,000 units/day, uploads 100/day bucket", "Upload scope needs app verification beyond test users.", "Create an OAuth client in your own Google Cloud project, then sign in.", "Via Composio once its key is set, or manual setup — not wired yet."),
  tool("instagram", "Instagram / Facebook / Threads", "software", "manual", "Meta app OAuth", "Free to call", "Own accounts: instant. Other people's accounts: App Review + verified business.", "Create a Meta app, add the Instagram/Facebook product, then sign in.", "Manual setup — own accounts only without App Review."),
  tool("hubspot", "HubSpot (CRM)", "software", "one-click", "OAuth or Composio (355 tools)", "Free CRM tier", "—", "Sign in with HubSpot in the browser, or connect through Composio.", "Via Composio once its key is set, or manual setup — not wired yet."),
  tool("calendly", "Calendly", "software", "one-click", "OAuth / API key", "Free plan exists", "—", "Sign in with Calendly in the browser, or paste an API key.", "Via Composio once its key is set, or manual setup — not wired yet."),
  tool("airtable", "Airtable", "software", "token", "PAT (OAuth) paste", "Free: 1,000 records/base", "—", "Create a personal access token in Airtable, paste it here.", "Via Composio once its key is set, or manual setup — not wired yet."),
  tool("supabase", "Supabase", "software", "token", "API keys paste (project URL + anon/service key)", "Free tier exists", "—", "Copy the project URL and API keys from the Supabase dashboard, paste them here.", "Via Composio once its key is set, or manual setup — not wired yet."),
  tool("cloudflare", "Cloudflare", "software", "token", "API token paste", "Tunnel free; Zero Trust free under 50 users", "Needed for the webhook story (tunnels, broker).", "Create an API token at dash.cloudflare.com, paste it here.", "Via Composio once its key is set, or manual setup — not wired yet."),
  tool("woocommerce", "WooCommerce (shop)", "business", "token", "Consumer key + secret paste in WP-Admin", "Plugin free; hosting only", "Best free-only commerce path.", "WooCommerce → Settings → Advanced → REST API, create a key, paste it here.", "Not wired yet — manual setup."),
  tool("shopify", "Shopify (shop)", "business", "one-click", "OAuth app install / official MCP", "No free plan — Basic $39/mo; dev stores free", "Connect is one-click; the store itself is not free.", "Install the Shopify app on your store, or connect through Composio.", "Via Composio once its key is set, or manual setup — not wired yet."),
  tool("razorpay", "Razorpay (payments, India)", "business", "token", "API key paste in dashboard", "Free signup; 2% + GST per transaction", "The Indian payments default (UPI).", "Generate API keys in the Razorpay dashboard, paste them here.", "Not wired yet — manual setup."),
  tool("zoho-books", "Zoho Books (accounting, India)", "business", "one-click", "OAuth (REST API) or Composio", "Free under ₹25 lakh annual turnover", "GST invoicing, e-invoice IRN and e-way bills built into the India edition.", "Sign in with Zoho in the browser, or connect through Composio.", "Via Composio once its key is set, or manual setup — not wired yet."),
  tool("square", "Square (POS/shop)", "business", "one-click", "OAuth; official MCP Beta", "Free to connect; per-transaction fees", "Payments are NOT supported in India — catalogue and orders only here.", "Sign in with Square in the browser.", "Via Composio once its key is set, or manual setup — not wired yet."),
  tool("cliniko", "Cliniko (clinic PMS)", "business", "token", "API key paste (per-user key)", "30-day trial; no free plan", "—", "Copy your per-user API key from Cliniko, paste it here.", "Not wired yet — manual setup."),
  tool("cal-com", "Calendly / Cal.com (booking)", "business", "one-click", "OAuth; Cal.com open-source, free cloud tier", "Free tiers exist", "The connectable clinic-booking stack.", "Sign in with Calendly or Cal.com in the browser.", "Via Composio once its key is set, or manual setup — not wired yet."),
  tool("acuity", "Acuity Scheduling", "business", "one-click", "Composio toolkit (36 tools)", "Paid product (Squarespace)", "—", "Connect through Composio once its key is set.", "Via Composio once its key is set — not wired yet."),
  tool("google-classroom", "Google Classroom (education)", "business", "one-click", "Google OAuth, official REST API", "Free for qualifying institutions", "Institution-shaped; solo tutor use is limited.", "Sign in with Google in the browser.", "Via Composio once its key is set, or manual setup — not wired yet."),
  tool("moodle", "Moodle (LMS)", "business", "token", "Self-hosted; API key/token on own install", "Software free (GPL); hosting extra", "Best free-only LMS path.", "Install Moodle, create a web service token, paste it here.", "Not wired yet — manual setup."),
  tool("talentlms", "TalentLMS", "business", "manual", "API key; account signup", "Free: 5 users, 10 courses", "—", "Create an account, copy the API key, paste it here.", "Not wired yet — manual setup."),
  tool("whatsapp-business", "WhatsApp Business API", "business", "manual", "Meta Cloud API: business verification + phone number + template approval", "Platform free; per-conversation charges (~₹0.115 utility / ~₹0.86 marketing)", "Highest-value Indian channel; not one-click, not free to use.", "Verify the business with Meta, register a phone number, get templates approved (24–48 hrs).", "Not wired yet — manual setup; per-message costs apply."),
  tool("shiprocket", "Shiprocket (logistics, India)", "business", "token", "API key paste", "Free signup; per-shipment charges", "Not verified in depth — confirm before promising.", "Create an API key in the Shiprocket dashboard, paste it here.", "Not wired yet — manual setup."),
  tool("mailchimp", "Mailchimp / Brevo (email marketing)", "business", "token", "API key paste", "Free tiers exist (Brevo's is the more generous)", "—", "Copy the API key from the Mailchimp or Brevo dashboard, paste it here.", "Not wired yet — manual setup."),
  tool("practo", "Practo (clinic discovery, India)", "business", "impossible", "No public API", "—", "Closed platform; unofficial access would violate its ToS.", "Manual listing only — no connection exists.", "Cannot be connected — run booking inside SanRemes (Calendly/Cal.com + Google Calendar) instead."),
  tool("jane", "Jane App (clinic PMS)", "business", "impossible", "No open API", "From £29/mo", "Curated integrations list only.", "No connection exists.", "Cannot be connected — run booking inside SanRemes instead."),
  tool("tally", "Tally (accounting, India)", "business", "impossible", "No REST/OAuth; XML-over-HTTP + read-only ODBC", "Licence ~₹22,500 + GST", "Needs polling middleware; steer to Zoho Books / CSV.", "No connection exists.", "Cannot be connected — use Zoho Books, or CSV import/export."),
  tool("toast", "Toast (restaurant POS)", "business", "impossible", "Partner programme for write; read-only Standard API via dashboard", "Needs RMS Essentials+ plan", "Write is partner-gated — impossible for a one-person product; read-only needs a paid plan.", "No self-serve connection exists.", "Cannot be connected for write — run ordering inside SanRemes instead."),
  tool("zomato-swiggy", "Zomato / Swiggy", "business", "impossible", "No self-serve public API", "—", "Orders flow into POS via the POS vendor's marketplace integrations, not a direct API.", "No connection exists.", "Cannot be connected directly — reachable only through a partner POS."),
  tool("opentable", "OpenTable (reservations)", "business", "impossible", "Partner Portal only", "—", "Reservation APIs go to approved partners, restaurant by restaurant.", "No self-serve signup.", "Cannot be connected — run reservations inside SanRemes instead."),
  tool("petpooja", "Petpooja (India POS)", "business", "manual", "Public API docs; credentials issued by Petpooja team", "Paid POS", "Manual onboarding, not self-served.", "Contact the Petpooja team for staging/production credentials.", "Not wired yet — manual onboarding."),
  tool("teachable", "Teachable / Thinkific / Podia", "business", "paid", "API exists, but the product has no free plan", "Trials only (Nov 2026)", "—", "Start a paid plan, then connect with OAuth or an API key.", "Not wired — paid-only, needs a plan first."),
];

export function catalogCounts(catalog: readonly CatalogTool[]): Record<ConnectLabel, number> {
  const counts: Record<ConnectLabel, number> = { "one-click": 0, token: 0, manual: 0, paid: 0, impossible: 0 };
  for (const entry of catalog) counts[entry.label] += 1;
  return counts;
}

export function catalogTool(id: string): CatalogTool | undefined {
  return INTEGRATION_CATALOG.find((entry) => entry.id === id);
}

/** The remote MCP servers SanRemes already curates (server/free-mcp-servers.json),
 * as the Hub's remote list: same ids, same URLs, no second copy of the data. */
export function freeMcpServers(): Array<{ id: string; name: string; url?: string; auth: string; gated: boolean }> {
  const parsed = freeMcp as { servers?: Array<{ id?: unknown; name?: unknown; url?: unknown; auth?: unknown; gated?: unknown }> };
  return (parsed.servers ?? [])
    .filter((entry) => typeof entry.id === "string" && typeof entry.name === "string")
    .map((entry) => ({
      id: entry.id as string,
      name: entry.name as string,
      url: typeof entry.url === "string" ? entry.url : undefined,
      auth: typeof entry.auth === "string" ? entry.auth : "",
      gated: entry.gated === true,
    }));
}
