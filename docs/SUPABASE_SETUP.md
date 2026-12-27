# SanRemes accounts (Supabase) — founder setup

Accounts are optional. With nothing configured, SanRemes runs exactly as
before: free, local, no sign-in, SanRemes LLM as the default AI. Configuring
Supabase turns on `/login` (email + password, Google) and the account side of
`/pricing` (Free / 14-day Pro trial / Pro / Founder Lifetime).

**Prices need your final confirmation before checkout opens:** Pro ₹399/month
or ₹2,999/year, Founder Lifetime ₹4,999 one-time for the first 100. Nothing
in this code charges anyone; paid checkout is not wired yet.

## 1. Create the Supabase project (free tier is fine)

1. Go to [supabase.com](https://supabase.com), sign in, **New project**.
   Pick a region near your users (e.g. Mumbai `ap-south-1`) and save the
   database password somewhere safe — you will not need it day to day.
2. In **Project Settings → API**, copy:
   - **Project URL** → `VITE_SUPABASE_URL`
   - **anon public** key → `VITE_SUPABASE_ANON_KEY`

   The anon key is a public client key; row-level security is what protects
   each person's row. **Never** put the `service_role` key in the app, in
   `.env`, or in git.

## 2. Create the tables

Open **SQL Editor** in the Supabase dashboard, paste the whole of
`supabase/migrations/20261227000000_profiles.sql`, and run it. It creates:

- `public.profiles` — one row per person: plan (`free` / `pro` / `founder`),
  trial dates, founder number (1–100).
- Row-level security: a signed-in person can read only their own row and
  edit only their display name. Plan and trial dates cannot be written from
  the client.
- A trigger that creates the profile row on sign-up.
- `start_trial()` — stamps the 14-day trial once, in the database.
- `claim_founder_seat(user_id)` — service-role only, for the future checkout
  webhook; it refuses seat 101.

(If you later use the Supabase CLI, `supabase db push` applies the same file.)

## 3. Turn on email + password

**Authentication → Providers → Email**: enable it. Decide on **Confirm
email**: on is safer (the app already tells people to check their inbox);
off lets people in immediately. Set the minimum password length to 8 to
match the app.

## 4. Turn on Google sign-in

1. In [Google Cloud Console](https://console.cloud.google.com): create (or
   pick) a project → **APIs & Services → Credentials → Create credentials →
   OAuth client ID → Web application**.
2. Authorized redirect URI: `https://<your-project-ref>.supabase.co/auth/v1/callback`
   (Supabase shows this exact value on its Google provider page).
3. Copy the Google **Client ID** and **Client secret** into Supabase
   **Authentication → Providers → Google**, and enable it.

## 5. Allow the app's return addresses

In Supabase **Authentication → URL Configuration**:

- **Site URL**: where your hosted app lives (or `http://127.0.0.1:8799` for
  local desktop testing).
- **Redirect URLs**: add every address the login page runs on, e.g.
  `http://127.0.0.1:8799/login`, `http://localhost:5199/login` (Vite dev),
  and your production `https://…/login`.

Google sign-in returns to `/login` with tokens in the URL hash; the app
reads them, saves the session, and clears the hash immediately.

## 6. Build with the keys

Vite inlines `VITE_` values at build time, so set them before building:

```sh
VITE_SUPABASE_URL=https://<your-project-ref>.supabase.co \
VITE_SUPABASE_ANON_KEY=<anon public key> \
pnpm build
```

For local dev, put the same two lines in `.env.local` (git-ignored) and run
`pnpm dev`. See `.env.example`.

## 7. Check it end to end

1. Open `/login` — email sign-up, sign-in, and **Continue with Google**
   should all work; **Continue without an account** always opens the free
   local app.
2. Open `/pricing` signed in and start the 14-day trial; the Pro card shows
   the days left. Starting it again is refused by the database.
3. In the Supabase **Table Editor → profiles**, your row shows
   `plan = free` with `trial_started_at` / `trial_ends_at` stamped.

## What is deliberately not here yet

- **Paid checkout** (Razorpay/Stripe): when you confirm the prices, the
  webhook will set `plan = 'pro'` (or call `claim_founder_seat`) with the
  service-role key on a server — never in the client.
- **Password reset email flow** and account deletion.
- Gating any existing local feature behind Pro: Free stays fully usable.
