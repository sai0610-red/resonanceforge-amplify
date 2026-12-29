# ResonanceForge for AWS Amplify

**Know if a workflow is ready for an AI agent before you fund the pilot.**

An operations or AI-transformation lead picks one workflow, answers 15 questions and adds the team's SOPs. ResonanceForge returns:

- **Readiness scores** for ACCESS (data and systems), ADAPT (strategy, people, budget) and ADOPT (security, evals, ownership), from a fixed rubric in code. The model explains the scores; it never sets them.
- **A verdict gate**: hard-stop rules (no security path, no owner, no sponsor, no data governance) and pilot gates. The Critic agent may lower the verdict with a reason, never raise it.
- **The cheapest path to a go**: an optimizer that finds the minimum-effort set of answer upgrades that flips the verdict to *Ready for pilot*. Drag any answer and it recomputes in the browser.
- **Claim check**: agents read your documents, cite them, and flag answers your own SOPs contradict. Citations to text the agent was not shown are removed before you see the report.
- **A 30-day pilot charter** with metrics, weekly plan, RACI and kill criteria.
- **A VP sign-off link**: your sponsor reads a brief and approves or requests changes without an account.
- **A run ledger**: tokens, time and estimated Bedrock cost for every agent call.

Try the live demo at [`/demo`](https://resonanceforge-amplify.amplify.app/demo): the real pipeline and rubric on three fictional industry templates (manufacturing, supply chain & finance, healthcare administration), with scripted model replies, so it runs for free.

## Live app

- **Production on AWS Amplify Gen 3 (us-east-1): https://resonanceforge-amplify.amplify.app**
- **Free scripted demo (no sign-in, no model cost): https://resonanceforge-amplify.amplify.app/demo**
- Production health: https://resonanceforge-amplify.amplify.app/api/health returns `{"ok":true,"backend":true,"model":"us.amazon.nova-lite-v1:0"}`
- Preview environment (used during testing): https://preview-d6te--resonanceforge-amplify.amplify.app

Production check (Dec 22, 2026): `/`, `/demo`, `/login`, `/app` and `/api/health` returned 200; a new test user signed up, created a workspace, uploaded two fictional documents, and ran 3 live Bedrock assessments, all completed in 10,813-12,208 ms of model time at $0.000629-$0.000762 each (`docs/agent-toolkit/live-production-ledger-summary.txt`).

### Measured live Bedrock runs (preview, Dec 22, 2026)

Twelve consecutive signed-in assessments on the final preview deployment, all completed. Numbers come from the run ledger saved with each report (docs/agent-toolkit/live-bedrock-ledger-summary.txt).

| | Value |
|---|---|
| Model | us.amazon.nova-lite-v1:0 |
| Success | 12 of 12 |
| Total model time per assessment | 10,874 ms min, 13,578 ms median, 16,629 ms max |
| Client wall time per request | 11.4 s to 17.2 s |
| Diagnostician | 2,255-4,980 ms; 1,145-2,331 input / 288-970 output tokens |
| Architect | 1,438-3,554 ms; 1,296-1,410 input / 225-710 output tokens |
| Pilot Planner | 3,087-8,849 ms; 1,120-2,309 input / 443-1,190 output tokens |
| Critic | 2,044-4,140 ms; 1,211-1,328 input / 326-425 output tokens |
| Estimated cost per assessment | $0.000695 min, $0.000779 mean, $0.000952 max |

The cost uses the ledger prices of $0.00006 per 1,000 input tokens and $0.00024 per 1,000 output tokens, which match the AWS Price List for Nova Lite on-demand in us-east-1. Amplify cuts server functions at 60 s; the slowest of these runs used about 17 s of model time, so the four agents run in one request and no step-per-request split was needed.

Before a fix to JSON handling, 2 of the first 6 live runs completed; Nova Lite sometimes returned JSON that broke the agent schemas (objects where strings were expected, lists over the limits, bracket slips). src/lib/agents/normalize.ts and repairJson in src/lib/agents/llm.ts handle those shapes, with recorded replies in tests/fixtures/nova-lite/.

An assessment left in running (for example when the sign-in expired mid-run, or the function was cut off) can be started again once it has been running for more than 90 s, instead of staying locked.

## Document uploads and Amazon Textract (added Dec 23, 2026)

Signed-in users can upload plain text, Markdown, PDF, PNG or JPEG process documents (`POST /api/documents/extract`, user JWT, workspace membership checked with RLS).

| Upload | How the text is read | Shown in the app |
|---|---|---|
| PNG, JPEG, single-page PDF | Amazon Textract `DetectDocumentText` (synchronous) | "Extracted with Amazon Textract (1 page, ~$0.0015)" |
| Multi-page PDF with selectable text | Embedded text layer read with `unpdf` (pdf.js, no native binary) | "Extracted embedded PDF text (N pages, $0)" |
| Multi-page PDF with no text layer (scan) | Refused with a message asking for page images or single-page PDFs | clear error, no crash |

Limits: 4 MB per file, 60,000 characters of text, 20 Textract pages per workspace per rolling 24 hours, and 1,000 Textract pages across the whole app per rolling 30 days (both limits are capped in SQL, so a caller cannot raise them; a reservation is released if the Textract call fails, so failed attempts do not use quota; at most 1.50 USD per 30 days) (`reserve_textract_pages`, checked atomically under an advisory lock). Price: $0.0015 per page for synchronous `DetectDocumentText` in us-east-1, from the AWS Price List API (`USE1-SyncTextPagesProcessed`, first 1M pages per month).

Reports open with a plain-English decision card, and the assessment report, the demo and the VP sign-off page can print or save a one-page executive brief (`window.print()` with an `@media print` stylesheet).

**Permission note:** Amplify Gen 3 has no typed Textract integration. In the default `scoped` role-permissions mode the preview deployment's session policy allows only logs, cache, Bedrock Nova Lite and backend access, so on preview the Textract call is refused and the upload route answers 503 with a clear message (verified Dec 23, 2026). Allowing `textract:DetectDocumentText` needs an IAM decision by the owner (see the phase 4 notes).

## Benchmark

Head-to-head results for plain Amazon Nova Lite vs ResonanceForge, on the sample SOPs and on a held-out set, with scripts, inputs and raw outputs: [docs/benchmark/](docs/benchmark/README.md).

## Usage limits

App-wide and per-workspace limits for AI assists and Textract, with the worst-case monthly cost: [docs/QUOTAS.md](docs/QUOTAS.md).

## Architecture

```
Browser (Next.js 16, React 19)
  ├─ sign-in, workspaces, assessments, uploads ──► Amplify backend: Data API (PostgREST) + Better Auth
  │                                                 Postgres 17, row level security per workspace
  └─ POST /api/assessments/:id/run (user JWT) ──► Next.js route on Amplify compute
        ├─ rubric, verdict gate, gap-to-go (pure TypeScript)
        ├─ search_evidence() — Postgres full-text search, runs as the user (RLS)
        ├─ Diagnostician → Architect → Pilot Planner → Critic on Amazon Bedrock (Nova Lite)
        │    via the Amplify "bedrock" integration: scoped IAM, no keys in code
        └─ citations validated, report + ledger saved as the user, progress streamed as NDJSON
Share link (/share/:token) ──► get_shared_brief / submit_vp_decision (SECURITY DEFINER, anon-callable, return only the brief)
```

| Path | What it is |
|---|---|
| `src/lib/rubric/` | 15 questions, scoring, verdict gate, gap-to-go optimizer |
| `src/lib/agents/` | Agent prompts, zod output schemas, pipeline, Bedrock client, fake model, cost ledger |
| `src/lib/evidence/` | Chunking, citation validation, in-memory BM25 for tests and the demo |
| `src/lib/server/` | Run orchestration behind a store port, Data API store, NDJSON streaming |
| `src/app/` | Pages and API routes |
| `migrations/` | Schema, RLS policies, full-text search, share functions |
| `tests/` | Unit tests, pipeline tests, and RLS tests that apply the real migrations to Postgres (PGlite) |

## Run it

Requirements: Node.js 22.12+, npm 10+. For the full backend locally: AWS CLI v2 (2.35+) and Docker or Finch.

```bash
npm ci
npm run check          # lint, typecheck, unit + database tests
npm run build
```

**Frontend and demo only (no AWS):**

```bash
RF_LLM=fake npm run dev      # open http://localhost:3000/demo
```

**Full stack locally** (Postgres, auth and the Data API in Docker, scripted model):

```bash
aws amplifygen3 local run    # applies migrations/, starts the backend and `npm run dev`
```

Set `RF_LLM=fake` with `aws amplifygen3 var set` (or in your shell) to skip Bedrock locally. With Bedrock, export `AI_MODEL_ID` (for example `us.amazon.nova-lite-v1:0`) and use AWS credentials that can invoke it.

## Deploy

See [docs/DEPLOY.md](docs/DEPLOY.md). Short version:

```bash
aws amplifygen3 deploy                                  # preview environment; prints the URL
aws amplifygen3 integration connect bedrock --name rf-ai --app resonanceforge-amplify \
  --arn arn:aws:bedrock:us-east-1:<account>:inference-profile/us.amazon.nova-lite-v1:0 --env preview --env production
aws amplifygen3 var set RF_DAILY_RUNS_PER_WORKSPACE 5 --env preview
```

## Configuration

| Variable | Where it comes from | Purpose |
|---|---|---|
| `AMPLIFY_BACKEND_URL`, `AMPLIFY_BACKEND_PUBLISHABLE_KEY` | Injected by Amplify | Data API and auth. The key is public by design; RLS protects data. |
| `BEDROCK_REGION`, `BEDROCK_MODEL_ID` | Injected by the bedrock integration | Model and region |
| `RF_LLM` | `var set` | `fake` runs the scripted demo model |
| `RF_DAILY_RUNS_PER_WORKSPACE` | `var set` | Runs per workspace per 24 h (default 5) |
| `RF_PRICE_INPUT_PER_1K`, `RF_PRICE_OUTPUT_PER_1K` | `var set` | Ledger prices in USD per 1,000 tokens |

## Security notes

- Every table has RLS, grants and policies in its migration; `tests/rls.pglite.test.ts` proves a second user sees nothing and anon cannot read tables.
- The run route acts as the signed-in user (their JWT), never as `service_role`.
- The share link exposes only the brief (scores, verdict, plan, risks), not answers, documents or the ledger. Turning sharing off revokes it.
- CSP, HSTS, frame and content-type headers are set in `next.config.ts`.

## Demo data

Red River Components and its documents are fictional. No real company, person or result appears in this repository.

## License

MIT
