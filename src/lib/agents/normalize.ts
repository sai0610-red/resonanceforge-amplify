
/**
 * Tolerant normalization of model JSON before schema validation.
 *
 * Live Nova Lite runs showed the model returns the right content in slightly different shapes:
 * dataFlows / guardrails as objects ({from, to, description}) instead of strings, more than six
 * week entries for a 30-day plan, strings longer than a display limit, numbers as strings, and
 * severity in other words. None of these change meaning, so we reshape and trim them here.
 * Anything that is genuinely missing or wrong still fails validation and triggers the repair retry.
 */
import type { AgentName } from "./llm";
import { QUESTIONS, QUESTION_BY_ID } from "../rubric/questions";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

const TEXT_KEYS = ["description", "text", "flow", "guardrail", "risk", "item", "name", "summary", "focus", "mitigation"];

/** Turn a string, number or object into a display string. */
export function toText(v: unknown): unknown {
  if (typeof v === "string" || v == null) return v;
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  if (Array.isArray(v)) return v.map(toText).filter((x) => typeof x === "string").join("; ");
  if (isObj(v)) {
    if (typeof v.from === "string" && typeof v.to === "string") {
      const d = typeof v.description === "string" ? `: ${v.description}` : "";
      return `${v.from} -> ${v.to}${d}`;
    }
    for (const k of TEXT_KEYS) if (typeof v[k] === "string") return v[k];
    const parts = Object.values(v).filter((x) => typeof x === "string") as string[];
    return parts.length ? parts.join(": ") : v;
  }
  return v;
}

const clip = (v: unknown, max: number): unknown => (typeof v === "string" && v.length > max ? v.slice(0, max - 1).trimEnd() + "…" : v);

function textList(v: unknown, maxItems: number, maxLen: number): unknown {
  if (v == null) return [];
  const arr = Array.isArray(v) ? v : [v];
  return arr.map(toText).filter((x) => !(typeof x === "string" && !x.trim())).slice(0, maxItems).map((x) => clip(x, maxLen));
}

function citations(v: unknown): unknown {
  if (v == null) return [];
  const arr = Array.isArray(v) ? v : [v];
  return arr.map((c) => (isObj(c) ? (c.label ?? c.id ?? c.citation) : c)).filter((c) => typeof c === "string").slice(0, 8);
}

const toInt = (v: unknown): unknown => {
  if (typeof v === "string" && /^\s*\d+\s*$/.test(v)) return Number(v);
  if (typeof v === "number") return Math.round(v);
  return v;
};
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
/** A 1-5 answer given as a number, "2", "2/5", or the option's label text. */
const answerValue = (v: unknown, questionId: unknown): unknown => {
  if (typeof v === "string") {
    const m = v.match(/^\s*([1-5])(\s*\/\s*5)?\s*$/);
    if (m) return Number(m[1]);
    const q = typeof questionId === "string" ? QUESTION_BY_ID.get(questionId) : undefined;
    const pool = q ? [q] : QUESTIONS;
    for (const qq of pool) { const i = qq.options.findIndex((o) => norm(o) === norm(v) || norm(v).startsWith(norm(o))); if (i >= 0) return i + 1; }
    return v;
  }
  const x = toInt(v);
  return typeof x === "number" ? Math.max(1, Math.min(5, x)) : x;
};

function toBool(v: unknown): unknown {
  if (typeof v === "string") { if (/^(true|yes|y)$/i.test(v.trim())) return true; if (/^(false|no|n)$/i.test(v.trim())) return false; }
  return v;
}

function severity(v: unknown): unknown {
  if (typeof v !== "string") return v;
  const s = v.trim().toLowerCase();
  if (/^(high|critical|severe)$/.test(s)) return "high";
  if (/^(medium|moderate|med)$/.test(s)) return "medium";
  if (/^(low|minor)$/.test(s)) return "low";
  return v;
}

function verdict(v: unknown): unknown {
  if (typeof v !== "string") return v;
  const s = v.trim().toLowerCase();
  if (/ready for pilot|^ready$|^go$/.test(s)) return "Ready for pilot";
  if (/needs? work|conditional/.test(s)) return "Needs work";
  if (/not ready|no-go|not_ready/.test(s)) return "Not ready";
  return v;
}

