/**
 * Deterministic coverage check for the doc-first auto-audit.
 *
 * The model decides coverage, but a small model often says "not covered" for a topic the documents
 * describe in everyday operational words (a CSV export, a morning download, kept logs, an approval
 * step). Each rubric question has a general description of what counts as evidence for its topic.
 * When the model marks a question not covered, code looks for a sentence in the uploaded documents
 * that is evidence for that topic. If it finds one, the question is marked covered and the sentence
 * is quoted as the reason. Code never turns a covered answer into "not covered".
 */
import { QUESTIONS } from "@/lib/rubric";

export interface AuditDocument { name: string; text: string }

interface TopicRule {
  /** A sentence is evidence for the topic when it matches this. */
  evidence: RegExp;
  /** Sentences matching this are not evidence, even if they match the evidence pattern. */
  exclude?: RegExp;
  /** Score used when the model's own score cannot be kept. First matching rule wins; otherwise fallback. */
  scores?: { when: RegExp; score: number }[];
  fallback: number;
}

const NEG = /\b(?:no|not|never|without|none|cannot|nobody|lack|lacks|missing)\b|n't\b/i;

export const TOPIC_RULES: Record<string, TopicRule> = {
  access_data_quality: {
    evidence: /\b(?:data|records?|entries|lists?)\b[^.]*\b(?:accura\w*|clean\w*|duplicate\w*|inconsistent|errors?|incorrect|quality|owned|owner)\b|\b(?:duplicate|inconsistent|incorrect|inaccurate)\s+(?:records?|entries|data)\b/i,
    fallback: 3,
  },
  access_unified_apis: {
    evidence: /\bAPIs?\b|\bconnections?\b|\bintegrat\w*\b|\bexport(?:s|ed)?\b|\bCSV\b|\bby hand\b|\bmanual(?:ly)?\b|\bdownload(?:s|ed)?\b|\bportal\b|\btyped? (?:back )?into\b|\binterfaces?\b|\bwebhooks?\b|\bSFTP\b|\bdatabase access\b/i,
    scores: [
      { when: /\b(?:no|without)\s+(?:\w+\s+){0,2}(?:API|connection|integration|interface)\b|\bby hand\b/i, score: 1 },
      { when: /\bAPIs?\b|\bconnections?\b|\bintegrat\w*\b|\bexport(?:s|ed)?\b|\bCSV\b|\bdownload(?:s|ed)?\b/i, score: 2 },
    ],
    fallback: 2,
  },
  access_pii_governance: {
    evidence: /\b(?:customer|patient|employee|personal|private|sensitive|confidential|protected)\s+(?:\w+\s+)?(?:data|information|details|records)\b|\bPHI\b|\bPII\b|\bprivacy\b|\bHIPAA\b|\bGDPR\b/i,
    fallback: 2,
  },
  access_latency_freshness: {
    evidence: /\b(?:overnight|nightly|real[- ]time|near[- ]real[- ]time|live|up[- ]to[- ]date|out[- ]of[- ]date|stale|hourly|daily|weekly|each (?:morning|day|night|week)|every (?:morning|day|night|hour|week)|once a (?:day|week)|end of (?:the )?day|batch)\b|\b\d{1,2}:\d{2}\b|\b\d{1,2}\s?(?:am|pm)\b|\b(?:days?|hours?|weeks?) (?:old|late|behind)\b/i,
    // Backups and archives describe durability, not how current the working data is.
    exclude: /\bback(?:ed)?[- ]?ups?\b|\barchiv\w*\b/i,
    scores: [
      { when: /\b(?:real[- ]time|live)\b/i, score: 4 },
      { when: /\b(?:overnight|nightly|\d{1,2}:\d{2}|batch)\b/i, score: 2 },
      { when: /\b(?:each morning|daily|every day|once a day|hourly)\b/i, score: 3 },
    ],
    fallback: 3,
  },
  access_integrations: {
    evidence: /\bconnections?\b|\bintegrat\w*\b|\bAPIs?\b|\bby hand\b|\bmanual(?:ly)?\b|\btyped? (?:back )?into\b|\bdownload(?:s|ed)?\b|\bexport(?:s|ed)?\b|\bCSV\b|\bspreadsheets?\b|\bre-?(?:key|enter|type)\w*\b|\bhand(?:ed)?[- ]?(?:off|over)\w*\b|\bcop(?:y|ies|ied)\b|\bsync\w*\b|\bportal\b/i,
    scores: [
      { when: /\bby hand\b|\bmanual(?:ly)?\b|\btyped? (?:back )?into\b|\bre-?(?:key|enter|type)\w*\b|\b(?:no|without)\s+(?:\w+\s+){0,2}connection\b/i, score: 1 },
    ],
    fallback: 2,
  },
  adapt_ai_strategy: {
    evidence: /\bAI\b[^.]*\b(?:strategy|plan|roadmap|priorit\w*|goals?)\b|\b(?:strategy|roadmap)\b[^.]*\bAI\b/i,
    fallback: 2,
  },
  adapt_talent_partners: {
    evidence: /\b(?:partner|vendor|consultant|developer|engineer)s?\b[^.]*\b(?:build|design|run|implement|support)\w*\b|\b(?:data|AI|IT) team\b/i,
    fallback: 2,
  },
  adapt_change_management: {
    evidence: /\btrain(?:ing|ed)?\b|\badoption\b|\broll[- ]?out\b|\bchange management\b|\bhow-to guides?\b/i,
    // A training room or centre is a place, not a practice for adopting new workflows.
    exclude: /\btraining (?:rooms?|cent(?:er|re)s?|facilit(?:y|ies)|areas?)\b/i,
    fallback: 3,
  },
  adapt_exec_sponsorship: {
    // "executive" only counts when it names a person or role, not as an adjective ("executive parking").
    evidence: /\bsponsors?\b|\bexecutives\b|\bexecutive (?:sponsors?|leaders?|leadership|team|committee|champions?|owners?|directors?|management|board)\b|\b(?:an|the|our|one|senior|named) executive\b(?=\s*(?:[,.;:]|$)\s*|\s+(?:will|who|is|has|sponsors?|supports?|owns?|champions?|leads?|reviews?|approves?)\b)|\bVP\b|\bvice president\b|\bchief \w+ officer\b|\bC[EFOT]O\b/i,
    fallback: 3,
  },
  adapt_pilot_budget: {
    evidence: /\bbudget\w*\b|\bfund(?:ing|ed|s)?\b/i,
    fallback: 2,
  },
  adopt_security_compliance: {
    evidence: /\bsecurity\b|\bcompliance\b|\bvendors?\b[^.]*\b(?:review|approv|checklist)\w*\b|\b(?:review|approv)\w*\b[^.]*\b(?:vendor|software|tool)s?\b/i,
    // Approving spending is a budget decision, not a security or compliance approval path.
    exclude: /^(?!.*\b(?:security|compliance|privacy|vendor)\w*\b).*\b(?:budget|funds?|funding|spend\w*|costs?)\b/i,
    scores: [
      { when: /\bcase[- ]by[- ]case\b|\bnot (?:been )?written\b|\bdoes not exist\b|\bno (?:formal|written)\b/i, score: 3 },
      { when: /\bchecklist\b/i, score: 4 },
    ],
    fallback: 3,
  },
  adopt_observability: {
    evidence: /\blogs?\b|\blogging\b|\bdashboards?\b|\bmonitor\w*\b|\balerts?\b|\baudit (?:trail|log)s?\b|\bmetrics\b|\bblack box\b/i,
    // A paper log or log sheet is a record people fill in, not a way to see what a system did.
    exclude: /^(?!.*\b(?:activity|application|system|audit|access|event|error|transaction|usage)[- ]logs?\b).*\b(?:paper|handwritten|written|manual|printed|initials?|initialed|signed|filed)\b[^.]*\blogs?\b|^(?!.*\b(?:activity|application|system|audit|access|event|error|transaction|usage)[- ]logs?\b).*\blog ?(?:sheets?|books?)\b|^(?!.*\b(?:activity|application|system|audit|access|event|error|transaction|usage)[- ]logs?\b).*\b(?:receiving|credit|visitor|attendance|temperature|delivery|sign[- ]?in|paper)[- ]logs?\b/i,
    scores: [
      { when: /\bno dashboards?\b|\bdo not have dashboards?\b|\blogs?\b|\blogging\b/i, score: 2 },
      { when: /\bdashboards?\b|\bmonitor\w*\b/i, score: 3 },
    ],
    fallback: 2,
  },
  adopt_human_in_loop: {
    evidence: /\bapprov\w*\b|\bsign(?:s|ed)?(?:[- ]off)?\b|\breview(?:s|ed)?\b|\bsupervisor\b|\bmanager\b|\bchecked by\b|\bsecond (?:person|clerk|reviewer)\b|\bhuman\b|\bescalat\w*\b/i,
    // Reviewing vendors or software is security review, not review of the work itself.
    exclude: /\b(?:vendor|software|tool|security)s?\b[^.]*\breview|\breview\w*\b[^.]*\b(?:vendors?|software|security)\b/i,
    scores: [
      { when: /\b(?:records?|recorded|kept|signs?|signed|signed off)\b/i, score: 4 },
    ],
    fallback: 3,
  },
  adopt_eval_testing: {
    evidence: /\b(?:test|evaluat|spot[- ]check|golden|accuracy)\w*\b[^.]*\b(?:AI|answers?|outputs?|quality|model)\b|\b(?:AI|model)\b[^.]*\b(?:test|evaluat)\w*\b/i,
    fallback: 2,
  },
  adopt_production_ownership: {
    evidence: /\b(?:look(?:s|ed)? after|owns?|owner|ownership|responsible for|maintain(?:s|ed)?|support(?:s|ed)?)\b[^.]*\b(?:software|tools?|systems?|assistant|after (?:the )?(?:trial|pilot)|production)\b|\b(?:no|a) (?:team|person|owner)\b[^.]*\b(?:named|owns?|responsible)\b|\bon[- ]call\b|\brunbooks?\b/i,
    scores: [{ when: NEG, score: 1 }],
    fallback: 3,
  },
};

