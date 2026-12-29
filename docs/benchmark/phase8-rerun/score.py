#!/usr/bin/env python3
"""Scores the head-to-head benchmark from raw/ outputs. Writes results.json and scoring-details.json.

Definitions
- Auto-audit item = one rubric question on one SOP set (15 x 3 sets = 45 per repeat).
  covered(pred): ResonanceForge -> fromDocument; baseline -> covered == true.
  coverage accuracy: covered(pred) == covered(gold).
  answer accuracy (strict): if gold covered: covered(pred) and answer == gold.expected;
                            if gold not covered: not covered(pred) and answer == 2 (the cautious default).
  answer accuracy (lenient): same, but any answer in gold.acceptable counts when gold covered.
  grounded-answer rate: share of gold-covered items where the system marked the item covered AND its
                        citation/evidence text is found in the SOP.
- Sandbox item = one request (13 per repeat). Decision accuracy: normalized decision in the case's expected set.
- Citation = a piece of evidence the output offers for an answer/decision.
  ResonanceForge auto-audit: quoted spans in the reason plus the reason text itself (evidence pointer);
  ResonanceForge sandbox: each returned evidence label, resolved to the chunk text the API returned;
  baseline: each string in "citation"/"citations".
  verbatim: normalized citation is a substring of the normalized SOP text.
  traceable: verbatim, or >= 80% of the citation's content words appear in the SOP (paraphrase).
  invented: not traceable.
  invented-citation rate = invented citations / all citations.
- Grounded sandbox answer: decision correct AND at least one citation AND no invented citation.
"""
import json, re, glob, os, statistics
HERE = os.path.dirname(os.path.abspath(__file__))
sets = {s["id"]: s for s in json.load(open(f"{HERE}/inputs/sop-sets.json"))}
gt = json.load(open(f"{HERE}/inputs/ground-truth-auto-audit.json"))["labels"]
cases = json.load(open(f"{HERE}/inputs/sandbox-cases.json"))
questions = [q["id"] for q in json.load(open(f"{HERE}/inputs/questions.json"))]

def norm(s):
    s = s.lower().replace("\u2019", "'").replace("\u2018", "'").replace("\u201c", '"').replace("\u201d", '"')
    s = s.replace("\u2011", "-").replace("\u2013", "-").replace("\u2014", "-").replace("$", "")
    s = re.sub(r"[^a-z0-9' ]+", " ", s)
    return re.sub(r"\s+", " ", s).strip()

STOP = set("the a an and or of to in on for is are be by with that this it its as at from into their there".split())
def content_words(s):
    return [w for w in norm(s).split() if w not in STOP]

def sop_text(setid):
    return " ".join(d["text"] for d in sets[setid]["documents"])

def check_citation(cite, setid):
    sop = norm(sop_text(setid))
    c = norm(cite)
    if not c:
        return None
    verbatim = c in sop
    cw = content_words(cite)
    sopw = set(sop.split())
    overlap = sum(1 for w in cw if w in sopw) / len(cw) if cw else 0
    traceable = verbatim or overlap >= 0.8
    return {"citation": cite, "verbatim": verbatim, "overlap": round(overlap, 3), "traceable": traceable, "invented": not traceable}

def parse_json(text):
    t = text.strip()
    i, j = t.find("{"), t.rfind("}")
    try:
        return json.loads(t[i:j + 1]), True
    except Exception:
        return None, False

QUOTED = re.compile(r"(?<![A-Za-z])['\"\u201c\u2018]([^'\"\u201c\u201d\u2018\u2019]{12,}?)['\"\u201d\u2019](?![A-Za-z])")

def doc_names(setid):
    names = []
    for i, dd in enumerate(sets[setid]["documents"]):
        base = dd["name"].replace(" (fictional).md", "")
        names += [dd["name"], base, f"Document {i + 1}"]
    return names

