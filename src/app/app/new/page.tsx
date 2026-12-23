"use client";
import { Suspense, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Gate } from "@/components/Gate";
import { ScoreBar, VerdictBadge } from "@/components/ui";
import { accessToken, backend } from "@/lib/backend/browser";
import { checkDocuments, chunkRows, type PendingDoc } from "@/lib/evidence/upload";
import { DIMENSIONS, DIMENSION_LABEL, QUESTIONS, decideVerdict, validateAnswers, type Answers } from "@/lib/rubric";

function NewAssessment() {
  const orgId = useSearchParams().get("org") ?? "";
  const router = useRouter();
  const [answers, setAnswers] = useState<Partial<Answers>>({});
  const [docs, setDocs] = useState<PendingDoc[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const answered = Object.keys(answers).length;
  const preview = useMemo(() => { const v = validateAnswers(answers); return v.ok ? decideVerdict(v.answers) : null; }, [answers]);

  const [extracting, setExtracting] = useState("");

  async function addFiles(files: FileList | null) {
    if (!files || files.length === 0) return;
    setError("");
    const added: PendingDoc[] = [];
    for (const f of [...files]) {
      if (/\.(txt|md|markdown)$/i.test(f.name)) { added.push({ name: f.name, text: await f.text() }); continue; }
      if (f.size > 4 * 1024 * 1024) { setError(`"${f.name}" is larger than 4 MB. Split it or upload a smaller file.`); continue; }
      setExtracting(`Reading ${f.name}…`);
      try {
        const token = await accessToken();
        if (!token) throw new Error("Your session ended. Sign in again.");
        const body = new FormData();
        body.set("file", f);
        body.set("org", orgId);
        const res = await fetch("/api/documents/extract", { method: "POST", headers: { authorization: `Bearer ${token}` }, body });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error ?? `Could not read "${f.name}".`);
        added.push({ name: data.name ?? f.name, text: data.text, extractor: data.extractor, pages: data.pages, costUsd: data.costUsd, label: data.label, note: data.note });
      } catch (err) { setError((err as Error).message); }
    }
    setExtracting("");
    if (added.length) setDocs((d) => [...d, ...added]);
  }

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    const f = new FormData(e.currentTarget);
    const workflow_name = String(f.get("workflow")).trim();
    const pasted = String(f.get("pasted") ?? "").trim();
    const allDocs = pasted ? [...docs, { name: "Pasted notes", text: pasted }] : docs;
    const v = validateAnswers(answers);
    if (workflow_name.length < 3) return setError("Name the workflow (3+ characters).");
    if (!v.ok) return setError(`Answer all 15 questions (${v.missing.length} left).`);
    const docError = checkDocuments(allDocs);
    if (docError) return setError(docError);
    if (!orgId) return setError("Pick a workspace first.");
    setBusy(true);
    try {
      const systems = String(f.get("systems")).split(",").map((s) => s.trim()).filter(Boolean).slice(0, 12);
      const { data: a, error } = await backend().from("assessments")
        .insert({ org_id: orgId, workflow_name, workflow_description: String(f.get("description")).trim(), systems, answers: v.answers }).select("id").single();
      if (error || !a) throw new Error(error?.message ?? "Could not save the assessment.");
      for (const d of allDocs) {
        const { data: doc, error: de } = await backend().from("evidence_documents").insert({ assessment_id: a.id, org_id: orgId, name: d.name.slice(0, 160), char_count: d.text.length, extractor: d.extractor ?? "plain-text", page_count: d.pages ?? null, extract_cost_usd: d.costUsd ?? 0 }).select("id").single();
        if (de || !doc) throw new Error(de?.message ?? "Could not save a document.");
        const { error: ce } = await backend().from("evidence_chunks").insert(chunkRows(d, { documentId: doc.id, assessmentId: a.id, orgId }));
        if (ce) throw new Error(ce.message);
      }
      router.push(`/app/a/${a.id}`);
    } catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  }

  return (
    <form className="container section" onSubmit={submit}>
      <h1>New assessment</h1>
      <div className="grid grid-2">
        <div className="card">
          <div className="field"><label htmlFor="workflow">Workflow</label><input id="workflow" name="workflow" type="text" placeholder="e.g. Maintenance work-order exception triage" required /></div>
          <div className="field"><label htmlFor="description">What happens today</label><textarea id="description" name="description" maxLength={2000} placeholder="Who does it, how often, what goes wrong" /></div>
          <div className="field"><label htmlFor="systems">Systems involved (comma-separated)</label><input id="systems" name="systems" type="text" placeholder="CMMS, ERP, shared drive" /></div>
        </div>
        <div className="card" aria-live="polite">
          <div className="row" style={{ justifyContent: "space-between" }}><h3>Live score</h3>{preview ? <VerdictBadge verdict={preview.verdict} /> : <span className="muted small">{answered}/15 answered</span>}</div>
          {preview && <div className="grid">{DIMENSIONS.map((d) => <ScoreBar key={d} label={DIMENSION_LABEL[d]} value={preview.scores[d]} />)}</div>}
        </div>
      </div>
      <div className="card" style={{ marginTop: 16 }}>
        <h3>15 questions</h3>
        <p className="muted small">Answer as things are today. 1 means not in place, 5 means fully in place. Not sure? Pick the closest answer; you can change it later with the what-if sliders.</p>
        {QUESTIONS.map((q, i) => (
          <fieldset key={q.id} className="q" style={{ border: 0, margin: 0, padding: "14px 0" }}>
            <legend><b>{i + 1}. {q.prompt}</b> <span className="muted small">{DIMENSION_LABEL[q.dimension]}</span></legend>
            <div className="opts">{q.options.map((o, k) => (
              <button type="button" key={o} className="opt" aria-pressed={answers[q.id] === k + 1} onClick={() => setAnswers((a) => ({ ...a, [q.id]: k + 1 }))}><b>{k + 1}</b>{o}</button>
            ))}</div>
          </fieldset>
        ))}
      </div>
      <div className="card" style={{ marginTop: 16 }}>
        <h3>Your documents (optional, recommended)</h3>
        <p className="muted small">SOPs, IT notes, runbooks: plain text, Markdown, PDF, PNG or JPEG, up to 5 files of 60,000 characters, 4 MB per file. PNG, JPEG and single-page PDF files are read with Amazon Textract (about $0.0015 per page, up to 5 Textract pages per workspace per day and 25 across the app per month). Multi-page PDFs use their embedded text at no cost. Agents cite them and check your answers against them.</p>
        <input type="file" accept=".txt,.md,text/plain,text/markdown,.pdf,application/pdf,.png,image/png,.jpg,.jpeg,image/jpeg" multiple disabled={Boolean(extracting)} onChange={(e) => addFiles(e.target.files)} aria-label="Upload documents" />
        {extracting && <p className="muted small" role="status">{extracting}</p>}
        {docs.length > 0 && <ul className="small">{docs.map((d, i) => <li key={i}>{d.name} · {d.text.length.toLocaleString()} chars{d.label ? <> · <b>{d.label}</b></> : null}{d.note ? <><br /><span className="muted">{d.note}</span></> : null} <button type="button" className="cite" onClick={() => setDocs((x) => x.filter((_, j) => j !== i))}>remove</button></li>)}</ul>}
        <div className="field" style={{ marginTop: 12 }}><label htmlFor="pasted">Or paste notes</label><textarea id="pasted" name="pasted" maxLength={60000} /></div>
      </div>
      {error && <p className="alert" role="alert" style={{ marginTop: 16 }}>{error}</p>}
      <div className="row" style={{ marginTop: 16 }}><button className="btn btn-primary" type="submit" disabled={busy}>{busy ? "Saving…" : "Save and continue"}</button></div>
    </form>
  );
}

export default function NewPage() { return <Gate>{() => <Suspense fallback={null}><NewAssessment /></Suspense>}</Gate>; }
