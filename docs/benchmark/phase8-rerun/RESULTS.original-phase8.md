# Phase 8 rerun: plain Amazon Nova Lite vs ResonanceForge after the fixes

Run on Dec 29, 2026 (CT), after AWS access was restored. Every number comes from the raw outputs in raw/ and is recomputed by score.py, which is the phase 7 scorer with the system names changed. Same inputs, same ground truth (inputs/ground-truth-auto-audit.json, inputs/sandbox-cases.json) and same scoring as phase 7.

## Setup
- **Plain Nova Lite baseline** (raw/nova-baseline): one prompt per call to us.amazon.nova-lite-v1:0 on Bedrock (us-east-1), temperature 0.2, max output 4000 tokens. The prompts are the phase 7 baseline prompts (prompts-phase7.mjs), checked to be identical to the saved phase 7 baseline prompts apart from the SYSTEM/USER header lines in the dump files. 3 SOP sets x 2 repeats for auto-audit (n = 90 items) and 13 sandbox cases x 2 repeats (n = 26).
- **ResonanceForge after fix** (raw/rf-after): the fixed pipeline from branch fix/coverage-and-thresholds, commit 62630cc, run locally against the same Nova Lite model with the product's own model call (temperature 0.2), prompts taken from the fixed route files, and the product's normalization, coverage recovery, decision alignment and threshold check. Same n.
  - Difference from production: production sandbox retrieval uses Postgres full-text search. The local run uses the repo's in-memory BM25 retriever with the same fallback. All sample SOP sets fit in 2 chunks, and every sandbox call received both chunks, so retrieval returned the whole SOP set either way.
  - The auto-audit outputs are from the second full rerun (commit f91d5b7). The sandbox outputs were rerun again at 62630cc, which only changes the draft-reply correction. Both commits have the same coverage and decision logic.
- **ResonanceForge before fix** (raw/rf-before, symlink to phase 7 raw/rf): production API at commit 054411b. Its sandbox has 17 calls (13 in repeat 1, 4 in repeat 2) because of daily quotas.
- Earlier runs kept for reference: run1-before-draft-fix/ and run2-before-must-approve-fix/. They are not scored here.

## Results

| Metric | Plain Nova Lite | RF before fix | RF after fix | n |
|---|---|---|---|---|
| Auto-audit: invented-citation rate (after manual review) | 0% (0/38) | 0% (0/27) | 0% (0/40) | 90 items per system |
| Auto-audit: citations that are verbatim SOP text | 94.7% (36/38) | 66.7% (18/27) | 75.0% (30/40) | 90 |
| Auto-audit: coverage accuracy | 86.7% (78/90) | 81.1% (73/90) | 97.8% (88/90) | 90 |
| Auto-audit: answer accuracy, strict | 68.9% (62/90) | 72.2% (65/90) | 86.7% (78/90) | 90 |
| Auto-audit: answer accuracy, lenient | 75.6% (68/90) | 76.7% (69/90) | 95.6% (86/90) | 90 |
| Auto-audit: grounded-answer rate on gold-covered items | 84.2% (32/38) | 63.2% (24/38) | 100% (38/38) | 38 |
| Auto-audit: rule verdict from answers vs verdict from gold answers | 6/6 | 5/6 | 6/6 | 6 set-runs |
| Sandbox: invented-citation rate | 0% (0/26) | 0% (0/18) | 0% (0/27) | 26 / 17 / 26 calls |
| Sandbox: decision accuracy, all runs | 84.6% (22/26) | 70.6% (12/17) | 100% (26/26) | 26 / 17 / 26 |
| Sandbox: decision accuracy, repeat 1 | 84.6% (11/13) | 76.9% (10/13) | 100% (13/13) | 13 |
| Sandbox: grounded-answer rate | 84.6% (22/26) | 70.6% (12/17) | 100% (26/26) | 26 / 17 / 26 |
| Auto-audit: mean latency per call | 4,448 ms wall | 2,600 ms model | 2,448 ms model | 6 calls |
| Sandbox: mean latency per call | 780 ms wall | 777 ms model | 730 ms model | |

## Verdict
On the same model (Nova Lite), ResonanceForge after the fixes beats the plain single-prompt baseline on coverage accuracy, strict and lenient answer accuracy, grounded-answer rate and sandbox decision accuracy. Both have 0 invented citations. ResonanceForge loses on one metric: the share of auto-audit citations that are verbatim SOP text (75.0% vs 94.7%), because its reasons often paraphrase the SOP.

## What changed and what remains
- Coverage: the logistics questions that were missed before (system APIs, data freshness, integrations, observability) are covered in both repeats. The 2 remaining coverage errors are both false positives on healthcare data quality ("The spreadsheet tracker is saved on a shared drive and backed up weekly"), which the model itself marked covered. The code check only restores coverage and never removes it.
- Thresholds: L4 (120 dollars vs the 250 dollar limit) and M5 (1,200 dollars vs the 5,000 dollar limit) are Approve in both repeats. The plain Nova Lite baseline escalated both in both repeats.
- Remaining draft issue: in L4 repeat 1 the decision is Approve, but the draft reply restates the rule ("any invoice that differs ... by more than 250 dollars must be held and approved") without saying this invoice is below it. The draft correction did not catch that wording. The other three L4/M5 drafts were corrected by code.
- The plain Nova Lite baseline often gives answer 1 to questions it marks not covered, while the scoring expects the product's cautious default of 2. That lowers its strict answer accuracy. Its coverage accuracy does not depend on this.
- Small samples: 3 fictional SOP sets and 13 requests. Treat the gaps as indicative, not conclusive.

## Reproduction
    cd /workspace/amplify-hackathon/phase8-rerun
    BEDROCK_MODEL_ID=us.amazon.nova-lite-v1:0 BEDROCK_REGION=us-east-1 npx vitest run --config vitest.runner.config.ts   # runner/rerun.run.ts; never overwrites raw files
    python3 score.py
