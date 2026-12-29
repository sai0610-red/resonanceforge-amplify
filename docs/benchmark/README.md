# Head-to-head benchmark: plain Amazon Nova Lite vs ResonanceForge

Both systems use the same model (us.amazon.nova-lite-v1:0 on Bedrock), the same documents and the same scoring. All documents are fictional.

- phase8-rerun/: the three sample SOP sets the coverage and threshold fixes were developed on (manufacturing, logistics, healthcare), 13 sandbox requests, 2 repeats.
- held-out/: three new fictional SOP sets (food distributor receiving, clinic prior-authorization appeals, machine shop NCR / quality hold) and 14 sandbox requests, written and labeled before either system ran. LABELS_SHA256.txt has the hashes of the inputs and labels. earlier-runs/ keeps the held-out runs made before the fallback was tightened and before the review-question fix.

## Results (Dec 29, 2026)

Phase 8 inputs, rerun after the held-out fixes:

| Metric | Plain Nova Lite | ResonanceForge | n |
|---|---|---|---|
| Auto-audit coverage accuracy | 86.7% (78/90) | 95.6% (86/90) | 90 |
| Auto-audit answer accuracy, strict | 68.9% (62/90) | 86.7% (78/90) | 90 |
| Auto-audit citations quoted word for word | 94.7% (36/38) | 45.2% (19/42) | citations |
| Auto-audit invented citations (after manual review) | 0 | 0 | citations |
| Sandbox decision accuracy | 84.6% (22/26) | 96.2% (25/26) | 26 |

Held-out set:

| Metric | Plain Nova Lite | ResonanceForge | n |
|---|---|---|---|
| Auto-audit coverage accuracy | 71.1% (64/90) | 75.6% (68/90) | 90 |
| Auto-audit answer accuracy, strict | 57.8% (52/90) | 62.2% (56/90) | 90 |
| Auto-audit answer accuracy, lenient | 57.8% (52/90) | 67.8% (61/90) | 90 |
| Auto-audit citations quoted word for word | 100% (20/20) | 60.0% (21/35) | citations |
| Auto-audit invented citations (after manual review) | 0 | 0 | citations |
| Sandbox decision accuracy, decision only | 85.7% (24/28) | 100% (28/28) | 28 |
| Sandbox decision accuracy, as scored | 85.7% (24/28) | 92.9% (26/28) | 28 |

Held-out notes:
- One ResonanceForge auto-audit call (food distributor, repeat 2) failed because Nova Lite returned JSON the app could not read, twice including its retry. The app returns an error for that call. Its 15 items count as wrong, which lowers the ResonanceForge numbers. On the 75 items from calls that completed, ResonanceForge coverage was 68/75 (90.7%) and strict accuracy 56/75 (74.7%).
- The two scored sandbox misses for ResonanceForge (F1, both repeats) have the correct decision, Approve, and a draft that says no further approval is needed. The scorer also reads the guardrail note, which says "every action needs a person to approve it" because the demo assessment is "Not assessed", and counts that as claiming approval is required.
- Before the fallback was tightened, the coverage fallback wrongly marked three uncovered questions as covered in the first run: change management ("training room"), executive sponsor ("executive parking spaces") and observability ("paper receiving log"). The first run is in earlier-runs/run1-before-tightening/.
- The remaining ResonanceForge coverage errors on completed calls are the model's own: it marks data quality covered on the clinic and machine shop sets, and misses production ownership on the machine shop set, where the fallback finds no evidence.
- Small samples: 3 SOP sets and 14 requests. Treat differences as indicative.

## Reproduce

    cd docs/benchmark/held-out        # or docs/benchmark/phase8-rerun
    python3 score.py                  # rescoring saved outputs needs no AWS access
    # To call Bedrock again (needs AWS credentials with bedrock:InvokeModel):
    # move raw/ aside first, because existing raw files are never overwritten.
    BEDROCK_MODEL_ID=us.amazon.nova-lite-v1:0 BEDROCK_REGION=us-east-1 npx vitest run --config vitest.runner.config.ts

citation-review.json records the manual review of citations the automatic check flagged. No credentials, tokens or session files are stored here.
