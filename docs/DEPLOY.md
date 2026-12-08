# Deploying on AWS Amplify (Gen 3)

These steps need an AWS account. Nothing here has been run against a live account yet; commands follow the AWS Amplify Gen 3 docs and the `aws-amplify` Agent Toolkit skill.

## 0. Prerequisites

- AWS CLI v2 2.35 or later (`aws --version`), credentials for the account (`aws login` or SSO), a Region where Amplify Gen 3 runs (us-east-1, us-east-2, us-west-2, eu-west-1, eu-west-2, eu-north-1, ap-south-1, ap-southeast-2, ap-northeast-1).
- The account on the Amplify **Basic** plan (USD 0/month). Bedrock is billed separately at model rates.
- Agent Toolkit skill: `aws agent-toolkit add-skill --skill-name aws-amplify` (then restart your coding agent).

## 1. Check credentials

```bash
aws amplifygen3 app list
```

## 2. Build locally, then deploy to preview

```bash
npm ci && npm run check && npm run build
aws amplifygen3 app get --app resonanceforge-amplify   # confirm the name is free
aws amplifygen3 deploy                                  # creates the app + backend, applies migrations, prints "Visit:"
```

## 3. Bedrock

Call the model once in the Bedrock console playground first, so the account has access. Then pin it:

```bash
aws bedrock list-inference-profiles --type-equals SYSTEM_DEFINED --region us-east-1 \
  --query "inferenceProfileSummaries[?contains(inferenceProfileId, 'nova-lite')].inferenceProfileArn"
aws amplifygen3 integration connect bedrock --name rf-ai --app resonanceforge-amplify \
  --arn <the ARN above> --env preview --env production
aws amplifygen3 deploy     # the environment gets BEDROCK_* and scoped IAM on its next deployment
```

## 4. Cost guards

```bash
aws amplifygen3 var set RF_DAILY_RUNS_PER_WORKSPACE 5 --env preview
```

The public `/demo` never calls Bedrock. Signed-in runs are limited per workspace per day. On the Basic plan Amplify pauses instead of billing past its allowances.

## 5. Production

Deploy to production only after the preview checks pass, and only with the owner's yes:

```bash
aws amplifygen3 deploy -e production
```

## 6. Checks after each deploy

- `GET /api/health` returns `{"ok":true,"backend":true,"model":"<model id>"}`.
- Sign up two users; each sees only their own workspace.
- Run one assessment; the ledger shows the model id and cost.
- Create a share link; open it in a private window; approve; the decision shows in the workspace.
- `aws amplifygen3 logs get -e preview --filter "ERROR"` is empty.
