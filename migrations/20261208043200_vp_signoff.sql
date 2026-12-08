-- Share a leadership brief with a VP who has no account, and record their decision.
-- Only these two functions touch shared rows for anon; the tables stay closed to anon.

create table public.vp_decisions (
  id uuid primary key default gen_random_uuid(),
  assessment_id uuid not null references public.assessments(id) on delete cascade,
  org_id uuid not null references public.organizations(id) on delete cascade,
  decision text not null check (decision in ('approve', 'changes')),
  reviewer_name text not null check (char_length(reviewer_name) between 2 and 80),
  note text not null default '' check (char_length(note) <= 1000),
  created_at timestamptz not null default now()
);
create index vp_decisions_assessment_idx on public.vp_decisions (assessment_id, created_at desc);

alter table public.vp_decisions enable row level security;
create policy "vp_member_select" on public.vp_decisions for select to authenticated using (org_id in (select private.my_org_ids()));
grant select on public.vp_decisions to authenticated;

-- What a link holder may see: the brief, not the raw answers, documents or ledger.
create function public.get_shared_brief(p_token uuid) returns jsonb
  language sql stable security definer set search_path = ''
  as $$
    select jsonb_build_object(
      'organization', o.name,
      'workflow', a.workflow_name,
      'verdict', a.verdict,
      'scores', a.report -> 'scores',
      'verdictReasons', a.report -> 'verdictReasons',
      'gapToGo', a.report -> 'gapToGo',
      'pilotCharter', a.report -> 'pilotCharter',
      'risks', a.report -> 'critique' -> 'risks',
      'decisions', coalesce((select jsonb_agg(jsonb_build_object('decision', d.decision, 'reviewer', d.reviewer_name, 'note', d.note, 'at', d.created_at) order by d.created_at desc)
                             from public.vp_decisions d where d.assessment_id = a.id), '[]'::jsonb)
    )
    from public.assessments a join public.organizations o on o.id = a.org_id
    where a.share_token = p_token and a.status = 'complete'
  $$;
revoke execute on function public.get_shared_brief(uuid) from public;
grant execute on function public.get_shared_brief(uuid) to anon, authenticated;

create function public.submit_vp_decision(p_token uuid, p_decision text, p_reviewer text, p_note text default '')
  returns void
  language plpgsql security definer set search_path = ''
  as $$
declare
  a record;
begin
  select id, org_id into a from public.assessments where share_token = p_token and status = 'complete';
  if a.id is null then raise exception 'link not found' using errcode = 'P0002'; end if;
  if (select count(*) from public.vp_decisions where assessment_id = a.id) >= 20 then
    raise exception 'decision limit reached' using errcode = 'P0001';
  end if;
  insert into public.vp_decisions (assessment_id, org_id, decision, reviewer_name, note)
  values (a.id, a.org_id, p_decision, btrim(p_reviewer), left(coalesce(p_note, ''), 1000));
end $$;
revoke execute on function public.submit_vp_decision(uuid, text, text, text) from public;
grant execute on function public.submit_vp_decision(uuid, text, text, text) to anon, authenticated;
