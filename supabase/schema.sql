-- HR Resume Screening Dashboard - Supabase Schema
-- Run this entire script in the Supabase SQL Editor.

create extension if not exists "pgcrypto";

-- 1. Job postings
create table if not exists public.jobs (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  title text not null,
  department text,
  location text,
  experience text,
  salary_range text,
  employment_type text default 'Full-time',
  description text not null,
  about_role text,
  responsibilities text,
  qualifications text,
  qualification_bullets jsonb not null default '[]'::jsonb,
  form_fields jsonb not null default '[]'::jsonb,
  linkedin_url text,
  status text not null default 'open' check (status in ('open', 'closed', 'archived')),
  last_checked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Candidates & AI analysis results
create table if not exists public.candidates (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.jobs(id) on delete cascade,
  full_name text not null,
  email text,
  phone text,
  linkedin_url text,
  cover_letter text,
  extra_fields jsonb not null default '{}'::jsonb,
  source text not null default 'upload' check (source in ('apply_link', 'upload')),
  resume_filename text not null,
  resume_storage_path text not null,
  resume_text text not null default '',
  status text not null default 'pending' check (status in ('pending', 'shortlisted', 'not_selected', 'error')),
  hr_tag text check (hr_tag in ('selected', 'maybe', 'rejected')),
  hr_feedback text,
  match_score integer check (match_score >= 0 and match_score <= 100),
  summary text,
  reasoning text,
  strengths jsonb not null default '[]'::jsonb,
  gaps jsonb not null default '[]'::jsonb,
  model_used text,
  emailed_at timestamptz,
  resume_viewed_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists candidates_job_id_idx on public.candidates(job_id);
create index if not exists candidates_status_idx on public.candidates(status);
create index if not exists candidates_emailed_at_idx on public.candidates(emailed_at);

-- 3. App settings (single row)
create table if not exists public.app_settings (
  id integer primary key default 1 check (id = 1),
  report_email text not null default 'hr@pixel-studios.com',
  cron_enabled boolean not null default false,
  cron_time text not null default '09:00',
  cron_timezone text not null default 'Asia/Kolkata',
  no_open_jobs_notified boolean not null default false,
  last_report_sent_at timestamptz,
  updated_at timestamptz not null default now()
);

insert into public.app_settings (id, report_email)
values (1, 'hr@pixel-studios.com')
on conflict (id) do nothing;

-- 4. Enable Row Level Security (only authenticated HR users can access)
alter table public.jobs enable row level security;
alter table public.candidates enable row level security;
alter table public.app_settings enable row level security;

drop policy if exists "Authenticated HR full access to jobs" on public.jobs;
create policy "Authenticated HR full access to jobs"
  on public.jobs for all
  to authenticated
  using (true)
  with check (true);

drop policy if exists "Authenticated HR full access to candidates" on public.candidates;
create policy "Authenticated HR full access to candidates"
  on public.candidates for all
  to authenticated
  using (true)
  with check (true);

drop policy if exists "Authenticated HR full access to settings" on public.app_settings;
create policy "Authenticated HR full access to settings"
  on public.app_settings for all
  to authenticated
  using (true)
  with check (true);

-- 4b. Saved HR AI chat history threads
create table if not exists public.chat_threads (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  job_id uuid references public.jobs(id) on delete set null,
  messages jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists chat_threads_updated_at_idx on public.chat_threads(updated_at desc);
alter table public.chat_threads enable row level security;

drop policy if exists "Authenticated HR full access to chat_threads" on public.chat_threads;
create policy "Authenticated HR full access to chat_threads"
  on public.chat_threads for all
  to authenticated
  using (true)
  with check (true);

-- Public users may read OPEN job metadata via the /apply/[jobId] page
drop policy if exists "Public can view open jobs" on public.jobs;
create policy "Public can view open jobs"
  on public.jobs for select
  to anon
  using (status = 'open');

-- 5. Private Storage bucket for PDF resumes
insert into storage.buckets (id, name, public)
values ('resumes', 'resumes', false)
on conflict (id) do nothing;

drop policy if exists "Authenticated HR can read resumes" on storage.objects;
create policy "Authenticated HR can read resumes"
  on storage.objects for select
  to authenticated
  using (bucket_id = 'resumes');

drop policy if exists "Authenticated HR can upload resumes" on storage.objects;
create policy "Authenticated HR can upload resumes"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'resumes');

drop policy if exists "Authenticated HR can delete resumes" on storage.objects;
create policy "Authenticated HR can delete resumes"
  on storage.objects for delete
  to authenticated
  using (bucket_id = 'resumes');
