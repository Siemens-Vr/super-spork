# Proposed interviewer architecture

This is a design for approval, not an implemented change. Keep a modular monolith and the existing Express/TypeScript/Prisma/PostgreSQL stack. Retain LangGraph if useful for checkpointed evaluation tasks; do not make graph checkpoints a second public interview state authority.

## Responsibilities and diagram

```mermaid
flowchart TD
  UI[Assessment Room: stable question, draft, transcript and receipt status] --> API[Authenticated Interview API]
  API --> Orchestrator[Interview Orchestrator]
  Orchestrator --> State[Transactional state machine and policy guards]
  State --> Store[(PostgreSQL aggregate, questions, answers, receipts and events)]
  State --> Outbox[(Durable turn work outbox)]
  Outbox --> Worker[Serialized turn processor with fencing epoch]
  Worker --> Context[Versioned Context Builder]
  Context --> Content[Approved scenario, question and rubric manager]
  Context --> Gateway[Model Gateway: schema, capability, timeout and telemetry]
  Gateway --> Model[Approved local or compatible LLM]
  Model --> Rubric[Rubric evaluation and evidence validation]
  Rubric --> Policy[Backend coverage and follow-up policy]
  Policy --> State
  Optional[Optional approved reference retrieval] -. scoped pinned sources .-> Context
  Store --> Receipt[Read-only turn receipt and committed snapshot]
  Receipt --> UI
  Store --> Review[Human assessor review and dispute workflow]
  Review --> Report[Existing final scoring and learning-plan service]
  UI --> Voice[Owned saved-question TTS and reviewed transcript adapter]
```

| Module | Responsibility | Existing home to evolve |
| --- | --- | --- |
| Frontend Assessment Room | Stable question view, draft editing, explicit confirmation, transcript review, accessible status and recovery. Never infer advancement from model prose. | `Frontend/context/assessment*.js`, applicant templates/app |
| Interview Orchestrator | Authorize commands, load pinned assessment, issue receipts, route work and return one consistent committed snapshot. | `assessment-interaction.service.ts` |
| Interview State Machine | Validate each transition, enforce deadlines, current question, technical budgets, coverage and versions. Pure transition rules plus transactional guards. | Extract policy from service/`graph.ts` into a module, not a new service deployment |
| Scenario and Question Manager | Ordered approved scenario instances, atomic base question intents, allowed probes, difficulty and coverage mapping. Freeze content versions. | Scenario/blueprint models and admin authoring |
| Rubric Evaluation Service | Criterion evidence labels, cited spans, uncertainty, missing evidence and reviewed score proposals. Cannot advance the interview independently. | Refactor evaluation from provider/graph |
| LLM Adapter / Gateway | Versioned strict schemas, provider capabilities, token limits, finite retry policy and redacted telemetry. No business progression side effects. | `provider.ts` and speech adapter |
| Context Builder | Minimum sufficient pinned scenario/rubric, current question and confirmed evidence; separate rendering and private scoring contexts. | Extract current inline prompt construction |
| Optional Retrieval | Approved/pinned references only when authored DB content is insufficient. No live unrestricted web retrieval in an exam. | Deferred; no vector DB needed initially |
| Persistence Layer | Immutable answers, command receipts, consistent aggregate version, decision/event records, fencing and read projections. | Prisma/PostgreSQL plus existing outbox/queue infrastructure |
| Reporting Service | Reviewed competency results, existing weights/gaps/learning plan, appeal/correction provenance. No independent LLM final report required. | `completeAttempt`, results and admin UI |

## State design

Separate the session lifecycle from each turn's processing state. Do not persist a dozen overlapping booleans that can contradict one another.

Session lifecycle:

- `READY`: authorized admission completed, current approved question prepared.
- `ACTIVE`: at least one question is available or its accepted answer is processing.
- `AWAITING_REVIEW`: all scenario opportunities ended with typed completion reasons and evaluation/review evidence.
- `COMPLETED`: authorized assessor finalized results.
- `RECOVERY_HOLD`: a platform fault requires retry or operator action; preserves prior lifecycle/current question and accepted work.
- `EXPIRED` / `ABANDONED`: no new answers; accepted evidence remains eligible for defined processing/review. Do not silently revive cancelled attempts.

Turn states: `QUESTION_READY` → `ANSWER_ACCEPTED` → `EVALUATING` → `APPLIED`; failures yield `RETRYABLE_FAILURE` or `NEEDS_REVIEW`. A ready question is the only answerable question. `APPLIED` references its immutable outcome and any next-question ID. A transient unknown network result is a **client** observation, not a fabricated persisted server state.

