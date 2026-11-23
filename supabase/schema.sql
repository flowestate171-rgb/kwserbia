-- KW Serbia property scraper schema

create table if not exists public.searches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  client_name text not null,
  prompt text not null,
  conversation jsonb not null default '[]'::jsonb,
  criteria jsonb not null default '{}'::jsonb,
  status text not null default 'running' check (status in ('running','done','failed')),
  created_at timestamptz not null default now()
);

create table if not exists public.scrape_runs (
  id uuid primary key default gen_random_uuid(),
  search_id uuid not null references public.searches(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  portal text not null,
  apify_run_id text,
  dataset_id text,
  input jsonb,
  status text not null default 'running' check (status in ('running','done','failed')),
  error text,
  item_count int not null default 0,
  created_at timestamptz not null default now(),
  finished_at timestamptz
);

create table if not exists public.properties (
  id uuid primary key default gen_random_uuid(),
  search_id uuid not null references public.searches(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  portal text not null,
  url text,
  title text,
  price numeric,
  currency text,
  area_m2 numeric,
  rooms numeric,
  location text,
  image_url text,
  images jsonb not null default '[]'::jsonb,
  description text,
  raw jsonb,
  created_at timestamptz not null default now()
);

create index if not exists searches_user_idx on public.searches(user_id, created_at desc);
create index if not exists scrape_runs_search_idx on public.scrape_runs(search_id);
create index if not exists properties_search_idx on public.properties(search_id);

alter table public.searches enable row level security;
alter table public.scrape_runs enable row level security;
alter table public.properties enable row level security;

do $$
declare t text;
begin
  foreach t in array array['searches','scrape_runs','properties'] loop
    execute format('drop policy if exists "own rows" on public.%I', t);
    execute format('create policy "own rows" on public.%I for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid())', t);
  end loop;
end $$;

-- One row per listing URL within a search (several scraper runs can return the same listing)
create unique index if not exists properties_search_url_uidx on public.properties(search_id, url);
