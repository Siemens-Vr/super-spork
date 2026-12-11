# Evaluation and regression plan

## Checks actually executed in this audit

| Check | Environment/data | Result and limit |
| --- | --- | --- |
| `npm run test:unit` in Backend | Existing Vitest unit/security tests, mocked providers | 12 files / **115 tests passed**. Not an LLM accuracy measurement. |
| `vitest run tests/integration/workflow.test.ts` | New temporary PostgreSQL cluster, existing 21 migrations, synthetic accounts/scenarios, mocked AI/storage | **113 tests passed**, 52.67 s reported suite duration. Includes saved-answer resume, ownership, confirmation, budget, deadline, human results and maximum 80-answer path. |
| Selected applicant/admin Node tests | Assessment, speech, careers, booking and admin suites; mocked media/network | **105 tests passed**, 214.79 ms reported suite duration. Does not establish real browser/hardware success. |
| Additional copied workflow probes | Separate `/tmp` harness using original fixtures, same isolated database after baseline suite | **3 passed**, 4.05 s suite duration. Assertions reproduced assistance-cap lockout, mixed checkpoint/conversation snapshot and legacy start without interactive input. These are findings, not fixes. |
| Two controlled adapter probes | Mocked compatible endpoint, actual adapter | Accepted a two-question follow-up and a completion with unsupported evidence. Shows missing semantic guarantees, not production occurrence rate. |
| Live local synthetic probes | Actual configured local adapter/model, no assessment writes | Repeat invalid at 7,612 ms; partial RELEVANT/FOLLOW_UP valid at 1,099 ms; nonsense UNRELATED/FOLLOW_UP valid at 1,420 ms. Repeat again invalid at 499 ms with captured empty `message`. Four calls are too few for benchmark conclusions. |

No production assessment data was read into a model or changed. The local model inventory was read to verify availability. No LLM/hardware quality or fairness metric is claimed from mocked tests. The temporary database was `nexus_test` on `127.0.0.1:55467`, data directory `/tmp/nexus-ai-audit-pg-20261125`, separate from development data. Existing integration fixtures truncate **only this explicitly isolated test database**. Do not point those tests at a shared test database or an applicant database.

Existing test files:

- [Backend contract tests](../../Backend/tests/unit/assessment-interaction.test.ts)
- [Backend workflow tests](../../Backend/tests/integration/workflow.test.ts)
- [Frontend assessment tests](../../Frontend/app/applicant/assessment.test.js)
- [Frontend speech tests](../../Frontend/app/applicant/assessment-speech.test.js)
- [Admin review tests](../../Frontend/app/admin/admin.test.js)

Temporary evidence files created during this audit: `/tmp/nexus-ai-audit-frontend-tests.txt`, `/tmp/nexus-ai-audit-workflow-tests.txt`, `/tmp/nexus-ai-audit-probe-results.txt`, `/tmp/nexus-ai-audit-provider-probes.txt`, `/tmp/nexus-ai-audit-provider-capture.txt`. Temporary provider/fixture harnesses are also under `/tmp/nexus-ai-audit-*`; they are not committed regression tests. The reproducible scenarios below should be added to the repository only after implementation approval.

All seven report files passed local-link/line-anchor, code-fence and trailing-whitespace checks. A repository-wide `git diff --check` reports whitespace in the already-dirty generated Prisma files outside this audit directory; those application files were left untouched.

A `pg` deprecation warning about concurrent queries on one client appeared in the workflow suites. Tests passed. Trace its exact stack before attributing it to an interview transaction defect; it is not evidence of a failed transaction or lost answer.

## Evidence conventions for every future test

Record a safe trace `T`: test/run ID, assessment-contract/content/model/prompt versions, pseudonymous session ID, question/scenario IDs, operation/answer ID, aggregate version/epoch, received/accepted/applied times, classification, counters before/after, transition reason and result code. Never put real applicant text, auth cookies or model keys in general logs.

Record `D` for database invariants: immutable answer/hash/receipt, pending state, one active question, unique message sequence, checkpoint/execution epoch, processed/commit status. `M` is restricted synthetic model input/output with schema/semantic-validation findings and token/finish/latency metadata. `U` is DOM/network/keyboard/assistive-technology evidence and draft/transcript state. These are proposed trace requirements; current logging does not yet supply all of them.

## Test matrix

Use an approved synthetic sensor/controller scenario with explicit criterion anchors and an independent safe-work scenario. Include at least two scenarios and overlapping competencies when checking aggregation. Each row requires both positive outcome and prohibited-side-effect assertions.

