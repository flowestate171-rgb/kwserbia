-- Roles (agent / admin), blocking, and admin access to every search.
-- Run once in Supabase: SQL Editor -> paste -> Run. Safe to run again.

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  role text not null default 'agent' check (role in ('agent', 'admin')),
  blocked boolean not null default false,
  created_at timestamptz not null default now()
);

-- Existing accounts become agents.
insert into public.profiles (id, email)
select id, coalesce(email, '') from auth.users
on conflict (id) do nothing;

-- Every new account gets a profile (role is set by the admin API right after).
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email) values (new.id, coalesce(new.email, ''))
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- True for an admin who is not blocked. security definer avoids RLS recursion on profiles.
create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles where id = auth.uid() and role = 'admin' and not blocked
  );
$$;

-- True for any account that is not blocked.
create or replace function public.is_active()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and not blocked);
$$;

alter table public.profiles enable row level security;
drop policy if exists "read own or admin" on public.profiles;
create policy "read own or admin" on public.profiles
  for select to authenticated using (id = auth.uid() or public.is_admin());
-- No insert/update/delete policies: profile changes go through the server (service role).

-- Searches, runs and listings: agents see their own, admins see everyone's.
do $$
declare t text;
begin
  foreach t in array array['searches','scrape_runs','properties'] loop
    execute format('drop policy if exists "own rows" on public.%I', t);
    execute format('drop policy if exists "read own or admin" on public.%I', t);
    execute format('drop policy if exists "insert own" on public.%I', t);
    execute format('drop policy if exists "update own or admin" on public.%I', t);
    execute format('drop policy if exists "delete own or admin" on public.%I', t);
    execute format('create policy "read own or admin" on public.%I for select to authenticated
      using (public.is_active() and (user_id = auth.uid() or public.is_admin()))', t);
    -- Admins may insert listings found for an agent's search (saved under that agent).
    execute format('create policy "insert own" on public.%I for insert to authenticated
      with check (public.is_active() and (user_id = auth.uid() or public.is_admin()))', t);
    -- Admins may update rows of searches they open (results are synced while viewing).
    execute format('create policy "update own or admin" on public.%I for update to authenticated
      using (public.is_active() and (user_id = auth.uid() or public.is_admin()))', t);
    execute format('create policy "delete own or admin" on public.%I for delete to authenticated
      using (public.is_active() and (user_id = auth.uid() or public.is_admin()))', t);
  end loop;
end $$;