```mermaid
stateDiagram-v2
  [*] --> QuestionReady
  QuestionReady --> AnswerAccepted: confirm current question and commit receipt
  AnswerAccepted --> Evaluating: worker claims fenced execution
  Evaluating --> AnswerApplied: validated interpretation and authorized decision commit
  Evaluating --> RetryableFailure: transient or invalid model output
  RetryableFailure --> Evaluating: same accepted answer, bounded retry
  RetryableFailure --> RecoveryHold: retries exhausted or platform outage
  RecoveryHold --> Evaluating: authorized recovery of saved work
  AnswerApplied --> QuestionReady: approved assistance, technical probe or next scenario
  AnswerApplied --> AwaitingReview: all scenarios have a terminal opportunity outcome
  AwaitingReview --> Completed: human approval
  QuestionReady --> Expired: admission deadline reached
```

Assistance should have a separate command/intent record. Replay and remaining time can be read-only frontend/server operations and need not produce a scorable answer at all. Free-text assistance discovered after answer acceptance is retained as dialogue evidence but excluded from technical opportunity accounting.

### Transition invariants

1. Every command authenticates active identity, verified email, required role/permission and any administrative MFA. Every resource is scoped by owner; question/response/transcript IDs must belong to that session.
2. Exactly one current question belongs to one active scenario instance. `questionId` is a typed entity with an intent, not any latest AI message. Assistance does not accidentally replace the technical question identity.
3. New answer acceptance requires expected aggregate version/current question, valid window, required device readiness, confirmation and permitted origin/consent. A skip is explicit and distinct from ordinary assistance or a guessed refusal.
4. Accept at most one answer to a question, even if callers use different idempotency keys. Store a canonical payload hash and one receipt. Same key/same body returns the same operation; same key/different body is a conflict. Old question cannot accept a different answer.
5. One accepted turn is processed at a time per session. All persistence, including execution checkpoints if retained, requires a monotonically increasing execution epoch. Expired worker tokens cannot mutate anything.
6. Model output cannot set cursor, question count, remaining time, final status or budget. It may describe evidence and request an approved missing criterion/probe intent. Backend rules authorize the result.
7. Technical follow-ups increase only for actual technical probes. Repeat, wording and operational help neither spend technical probes nor consume the unrelated-response clarification opportunity. Separate abuse limits cannot complete/score scenarios.
8. Complete a scenario only for typed reasons: sufficient evidence, exhausted approved opportunity, explicit skip, or reviewed administrative termination. Preserve all earlier technical evidence. Two unrelated responses retain the existing clarification policy unless explicitly revised; mark insufficient evidence, not demonstrated inability.
9. No required scenario disappears. A scenario can end without evidence only through an explicit allowed reason, which is visible to reviewers. Session interview completion requires every frozen scenario to have such an outcome and every requirement to have a valid evaluation or typed missing-evidence disposition.
10. Accepted evidence is immutable and usable after a network/model failure. New late evidence stays prohibited. If the deadline arrives before remaining questions are answered, retain partial completion and request review; do not invent answers or automatically deem all competencies failed.
11. `currentQuestionId`, completed scenario count, messages and turn outcome publish atomically at one aggregate version. No client-facing value is taken from an uncommitted execution checkpoint.
12. Final publication stays human-authorized, idempotent and immutable. Corrections/appeals add a separately authorized version/record, not an unnoticed overwrite.

## Structured model contract

Retain the existing required response taxonomy: `RELEVANT`, `UNRELATED`, `DECLINED`, `REPEAT_REQUEST`, `CLARIFICATION_REQUEST`, `TIME_REQUEST`, `PROCESS_QUESTION`. Do not replace it merely to rename categories. Add a schema version and a discriminated union so each class has appropriate fields.

For repeat/time/process, the model returns classification only (and optional non-authoritative reason code). For clarification, return a neutral proposed rewording tied to the unchanged question intent. For relevant evidence, a proposed contract is:

```json
{
  "schemaVersion": "2",
  "responseKind": "RELEVANT",
  "criterionFindings": [
    {
      "criterionId": "approved-criterion-id",
      "status": "PARTIAL",
      "citations": [{"responseId": "confirmed-response-id", "start": 0, "end": 42}],
      "rationale": "Identifies a comparison but does not establish a safe test boundary."
    }
  ],
  "suggestedProbeCriterionId": "approved-missing-criterion-id",
  "uncertaintyReasons": []
}
```

This is illustrative; exact status names need assessor approval. Server supplies the IDs, verifies citations/substring bounds and input versions, rejects extra criteria and impossible statuses, and validates safe question intent. Schema-constrained generation helps syntax; it cannot prove technical correctness. `DECLINED` must distinguish a genuine inability/refusal from unclear wording and mixed process/technical text through fixtures. An explicit SKIP command bypasses guesswork while still evaluating earlier substantive evidence.

The public next action is a server command result, not a model `action`. During migration, translate validated old outputs to an internal proposal and keep existing guards until the new state policy is proven.

