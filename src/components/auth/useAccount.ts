import { useCallback, useEffect, useMemo, useState } from "react";
import { entitlementFor, type Entitlement, type ProfileRow } from "@/lib/entitlements";
import { supabaseAuth, type AuthSession, type SupabaseAuth } from "@/lib/supabase-auth";

export interface Account {
  /** Null when accounts are not set up in this build; the app then runs as a guest. */
  client: SupabaseAuth | null;
  /** True until the saved session and profile have been read. */
  loading: boolean;
  session: AuthSession | null;
  profile: ProfileRow | null;
  entitlement: Entitlement;
  refresh: () => Promise<void>;
  signOut: () => Promise<void>;
  startTrial: () => Promise<void>;
}

export function useAccount(): Account {
  const client = useMemo(() => supabaseAuth(), []);
  const [loading, setLoading] = useState(Boolean(client));
  const [session, setSession] = useState<AuthSession | null>(null);
  const [profile, setProfile] = useState<ProfileRow | null>(null);

  const load = useCallback(async (known?: AuthSession | null) => {
    if (!client) return;
    const current = known === undefined ? await client.session() : known;
    setSession(current);
    setProfile(current ? await client.profile(current).catch(() => null) : null);
  }, [client]);

  useEffect(() => {
    if (!client) return;
    let active = true;
    void (async () => {
      try {
        if (window.location.hash.includes("access_token=")) {
          const fromGoogle = await client.sessionFromCallbackHash(window.location.hash).catch(() => null);
          window.history.replaceState(null, "", window.location.pathname + window.location.search);
          if (active && fromGoogle) await load(fromGoogle);
          else if (active) await load();
        } else if (active) {
          await load();
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [client, load]);

  const signOut = useCallback(async () => {
    if (client && session) await client.signOut(session);
    setSession(null);
    setProfile(null);
  }, [client, session]);

  const startTrial = useCallback(async () => {
    if (!client || !session) return;
    setProfile(await client.startTrial(session));
  }, [client, session]);

  return {
    client,
    loading,
    session,
    profile,
    entitlement: entitlementFor(session ? (profile ?? { plan: "free" }) : null),
    refresh: () => load(),
    signOut,
    startTrial,
  };
}