interface Sentence { doc: string; text: string }

export function splitSentences(docs: readonly AuditDocument[]): Sentence[] {
  const out: Sentence[] = [];
  for (const d of docs) {
    for (const line of d.text.replace(/\r\n/g, "\n").split(/\n+/)) {
      for (const s of line.split(/(?<=[.!?])\s+(?=[A-Z0-9"'(])/)) {
        const t = s.replace(/\s+/g, " ").trim();
        // Skip bare section labels such as "Approval." so the quoted evidence is a real sentence.
        if (t.length >= 8 && t.split(" ").length >= 4) out.push({ doc: d.name, text: t });
      }
    }
  }
  return out;
}

/** The first sentence in the documents that is evidence for the question's topic, or null. */
export function findTopicEvidence(questionId: string, docs: readonly AuditDocument[]): Sentence | null {
  const rule = TOPIC_RULES[questionId];
  if (!rule) return null;
  for (const s of splitSentences(docs)) {
    if (!rule.evidence.test(s.text)) continue;
    if (rule.exclude?.test(s.text)) continue;
    return s;
  }
  return null;
}

function scoreFor(questionId: string, sentence: string): number {
  const rule = TOPIC_RULES[questionId];
  for (const s of rule.scores ?? []) if (s.when.test(sentence)) return s.score;
  return rule.fallback;
}

export interface CoverageAnswer { id: string; answer: number; reason: string; fromDocument: boolean }

/**
 * For every question the model marked not covered, check the documents for topic evidence.
 * modelAnswers: the model's own 1-5 score per question id, kept when the model gave one that is not
 * the "not covered" placeholder of 2.
 */
export function recoverCoverage<T extends CoverageAnswer>(answers: T[], docs: readonly AuditDocument[], modelAnswers: ReadonlyMap<string, number> = new Map()): T[] {
  if (docs.length === 0) return answers;
  return answers.map((a) => {
    if (a.fromDocument) return a;
    const hit = findTopicEvidence(a.id, docs);
    if (!hit) return a;
    const own = modelAnswers.get(a.id);
    const answer = own !== undefined && own !== 2 ? own : scoreFor(a.id, hit.text);
    const quote = hit.text.length > 220 ? hit.text.slice(0, 217) + "..." : hit.text;
    return { ...a, answer, reason: '"' + quote + '" (' + hit.doc + ")", fromDocument: true };
  });
}

/** The model's own numeric answers, before normalization replaced uncovered ones with 2. */
export function modelAnswerMap(raw: { answers: unknown }): Map<string, number> {
  const ids = new Set(QUESTIONS.map((q) => q.id));
  const out = new Map<string, number>();
  const src = raw.answers;
  const entries: [string, unknown][] = Array.isArray(src)
    ? src.map((e) => [String((e as { id?: unknown })?.id ?? "").trim(), (e as { answer?: unknown })?.answer])
    : src && typeof src === "object" ? Object.entries(src as Record<string, unknown>).map(([k, v]) => [k, v && typeof v === "object" ? (v as { answer?: unknown }).answer : v]) : [];
  for (const [id, v] of entries) {
    if (!ids.has(id)) continue;
    const n = typeof v === "number" ? v : Number.parseInt(String(v ?? ""), 10);
    if (Number.isInteger(n) && n >= 1 && n <= 5) out.set(id, n);
  }
  return out;
}
