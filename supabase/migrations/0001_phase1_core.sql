-- 대한목업상회 1단계: 사용자 작업(F29–F31, F44–F50)과 운영자 촬영본 관리(F24, F37, F38)

-- ── 계정 ───────────────────────────────────────────────
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  is_operator boolean not null default false,          -- F37: 운영자 권한
  generations_left int not null default 12 check (generations_left >= 0),
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;

create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id) values (new.id);  -- 가입 즉시 비공개 개인 공간
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

create function public.is_operator() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select is_operator from public.profiles where id = auth.uid()), false)
$$;

-- 본인 프로필은 읽기만 허용. is_operator·횟수 변경은 서버(service role)만.
create policy profiles_read_own on public.profiles for select using (id = auth.uid());

-- ── 작업(프로젝트) ─────────────────────────────────────
create type public.job_status as enum ('waiting', 'generating', 'reviewing', 'ready', 'failed');

create table public.jobs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,                                  -- F46: 자동 이름 '업종 · 목업 대상'
  conditions jsonb not null,                           -- 생성 조건(Draft)
  base_cut_id uuid,                                    -- F55: 무드 기준 사진 (최초 확장 시 고정)
  status public.job_status not null default 'waiting',
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index jobs_owner_updated on public.jobs (owner_id, updated_at desc);
alter table public.jobs enable row level security;
create policy jobs_owner on public.jobs for all
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());

-- 로고 (작업 단위 공유, 등록 순서 = position) — F21, F34
create table public.logos (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.jobs(id) on delete cascade,
  position int not null,
  name text not null,
  storage_path text not null,
  tags text[] not null default '{}',
  created_at timestamptz not null default now(),
  unique (job_id, position)
);
alter table public.logos enable row level security;
create policy logos_owner on public.logos for all
  using (exists (select 1 from public.jobs j where j.id = job_id and j.owner_id = auth.uid()))
  with check (exists (select 1 from public.jobs j where j.id = job_id and j.owner_id = auth.uid()));

-- 사진(컷) — F23: 면 좌표, 로고 선택, 배치(정면 기준 %)
create table public.cuts (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.jobs(id) on delete cascade,
  target text not null,
  background_path text,                                -- 합성 전 배경
  plane jsonb,                                         -- 네 점 [[x,y]*4], null이면 미지정
  logo_id uuid references public.logos(id) on delete set null,
  logo_cleared boolean not null default false,         -- F35: 직접 해제한 컷은 비워 둠
  size_pct int not null default 64 check (size_pct between 10 and 100),
  x_pct int not null default 50 check (x_pct between 0 and 100),
  y_pct int not null default 50 check (y_pct between 0 and 100),
  extras jsonb not null default '{}',                  -- 쇼핑백 설정 등
  version int not null default 1,                      -- 늦은 응답이 최신 편집을 덮지 않도록
  created_at timestamptz not null default now()
);
alter table public.cuts enable row level security;
create policy cuts_owner on public.cuts for all
  using (exists (select 1 from public.jobs j where j.id = job_id and j.owner_id = auth.uid()))
  with check (exists (select 1 from public.jobs j where j.id = job_id and j.owner_id = auth.uid()));
alter table public.jobs add constraint jobs_base_cut_fk
  foreign key (base_cut_id) references public.cuts(id) on delete set null;

-- 생성 요청 — F46/F48: 멱등 키로 중복 접수·차감 방지
create type public.gen_kind as enum ('new', 'add', 'redo');
create type public.gen_state as enum ('queued', 'generating', 'reviewing', 'ready', 'failed');

create table public.generation_requests (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  job_id uuid references public.jobs(id) on delete cascade,
  cut_id uuid references public.cuts(id) on delete set null,
  kind public.gen_kind not null,
  idempotency_key text not null,
  state public.gen_state not null default 'queued',
  charged boolean not null default false,              -- 실패·검색 실패 시 미차감
  failure_reason text,
  reference_photo_id uuid,                             -- F25: 사진 ID·사본 버전·모델 버전 연결
  reference_version int,
  model_version text,
  created_at timestamptz not null default now(),
  unique (owner_id, idempotency_key)
);
alter table public.generation_requests enable row level security;
create policy gen_read_own on public.generation_requests for select using (owner_id = auth.uid());
-- 쓰기는 서버(service role)만: 한도 확인과 차감을 서버에서 수행한다.

-- ── 운영자 촬영본 (A01–A03) ────────────────────────────
create table public.shops (
  id uuid primary key default gen_random_uuid(),
  label text not null,
  created_at timestamptz not null default now()
);
create table public.reference_photos (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  original_path text not null,                         -- 내부 보관 원본
  redacted_path text,                                  -- 식별정보·위치 메타 제거 사본
  version int not null default 1,
  tags jsonb not null default '{}',                    -- 업종·건물·외장재·간판·구도·시간대
  description text not null default '',
  active boolean not null default true,
  approved_for_reference boolean not null default false,  -- 생성 참고용
  approved_for_training boolean not null default false,   -- 학습용 (별도 승인)
  commercial_use_confirmed boolean not null default false,
  created_at timestamptz not null default now(),
  -- 사용 범위가 확인되지 않은 자료는 승인할 수 없다.
  check (not (approved_for_reference or approved_for_training) or commercial_use_confirmed),
  check (not approved_for_reference or redacted_path is not null)
);
alter table public.shops enable row level security;
alter table public.reference_photos enable row level security;
create policy shops_operator on public.shops for all
  using (public.is_operator()) with check (public.is_operator());
create policy photos_operator on public.reference_photos for all
  using (public.is_operator()) with check (public.is_operator());

-- F37: 운영 작업 감사 로그
create table public.audit_log (
  id bigint generated always as identity primary key,
  actor_id uuid not null,
  action text not null,
  target text not null,
  detail jsonb not null default '{}',
  created_at timestamptz not null default now()
);
alter table public.audit_log enable row level security;
create policy audit_operator_read on public.audit_log for select using (public.is_operator());

-- ── 비공개 스토리지 ────────────────────────────────────
-- user-assets: <owner_id>/... 경로의 본인 파일만. operator-assets: 운영자 전용.
insert into storage.buckets (id, name, public) values
  ('user-assets', 'user-assets', false),
  ('operator-assets', 'operator-assets', false);
create policy user_assets_own on storage.objects for all
  using (bucket_id = 'user-assets' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'user-assets' and (storage.foldername(name))[1] = auth.uid()::text);
create policy operator_assets on storage.objects for all
  using (bucket_id = 'operator-assets' and public.is_operator())
  with check (bucket_id = 'operator-assets' and public.is_operator());
