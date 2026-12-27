import type { ProfileRow } from "./entitlements";

/**
 * Supabase Auth (GoTrue) over plain fetch: email + password and Google, with
 * no SDK dependency. Accounts are optional — when VITE_SUPABASE_URL or
 * VITE_SUPABASE_ANON_KEY is unset the app runs as a guest on this computer,
 * exactly as it does today. The anon key is a public client key; row-level
 * security in supabase/migrations is what protects each person's row.
 */

export interface SupabaseConfig {
  url: string;
  anonKey: string;
}

export interface AuthUser {
  id: string;
  email: string | null;
}

export interface AuthSession {
  accessToken: string;
  refreshToken: string;
  /** Unix seconds. */
  expiresAt: number;
  user: AuthUser;
}

export class AuthError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "AuthError";
    this.status = status;
  }
}

const SESSION_KEY = "sanremes-supabase-session";

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;
type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export const DEFAULT_SUPABASE_URL = "https://vdcgtqjqbwgdlghamkac.supabase.co";

export function supabaseConfig(env: Record<string, string | undefined> = import.meta.env): SupabaseConfig | null {
  const url = (env.VITE_SUPABASE_URL?.trim() || DEFAULT_SUPABASE_URL).replace(/\/+$/, "");
  const anonKey = env.VITE_SUPABASE_ANON_KEY?.trim();
  if (!url || !anonKey) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" && parsed.hostname !== "localhost" && parsed.hostname !== "127.0.0.1") return null;
  } catch {
    return null;
  }
  return { url, anonKey };
}

function defaultStorage(): StorageLike | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

interface TokenResponse {
  access_token?: string;
  refresh_token?: string;
  expires_at?: number;
  expires_in?: number;
  user?: { id?: string; email?: string | null };
}

function toSession(body: TokenResponse, nowSeconds: number): AuthSession {
  if (!body.access_token || !body.refresh_token || !body.user?.id) {
    throw new AuthError("Sign-in did not return a session. Try again.", 0);
  }
  return {
    accessToken: body.access_token,
    refreshToken: body.refresh_token,
    expiresAt: body.expires_at ?? nowSeconds + (body.expires_in ?? 3600),
    user: { id: body.user.id, email: body.user.email ?? null },
  };
}

async function errorFrom(response: Response): Promise<AuthError> {
  const body = (await response.json().catch(() => null)) as
    | { msg?: string; message?: string; error_description?: string; error?: string }
    | null;
  const message = body?.msg ?? body?.error_description ?? body?.message ?? body?.error;
  return new AuthError(message || `Sign-in failed (${response.status}). Try again.`, response.status);
}

export class SupabaseAuth {
  readonly config: SupabaseConfig;
  private readonly fetchFn: FetchLike;
  private readonly storage: StorageLike | null;

  constructor(config: SupabaseConfig, options: { fetchFn?: FetchLike; storage?: StorageLike | null } = {}) {
    this.config = config;
    this.fetchFn = options.fetchFn ?? ((input, init) => fetch(input, init));
    this.storage = options.storage === undefined ? defaultStorage() : options.storage;
  }

  private async request(path: string, init: RequestInit, accessToken?: string): Promise<Response> {
    return this.fetchFn(`${this.config.url}${path}`, {
      ...init,
      headers: {
        apikey: this.config.anonKey,
        "Content-Type": "application/json",
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        ...init.headers,
      },
    });
  }

  private save(session: AuthSession | null): void {
    try {
      if (session) this.storage?.setItem(SESSION_KEY, JSON.stringify(session));
      else this.storage?.removeItem(SESSION_KEY);
    } catch {
      // A full or blocked store must not fail sign-in; the session still works for this run.
    }
  }

  /** The saved session, refreshed first when it has expired. Null when signed out or refresh fails. */
  async session(now: Date = new Date()): Promise<AuthSession | null> {
    let saved: AuthSession | null = null;
    try {
      const raw = this.storage?.getItem(SESSION_KEY);
      saved = raw ? (JSON.parse(raw) as AuthSession) : null;
    } catch {
      saved = null;
    }
    if (!saved?.accessToken || !saved.refreshToken || !saved.user?.id) return null;
    if (saved.expiresAt > Math.floor(now.getTime() / 1000) + 30) return saved;
    try {
      return await this.refresh(saved.refreshToken);
    } catch {
      this.save(null);
      return null;
    }
  }

