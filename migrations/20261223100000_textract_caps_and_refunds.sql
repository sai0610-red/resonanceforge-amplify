-- Textract spend guards:
--   * at most 5 Textract pages per workspace per rolling 24 hours,
--   * at most 25 Textract pages across the whole app per rolling 30 days,
--   * a reservation that ends in a failed Textract call is released, so failures do not use quota.
-- A reservation counts while it is 'pending' or 'succeeded'. Pending reservations older than
-- 5 minutes (for example a function that stopped mid-call) stop counting.

alter table public.textract_usage
  add column status text not null default 'succeeded' check (status in ('pending', 'succeeded', 'released'));

drop function public.reserve_textract_pages(uuid, int, int);

create function public.reserve_textract_pages(p_org uuid, p_pages int, p_limit int default 5, p_global_limit int default 25)
  returns jsonb
  language plpgsql security definer set search_path = ''
  as $$
  declare
    v_used int;
    v_global int;
    v_limit int := least(greatest(coalesce(p_limit, 5), 1), 5);
    v_global_limit int := least(greatest(coalesce(p_global_limit, 25), 1), 25);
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
    -- One global lock serializes reservations across all workspaces, so the global cap holds.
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
revoke execute on function public.reserve_textract_pages(uuid, int, int, int) from public, anon;
grant execute on function public.reserve_textract_pages(uuid, int, int, int) to authenticated;

-- Settle a reservation: succeeded keeps it counted, failed releases it. Only the caller's own
-- workspace reservations, and only while pending.
create function public.settle_textract_pages(p_reservation uuid, p_succeeded boolean)
  returns boolean
  language plpgsql security definer set search_path = ''
  as $$
  declare
    v_n int;
  begin
    if (select auth.uid()) is null then
      raise exception 'sign in required' using errcode = '42501';
    end if;
    update public.textract_usage u
      set status = case when p_succeeded then 'succeeded' else 'released' end
      where u.id = p_reservation and u.status = 'pending'
        and u.org_id in (select m.org_id from public.memberships m where m.user_id = (select auth.uid()));
    get diagnostics v_n = row_count;
    return v_n = 1;
  end
  $$;
revoke execute on function public.settle_textract_pages(uuid, boolean) from public, anon;
grant execute on function public.settle_textract_pages(uuid, boolean) to authenticated;
