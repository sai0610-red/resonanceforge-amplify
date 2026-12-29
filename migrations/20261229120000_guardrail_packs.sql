-- Guardrail Packs: compiled SOP rules, generated tests, and check audit log.
-- RLS mirrors evidence_documents: members of the workspace only.

create table public.guardrail_packs (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  assessment_id uuid not null references public.assessments(id) on delete cascade,
  version int not null,
  status text not null check (status in ('draft','confirmed','superseded')),
  source_hash text not null,
  pack_hash text not null,
  needs_review jsonb not null default '[]'::jsonb,
  step_map jsonb not null default '[]'::jsonb,
  created_by text not null default auth.uid(),
  created_at timestamptz not null default now(),
  unique (assessment_id, version)
);

create table public.guardrail_rules (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  pack_id uuid not null references public.guardrail_packs(id) on delete cascade,
  rule_key text not null,
  type text not null,
  params jsonb not null,
  effect text not null,
  source_sentence text not null,
  document_name text not null,
  extracted_by text not null check (extracted_by in ('parser','model')),
  review_status text not null check (review_status in ('proposed','confirmed','edited','rejected')),
  unique (pack_id, rule_key)
);

create table public.guardrail_tests (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  pack_id uuid not null references public.guardrail_packs(id) on delete cascade,
  rule_key text not null,
  name text not null,
  action jsonb not null,
  expected text not null,
  origin text not null check (origin in ('generated','manual'))
);

create table public.guardrail_checks (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  pack_id uuid not null references public.guardrail_packs(id) on delete cascade,
  proposed_by text not null,
  action jsonb not null,
  proposed_decision text,
  final_decision text not null,
  fired jsonb not null,
  created_at timestamptz not null default now()
);

create index guardrail_packs_assessment_idx on public.guardrail_packs (assessment_id);
create index guardrail_rules_pack_idx on public.guardrail_rules (pack_id);
create index guardrail_tests_pack_idx on public.guardrail_tests (pack_id);
create index guardrail_checks_pack_idx on public.guardrail_checks (pack_id);

alter table public.guardrail_packs enable row level security;
alter table public.guardrail_rules enable row level security;
alter table public.guardrail_tests enable row level security;
alter table public.guardrail_checks enable row level security;

create policy "guardrail_packs_member_all" on public.guardrail_packs for all to authenticated using (org_id in (select private.my_org_ids())) with check (org_id in (select private.my_org_ids()));
create policy "guardrail_rules_member_all" on public.guardrail_rules for all to authenticated using (org_id in (select private.my_org_ids())) with check (org_id in (select private.my_org_ids()));
create policy "guardrail_tests_member_all" on public.guardrail_tests for all to authenticated using (org_id in (select private.my_org_ids())) with check (org_id in (select private.my_org_ids()));
create policy "guardrail_checks_member_select" on public.guardrail_checks for select to authenticated using (org_id in (select private.my_org_ids()));
create policy "guardrail_checks_member_insert" on public.guardrail_checks for insert to authenticated with check (org_id in (select private.my_org_ids()));

grant select, insert, update, delete on public.guardrail_packs to authenticated;
grant select, insert, update, delete on public.guardrail_rules to authenticated;
grant select, insert, update, delete on public.guardrail_tests to authenticated;
grant select, insert on public.guardrail_checks to authenticated;
