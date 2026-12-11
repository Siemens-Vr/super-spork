# AI interviewer implementation — Phase 1

Completed 25 November 2026 (Africa/Nairobi) in `/home/xie/Documents/Projects/super-spork`.

Scope: **R01/F02 assistance accounting** and **R06/F01 output validation** only. This builds on the seven documents in [the audit](../ai-interviewer-audit/README.md). Existing uncommitted changes were preserved. The separate `Projects/vr` copy was not modified.

## Problems and original causes

1. `respond` counted every saved `AssessmentResponse` against `sum(2 + maxFollowups)` across the session. Operational help therefore exhausted a limit intended for assessment answers, even though the graph correctly preserved technical counters. A valid technical answer could be blocked after repeated assistance.
2. The output schema required 10–2,500 characters of generated message for all classifications. The graph actually supplies repeat/time/process wording itself. Qwen's correct `REPEAT_REQUEST` with an empty message was rejected before the graph could supply it.

## Changes implemented

### R01 — Use the existing technical opportunity rules

Removed the duplicate response-row-count gate from [respond](../../Backend/src/services/assessment-interaction.service.ts#L647). The existing graph remains responsible for technical follow-up counts, ordered scenarios, the one unrelated-answer clarification opportunity, explicit skip/refusal and scenario completion. It already handles operational assistance without incrementing technical follow-ups, consuming unrelated clarification, advancing or scoring.

This deliberately does not add a classified-response column, migrate old answers, introduce a new assistance quota or expand the orchestrator. Excluding assistance from a pre-classification row count would otherwise require additional bookkeeping; the existing graph already enforces the actual technical limits. All saved assistance and confirmed technical answers remain in the evidence history.

Independent abuse protection remains [600 response requests/account/hour](../../Backend/src/routes/assessment-session.routes.ts#L50), with the existing rate-limit response. Rate rejection occurs before answer acceptance or model processing, so it does not spend a technical opportunity or score/complete a scenario. Current prompt checks, pending-answer/lease guards, payload hashes and idempotency behavior are unchanged.

### R06 — Classification-dependent validation

[interviewOutputSchema](../../Backend/src/integrations/assessment-interview/provider.ts#L18) now uses a strict discriminated union:

| Required classification | Message rule |
| --- | --- |
| `REPEAT_REQUEST`, `TIME_REQUEST`, `PROCESS_QUESTION` | Omitted or empty string accepted; bounded string if supplied. Omitted messages normalize to `""` for compatibility with the existing graph/workflow type. |
| `RELEVANT`, `UNRELATED`, `DECLINED`, `CLARIFICATION_REQUEST` | Existing trimmed 10–2,500-character content requirement retained. Technical follow-ups and wording clarification cannot be empty. |

All seven classifications remain mandatory and unchanged. Extra keys, unsupported classes, invalid message types, oversized messages, out-of-range scores, missing/duplicate/unapproved competency coverage, nonempty follow-up evaluations and incompatible action/follow-up decisions remain rejected. Existing `forceComplete`/skip handling is retained.

The [system prompt](../../Backend/src/integrations/assessment-interview/provider.ts#L100) now tells the model that unused repeat/time/process messages may be empty or omitted. The compatible endpoint request still uses JSON-object mode; no new endpoint capability, model or framework is required. The backend's authoritative wording is unchanged.

## Files modified by this phase

| File | Change |
| --- | --- |
| [Backend/src/services/assessment-interaction.service.ts](../../Backend/src/services/assessment-interaction.service.ts#L647) | Remove total-response cap; document the existing separation between technical rules and request-rate control. |
| [Backend/src/integrations/assessment-interview/provider.ts](../../Backend/src/integrations/assessment-interview/provider.ts#L18) | Strict classification-dependent message contract and matching prompt instructions. |
| [Backend/tests/unit/assessment-interaction.test.ts](../../Backend/tests/unit/assessment-interaction.test.ts#L373) | Seven additional unit cases, including parameterized classification variants. |
| [Backend/tests/integration/workflow.test.ts](../../Backend/tests/integration/workflow.test.ts#L4035) | Four additional PostgreSQL/HTTP workflow regressions using synthetic fixtures. |
| This report | Scope, evidence, results and remaining limitations. |

No graph transitions, frontend source/layout, authentication/authorization, device or consent rules, admission policy, scenario order, technical allowances, scoring arithmetic, human final approval, schema, generated Prisma files or application configuration were changed by this phase. No new dependencies, RAG, agents or orchestration frameworks were introduced.

## Regression tests added

### Unit contract tests

- Empty and omitted messages succeed separately for repeat, time and process classifications, even when technical/unrelated limits are already reached.
- Those same classes still cannot complete/score an ordinary assistance turn.
- Relevant technical follow-ups and wording clarification reject empty, whitespace-only, omitted and too-short messages.
- Unused messages remain bounded/typed and strict against extra fields.
- Completion retains exact competency membership/coverage, unique IDs, score bounds/integer constraints and evidence requirements.

Existing missing/unknown classification, over-limit follow-up, malformed/transport/truncated output and explicit-skip tests remain in the suite.

### Database/HTTP regressions

1. [Repeated assistance and full completion](../../Backend/tests/integration/workflow.test.ts#L4035): three scenarios, 12 help turns in each, help while the technical probe allowance is exhausted, and an earlier unrelated clarification. Assert unchanged cursor, follow-ups, clarification flag, relevant evidence, technical prompt and evaluations during assistance. Assert idempotent help retries, valid subsequent technical answers, **43 unique accepted responses**, three completed scenarios and unchanged provisional score arithmetic (75 per competency, still requiring review).
2. [Independent request rate limiting](../../Backend/tests/integration/workflow.test.ts#L4156): set only the synthetic account's test rate bucket to the existing limit. Assert 429/Retry-After with no model call, answer insertion, score, pending response or graph change. Clear that test bucket and confirm the same answer operation can proceed.
3. [Saved assistance recovery through the real adapter](../../Backend/tests/integration/workflow.test.ts#L4190): mocked transport first returns an unsupported classification, then the captured empty-message repeat shape. Assert one saved answer during interruption; retry with original key/body succeeds and replay inserts nothing, calls no extra model and changes no technical opportunity.
4. [Technical limits and recovery remain strict](../../Backend/tests/integration/workflow.test.ts#L4258): real adapter rejects an over-limit technical follow-up and then unapproved competency IDs; corrected output resumes the same saved answer. Assert two total answer rows, no delivered extra question and exactly one scenario advancement.

The two real-adapter integration cases mock only the model transport response; they exercise actual parsing, compatibility/rubric validation, graph execution, SQL persistence and HTTP recovery. They are separate from the live model checks below.

## Verification executed

A fresh PostgreSQL cluster was initialized at `/tmp/nexus-phase1-pg-20261125`, localhost port `55468`, database `nexus_test`. Existing **22 migrations** were applied only there. Integration fixtures created/truncated synthetic records only in that exclusive temporary database. No real applicant or shared development/production assessment records were changed. The temporary server was stopped after verification.

| Check | Before change | After change |
| --- | --- | --- |
| Backend unit/security suite (`npm run test:unit`) | **117 passed** | **124 passed** |
| Existing/full PostgreSQL workflow suite | **113 passed**, 53.21 s | **117 passed**, 55.26 s |
| Frontend assessment + speech tests | **41 passed** | **41 passed** |
| New targeted integration subset | Original failures reproduced | **4 passed** (included in the 117 above) |
| Backend TypeScript typecheck | — | Passed |
| Backend production TypeScript build | — | Passed |
| ESLint on the four changed source/test files | — | Passed |
| Whitespace check on the four changed source/test files | — | Passed |

The initial sandboxed baseline unit/security attempt could not bind local HTTP test sockets (`EPERM`). It was rerun outside the sandbox and all 117 passed before source changes. This was an execution-environment restriction, not a product regression. The workflow suite still emits the previously observed `pg` concurrent-query deprecation warning; investigating unrelated driver/query behavior is outside Phase 1.

Red/green evidence: before fixing source, the three parameterized operational-message cases failed; the saved-repeat recovery regression failed with 503; the assistance-only budget reproduction failed with 409 even when valid generated messages isolated it from the separate schema issue. The same tests pass after the fixes.

### Actual local Qwen check

Three synthetic calls used the actual configured adapter and `qwen3.5:9b`, with technical follow-ups exhausted and the unrelated clarification already used. No assessment records were created.

| Synthetic request | Actual classification/action | Raw generated message | Result / observed latency |
| --- | --- | --- | --- |
| “Can you repeat that?” | `REPEAT_REQUEST / FOLLOW_UP` | Empty | Accepted; 6,955 ms |
| “How much time remains?” | `TIME_REQUEST / FOLLOW_UP` | Empty | Accepted; 462 ms |
| “How do I confirm and submit my answer?” | `PROCESS_QUESTION / FOLLOW_UP` | Empty | Accepted; 455 ms |

All three returned empty evaluations. These observations verify compatibility for these inputs, not a general model accuracy/latency benchmark. Omitted-message behavior is verified by deterministic contract tests. Neutral wording clarification remains model-authored and still requires valid content.

Test logs and the synthetic-only live harness are under `/tmp/nexus-phase1-*`. Reproduction commands, after provisioning a fresh exclusive test database:

```bash
cd Backend
npm run test:unit
TEST_DATABASE_URL=postgresql://nexus@127.0.0.1:55468/nexus_test \
  node_modules/.bin/vitest run tests/integration/workflow.test.ts
npm run typecheck
npm run build
node_modules/.bin/eslint src/integrations/assessment-interview/provider.ts \
  src/services/assessment-interaction.service.ts \
  tests/unit/assessment-interaction.test.ts tests/integration/workflow.test.ts
cd ../Frontend
node --test --test-isolation=none \
  app/applicant/assessment.test.js app/applicant/assessment-speech.test.js
```

The integration suite truncates its database. Never reuse a real applicant/shared database for that command. No permanent test-server instance is left running by this phase.

## Remaining limitations and regression risks

- Semantic classification still depends on the model. A technically substantive answer incorrectly labeled as assistance is not fixed here. Private-hint detection, criterion coverage and backend sufficiency changes remain later approved work.
- Removing the row-count cap permits more saved assistance/history/checkpoints within the existing rate/deadline protections. That is necessary to avoid competency penalties, but context size/storage/latency need monitoring. No new hidden assistance ceiling was introduced.
- Rate protection can temporarily reject excessive requests; it preserves assessment state rather than applying a score. Current deadlines remain in force. Phase 1 does not extend windows, change grace periods, add outage holds or compensate time.
- Lease/checkpoint fencing, consistent public-state commits, durable receipts and long-outage recovery gaps from R02–R05 remain unchanged. This phase does not claim to solve them.
- Existing saved graph outputs with valid messages remain compatible. Previously interrupted empty operational messages can be retried with the same saved answer; other genuinely invalid outputs still require recovery. No legacy data rewrite is needed.
- Real hardware/voice audibility and screen-reader behavior were not exercised; no frontend changes were made. The existing assessment and speech regression tests passed.
- Existing dirty-worktree changes outside the four listed source/test files were left intact. Tests and diffs were reviewed against copies taken at the beginning of this phase.

## Recommended next batch

Review the accepted-work/outage policy first (R02), then design the coupled fencing/receipt/consistent-publication changes (R03–R05) before adding automatic retries. These are recommendations for a separately authorized batch, not implemented here. Rubric intelligence and question-policy improvements should follow reliable accepted-answer handling.
