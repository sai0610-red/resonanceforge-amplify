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
