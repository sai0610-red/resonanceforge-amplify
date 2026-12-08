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

Try the live demo at `/demo`: the real pipeline and rubric on a fictional company, with scripted model replies, so it runs for free.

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
