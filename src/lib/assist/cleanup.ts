import type { FixKitArtifact } from "./schemas";

/** Internal scoring words that must not appear in business documents. */
const JARGON = /\b(ACCESS|ADAPT|ADOPT)\b|pilot gate|effort score|\b\d+(?:\.\d+)?\/10\b/;

/** Plain-English dimension names, used when model text echoes the internal codes. */
export function plainDimensionWords(s: string): string {
  return s
    .replace(/\bACCESS\b/g, "Data & systems")
    .replace(/\bADAPT\b/g, "Process & team")
    .replace(/\bADOPT\b/g, "Safety & ownership");
}

/**
 * Clean a fix kit artifact after the model writes it:
 * - drop lines that repeat internal scoring notes ("Required: pilot gate", "lift ACCESS to 6/10")
 * - in the 30-day checklist, drop week sections after week 4
 * - replace internal dimension codes with plain words
 */
export function cleanArtifactMarkdown(key: FixKitArtifact["key"], md: string): string {
  const out: string[] = [];
  let skipWeek = false;
  for (const line of md.replace(/\r\n/g, "\n").split("\n")) {
    const week = line.match(/^\s*#{0,6}\s*\**\s*week\s*(\d+)/i);
    if (key === "pilotChecklist" && week) skipWeek = Number(week[1]) > 4;
    else if (skipWeek && /^\s*#{1,6}\s/.test(line) && !week) skipWeek = false;
    if (skipWeek) continue;
    if (JARGON.test(line) && /^\s*(?:[-*]|\d+[.)])\s/.test(line)) continue;
    if (/^\s*(?:[-*]|\d+[.)])?\s*(?:required:\s*)?pilot gate\.?\s*$/i.test(line)) continue;
    out.push(plainDimensionWords(line));
  }
  // Drop headings left with no content under them.
  const kept: string[] = [];
  for (let i = 0; i < out.length; i++) {
    if (/^\s*#{1,6}\s/.test(out[i])) {
      let j = i + 1;
      while (j < out.length && out[j].trim() === "") j++;
      const level = (out[i].match(/^\s*(#{1,6})/) ?? ["", "#"])[1].length;
      const nextLevel = j < out.length ? (out[j].match(/^\s*(#{1,6})\s/) ?? ["", ""])[1].length : 0;
      // Only drop a section heading whose own section is empty (followed by a heading of the same or higher level).
      if (nextLevel > 0 && nextLevel <= level) { i = j - 1; continue; }
    }
    kept.push(out[i]);
  }
  const result = kept.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  return result || out.join("\n").trim();
}

const APPROVAL = /\bapprov|\bsign[- ]?off\b|\bsupervisor\b|\bmanager must\b/i;
const MISSING = /\bmissing\b|\bnot (?:provided|attached|included|given)\b|\bwithout\b|\bno (?:receipt|proof|date|po|purchase order)\b|\babsent\b/i;

/**
 * Keep the decision label consistent with the reason. Live run: the model said "Request missing info"
 * while its reason was "a supervisor must approve" and nothing was missing.
 */
export function alignDecision(decision: string, reason: string, request: string, draft: string): { decision: string; changed: boolean } {
  const saysMissing = /missing|more info|information/i.test(decision);
  if (saysMissing && APPROVAL.test(reason) && !MISSING.test(request) && !MISSING.test(reason) && !MISSING.test(draft)) {
    return { decision: "Escalate to human", changed: true };
  }
  return { decision, changed: false };
}

/**
 * Pilot access request emails ask for read-only access by default. A line keeps write access only
 * if it says write access is required or needed.
 */
export function enforceReadOnlyAccess(md: string): string {
  return md.split("\n").map((line) => {
    if (/\b(require[sd]?|need(s|ed)?|must)\b[^.]*\bwrite\b|\bwrite\b[^.]*\b(require[sd]?|need(s|ed)?|must)\b/i.test(line)) return line;
    return line
      .replace(/\bread\s*(?:and|\/|&|or)\s*write(?:\s+access|\s+permissions?)?/gi, "read-only access")
      .replace(/\bwrite(?:\s|-)?(?:only\s+)?access\b/gi, "read-only access")
      .replace(/(\baccess type:\s*)write\b/gi, "$1Read-only")
      .replace(/^(\s*(?:[-*]\s*)?(?:\*\*)?access type:(?:\*\*)?\s*)write\b/gi, "$1Read-only")
      .replace(/\bwrite permissions?\b/gi, "read-only access");
  }).join("\n");
}
