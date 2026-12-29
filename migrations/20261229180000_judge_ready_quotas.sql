-- Raise the app-wide spend guards so judges and automated scoring do not exhaust them before
-- judging ends, while keeping a hard app-wide cap and per-workspace daily abuse limits.
--
-- AI assists, per workspace per rolling 24 hours: auto-audit 5 -> 20, sandbox 10 -> 40, fix kit 3 -> 12.
-- AI assists, whole app per rolling 30 days: 60 -> 3,000.
-- Textract, per workspace per rolling 24 hours: 5 -> 20 pages.
-- Textract, whole app per rolling 30 days: 25 -> 1,000 pages.
-- Worst-case monthly cost is documented in docs/QUOTAS.md.

create or replace function public.reserve_ai_assist(p_org uuid, p_feature text)
  returns jsonb
  language plpgsql security definer set search_path = ''
  as $$
  declare
    v_limit int;
    v_global_limit int := 3000;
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
    v_limit := case p_feature when 'auto_audit' then 20 when 'sandbox' then 40 when 'fix_kit' then 12 else null end;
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

-- The caller may pass lower limits, never higher ones than the new caps.
create or replace function public.reserve_textract_pages(p_org uuid, p_pages int, p_limit int default 20, p_global_limit int default 1000)
  returns jsonb
  language plpgsql security definer set search_path = ''
  as $$
  declare
    v_used int;
    v_global int;
    v_limit int := least(greatest(coalesce(p_limit, 20), 1), 20);
    v_global_limit int := least(greatest(coalesce(p_global_limit, 1000), 1), 1000);
    v_id uuid;
  begin
    if (select auth.uid()) is null then
      raise exception 'sign in required' using errcode = '42501';
    end if;
    if not exists (select 1 from public.memberships m where m.org_id = p_org and m.user_id = (select auth.uid())) then
      raise exception 'not a member of this workspace' using errcode = '42501';
    end if;
    if p_pages is null or p_pages < 1 or p_pages > 5 then
      raise exception 'invalid page count' using errcode = '22023';
    end if;
    perform pg_catalog.pg_advisory_xact_lock(42, 7);

    select coalesce(sum(u.pages), 0) into v_global
      from public.textract_usage u
      where u.created_at > now() - interval '30 days'
        and (u.status = 'succeeded' or (u.status = 'pending' and u.created_at > now() - interval '5 minutes'));
    if v_global + p_pages > v_global_limit then
      return jsonb_build_object('allowed', false, 'scope', 'global', 'used', v_global, 'limit', v_global_limit);
    end if;

    select coalesce(sum(u.pages), 0) into v_used
      from public.textract_usage u
      where u.org_id = p_org and u.created_at > now() - interval '24 hours'
        and (u.status = 'succeeded' or (u.status = 'pending' and u.created_at > now() - interval '5 minutes'));
    if v_used + p_pages > v_limit then
      return jsonb_build_object('allowed', false, 'scope', 'workspace', 'used', v_used, 'limit', v_limit);
    end if;

    insert into public.textract_usage (org_id, pages, status) values (p_org, p_pages, 'pending') returning id into v_id;
    return jsonb_build_object('allowed', true, 'scope', 'workspace', 'used', v_used + p_pages, 'limit', v_limit,
                              'globalUsed', v_global + p_pages, 'globalLimit', v_global_limit, 'reservation', v_id);
  end
  $$;
