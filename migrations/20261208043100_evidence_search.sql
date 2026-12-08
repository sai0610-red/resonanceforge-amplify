-- Customer documents, chunked and ranked with Postgres full-text search: grounding that runs
-- inside the Amplify backend database, with no extra service and no embedding cost.

create table public.evidence_documents (
  id uuid primary key default gen_random_uuid(),
  assessment_id uuid not null references public.assessments(id) on delete cascade,
  org_id uuid not null references public.organizations(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 160),
  char_count int not null check (char_count between 1 and 60000),
  created_by text not null default auth.uid(),
  created_at timestamptz not null default now()
);
create index evidence_documents_assessment_idx on public.evidence_documents (assessment_id);

create table public.evidence_chunks (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.evidence_documents(id) on delete cascade,
  assessment_id uuid not null references public.assessments(id) on delete cascade,
  org_id uuid not null references public.organizations(id) on delete cascade,
  document_name text not null,
  ordinal int not null check (ordinal >= 0),
  text text not null check (char_length(text) between 1 and 2000),
  tsv tsvector generated always as (to_tsvector('english', text)) stored,
  unique (document_id, ordinal)
);
create index evidence_chunks_tsv_idx on public.evidence_chunks using gin (tsv);
create index evidence_chunks_assessment_idx on public.evidence_chunks (assessment_id);

alter table public.evidence_documents enable row level security;
create policy "doc_member_select" on public.evidence_documents for select to authenticated using (org_id in (select private.my_org_ids()));
create policy "doc_member_insert" on public.evidence_documents for insert to authenticated
  with check (org_id in (select private.my_org_ids()) and created_by = (select auth.uid())
    and assessment_id in (select id from public.assessments where org_id in (select private.my_org_ids())));
create policy "doc_member_delete" on public.evidence_documents for delete to authenticated using (org_id in (select private.my_org_ids()));
grant select, insert, delete on public.evidence_documents to authenticated;

alter table public.evidence_chunks enable row level security;
create policy "chunk_member_select" on public.evidence_chunks for select to authenticated using (org_id in (select private.my_org_ids()));
create policy "chunk_member_insert" on public.evidence_chunks for insert to authenticated
  with check (org_id in (select private.my_org_ids())
    and document_id in (select id from public.evidence_documents where org_id in (select private.my_org_ids())));
grant select, insert (document_id, assessment_id, org_id, document_name, ordinal, text) on public.evidence_chunks to authenticated;

-- Top-k chunks for an assessment. SECURITY INVOKER (the default), so RLS still decides what the
-- caller can see. Terms are OR-ed so a long query still matches; ts_rank_cd orders by cover density.
create function public.search_evidence(p_assessment uuid, p_query text, p_k int default 6)
  returns table (id uuid, document_name text, ordinal int, text text, rank real)
  language sql stable set search_path = ''
  as $$
    with q as (
      select nullif(replace(pg_catalog.plainto_tsquery('english', left(p_query, 2000))::text, ' & ', ' | '), '')::tsquery as query
    )
    select c.id, c.document_name, c.ordinal, c.text, pg_catalog.ts_rank_cd(c.tsv, q.query) as rank
    from public.evidence_chunks c, q
    where c.assessment_id = p_assessment and q.query is not null and c.tsv @@ q.query
    order by rank desc, c.document_name, c.ordinal
    limit least(greatest(p_k, 1), 12)
  $$;
revoke execute on function public.search_evidence(uuid, text, int) from public, anon;
grant execute on function public.search_evidence(uuid, text, int) to authenticated;