  async signUp(email: string, password: string): Promise<{ session: AuthSession | null; needsConfirmation: boolean }> {
    const response = await this.request("/auth/v1/signup", {
      method: "POST",
      body: JSON.stringify({ email: email.trim(), password }),
    });
    if (!response.ok) throw await errorFrom(response);
    const body = (await response.json()) as TokenResponse;
    if (!body.access_token) return { session: null, needsConfirmation: true };
    const session = toSession(body, Math.floor(Date.now() / 1000));
    this.save(session);
    return { session, needsConfirmation: false };
  }

  async signIn(email: string, password: string): Promise<AuthSession> {
    const response = await this.request("/auth/v1/token?grant_type=password", {
      method: "POST",
      body: JSON.stringify({ email: email.trim(), password }),
    });
    if (!response.ok) throw await errorFrom(response);
    const session = toSession((await response.json()) as TokenResponse, Math.floor(Date.now() / 1000));
    this.save(session);
    return session;
  }

  async refresh(refreshToken: string): Promise<AuthSession> {
    const response = await this.request("/auth/v1/token?grant_type=refresh_token", {
      method: "POST",
      body: JSON.stringify({ refresh_token: refreshToken }),
    });
    if (!response.ok) throw await errorFrom(response);
    const session = toSession((await response.json()) as TokenResponse, Math.floor(Date.now() / 1000));
    this.save(session);
    return session;
  }

  async signOut(session: AuthSession): Promise<void> {
    this.save(null);
    await this.request("/auth/v1/logout", { method: "POST" }, session.accessToken).catch(() => undefined);
  }

  /** Where the browser goes to sign in with Google; Supabase sends it back to redirectTo with tokens in the hash. */
  googleSignInUrl(redirectTo: string): string {
    const params = new URLSearchParams({ provider: "google", redirect_to: redirectTo });
    return `${this.config.url}/auth/v1/authorize?${params.toString()}`;
  }

  /**
   * Reads the tokens Supabase puts in the URL hash after Google sign-in (or an
   * email confirmation link), saves the session and returns it. The caller
   * clears the hash so tokens never sit in the address bar or history.
   */
  async sessionFromCallbackHash(hash: string): Promise<AuthSession | null> {
    const params = new URLSearchParams(hash.replace(/^#/, ""));
    const accessToken = params.get("access_token");
    const refreshToken = params.get("refresh_token");
    if (!accessToken || !refreshToken) return null;
    const response = await this.request("/auth/v1/user", { method: "GET" }, accessToken);
    if (!response.ok) throw await errorFrom(response);
    const user = (await response.json()) as { id?: string; email?: string | null };
    if (!user.id) throw new AuthError("Sign-in did not return a session. Try again.", 0);
    const expiresIn = Number(params.get("expires_in")) || 3600;
    const session: AuthSession = {
      accessToken,
      refreshToken,
      expiresAt: Math.floor(Date.now() / 1000) + expiresIn,
      user: { id: user.id, email: user.email ?? null },
    };
    this.save(session);
    return session;
  }

  /** The signed-in person's profiles row, or null when it does not exist yet. */
  async profile(session: AuthSession): Promise<ProfileRow | null> {
    const query = new URLSearchParams({
      select: "id,email,display_name,plan,trial_started_at,trial_ends_at,founder_number",
      id: `eq.${session.user.id}`,
      limit: "1",
    });
    const response = await this.request(`/rest/v1/profiles?${query.toString()}`, { method: "GET" }, session.accessToken);
    if (!response.ok) throw await errorFrom(response);
    const rows = (await response.json()) as ProfileRow[];
    return rows[0] ?? null;
  }

  /**
   * Starts the 14-day Pro trial. The database function stamps the dates and
   * refuses a second trial, so a tampered client cannot extend it.
   */
  async startTrial(session: AuthSession): Promise<ProfileRow | null> {
    const response = await this.request(
      "/rest/v1/rpc/start_trial",
      { method: "POST", body: JSON.stringify({}) },
      session.accessToken,
    );
    if (!response.ok) throw await errorFrom(response);
    return this.profile(session);
  }
}

/** The configured client, or null when accounts are not set up and the app runs as a guest. */
export function supabaseAuth(): SupabaseAuth | null {
  const config = supabaseConfig();
  return config ? new SupabaseAuth(config) : null;
}
