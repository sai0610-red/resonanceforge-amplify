# Usage limits and worst-case monthly cost

Updated Dec 29, 2026, so judges and automated scoring do not run out of AI assists or Textract pages before judging ends (Feb 12, 2027). The hard app-wide caps stay in place, and so do per-workspace daily limits that stop one workspace from using everything.

| Limit | Before | Now | Scope |
|---|---|---|---|
| AI assists, whole app | 60 | 3,000 | rolling 30 days |
| Auto-audit | 5 | 20 | per workspace, rolling 24 hours |
| Sandbox (test-drive) | 10 | 40 | per workspace, rolling 24 hours |
| Fix kit | 3 | 12 | per workspace, rolling 24 hours |
| Textract pages, whole app | 25 | 1,000 | rolling 30 days |
| Textract pages | 5 | 20 | per workspace, rolling 24 hours |

The limits live in SQL (migrations/20261229180000_judge_ready_quotas.sql). A caller cannot raise them. A failed model or Textract call releases its reservation, so failures do not use quota. One user can own at most 3 workspaces, so one account can use at most 3 x (20 + 40 + 12) = 216 AI assists and 60 Textract pages per day.

## Unit costs

- Amazon Nova Lite on-demand, us-east-1 (AWS Price List API): $0.00006 per 1,000 input tokens, $0.00024 per 1,000 output tokens.
- Measured in the benchmark runs: about $0.00026 to $0.00029 per auto-audit call and about $0.000055 to $0.000056 per sandbox call. The earlier estimates were $0.000289 and $0.000054.
- Amazon Textract synchronous DetectDocumentText, us-east-1, first 1M pages per month (AWS Price List API, checked Dec 29, 2026): $0.0015 per page.

## Worst-case monthly cost

Each assist call makes at most 2 model attempts (one retry when the reply cannot be read). The upper bound assumes every call is the most expensive assist (fix kit, 3,500 output tokens) and every attempt uses its full output budget, with 12,000 input tokens per attempt:

- Per attempt: 12,000 x $0.00006 / 1,000 + 3,500 x $0.00024 / 1,000 = $0.00072 + $0.00084 = $0.00156.
- Per assist call, 2 attempts: $0.00312.
- 3,000 assist calls: 3,000 x $0.00312 = $9.36.
- 1,000 Textract pages: 1,000 x $0.0015 = $1.50.
- Full readiness assessments (four agent calls) have their own limit of 5 runs per workspace per 24 hours and are not counted here.

Worst case: about $10.86 per rolling 30 days for AI assists plus Textract. At measured average costs the same volume would cost well under $2.