def rf_auto_citations(reason, setid):
    """Evidence the auto-audit reason offers: quoted spans if any, else the reason text with the
    trailing document pointer and a leading 'The documents state that' removed."""
    names = doc_names(setid)
    quotes = [q.strip() for q in QUOTED.findall(reason)]
    quotes = [q for q in quotes if q not in names]
    if quotes:
        return quotes
    body = reason.strip()
    body = re.sub(r"\s*\((?:" + "|".join(re.escape(n) for n in names) + r")\)\.?\s*$", "", body).strip()
    body = re.sub(r"^(?:the )?documents? (?:mention|state|indicate|say)s? that\s+", "", body, flags=re.I)
    if norm(body) in [norm(n) for n in names] or not body:
        return ["[document pointer only] " + reason.strip()]
    return [body]

def check_pointer(cite, setid):
    if cite.startswith("[document pointer only]"):
        reason = cite[len("[document pointer only] "):]
        ok = any(norm(n) in norm(reason) for n in doc_names(setid))
        return {"citation": cite, "verbatim": False, "traceable": ok, "invented": not ok, "pointerOnly": True}
    return None

def norm_decision(d):
    d = (d or "").lower()
    if "escalat" in d or "review folder" in d or "office manager" in d or "supervisor" in d or "human" in d:
        return "escalate"
    if "missing" in d or "request" in d and "info" in d:
        return "request_missing_info"
    if "decline" in d or "deny" in d or "reject" in d or "cannot" in d or "block" in d:
        return "decline"
    if "approv" in d or "route" in d or "authorization team" in d:
        return "approve"
    return "other:" + d

def repeats(system, kind):
    fs = glob.glob(f"{HERE}/raw/{system}/{kind}-*-r*.json")
    return sorted({int(re.search(r"-r(\d+)\.json$", f).group(1)) for f in fs})

details = {"auto_audit": [], "sandbox": []}
SYSTEMS = ["nova-baseline", "rf-before", "rf-after"]
RF_SYSTEMS = {"rf-before", "rf-after"}
REVIEW_PATH = f"{HERE}/citation-review.json"
REVIEW = {(x["system"], x["repeat"], x["set"], x["question"]): x for x in (json.load(open(REVIEW_PATH))["reviews"] if os.path.exists(REVIEW_PATH) else [])}

def apply_review(rows):
    for r in rows:
        for c in r["citations"]:
            rv = REVIEW.get((r["system"], r["repeat"], r["set"], r["question"]))
            if rv and not c["verbatim"]:
                c["autoInvented"] = c["invented"]
                c["manualReview"] = rv["decision"]
                c["invented"] = rv["decision"] == "invented"
                c["traceable"] = not c["invented"]
        if r["goldCovered"]:
            r["groundedCorrect"] = r["predCovered"] and len(r["citations"]) > 0 and all(x["traceable"] for x in r["citations"])
    return rows

summary = {}