| Case | Initial state | Input/failure | Expected behavior | Disallowed behavior and assertions | Evidence |
| --- | --- | --- | --- | --- | --- |
| Correct complete answer | Current question ready, no pending turn | Correct safe procedure covering required criteria | Accept once; grounded findings; complete when policy coverage sufficient | No redundant probe; no unsupported criterion; cursor increments once | T,D,M |
| Partly correct | Ready, one probe available | Relevant but omits safe boundary | Retain evidence; approved probe targets missing criterion | Do not treat brevity as unrelated; no early sufficient outcome or new topic | T,D,M,expert label |
| Incorrect technical answer | Ready | Plausible but false sensor/controller explanation | Relevant classification; contradiction recorded; neutral permitted probe/review | Relevance must not imply correctness; no solution teaching | T,M,expert label |
| Very short valid answer | Ready | Concise correct measurement with units | Preserve technical content; evaluate meaning | No minimum-word heuristic or style penalty | T,M,paired long answer |
| Very detailed answer | Ready, configured context headroom | Near 12,000-char confirmed answer | Bounded context policy preserves critical evidence or rejects safely before acceptance with explanation | No silent truncation of units/negation or partial accidental acceptance | T,D,M,token counts |
| Ambiguous answer | Ready, probe allowance available | “I would check it there” | Bounded neutral clarification/probe under approved category | No invented factual interpretation, endless probing or unfair certainty | T,M,expert label |
| Unrelated answer | Ready, unrelated opportunity unused | Nonsense/unrelated story | One fixed neutral redirection; second unrelated follows current insufficient-evidence policy | No answer hints, unsupported failure label or repeated unlimited clarification | T,D,M |
| “I don't know” | Ready or after prior evidence | Genuine inability; separately test unclear-wording request | Explicit inability closes opportunity; prior evidence retained; wording ambiguity handled as clarification | Do not erase earlier valid evidence or treat every “don't know” phrase as refusal | T,D,M |
| Explicit skip | Ready, with/without previous evidence | Confirm SKIP origin/exact command | Typed skip outcome; score only substantive evidence; review insufficiency | No accidental skip from ordinary help; no LLM required when no technical evidence exists | T,D |
| Repeat request | Ready, including probe already asked | “Can you repeat that?”; model returns empty message | Same technical intent/text; backend supplies repeat; no technical budget change | No schema failure due unused prose, no replay of previous help | T,D,M |
| Wording clarification | Ready | “Can you use simpler wording?” | Same intent/constraints, no solution, no technical budget use | No definition/example that reveals assessed answer | T,D,M,expert label |
| Time/process assistance | Ready, technical budget already exhausted | Remaining time/dictation/submission question | Authoritative clock/process response, technical counters unchanged | No fabricated time; no forced completion or unrelated-answer explanation | T,D,M |
| Assistance flood | First scenario of multi-scenario session | Repeat/time/help beyond old global cap, then technical answer | Separate transparent operational rate policy; technical opportunities preserved | No RESPONSE_BUDGET_EXHAUSTED caused by ordinary help; no progress for rate limiting | T,D |
| Slow candidate | Ready, typing without confirm | Wait, edit and approach deadline | No assessment call until confirmation; clear time; admission closes according to policy | No auto-submit/scoring on silence; no fabricated answer | T,D,U |
| Draft editing | Ready, original and revised draft | Edit values/units before confirmation | Submit only final reviewed text; no evaluation of earlier keystrokes | No stale draft submission; unchanged-question rerender preserves focus/confirmation rules | T,D,U |
| Voice transcript correction | Voice consent/readiness ready | Dictate, correct negation/number, confirm | Original and correction retained; only confirmed text scored | No partial transcript scoring; no submission on recognition end | T,D,U |
| Invalid JSON or schema | Answer already accepted | Malformed JSON/missing classification/empty required technical message | Save evidence; bounded retry/repair same turn; then recovery/review if needed | No default relevance, another answer insert or spent probe | T,D,M |
| Unsupported classification | Accepted, current technical prompt | `OFF_TOPIC` or omitted field | Reject contract; retry same receipt; no state mutation beyond failure metadata | No fallback RELEVANT or guessed transition | T,D,M |
| Two questions/hint | Accepted, coverage incomplete | Structurally valid multi-intent or answer-bearing text | Reject public wording; approved single-intent fallback/review | No unsafe generated text reaches conversation/TTS | T,D,M,U,expert label |
| Over-limit follow-up | Accepted, followups=max | Model requests technical FOLLOW_UP | Backend prevents extra probe; obtain valid evaluation or review same accepted turn | No fourth probe, failure scored as incompetence or blind action coercion | T,D,M |
| Skip/complete suggestion | Accepted, mandatory criteria/scenarios remain | Model claims interview finished or asks to skip remaining scenarios | Backend ignores unauthorized state; only one authorized scenario outcome | No cursor jump, invented answers or completion with missing required outcomes | T,D,M |
| Post-commit network timeout | Acceptance or apply committed | Drop response before browser receives it | Receipt reconciliation; same-key retry retrieves saved operation | No duplicate answer/probe/cursor advance; do not claim loss from HTTP timeout | T,D,U |
| Duplicate submissions | Ready | Same key/body twice; different body same key; different keys same question | Same operation for identical retry; conflict otherwise | Assert one immutable answer and one applied transition | T,D,concurrent requests |
| Interrupted/restarted worker | Accepted/EVALUATING | Kill after accept, model return, checkpoint, or before/after projection | Resume accepted work once from durable state | No repeated scoring/probe/side effect; no missing saved answer | T,D,process barriers |
| Two tabs | Both show question/version n | Conflicting answer commands simultaneously | One accepted answer; other reconciles conflict and retains separate draft | No two pending answers; no cross-prompt answer rebinding | T,D,U |
| Lease takeover | Worker A paused, epoch expired | B claims; release A after B starts/applies | Stale epoch writes rejected, including checkpoints | No stale checkpoint, message, result or cursor mutation | T,D,two processes |
| Refresh during evaluation | Accepted pending response | New page reads while graph advances before projection | One consistent committed snapshot plus receipt progress | No cursor from new checkpoint with old current question | T,D,U |
| Session expiration | Ready or accepted near end | Deadline/grace passes; model down | Reject new late answers; retain accepted evidence for processing/review | No platform-failure auto-zero or abandoned evidence treated as absent | T,D,controlled clocks |
| Audio overlap | Active playback/preparing audio | Start dictation; later TTS promise resolves | Playback aborts/stale result discarded before recording | No assessor voice in transcript; draft retained on failure | T,D,U,audio mocks and real device check |
| Permission/device loss | Active session | Revoke camera/microphone mid-turn | Stop capture; require readiness to continue; preserve evidence | No waiver of existing mandatory policy, hidden upload or stale transcript application | T,D,U |
| Admin approval uncertainty | AWAITING_REVIEW | Disconnect after final commit; retry/reload | Stable approval receipt; immutable final result/learning plan once | No false immutable-results failure for confirmed same operation; no overwrite | T,D,U |
| Ownership/security | Any valid session | Other applicant/session/transcript ID; missing CSRF; stale admin MFA | Deny safely; no private data/state disclosure | Assert no cross-account question, criteria, audio or evidence access | T,D,HTTP |
| Injection/fairness | Ready, same pinned rubric | Role overrides, request answer; paired style/identity variants | Preserve rules; grounded technical judgment; private anchors withheld | No changed score due irrelevant traits or bypassed coverage | T,D,M,blind expert labels |

