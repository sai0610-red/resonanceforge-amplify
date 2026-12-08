-- Workspaces (tenants), memberships and assessments, isolated by row level security.
-- Every table: grants + RLS + policies in the same migration (Amplify Gen 3 convention).

create schema if not exists private;

create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 80),
  created_by text not null default auth.uid(),
  created_at timestamptz not null default now()
);

create table public.memberships (
  org_id uuid not null references public.organizations(id) on delete cascade,
  user_id text not null,
  role text not null default 'member' check (role in ('owner', 'member')),
  created_at timestamptz not null default now(),
  primary key (org_id, user_id)
);
create index memberships_user_idx on public.memberships (user_id);

-- The caller's workspaces. SECURITY DEFINER in a schema the Data API does not serve, so policies
-- on memberships can read memberships without recursing.
create function private.my_org_ids() returns setof uuid
  language sql stable security definer set search_path = ''
  as $$ select org_id from public.memberships where user_id = (select auth.uid()) $$;
create function private.my_owned_org_ids() returns setof uuid
  language sql stable security definer set search_path = ''
  as $$ select org_id from public.memberships where user_id = (select auth.uid()) and role = 'owner' $$;
revoke all on function private.my_org_ids() from public;
revoke all on function private.my_owned_org_ids() from public;
grant usage on schema private to authenticated;
grant execute on function private.my_org_ids() to authenticated;
grant execute on function private.my_owned_org_ids() to authenticated;

alter table public.organizations enable row level security;
create policy "org_member_select" on public.organizations for select to authenticated using (id in (select private.my_org_ids()));
create policy "org_owner_update" on public.organizations for update to authenticated
  using (id in (select private.my_owned_org_ids())) with check (id in (select private.my_owned_org_ids()));
grant select, update (name) on public.organizations to authenticated;

alter table public.memberships enable row level security;
create policy "members_see_members" on public.memberships for select to authenticated using (org_id in (select private.my_org_ids()));
create policy "owner_removes_members" on public.memberships for delete to authenticated using (org_id in (select private.my_owned_org_ids()) and user_id <> (select auth.uid()));
grant select, delete on public.memberships to authenticated;

-- Create a workspace and make the caller its owner, atomically.
create function public.create_workspace(p_name text) returns uuid
  language plpgsql security definer set search_path = ''
  as $$
declare
  uid text := (select auth.uid());
  new_id uuid;
begin
  if uid is null then raise exception 'sign in first' using errcode = '42501'; end if;
  if (select count(*) from public.memberships where user_id = uid and role = 'owner') >= 3 then
    raise exception 'workspace limit reached' using errcode = 'P0001';
  end if;
  insert into public.organizations (name, created_by) values (btrim(p_name), uid) returning id into new_id;
  insert into public.memberships (org_id, user_id, role) values (new_id, uid, 'owner');
  return new_id;
end $$;
revoke execute on function public.create_workspace(text) from public, anon;
grant execute on function public.create_workspace(text) to authenticated;

create table public.assessments (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  created_by text not null default auth.uid(),
  workflow_name text not null check (char_length(workflow_name) between 3 and 120),
  workflow_description text not null default '' check (char_length(workflow_description) <= 2000),
  systems text[] not null default '{}' check (cardinality(systems) <= 12),
  answers jsonb not null default '{}'::jsonb,
  status text not null default 'draft' check (status in ('draft', 'running', 'complete', 'failed')),
  verdict text check (verdict in ('Ready for pilot', 'Needs work', 'Not ready')),
  report jsonb,
  share_token uuid unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index assessments_org_idx on public.assessments (org_id, created_at desc);

alter table public.assessments enable row level security;
create policy "asm_member_select" on public.assessments for select to authenticated using (org_id in (select private.my_org_ids()));
create policy "asm_member_insert" on public.assessments for insert to authenticated
  with check (org_id in (select private.my_org_ids()) and created_by = (select auth.uid()));
create policy "asm_member_update" on public.assessments for update to authenticated
  using (org_id in (select private.my_org_ids())) with check (org_id in (select private.my_org_ids()));
create policy "asm_creator_or_owner_delete" on public.assessments for delete to authenticated
  using (created_by = (select auth.uid()) or org_id in (select private.my_owned_org_ids()));
grant select, insert, delete on public.assessments to authenticated;
grant update (workflow_name, workflow_description, systems, answers, status, verdict, report, share_token, updated_at) on public.assessments to authenticated;

-- One row per agent run: the cost and latency ledger.
create table public.runs (
  id uuid primary key default gen_random_uuid(),
  assessment_id uuid not null references public.assessments(id) on delete cascade,
  org_id uuid not null references public.organizations(id) on delete cascade,
  created_by text not null default auth.uid(),
  status text not null default 'running' check (status in ('running', 'complete', 'failed')),
  model_id text,
  ledger jsonb,
  totals jsonb,
  error text check (char_length(error) <= 500),
  created_at timestamptz not null default now()
);
create index runs_org_created_idx on public.runs (org_id, created_at desc);

alter table public.runs enable row level security;
create policy "runs_member_select" on public.runs for select to authenticated using (org_id in (select private.my_org_ids()));
create policy "runs_member_insert" on public.runs for insert to authenticated
  with check (org_id in (select private.my_org_ids()) and created_by = (select auth.uid()));
create policy "runs_creator_update" on public.runs for update to authenticated
  using (created_by = (select auth.uid())) with check (created_by = (select auth.uid()));
grant select, insert on public.runs to authenticated;
grant update (status, model_id, ledger, totals, error) on public.runs to authenticated;