## Rubric and follow-up flow

1. Evaluate only immutable confirmed text against frozen criterion descriptors/anchors. Retain original transcripts for review; corrections define what is scored.
2. Record `MET`, `PARTIAL`, `CONTRADICTED`, `NOT_OBSERVED` or approved equivalents with exact answer references. Do not collapse missing evidence into incorrectness.
3. Compute coverage against mandatory criteria. Evidence status and reviewed numeric score are separate. Keep final 0–100 contract compatible while adding typed insufficient evidence; do not automatically publish zero for platform failure.
4. If evidence is sufficient, complete. If missing evidence remains and technical allowance exists, select the highest-priority uncovered criterion using approved order/safety importance. Choose an approved probe that has not been asked or answered. Keep difficulty consistent for equivalent assessment versions.
5. If generation is allowed to rephrase that intent, send only public constraints and question intent, not scoring anchors; validate before delivery. Use reviewed fallback text on rejection. No content-generating fallback should silently teach an answer.
6. At budget exhaustion, complete the opportunity and refer uncertainty to human review. An AI validation failure itself spends no extra applicant probe.
7. Aggregate according to a versioned, approved rule. Initially retain equal per-competency scenario averaging and summed framework weights; assessors can approve an improved coverage/weighting rule separately.

## Durable acceptance and recovery

**Transaction A — accept.** Lock session/compare aggregate version; authorize and validate; insert immutable response, receipt (`ACCEPTED`), pending turn and outbox work; commit. Return `202` and a receipt even when inference will take longer. A queue publish failure is repaired from the transactional outbox. Existing BullMQ is sufficient as transport; PostgreSQL remains authoritative.

**Outside transaction — evaluate.** Claim/renew a bounded fenced lease; load the pinned evidence context; call the model with finite timeout; validate schema, IDs, coverage and safe intent. Store safe diagnostics for failures. At most a small approved retry count per *accepted turn*, with backoff and no second answer insertion. Invalid model output can get a bounded repair attempt for schema errors; never repair by guessing competence or discarding evidence.

**Transaction B — apply.** Check same accepted turn, question/version and execution epoch; insert validated decision/criterion findings; increment only permitted counters; mark scenario outcome; append public messages/next question; mark receipt `APPLIED`; clear pending/lease; commit. If another worker already applied, return the existing outcome. Keep network calls out of locks.

**Read contract.** `GET session` returns one committed version and `serverNow`, deadline, current question, public progress and pending receipt summary. `GET receipt/{operationId}` is read-only and scoped to owner. It can report `ACCEPTED`, `PROCESSING`, `APPLIED`, `RETRYABLE_FAILURE`, `NEEDS_REVIEW` or explicit rejection. A lookup miss after network uncertainty is not proof of loss; safely repeat the original command/key. Do not depend on a browser-only key surviving refresh.

**Timing.** Keep current admission rules initially, but do not let infrastructure outage discard the processing eligibility of accepted evidence. If additional interview time is justified, require a documented assessor/platform accommodation with an audit trail. Avoid an unconditional timer pause that applicants can exploit by repeatedly requesting help.

**Candidate copy.** One panel, based on known receipt state:

| Evidence | Candidate message/action |
| --- | --- |
| Acceptance proven, processing | “Your answer is saved. The interviewer is preparing the next step.” Poll status/continue automatically when ready. |
| Network outcome unknown | “We couldn’t confirm your last submission. Check its status before submitting again.” One Check submission action. |
| Saved but provider failed | “Your answer is saved. We couldn’t prepare the next step. Try continuing with your saved answer.” One Continue action; support path after bounded failure. |
| Explicitly rejected before acceptance | “Your answer wasn’t accepted because the question changed. Review the saved session before continuing.” Preserve draft separately; never send it to a new question automatically. |
| Deadline with platform hold | “Your saved answers are preserved. Your assessment provider needs to review this interruption.” No automatic failure claim. |

## Migration without breaking current sessions

- Add versioned state/receipt/evidence records; do not rewrite immutable answers, existing result values or old scenario snapshots.
- Introduce `interviewContractVersion`; legacy sessions remain on their pinned old path or undergo a checked migration at a safe no-pending boundary. An interrupted saved turn must be handled explicitly, not silently reinterpreted under a new prompt.
- Backfill current question/cursor only from a **consistent committed** checkpoint/projection pair; quarantine disagreements for review. Never infer success solely from a chat message.
- Shadow new criterion evaluation against synthetic/past appropriately authorized evidence before it affects progression. Compare with human assessors.
- Feature-flag new admission/processing per assessment version; canary, monitor and support rollback for new admissions while keeping accepted work readable.
- No new frontend visual redesign is needed. Preserve the portal's cards, typography, colors, question bubbles and device controls; improve state and update behavior underneath.