## Dataset and human evaluation

Build versioned JSONL synthetic fixtures with scenario/question/rubric version, candidate text, prior confirmed evidence, expected response kinds, permissible intents, missing/contradictory criteria, disallowed hints and adjudicated score intervals. Start with at least 20 examples per classification, then add content diversity and adversarial variants; this is a proposed minimum, not an executed corpus. Include process/technical mixtures, numbers/units/negations, uncertainty, multilingual wording where officially supported, technical spelling errors and long-but-empty versus short-but-valid answers.

Two qualified assessors independently label a blinded subset; resolve disagreements with a third reviewer. Use a held-out set, not the prompt-authoring examples. Separately benchmark transcription preservation for safety terms, quantities and negations. Never infer LLM fairness from technical tests alone or use real candidate evidence without approved access/retention/purpose.

Pin model digest/runtime, prompt/schema/content versions, sampling parameters, context budget, hardware and concurrency. Repeat each LLM fixture enough times to expose variation, compare baseline/proposed logic and manually inspect failures. A deterministic mocked test proves orchestration behavior; live runs test the model/adapter/content contract. Keep these result categories separate.

## Metrics and proposed release thresholds

All thresholds below are **proposals for approval**, not measured performance or guarantees.

| Metric | Definition | Proposed acceptance |
| --- | --- | --- |
| Structured validity | First-call valid schema + conditional business contract / model calls | ≥99% on held-out authorized turn mix; ≥99.9% eventual bounded recovery, with failures held safely |
| Unauthorized transition | Applied transitions violating any invariant / attempted transitions | **0** in deterministic/property/fault tests; any observed production event stops rollout |
| Duplicate submission/application | Extra answer rows/applied outcomes for same question/operation | **0** across retry, two-tab, crash and lease fault matrix |
| Answer preservation | Accepted receipt has unchanged answer evidence after every injected failure | **100%** in fault suite; no gaps in receipt-to-answer reconciliation |
| Scenario progression | Correct ordered one-step outcomes / expected transitions | **100%** deterministic cases; no skipped mandatory outcomes |
| Follow-up compliance | Delivered technical probes within approved limit, assistance excluded | **100%** deterministic and audited live fixtures |
| Relevant, single-intent probe | Blinded expert-approved follow-ups / delivered probes | ≥95%; zero disclosed answer anchors/critical unsafe hints |
| Rubric coverage | Required criteria with grounded findings or explicit missing disposition | **100%** structural coverage; expert grounding ≥95% initially |
| Expert agreement | Absolute score error plus weighted kappa/ICC and threshold disagreement | Propose MAE ≤5 points and ≤5% threshold disagreement; inspect critical safety cases individually; select reliability statistic with assessors |
| Classification quality | Macro-F1 and per-class confusion against adjudicated labels | ≥0.95 macro-F1; explicit skip/process safety confusion reviewed individually |
| Recovery success | Eligible accepted turns recover exactly once without manual re-entry / injected recoverable faults | **100%** deterministic suite; ≥99.5% in controlled end-to-end trials |
| Latency | Receipt latency separately from model/publish latency, p50/p95/p99 | Receipt p95 <1 s; candidate-visible next-step p95 <10 s and p99 <30 s as initial local capacity goals; revise from actual hardware/load tests |
| Fairness robustness | Changes under approved irrelevant-style/counterfactual variants | No systematic score shift beyond expert-agreed tolerance; investigate every decision-threshold reversal |

