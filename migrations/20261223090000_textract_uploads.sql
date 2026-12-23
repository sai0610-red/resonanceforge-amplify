-- Amazon Textract uploads: record how each document's text was extracted, and cap Textract pages
-- per workspace per rolling 24 hours so uploads cannot run up a bill.

alter table public.evidence_documents
  add column extractor text not null default 'plain-text'
    check (extractor in ('plain-text', 'amazon-textract', 'embedded-pdf-text')),
  add column page_count int check (page_count between 1 and 10000),
  add column extract_cost_usd numeric(10, 6) not null default 0 check (extract_cost_usd >= 0);

-- One row per Textract page reservation. Written only through reserve_textract_pages.
create table public.textract_usage (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  pages int not null check (pages between 1 and 10),
  created_by text not null default auth.uid(),
  created_at timestamptz not null default now()
);
create index textract_usage_org_idx on public.textract_usage (org_id, created_at);

alter table public.textract_usage enable row level security;
create policy "textract_usage_member_select" on public.textract_usage for select to authenticated
  using (org_id in (select private.my_org_ids()));
grant select on public.textract_usage to authenticated;

-- Reserve p_pages of the workspace's Textract quota. Members only. An advisory lock per workspace
-- makes the check-and-insert atomic, so concurrent uploads cannot both pass the limit.
create function public.reserve_textract_pages(p_org uuid, p_pages int, p_limit int default 10)
  returns jsonb
  language plpgsql security definer set search_path = ''
  as $$
  declare
    v_used int;
    v_limit int := least(greatest(coalesce(p_limit, 10), 1), 10);
  begin
    if (select auth.uid()) is null then
      raise exception 'sign in required' using errcode = '42501';
    end if;
    if not exists (select 1 from public.memberships m where m.org_id = p_org and m.user_id = (select auth.uid())) then
      raise exception 'not a member of this workspace' using errcode = '42501';
    end if;
    if p_pages is null or p_pages < 1 or p_pages > 10 then
      raise exception 'invalid page count' using errcode = '22023';
    end if;
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_org::text, 42));
    select coalesce(sum(u.pages), 0) into v_used
      from public.textract_usage u
      where u.org_id = p_org and u.created_at > now() - interval '24 hours';
    if v_used + p_pages > v_limit then
      return jsonb_build_object('allowed', false, 'used', v_used, 'limit', v_limit);
    end if;
    insert into public.textract_usage (org_id, pages) values (p_org, p_pages);
    return jsonb_build_object('allowed', true, 'used', v_used + p_pages, 'limit', v_limit);
  end
  $$;
revoke execute on function public.reserve_textract_pages(uuid, int, int) from public, anon;
grant execute on function public.reserve_textract_pages(uuid, int, int) to authenticated;
