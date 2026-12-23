-- Spend guards for the three AI assists added in phase 6: doc-first auto-audit, workflow sandbox
-- and instant fix kit. Each call reserves one unit before the model is called; a failed call
-- releases it. Limits per workspace per rolling 24 hours: auto-audit 5, sandbox 10, fix kit 3.
-- App-wide: at most 60 assist calls per rolling 30 days (each call is one Nova Lite request,
-- well under a cent).

create table public.ai_assist_usage (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  feature text not null check (feature in ('auto_audit', 'sandbox', 'fix_kit')),
  status text not null default 'pending' check (status in ('pending', 'succeeded', 'released')),
  created_by text not null default auth.uid(),
  created_at timestamptz not null default now()
);
create index ai_assist_usage_org_idx on public.ai_assist_usage (org_id, feature, created_at desc);
create index ai_assist_usage_created_idx on public.ai_assist_usage (created_at desc);

alter table public.ai_assist_usage enable row level security;
create policy "assist_member_select" on public.ai_assist_usage for select to authenticated
  using (org_id in (select private.my_org_ids()));
grant select on public.ai_assist_usage to authenticated;

create function public.reserve_ai_assist(p_org uuid, p_feature text)
  returns jsonb
  language plpgsql security definer set search_path = ''
  as $$
  declare
    v_limit int;
    v_global_limit int := 60;
    v_used int;
    v_global int;
    v_id uuid;
  begin
    if (select auth.uid()) is null then
      raise exception 'sign in required' using errcode = '42501';
    end if;
    if not exists (select 1 from public.memberships m where m.org_id = p_org and m.user_id = (select auth.uid())) then
      raise exception 'not a member of this workspace' using errcode = '42501';
    end if;
    v_limit := case p_feature when 'auto_audit' then 5 when 'sandbox' then 10 when 'fix_kit' then 3 else null end;
    if v_limit is null then
      raise exception 'unknown feature' using errcode = '22023';
    end if;
    perform pg_catalog.pg_advisory_xact_lock(42, 8);

    select count(*) into v_global from public.ai_assist_usage u
      where u.created_at > now() - interval '30 days'
        and (u.status = 'succeeded' or (u.status = 'pending' and u.created_at > now() - interval '5 minutes'));
    if v_global + 1 > v_global_limit then
      return jsonb_build_object('allowed', false, 'scope', 'global', 'used', v_global, 'limit', v_global_limit);
    end if;

    select count(*) into v_used from public.ai_assist_usage u
      where u.org_id = p_org and u.feature = p_feature and u.created_at > now() - interval '24 hours'
        and (u.status = 'succeeded' or (u.status = 'pending' and u.created_at > now() - interval '5 minutes'));
    if v_used + 1 > v_limit then
      return jsonb_build_object('allowed', false, 'scope', 'workspace', 'used', v_used, 'limit', v_limit);
    end if;

    insert into public.ai_assist_usage (org_id, feature) values (p_org, p_feature) returning id into v_id;
    return jsonb_build_object('allowed', true, 'scope', 'workspace', 'used', v_used + 1, 'limit', v_limit, 'reservation', v_id);
  end
  $$;
revoke execute on function public.reserve_ai_assist(uuid, text) from public, anon;
grant execute on function public.reserve_ai_assist(uuid, text) to authenticated;

create function public.settle_ai_assist(p_reservation uuid, p_succeeded boolean)
  returns boolean
  language plpgsql security definer set search_path = ''
  as $$
  declare
    v_n int;
  begin
    if (select auth.uid()) is null then
      raise exception 'sign in required' using errcode = '42501';
    end if;
    update public.ai_assist_usage u
      set status = case when p_succeeded then 'succeeded' else 'released' end
      where u.id = p_reservation and u.status = 'pending'
        and u.org_id in (select m.org_id from public.memberships m where m.user_id = (select auth.uid()));
    get diagnostics v_n = row_count;
    return v_n = 1;
  end
  $$;
revoke execute on function public.settle_ai_assist(uuid, boolean) from public, anon;
grant execute on function public.settle_ai_assist(uuid, boolean) to authenticated;
