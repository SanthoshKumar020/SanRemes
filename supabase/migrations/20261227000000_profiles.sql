-- SanRemes accounts: one profile row per signed-in person.
-- Plan and trial dates are written only by the functions below and by the
-- service role (checkout/webhooks later); a signed-in client can read its own
-- row and edit its display name, nothing else.

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text,
  display_name text,
  plan text not null default 'free' check (plan in ('free', 'pro', 'founder')),
  trial_started_at timestamptz,
  trial_ends_at timestamptz,
  founder_number integer unique check (founder_number between 1 and 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (plan <> 'founder' or founder_number is not null),
  check (trial_ends_at is null or trial_started_at is not null)
);

alter table public.profiles enable row level security;

create policy "read own profile"
  on public.profiles for select
  to authenticated
  using (auth.uid() = id);

create policy "update own profile"
  on public.profiles for update
  to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- Column grants are the real lock: even with the update policy above, a
-- client cannot write plan, trial dates or founder_number.
revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (display_name) on public.profiles to authenticated;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, display_name)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Starts the caller's 14-day Pro trial exactly once. The dates are stamped
-- here, in the database, so no client can extend or restart a trial.
create or replace function public.start_trial()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  started timestamptz;
begin
  if auth.uid() is null then
    raise exception 'sign in first';
  end if;
  update public.profiles
     set trial_started_at = now(),
         trial_ends_at = now() + interval '14 days',
         updated_at = now()
   where id = auth.uid()
     and trial_started_at is null
  returning trial_started_at into started;
  if started is null then
    raise exception 'trial already used';
  end if;
end;
$$;

revoke all on function public.start_trial() from public, anon;
grant execute on function public.start_trial() to authenticated;

-- Claims the next Founder Lifetime seat (first 100). Service role only:
-- call it from the checkout webhook after payment, never from the client.
create or replace function public.claim_founder_seat(user_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  seat integer;
begin
  select coalesce(max(founder_number), 0) + 1 into seat from public.profiles;
  if seat > 100 then
    raise exception 'founder seats are sold out';
  end if;
  update public.profiles
     set plan = 'founder', founder_number = seat, updated_at = now()
   where id = user_id;
  if not found then
    raise exception 'no profile for user';
  end if;
  return seat;
end;
$$;

revoke all on function public.claim_founder_seat(uuid) from public, anon, authenticated;
