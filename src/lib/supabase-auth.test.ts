import { describe, expect, it, vi } from "vitest";
import { AuthError, supabaseConfig, SupabaseAuth } from "./supabase-auth";

const CONFIG = { url: "https://example.supabase.co", anonKey: "anon-key" };

function memoryStorage() {
  const values = new Map<string, string>();
  return {
    values,
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
    removeItem: (key: string) => void values.delete(key),
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

const TOKEN_BODY = {
  access_token: "access-1",
  refresh_token: "refresh-1",
  expires_in: 3600,
  user: { id: "user-1", email: "person@example.com" },
};

describe("supabaseConfig", () => {
  it("is null without the publishable key, so the app runs as a guest", () => {
    expect(supabaseConfig({})).toBeNull();
    expect(supabaseConfig({ VITE_SUPABASE_URL: "https://example.supabase.co" })).toBeNull();
  });

  it("defaults to the SanRemes Supabase project URL when only the key is set", () => {
    expect(supabaseConfig({ VITE_SUPABASE_ANON_KEY: "anon-key" }))
      .toEqual({ url: "https://vdcgtqjqbwgdlghamkac.supabase.co", anonKey: "anon-key" });
  });

  it("accepts an https project URL and trims the trailing slash", () => {
    expect(supabaseConfig({ VITE_SUPABASE_URL: "https://example.supabase.co/", VITE_SUPABASE_ANON_KEY: " anon-key " }))
      .toEqual(CONFIG);
  });

  it("refuses plain http except on this computer", () => {
    expect(supabaseConfig({ VITE_SUPABASE_URL: "http://example.supabase.co", VITE_SUPABASE_ANON_KEY: "k" })).toBeNull();
    expect(supabaseConfig({ VITE_SUPABASE_URL: "http://127.0.0.1:54321", VITE_SUPABASE_ANON_KEY: "k" }))
      .toEqual({ url: "http://127.0.0.1:54321", anonKey: "k" });
    expect(supabaseConfig({ VITE_SUPABASE_URL: "not a url", VITE_SUPABASE_ANON_KEY: "k" })).toBeNull();
  });
});

describe("SupabaseAuth", () => {
  it("signs in with email and password and saves the session", async () => {
    const fetchFn = vi.fn(async () => jsonResponse(TOKEN_BODY));
    const storage = memoryStorage();
    const auth = new SupabaseAuth(CONFIG, { fetchFn, storage });
    const session = await auth.signIn(" person@example.com ", "secret-password");
    expect(session.user).toEqual({ id: "user-1", email: "person@example.com" });
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://example.supabase.co/auth/v1/token?grant_type=password");
    expect(JSON.parse(init.body as string)).toEqual({ email: "person@example.com", password: "secret-password" });
    expect((init.headers as Record<string, string>).apikey).toBe("anon-key");
    expect(await auth.session()).toEqual(session);
  });

  it("surfaces the server's sign-in error", async () => {
    const auth = new SupabaseAuth(CONFIG, {
      fetchFn: async () => jsonResponse({ msg: "Invalid login credentials" }, 400),
      storage: memoryStorage(),
    });
    await expect(auth.signIn("person@example.com", "wrong")).rejects.toThrowError(
      new AuthError("Invalid login credentials", 400),
    );
  });

  it("reports when sign-up needs email confirmation", async () => {
    const auth = new SupabaseAuth(CONFIG, {
      fetchFn: async () => jsonResponse({ id: "user-1", email: "person@example.com" }),
      storage: memoryStorage(),
    });
    expect(await auth.signUp("person@example.com", "secret-password"))
      .toEqual({ session: null, needsConfirmation: true });
    expect(await auth.session()).toBeNull();
  });

  it("builds the Google sign-in URL with the return address", () => {
    const auth = new SupabaseAuth(CONFIG, { storage: memoryStorage() });
    expect(auth.googleSignInUrl("http://127.0.0.1:8799/login"))
      .toBe("https://example.supabase.co/auth/v1/authorize?provider=google&redirect_to=http%3A%2F%2F127.0.0.1%3A8799%2Flogin");
  });

  it("turns the Google callback hash into a saved session", async () => {
    const fetchFn = vi.fn(async () => jsonResponse({ id: "user-1", email: "person@example.com" }));
    const auth = new SupabaseAuth(CONFIG, { fetchFn, storage: memoryStorage() });
    const session = await auth.sessionFromCallbackHash("#access_token=a&refresh_token=r&expires_in=3600&token_type=bearer");
    expect(session?.user.id).toBe("user-1");
    expect(session?.accessToken).toBe("a");
    expect(await auth.sessionFromCallbackHash("#error=access_denied")).toBeNull();
  });

  it("refreshes an expired saved session and forgets it when refresh fails", async () => {
    const storage = memoryStorage();
    const expired = {
      accessToken: "old", refreshToken: "refresh-1", expiresAt: 1,
      user: { id: "user-1", email: "person@example.com" },
    };
    storage.setItem("sanremes-supabase-session", JSON.stringify(expired));
    const ok = new SupabaseAuth(CONFIG, { fetchFn: async () => jsonResponse(TOKEN_BODY), storage });
    expect((await ok.session())?.accessToken).toBe("access-1");

    storage.setItem("sanremes-supabase-session", JSON.stringify(expired));
    const failing = new SupabaseAuth(CONFIG, {
      fetchFn: async () => jsonResponse({ msg: "Invalid Refresh Token" }, 400),
      storage,
    });
    expect(await failing.session()).toBeNull();
    expect(storage.values.size).toBe(0);
  });

  it("reads only the signed-in person's profile row", async () => {
    const fetchFn = vi.fn(async () => jsonResponse([{ id: "user-1", plan: "free" }]));
    const auth = new SupabaseAuth(CONFIG, { fetchFn, storage: memoryStorage() });
    const session = { accessToken: "a", refreshToken: "r", expiresAt: 9999999999, user: { id: "user-1", email: null } };
    expect(await auth.profile(session)).toEqual({ id: "user-1", plan: "free" });
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain("/rest/v1/profiles?");
    expect(url).toContain("id=eq.user-1");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer a");
  });
});