const objs = (v: unknown): Obj[] => (Array.isArray(v) ? v.filter(isObj) : []);

export function normalizeAgentOutput(agent: AgentName, raw: unknown): unknown {
  if (!isObj(raw)) return raw;
  // Some replies wrap the whole object in {"Shape": {...}}.
  if (!("dimensions" in raw) && !("agents" in raw) && !("weeks" in raw) && !("risks" in raw)) {
    const inner = Object.values(raw).filter(isObj);
    if (Object.keys(raw).length === 1 && inner.length === 1) raw = inner[0];
  }
  const o: Obj = { ...(raw as Obj) };
  switch (agent) {
    case "diagnostician": {
      if (!isObj(o.dimensions) && ["access", "adapt", "adopt"].every((d) => d in o)) o.dimensions = { access: o.access, adapt: o.adapt, adopt: o.adopt };
      if (isObj(o.dimensions)) {
        const dims: Obj = { ...o.dimensions };
        for (const d of ["access", "adapt", "adopt"]) {
          const cur = dims[d];
          const x: Obj = typeof cur === "string" ? { narrative: cur, citations: [] } : isObj(cur) ? { ...cur } : {};
          x.narrative = clip(toText(x.narrative), 700);
          x.citations = citations(x.citations);
          dims[d] = x;
        }
        o.dimensions = dims;
      }
      // Keep only checks that name a real question and whose answers map to 1-5. The pipeline then drops
      // checks that agree with the answer or have no valid citation, so dropping here loses nothing real.
      o.claimChecks = objs(o.claimChecks).map((c) => ({
        ...c, claimedAnswer: answerValue(c.claimedAnswer, c.questionId), evidenceSuggests: answerValue(c.evidenceSuggests, c.questionId), explanation: clip(toText(c.explanation) ?? "", 400), citations: citations(c.citations),
      })).filter((c: Record<string, unknown>) => typeof c.questionId === "string" && QUESTION_BY_ID.has(c.questionId) && typeof c.claimedAnswer === "number" && typeof c.evidenceSuggests === "number").slice(0, 6);
      return o;
    }
    case "architect": {
      o.summary = clip(toText(o.summary), 600);
      o.agents = objs(o.agents).slice(0, 6).map((a) => ({
        ...a, name: clip(toText(a.name), 60), responsibility: clip(toText(a.responsibility), 300), tools: textList(a.tools, 6, 80), humanApproval: toBool(a.humanApproval ?? false),
      }));
      o.dataFlows = textList(o.dataFlows, 8, 200);
      o.guardrails = textList(o.guardrails, 8, 200);
      o.citations = citations(o.citations);
      return o;
    }
    case "pilot_planner": {
      o.objective = clip(toText(o.objective), 300);
      o.scopeIn = textList(o.scopeIn, 6, 160);
      o.scopeOut = textList(o.scopeOut, 6, 160);
      o.successMetrics = objs(o.successMetrics).slice(0, 5).map((m) => ({ ...m, metric: clip(toText(m.metric), 120), howMeasured: clip(toText(m.howMeasured) ?? "", 200), target: clip(toText(m.target) ?? "Measure in week 1", 80) }));
      // A 30-day plan has at most about six week entries; keep the first six and number them 1..n.
      o.weeks = objs(o.weeks).slice(0, 6).map((w, i) => ({ ...w, week: i + 1, focus: clip(toText(w.focus), 200) }));
      o.raci = objs(o.raci).slice(0, 6).map((r) => ({ ...r, role: clip(toText(r.role), 60), responsibility: clip(toText(r.responsibility) ?? "", 160) }));
      o.killCriteria = textList(o.killCriteria, 5, 200);
      o.citations = citations(o.citations);
      return o;
    }
    case "critic": {
      o.risks = objs(o.risks).slice(0, 6).map((r) => ({ ...r, risk: clip(toText(r.risk), 200), severity: severity(r.severity ?? "medium"), mitigation: clip(toText(r.mitigation) ?? "", 240), citations: citations(r.citations) }));
      o.recommendedVerdict = verdict(o.recommendedVerdict);
      o.verdictRationale = clip(toText(o.verdictRationale) ?? "", 500);
      return o;
    }
  }
}