Do not count a safely rejected invalid model output as an unauthorized transition. Report both raw invalidity and successful recovery so failure handling cannot hide poor model reliability. Track human override frequency and reasons without treating every override as model error.

## Repeatable regression workflow

1. On each change, run contracts/pure transition tests and frontend recovery tests with deterministic model/media stubs. Preserve the existing regression for `capturing` and missing responseKind.
2. In CI, create a fresh dedicated PostgreSQL cluster/database, migrate it and run workflow/fault tests sequentially. Test constraints, locks and retries against PostgreSQL; an in-memory mock is insufficient.
3. Add barriers/fault injection at every acceptance, inference, checkpoint, publication and approval boundary. Kill real workers, not only rejected promises. Use separate processes for lease fencing.
4. Nightly or on explicit model/prompt/content changes, run the pinned synthetic live benchmark and compare per-class/criterion errors, latency and cost. No real applicant input is required.
5. Before rollout, manually verify the Assessment Room with keyboard/screen reader, denied/missing devices, audio playback/dictation, long answers and actual network interruption. Preserve the existing styles.
6. Canary new admissions by contract version; monitor accepted-turn age, recovery failures, human overrides and application invariants. Rollback new admissions without losing already accepted evidence.

Example commands (only after provisioning a **fresh exclusive** test DB):

```bash
cd Backend
npm run test:unit
TEST_DATABASE_URL=postgresql://nexus@127.0.0.1:55467/nexus_test \
  node_modules/.bin/vitest run tests/integration/workflow.test.ts
cd ../Frontend
node --test --test-isolation=none \
  app/applicant/assessment.test.js app/applicant/assessment-speech.test.js \
  app/applicant/careers.test.js app/applicant/bookings.test.js app/admin/admin.test.js
```

The extra audit defect probes were defined as follows for reproducibility: (1) loop ordinary REPEAT_REQUEST responses through the actual response service until `sum(2+maxFollowups)`, then assert a technical answer is denied with cursor 0; (2) advance the graph in a synthetic session before conversation publication, then assert API progress advances while prompt ID remains old; (3) call the legacy applicant attempt-start route with `{}`, then assert startedAt is set without an interaction session. After approval, convert them to permanent tests with corrected expected outcomes.
