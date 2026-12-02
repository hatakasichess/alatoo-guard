-- AlaToo Guard — Initial Supabase Schema
-- Enables Dead Man's Switch safety timers, rescue alert tokens (with 7-day TTL),
-- and moderated community reports for signal spots & hazards in Kyrgyzstan.

create extension if not exists pgcrypto;

create table if not exists public.safety_sessions (
  id uuid primary key default gen_random_uuid(),
  rescue_token text not null unique,
  route_id text not null,
  hiker_name text not null,
  contact_name text not null,
  contact_channel text not null default '',
  clothing_desc text not null default '',
  photo_data_url text,
  status text not null check (status in ('active', 'checked_in', 'overdue', 'cancelled')) default 'active',
  deadline_at timestamptz not null,
  last_lat double precision,
  last_lon double precision,
  last_alt double precision,
  expires_at timestamptz not null default (now() + interval '7 days'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_safety_sessions_overdue
  on public.safety_sessions (status, deadline_at)
  where status = 'active';

create table if not exists public.rescue_alerts (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.safety_sessions(id) on delete cascade,
  sent_via text not null default 'telegram',
  recipient text not null,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.community_reports (
  id uuid primary key default gen_random_uuid(),
  route_id text not null,
  report_type text not null check (report_type in ('signal', 'shelter', 'water', 'hazard')),
  lat double precision not null,
  lon double precision not null,
  elevation_m integer,
  title text not null,
  note text not null default '',
  verified boolean not null default false,
  created_at timestamptz not null default now()
);

-- Enable Row Level Security
alter table public.safety_sessions enable row level security;
alter table public.rescue_alerts enable row level security;
alter table public.community_reports enable row level security;

-- Public can create a safety session and update their own session by id/token;
-- rescue_token lookups should only return non-expired sessions via RPC or Edge Function in production.
create policy "Allow anonymous insert of safety_sessions"
  on public.safety_sessions for insert
  to anon
  with check (true);

create policy "Allow anonymous status update on safety_sessions"
  on public.safety_sessions for update
  to anon
  using (expires_at > now());

create policy "Allow reading verified community reports"
  on public.community_reports for select
  to anon
  using (verified = true);

create policy "Allow submitting unverified community reports"
  on public.community_reports for insert
  to anon
  with check (verified = false);
