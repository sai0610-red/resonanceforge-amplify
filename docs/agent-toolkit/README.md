# Agent Toolkit proof

The hackathon asks for proof that the Amplify skill was installed in the AWS Agent Toolkit and used to build the app.

Captured on the build machine (times are US Central):

- `agent-toolkit-install.log`: `aws agent-toolkit add-skill --skill-name aws-amplify --agent cursor` installing aws-amplify v3.
- `agent-toolkit-list.log`: `aws agent-toolkit list-installed-skills` showing it installed.
- `amplifygen3-local-init.log`: `aws amplifygen3 local init --type fullstack`, which created `amplify.jsonc` and `migrations/` for this repo.

How the skill shaped the build (each is a rule from the skill's references, applied in this repo):

- Gen 3 project shape: `amplify.jsonc`, SQL migrations named `<14-digit timestamp>_<description>.sql`, never edited after apply.
- Every table's migration grants it, enables RLS and adds policies using `(select auth.uid())`; membership checks go through a `SECURITY DEFINER` helper in a `private` schema to avoid policy recursion.
- Bedrock through the first-party integration (`BEDROCK_REGION`, `BEDROCK_MODEL_ID`, `fromNodeProviderChain()`), server-side only.
- The publishable key is inlined for the browser via `next.config.ts` `env`; nothing that bypasses RLS reaches the client.
- Security headers set from Next.js `headers()`, with the backend URL in `connect-src`.

Before submitting, add a screenshot or screen recording from the machine used for the final deploy showing `aws agent-toolkit list-installed-skills` and the coding agent running `aws amplifygen3 deploy`.


## Deploy and live verification logs (Phase 2, Dec 22, 2026)

- `deploy-01-create.log`: app creation in us-east-1.
- `deploy-02-preview-1.log`: first preview deploy, 3 migrations applied.
- `deploy-03-bedrock-integration.log`: Bedrock integration connect for us.amazon.nova-lite-v1:0 (account id redacted).
- `deploy-04-preview-final.log`: final preview deploy.
- `live-bedrock-ledger-summary.txt`: per-agent latency, tokens and cost for 12 live Bedrock runs.
- `live-rls-and-vp-signoff.txt`: a second user cannot read, change or delete the first workspace's rows; VP share link read, decision, and revoke.
- `live-stale-run-recovery.txt`: a run stuck in running is refused while fresh and taken over after 90 s.
- `live-ui-check.txt`: headless Chrome on the live URL: demo run, gap-to-go, what-if sliders, sign-in, ledger, VP sign-off link.
- agent-toolkit-proof.png: screenshot of the installed aws-amplify skill and these logs (Dec 22, 2026).