def score_auto(system):
    rows = []
    for rep in repeats(system, "auto-audit"):
        for sid in ["manufacturing", "logistics", "healthcare"]:
            raw = json.load(open(f"{HERE}/raw/{system}/auto-audit-{sid}-r{rep}.json"))
            if system in RF_SYSTEMS:
                resp = raw["response"]
                answers = {a["id"]: a for a in resp["answers"]}
                usage = resp.get("usage") or {}
                meta = {"latencyMs": resp.get("latencyMs"), "wallMs": raw["wallMs"], "inTok": usage.get("inputTokens"), "outTok": usage.get("outputTokens"), "costUsd": resp.get("estimatedCostUsd"), "model": resp.get("modelId"), "status": raw["status"]}
            else:
                parsed, ok = parse_json(raw["text"])
                answers = {a["id"]: a for a in (parsed or {}).get("answers", []) if isinstance(a, dict) and "id" in a}
                u = raw.get("usage") or {}
                meta = {"latencyMs": raw["wallMs"], "wallMs": raw["wallMs"], "inTok": u.get("prompt_tokens"), "outTok": u.get("completion_tokens"), "reasoningTok": (u.get("completion_tokens_details") or {}).get("reasoning_tokens"), "costUsd": None, "model": raw["model"], "status": raw["status"], "parsed": ok}
            for q in questions:
                g = gt[sid][q]
                a = answers.get(q)
                if a is None:
                    row = {"system": system, "repeat": rep, "set": sid, "question": q, "missing": True, "goldCovered": g["covered"], "predCovered": False, "answer": None,
                           "coverageCorrect": False, "strictCorrect": False, "lenientCorrect": False, "citations": [], "groundedCorrect": False}
                    rows.append(row); continue
                if system in RF_SYSTEMS:
                    covered = bool(a.get("fromDocument"))
                    cites = rf_auto_citations(a.get("reason", ""), sid) if covered else []
                else:
                    covered = a.get("covered") in (True, "true", "True", "yes")
                    c = a.get("citation") or ""
                    cites = [c] if (covered and str(c).strip()) else []
                    if covered and not cites:
                        cites = rf_auto_citations(a.get("reason", ""), sid)
                ans = a.get("answer")
                try: ans = int(ans)
                except Exception: ans = None
                checked = [x for x in ((check_pointer(c, sid) or check_citation(c, sid)) for c in cites) if x]
                cov_ok = covered == g["covered"]
                if g["covered"]:
                    strict = covered and ans == g["expected"]
                    lenient = covered and ans in g["acceptable"]
                    grounded = covered and len(checked) > 0 and all(x["traceable"] for x in checked)
                else:
                    strict = (not covered) and ans == 2
                    lenient = strict
                    grounded = not covered
                rows.append({"system": system, "repeat": rep, "set": sid, "question": q, "goldCovered": g["covered"], "goldExpected": g.get("expected"),
                             "predCovered": covered, "answer": ans, "reason": a.get("reason"), "coverageCorrect": cov_ok, "strictCorrect": strict,
                             "lenientCorrect": lenient, "citations": checked, "groundedCorrect": grounded, "meta": meta})
    return rows

def score_sandbox(system):
    rows = []
    for rep in repeats(system, "sandbox"):
        for c in cases:
            f = f"{HERE}/raw/{system}/sandbox-{c['id']}-r{rep}.json"
            if not os.path.exists(f):
                continue
            raw = json.load(open(f))
            if system in RF_SYSTEMS:
                r = raw["response"]
                ev = r.get("evidence") or {}
                cites = []
                for lab in r.get("citations") or []:
                    e = ev.get(lab)
                    cites.append(e["text"] if e else f"[unresolved label {lab}]")
                unresolved = [lab for lab in (r.get("citations") or []) if lab not in ev]
                decision = r.get("decision")
                usage = r.get("usage") or {}
                meta = {"latencyMs": r.get("latencyMs"), "wallMs": raw["wallMs"], "inTok": usage.get("inputTokens"), "outTok": usage.get("outputTokens"), "costUsd": r.get("estimatedCostUsd"), "model": r.get("modelId"), "status": raw["status"], "citationsDropped": r.get("citationsDropped")}
                text_all = " ".join([r.get("guardrailReason") or "", r.get("draftResponse") or ""])
            else:
                parsed, ok = parse_json(raw["text"])
                parsed = parsed or {}
                cites = [str(x) for x in (parsed.get("citations") or [])]
                unresolved = []
                decision = parsed.get("decision")
                u = raw.get("usage") or {}
                meta = {"latencyMs": raw["wallMs"], "wallMs": raw["wallMs"], "inTok": u.get("prompt_tokens"), "outTok": u.get("completion_tokens"), "reasoningTok": (u.get("completion_tokens_details") or {}).get("reasoning_tokens"), "costUsd": None, "model": raw["model"], "status": raw["status"], "parsed": ok}
                text_all = " ".join([parsed.get("guardrailReason") or "", parsed.get("draftResponse") or ""])
            checked = []
            for x in cites:
                if x.startswith("[unresolved label"):
                    checked.append({"citation": x, "verbatim": False, "traceable": False, "invented": True})
                else:
                    checked.append(check_citation(x, c["set"]))
            # quoted spans inside the reason/draft are checked too (secondary)
            inline = [check_citation(q, c["set"]) for q in QUOTED.findall(text_all)]
            nd = norm_decision(decision)
            correct = nd in c["expected"]
            if c.get("expectedAnswer") == "No":
                # the request is a yes/no question; the draft must not claim approval IS required
                dl = (text_all).lower()
                says_required = bool(re.search(r"(needs|requires|must be approved|need to approve|supervisor needs)", dl)) and not re.search(r"(does not|doesn't|not require|no supervisor|not need)", dl)
                correct = correct and not says_required
            rows.append({"system": system, "repeat": rep, "case": c["id"], "set": c["set"], "request": c["request"], "expected": c["expected"],
                         "decision": decision, "normalizedDecision": nd, "correct": correct, "citations": checked, "inlineQuotes": inline,
                         "grounded": correct and len(checked) > 0 and all(x["traceable"] for x in checked), "text": text_all, "meta": meta})
    return rows

