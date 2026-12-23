const URL_KEY = "sanremes.growthUrl";
const TOKEN_KEY = "sanremes.growthToken";

export interface GrowthDraft {
  id: string;
  kind: string;
  title: string;
  body: string;
  status: string;
  createdAt: string;
  claimFlags: string[];
}

export interface GrowthMetrics {
  summary: { posts: number; views: number; clicks: number; signups: number };
  events: unknown[];
}

export interface GrowthLead {
  id: string;
  name: string;
  score: number;
  stage: string;
}

function read(key: string): string {
  try {
    return localStorage.getItem(key)?.trim() ?? "";
  } catch {
    return "";
  }
}

function write(key: string, value: string): void {
  try {
    if (value) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
  } catch {
    // Storage unavailable; the next request reports the service as unconfigured.
  }
}

export function getGrowthUrl(): string {
  return read(URL_KEY).replace(/\/+$/, "");
}

export function setGrowthUrl(url: string): void {
  write(URL_KEY, url.trim().replace(/\/+$/, ""));
}

export function setGrowthToken(token: string): void {
  write(TOKEN_KEY, token.trim());
}

export function hasGrowthToken(): boolean {
  return read(TOKEN_KEY) !== "";
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const base = getGrowthUrl();
  if (!base) throw new Error("Growth service is not configured. Set its URL in the Growth panel.");
  let url: URL;
  try {
    url = new URL(`${base}${path}`);
    if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("bad protocol");
  } catch {
    throw new Error("Growth service URL is not a valid http(s) address. Check it in the Growth panel.");
  }
  const token = read(TOKEN_KEY);
  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      headers: {
        ...(init?.body ? { "content-type": "application/json" } : {}),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      signal: AbortSignal.timeout(8_000),
    });
  } catch {
    throw new Error("Growth service is offline or unreachable. Check the URL, then retry.");
  }
  if (!response.ok) {
    throw new Error(response.status === 401 || response.status === 403
      ? "Growth service rejected the admin token. Save a valid token, then retry."
      : `Growth service returned ${response.status}. Retry in a moment.`);
  }
  try {
    return (await response.json()) as T;
  } catch {
    throw new Error("Growth service sent an unreadable response. Retry in a moment.");
  }
}

export async function listDrafts(): Promise<GrowthDraft[]> {
  const data = await request<{ drafts?: GrowthDraft[] }>("/api/drafts");
  return Array.isArray(data.drafts) ? data.drafts : [];
}

async function decideDraft(id: string, action: "approve" | "reject"): Promise<GrowthDraft> {
  const data = await request<{ draft: GrowthDraft }>("/api/drafts", {
    method: "POST",
    body: JSON.stringify({ id, action }),
  });
  return data.draft;
}

/** Marks the draft approved for Buffer export; nothing is posted or sent. */
export function approveDraft(id: string): Promise<GrowthDraft> {
  return decideDraft(id, "approve");
}

export function rejectDraft(id: string): Promise<GrowthDraft> {
  return decideDraft(id, "reject");
}

export async function getMetrics(): Promise<GrowthMetrics> {
  const data = await request<Partial<GrowthMetrics>>("/api/metrics");
  return {
    summary: {
      posts: data.summary?.posts ?? 0,
      views: data.summary?.views ?? 0,
      clicks: data.summary?.clicks ?? 0,
      signups: data.summary?.signups ?? 0,
    },
    events: Array.isArray(data.events) ? data.events : [],
  };
}

export async function listLeads(): Promise<GrowthLead[]> {
  const data = await request<{ leads?: GrowthLead[] }>("/api/leads");
  return Array.isArray(data.leads) ? data.leads : [];
}
