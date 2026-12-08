import type { Verdict } from "@/lib/rubric/verdict";

export function VerdictBadge({ verdict }: { verdict: Verdict | string }) {
  const cls = verdict === "Ready for pilot" ? "v-ready" : verdict === "Needs work" ? "v-needs" : "v-not";
  return <span className={`verdict ${cls}`}>{verdict}</span>;
}

export function ScoreBar({ label, value }: { label: string; value: number }) {
  return (
    <div className="score">
      <div className="row" style={{ justifyContent: "space-between" }}><span>{label}</span><b>{value}/10</b></div>
      <div className="bar" role="meter" aria-label={label} aria-valuemin={1} aria-valuemax={10} aria-valuenow={value}><span style={{ width: `${value * 10}%` }} /></div>
    </div>
  );
}

export type EvidenceMap = Record<string, { documentName: string; ordinal: number; text: string }>;

export function Cites({ ids, evidence }: { ids: string[]; evidence?: EvidenceMap }) {
  if (!ids?.length) return null;
  return (
    <>
      {ids.map((id) => {
        const e = evidence?.[id];
        return <button type="button" key={id} className="cite" title={e ? `${e.documentName}, part ${e.ordinal + 1}:\n${e.text}` : id} aria-label={e ? `Source ${id}: ${e.documentName}` : id}>{id}</button>;
      })}
    </>
  );
}