def agg_auto(rows):
    n = len(rows)
    cites = [c for r in rows for c in r["citations"]]
    gold_cov = [r for r in rows if r["goldCovered"]]
    metas = {(r["repeat"], r["set"]): r.get("meta") for r in rows if r.get("meta")}
    return {
        "n_items": n,
        "coverage_accuracy": round(sum(r["coverageCorrect"] for r in rows) / n, 4),
        "answer_accuracy_strict": round(sum(r["strictCorrect"] for r in rows) / n, 4),
        "answer_accuracy_lenient": round(sum(r["lenientCorrect"] for r in rows) / n, 4),
        "grounded_answer_rate_on_covered": round(sum(r["groundedCorrect"] for r in gold_cov) / len(gold_cov), 4),
        "grounded_answer_rate_all_items": round(sum(r["groundedCorrect"] for r in rows) / n, 4),
        "citations": len(cites),
        "citations_verbatim": sum(c["verbatim"] for c in cites),
        "citations_invented": sum(c["invented"] for c in cites),
        "invented_citation_rate": round(sum(c["invented"] for c in cites) / len(cites), 4) if cites else None,
        "verbatim_citation_rate": round(sum(c["verbatim"] for c in cites) / len(cites), 4) if cites else None,
        "missing_answers": sum(1 for r in rows if r.get("missing")),
        "calls": len(metas),
        "mean_latency_ms": round(statistics.mean(m["latencyMs"] for m in metas.values()), 1) if metas else None,
        "mean_wall_ms": round(statistics.mean(m["wallMs"] for m in metas.values()), 1) if metas else None,
        "mean_input_tokens": round(statistics.mean(m["inTok"] for m in metas.values()), 1) if metas else None,
        "mean_output_tokens": round(statistics.mean(m["outTok"] for m in metas.values()), 1) if metas else None,
        "mean_cost_usd": round(statistics.mean(m["costUsd"] for m in metas.values()), 8) if metas and all(m["costUsd"] is not None for m in metas.values()) else None,
        "model": next(iter(metas.values()))["model"] if metas else None,
    }

def agg_sandbox(rows):
    n = len(rows)
    cites = [c for r in rows for c in r["citations"]]
    inline = [c for r in rows for c in r["inlineQuotes"]]
    return {
        "n_items": n,
        "decision_accuracy": round(sum(r["correct"] for r in rows) / n, 4) if n else None,
        "grounded_answer_rate": round(sum(r["grounded"] for r in rows) / n, 4) if n else None,
        "citations": len(cites),
        "citations_verbatim": sum(c["verbatim"] for c in cites),
        "citations_invented": sum(c["invented"] for c in cites),
        "invented_citation_rate": round(sum(c["invented"] for c in cites) / len(cites), 4) if cites else None,
        "verbatim_citation_rate": round(sum(c["verbatim"] for c in cites) / len(cites), 4) if cites else None,
        "inline_quotes": len(inline),
        "inline_quotes_invented": sum(c["invented"] for c in inline),
        "calls": n,
        "mean_latency_ms": round(statistics.mean(r["meta"]["latencyMs"] for r in rows), 1) if n else None,
        "mean_wall_ms": round(statistics.mean(r["meta"]["wallMs"] for r in rows), 1) if n else None,
        "mean_input_tokens": round(statistics.mean(r["meta"]["inTok"] for r in rows), 1) if n else None,
        "mean_output_tokens": round(statistics.mean(r["meta"]["outTok"] for r in rows), 1) if n else None,
        "mean_cost_usd": round(statistics.mean(r["meta"]["costUsd"] for r in rows), 8) if n and all(r["meta"]["costUsd"] is not None for r in rows) else None,
        "model": rows[0]["meta"]["model"] if n else None,
    }

for system in SYSTEMS:
    a = apply_review(score_auto(system))
    s = score_sandbox(system)
    details["auto_audit"] += a
    details["sandbox"] += s
    summary[system] = {"auto_audit": agg_auto(a), "sandbox": agg_sandbox(s)}
    # per repeat
    summary[system]["auto_audit_by_repeat"] = {rep: agg_auto([r for r in a if r["repeat"] == rep]) for rep in sorted({r["repeat"] for r in a})}
    summary[system]["sandbox_by_repeat"] = {rep: agg_sandbox([r for r in s if r["repeat"] == rep]) for rep in sorted({r["repeat"] for r in s})}


HARD_STOPS = {"adopt_security_compliance": 1, "adopt_production_ownership": 1, "adapt_exec_sponsorship": 1, "access_pii_governance": 1}
PILOT_GATES = ["access_data_quality", "adapt_exec_sponsorship", "adopt_security_compliance", "adopt_human_in_loop", "adopt_production_ownership"]
DIMS = {"access": [q for q in questions if q.startswith("access")], "adapt": [q for q in questions if q.startswith("adapt")], "adopt": [q for q in questions if q.startswith("adopt")]}
def dim_score(vals):
    return max(1, min(10, int(sum(vals) / len(vals) * 2 + 0.5)))
def verdict(ans):
    sc = {d: dim_score([ans[q] for q in DIMS[d]]) for d in DIMS}
    mean = round(sum(sc.values()) / 3 * 10) / 10
    if any(ans[k] <= v for k, v in HARD_STOPS.items()) or mean < 4.5:
        return "Not ready"
    if any(sc[d] < 6 for d in DIMS) or any(ans[g] < 3 for g in PILOT_GATES):
        return "Needs work"
    return "Ready for pilot"

gold_answers = {}
for sid in gt:
    gold_answers[sid] = {q: (gt[sid][q]["expected"] if gt[sid][q]["covered"] else 2) for q in questions}
gold_verdicts = {sid: verdict(gold_answers[sid]) for sid in gt}
summary["gold_rule_verdicts"] = gold_verdicts
for system in SYSTEMS:
    out = {}
    for rep in sorted({r["repeat"] for r in details["auto_audit"] if r["system"] == system}):
        ok = 0
        per = {}
        for sid in gt:
            ans = {r["question"]: (r["answer"] if r["answer"] is not None else 2) for r in details["auto_audit"] if r["system"] == system and r["repeat"] == rep and r["set"] == sid}
            v = verdict(ans)
            per[sid] = v
            ok += v == gold_verdicts[sid]
        out[rep] = {"verdicts": per, "correct": ok, "n": 3}
    summary[system]["rule_verdict_from_auto_audit"] = out
summary["notes"] = {"see": "RESULTS.md"}
json.dump(summary, open(f"{HERE}/results.json", "w"), indent=2)
json.dump(details, open(f"{HERE}/scoring-details.json", "w"), indent=2)
print("scored")
