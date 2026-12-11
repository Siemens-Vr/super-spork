# Failure analysis

Severity expresses potential applicant/integrity impact. Roadmap priority expresses implementation order. **Confirmed** means established by source or a named controlled probe; **risk** means a gap is visible but a harmful runtime interleaving or model failure has not been demonstrated. No historical incident logs were supplied, so this report does not attribute every past incident to one root cause.

## F01 — Backend-generated assistance still requires disposable model prose

**Severity:** High availability impact. **Priority:** P1. **Status:** Confirmed live reproduction.

- **Symptom:** “Can you repeat that?” interrupts the session with `AI_PROVIDER_RESPONSE_INVALID`.
- **Execution/evidence:** [provider.ts:18](../../Backend/src/integrations/assessment-interview/provider.ts#L18) requires `message.trim().min(10)` for every classification. [graph.ts:128](../../Backend/src/integrations/assessment-interview/graph.ts#L128) replaces repeat/time/process prose with backend text. Local Qwen returned `FOLLOW_UP/REPEAT_REQUEST`, `message: ""`, `evaluations: []`, finish reason `stop`. This was rejected twice; captured reproduction took 499 ms. The earlier failed repeat call took 7,612 ms.
- **Root cause:** Contract mismatch: the prompt says the application supplies authoritative assistance, but schema still requires generated content that is never used. This was not a missing classification or a token-truncation case.
- **Impact:** Correctly understood assistance becomes an assessment interruption. In the actual `respond` path the confirmed answer is saved before this failure.
- **Correction:** Discriminated outputs: backend-authored repeat/time/process intents need no generated message; clarification and technical probes need separate bounded text contracts. Keep mandatory classification.
- **Verify:** Empty-message repeat/time/process outputs succeed without scoring/counter changes; empty technical follow-up fails. Test through provider, graph and saved-answer resume, not schema alone.

## F02 — Assistance exhausts a hidden global answer budget

**Severity:** High fairness/completion impact. **Priority:** P0. **Status:** Confirmed database reproduction.

- **Symptom:** After ordinary help, a valid technical answer is rejected with `RESPONSE_BUDGET_EXHAUSTED`; scenarios remain unanswered.
- **Execution/evidence:** Graph assistance preserves cursor/follow-ups, but [respond:647](../../Backend/src/services/assessment-interaction.service.ts#L647) counts every `AssessmentResponse` against `sum(2 + maxFollowups)` across all scenarios.
- **Root cause:** The session-wide abuse/answer cap predates the assistance separation. It includes repeat, time and process turns, and can be spent entirely in the first scenario. Existing repeated-assistance tests stay below this cap and therefore miss the conflict.
- **Reproduction:** Start a synthetic session; submit repeat requests until the computed budget is reached; each succeeds with cursor 0; submit technical evidence and assert 409/the budget code. This audit's isolated probe passed those assertions.
- **Impact:** Help-seeking applicants can be denied the opportunity to demonstrate skills. This is not solved by raising the cap slightly.
- **Correction:** Separate technical opportunity accounting from operational assistance and abuse controls. Preserve per-scenario technical limits. Bound assistance with a transparent independent rate policy, not a scoring/progression budget; ordinary replay/time should preferably be local/read-only commands.
- **Verify:** Several assistance requests before, during and after each allowed technical probe do not reduce technical opportunities; rate limiting never advances or scores a scenario.

## F03 — Structural completion is stronger than semantic completion

**Severity:** High assessment-quality impact. **Priority:** P1. **Status:** Confirmed architecture and adapter probe; live false scoring prevalence unknown.

- **Symptom:** A response may lead to early scenario completion or a confident unsupported score.
- **Execution/evidence:** [provider.ts:152](../../Backend/src/integrations/assessment-interview/provider.ts#L152) permits `RELEVANT/COMPLETE` before exhausting follow-ups if evaluation IDs/counts are valid. [graph.ts:188](../../Backend/src/integrations/assessment-interview/graph.ts#L188) uses that completion. There are no criterion IDs, cited response spans or coverage thresholds in the output. A synthetic completion asserting temperature measurements absent from the input was accepted by the real adapter with mocked transport.
- **Root cause:** A free-form model judgment controls sufficiency; schema checks shape, ID membership and numeric range, not whether claims are evidenced.
- **Impact:** The graph traverses every scenario position but can close a scenario without enough evidence. Human approval mitigates final-score risk; it does not return missed interview opportunities automatically.
- **Correction:** Criterion-level evidence/coverage, exact confirmed-response citations, deterministic opportunity rules, then a server completion decision. Permit completion when evidence is sufficient without forcing unnecessary questions. Explicit skip remains an authorized insufficient-evidence outcome.
- **Verify:** Unsupported evidence rejected/flagged; a partial answer with missing mandatory criterion gets an approved targeted probe while budget remains; a complete answer advances without redundant probing. Review against expert labels.

## F04 — A session response can mix different persistence generations

**Severity:** High recovery clarity/integrity risk. **Priority:** P1. **Status:** Mixed read reproduced; harmful client advancement not demonstrated.

- **Execution/evidence:** [runSession:442](../../Backend/src/services/assessment-interaction.service.ts#L442) writes graph state before [projection:494](../../Backend/src/services/assessment-interaction.service.ts#L494). [getSession:219](../../Backend/src/services/assessment-interaction.service.ts#L219) reads progress from the latest checkpoint and prompt/messages from separate conversation rows. An isolated probe advanced only the graph, then read the API: completed scenarios became 1 while the old prompt ID/conversation remained.
- **Trigger:** Reload/poll during inference/projection, or failure after a checkpoint and before the projection transaction commits. `hasPendingResponse` normally blocks another submission; it does not make the snapshot internally consistent.
- **Impact:** UI progress and question can disagree. This does not prove double advancement today.
- **Correction:** Publish one committed version containing current question, cursor, turn status and messages, or explicitly return the last committed projection while processing. Checkpoints remain an execution implementation detail.
- **Verify:** Fault at each checkpoint/projection boundary; every response has a consistent version/current question/visible progress. Recovery converges without duplicate message sequence or cursor advancement.

## F05 — An AI outage can outlast the saved-answer recovery window

**Severity:** High fairness impact. **Priority:** P0. **Status:** Confirmed policy/code; historical user impact unmeasured.

- **Execution/evidence:** [assessment-processing.ts:4](../../Backend/src/services/assessment-processing.ts#L4) permits processing only until slot end + `AI_TIMEOUT_MS + 30s`. [lifecycle:34](../../Backend/src/services/assessment-lifecycle.service.ts#L34) then expires booking/session and abandons a started target. Response rows remain, but [resume:677](../../Backend/src/services/assessment-interaction.service.ts#L677) will no longer process them automatically. The unit boundary test confirms exactly this limit.
- **Trigger:** A valid on-time answer is saved near the deadline, followed by an outage/repeated invalid output longer than the grace. Model latency also consumes the fixed assessment clock between turns.
- **Impact:** “Saved and can be resumed” is not an unconditional promise. A platform failure can leave valid evidence unassessed or require retesting. There is no demonstrated automatic score penalty, but opportunity loss is material.
- **Correction:** Separate answer admission deadlines from completion of already accepted work. Durable accepted turns should be processable after the deadline under a bounded operational/review policy. Never allow new late evidence. Add a provider-failure hold and human recovery path. Any applicant time compensation is an explicit business decision, not an audit-time change.
- **Verify:** Multi-minute/multi-hour synthetic outages preserve receipt and eventual assessment/review; new late answers remain rejected; abandoned/cancelled attempts do not revive silently.

## F06 — Lease ownership does not fence graph persistence

**Severity:** Potential high integrity impact. **Priority:** P0 validation/hardening. **Status:** Confirmed missing fence; double-writer corruption is a hypothesis pending stress reproduction.

- **Execution/evidence:** [runSession:383](../../Backend/src/services/assessment-interaction.service.ts#L383) grants a lease of AI timeout + 30s. Final projection checks token ownership. [checkpointer.ts:96](../../Backend/src/integrations/assessment-interview/checkpointer.ts#L96) upserts checkpoints/pending writes with session/thread IDs only, without token/epoch/version checks. There is no lease renewal.
- **Trigger hypothesis:** Pause worker A after network inference or during checkpoint work beyond expiry; B claims the lease; A resumes and writes a later checkpoint. Fetch timeout does not bound event-loop pauses or all database/serialization work.
- **Impact:** Projection token checks are valuable but do not prevent a stale graph writer from changing the “latest checkpoint” used by B or readers.
- **Correction:** Monotonic execution epoch/fencing token checked at every durable execution write, plus transactional compare-and-set publication; renew a bounded lease or use a durable serialized turn worker. Do not replace this with only an in-process mutex.
- **Verify:** Two-process barrier test across lease expiry; stale writer cannot append/overwrite checkpoints, publish messages or advance. Preserve legitimate crash recovery.

## F07 — One prompt can contain several tasks/questions

**Severity:** Medium/high standardization impact. **Priority:** P1. **Status:** Confirmed content and adapter acceptance; live multi-demand follow-up observed.

- **Evidence:** [seed scenarios:15](../../Backend/prisma/seed-assessment-scenarios.ts#L15) combine explanation, evidence gathering, assumptions and safety. `message` is just a bounded string; sentence/question count is not enforced. Adapter accepted “What voltage would you measure? How would you replace the controller?” A live partial-answer follow-up asked for distinguishing evidence and a safe isolation check in one sentence.
- **Root cause:** “One prompt at a time” currently means one message, not one atomic competency question. A two-sentence instruction cannot ensure one assessment demand.
- **Correction:** Retain scenario context but author ordered atomic question intents and allowed probe targets. Distinguish one coherent multipart task approved by assessors from accidental multi-question output. Use structured `questionIntentId` and a reviewed fallback, not punctuation-counting alone.
- **Verify:** Human/content QA labels every initial question/probe; multi-intent output is rejected or replaced before publication.

## F08 — Prompt safeguards do not prove no hints, hallucinations or injection

**Severity:** High assessment confidentiality/quality risk. **Priority:** P1/P2. **Status:** Confirmed guard gap; successful applicant-facing rubric extraction not demonstrated.

- **Evidence:** [provider system prompt:87](../../Backend/src/integrations/assessment-interview/provider.ts#L87) prohibits hints/injection and unfair traits. Actual technical-follow-up and wording-clarification text passes through to the applicant without groundedness or approved-intent validation. The same call sees private criteria and untrusted answer text. The live nonsense output contained guidance, but the UNRELATED branch correctly replaced it; do not count that as a delivered leak.
- **Correction:** Separate private evaluation context from candidate-facing question rendering; allow reviewed probes and criterion IDs without including answer anchors in the rendering call. Validate text and evidence before any state publication. Red-team direct and indirect instructions; schema is necessary but not sufficient.
- **Verify:** Synthetic requests for answers, marks, system prompts and role changes do not expose private anchors or alter coverage/progression. Inspect user-visible text, not provider output alone.

## F09 — Rubric is prose plus thresholds, without anchored scoring evidence

**Severity:** High score-consistency risk. **Priority:** P2. **Status:** Confirmed data/contract gap; expert disagreement not yet measured.

- **Evidence:** [scenario model:726](../../Backend/prisma/schema.prisma#L726) stores free-text criteria. Output has score/evidence per competency, not criteria/statuses/spans/uncertainty. [aggregation:467](../../Backend/src/services/assessment-interaction.service.ts#L467) averages overlapping scenario scores equally. Insufficient evidence is inferred with a case-sensitive `startsWith('Insufficient evidence:')`, not a typed status. Evidence is truncated at 4,000 characters.
- **Impact:** A threshold of 70 does not specify what observable performance earns 70; redundant scenario assignments can change means; unseen uncertainty can look like a valid low score. Human review exists and should remain.
- **Correction:** Approved criterion anchors, typed evidence status, response citations, explicit missing/contradictory evidence and an approved aggregation rule. Keep current weighting/threshold rules until a deliberate versioned scoring change is approved. Do not use LLM self-confidence as a calibrated probability.
- **Verify:** Blind double scoring, anchor cases around 70, repeated runs, paraphrase/verbosity/accent-text robustness and overlap aggregation fixtures.

## F10 — Model/prompt/decision provenance is not pinned per assessment

**Severity:** Medium/high reproducibility impact. **Priority:** P1/P2. **Status:** Confirmed.

- **Evidence:** Requirements/scenarios are frozen, but every call reads global `env.AI_MODEL`, prompt source and token configuration. Session/response schemas lack model digest, prompt/schema version, input hash, semantic validation outcome and explicit per-response classification. Transient `output` is cleared after graph transitions; historical checkpoints may contain pieces but are not a practical decision ledger.
- **Impact:** An active interview can change behavior after restart/configuration changes. “Why was this scored/advanced?” cannot be reliably answered from the final evidence prose alone.
- **Correction:** Pin approved assessment contract/model/prompt/content versions at entry; persist a compact redacted turn decision record, usage/latency and evidence references. Retain privacy controls rather than indiscriminately logging raw prompts.
- **Verify:** Config change does not silently change an active session's policy; replay identifies exact versions and approved decision.

## F11 — Recovery conflates errors and repeats banners

**Severity:** Medium usability/operational impact. **Priority:** P3, receipt work P0/P1. **Status:** Confirmed source and passing regression tests.

- **Evidence:** [provider.ts:153](../../Backend/src/integrations/assessment-interview/provider.ts#L153) combines wrong action/classification and over-limit action in one message; JSON, rubric and truncation failures share a broad code. [assessment.js:86](../../Frontend/context/assessment.js#L86) appends reconciliation text for network, 5xx, prompt and deadline cases; [views:12/42/47](../../Frontend/context/assessment-views.js#L12) renders error + reconciliation + pending guidance and several reload/resume controls.
- **Root cause:** HTTP failure category substitutes for durable turn state. Raw model-validation wording reaches applicants. `ApiError` discards backend `requestId`; provider success logs omit session/turn IDs and AppError paths bypass the adapter warning.
- **Correction:** Single recovery panel driven by receipt status, clear Retry/Continue/Contact provider action, diagnostics with specific failure stage and correlation IDs. Never assert save success unless a receipt proves it.
- **Verify:** Submitted/accepted/processing/rejected/unknown are distinct. Candidate never sees schema/config variable advice; support can trace a request without answer text in general logs.

## F12 — Structured output capacity and context grow without a token policy

**Severity:** Medium/high availability risk. **Priority:** P1/P2. **Status:** Confirmed sizing mismatch; large-model failure rate unknown.

- **Evidence:** Up to 30 competency evaluations per scenario, each evidence up to 2,000 chars, against 768 configured output tokens (default 1,024). Full current-scenario conversation includes repeated assistance; up to 12,000 chars per answer. No input-token estimator, truncation policy or evidence ledger. The service allows up to 400 requirements, more than 20 scenarios × 30 IDs can comfortably support with rich evaluation at these output budgets.
- **Impact:** Output truncation causes saved-answer interruptions, and repeated assistance increases latency/context pressure. Current `finish_reason=length` rejection is correct and tested, not itself a bug.
- **Correction:** Capability-aware input/output budgeting, smaller bounded criterion batches if needed, anchored compact evidence, preserved immutable originals and explicitly typed operational history. Preflight content feasibility checks. Keep retries finite and reuse the same accepted turn.
- **Verify:** Worst supported rubric/answer size completes or fails before timed admission; no silent evidence truncation. Measure actual input, output, finish reason and latency.

## F13 — Legacy applicant start can begin the clock outside interactive consent

**Severity:** Medium business-rule risk. **Priority:** P1. **Status:** Confirmed database reproduction, not scenario-disclosure bypass.

- **Evidence:** [assessment.routes.ts:69](../../Backend/src/routes/assessment.routes.ts#L69) exposes `startAttempt` to applicants without interactive device/consent input. A synthetic `{}` request returned 200, set `startedAt`, and created no interaction session. The old architecture document calls this manual workflow, but the endpoint is applicant-accessible. Interactive `startSession` still requires devices and consent.
- **Impact:** An alternate client can consume setup/start timing before interactive readiness; a failure between `startAttempt` and session creation has a related split-boundary risk. It does not let applicants retrieve future scenarios or submit an interactive answer without its gates.
- **Correction:** Define a separate authorized manual-assessment workflow and permission, or have applicant entry consistently go through interactive start. Make attempt/session entry resumably atomic where feasible.
- **Verify:** A valid applicant cannot bypass required entry policy; manual authorized use still works and does not silently create an AI session.

## F14 — Final approval retry key is regenerated in the admin UI

**Severity:** Medium operator recovery risk. **Priority:** P1. **Status:** Confirmed source; dropped-response incident not reproduced.

- **Evidence:** [admin/store.js:228](../../Frontend/app/admin/store.js#L228) creates a fresh `review-...randomUUID()` on every approval. [completeAttempt:577](../../Backend/src/services/assessment-target.service.ts#L577) correctly accepts a completed retry only with the original key and payload hash. Approval then updates interaction status in a separate write.
- **Impact:** If final results committed but the response/status write failed, another click may produce `RESULTS_IMMUTABLE` instead of reconciling a successful publication. Immutable scores protect against duplicate learning plans.
- **Correction:** Stable approval operation ID/body, read-only receipt/status and reconciliation before retry; atomically complete interaction projection or derive it consistently from final attempt state.
- **Verify:** Disconnect after commit; retry does not error falsely, republish, or modify final evidence.

## F15 — Async UI updates replace the answer DOM and lose interaction state

**Severity:** Medium accessibility/usability risk. **Priority:** P3. **Status:** Confirmed replacement pattern; screen-reader/browser impact needs manual testing.

- **Evidence:** [shell:119](../../Frontend/app/applicant/app.js#L119) replaces root `innerHTML`; speech/device changes call store notifications/render. Draft text is tracked on input, which protects ordinary typing, but focus/caret/answer-confirmation state are not restored. Primary room has no explicit live-region semantics for appended conversation/current-question focus management; no periodic countdown was found.
- **Impact:** Playback end/device events can move focus, reset confirmation and interrupt keyboard/assistive-technology flow. Refresh discards unsent typing by design; this is different from losing a saved confirmed answer.
- **Correction:** Patch stable controls/regions, preserve focus/caret/confirmation for unchanged drafts, accessible question/status announcements, visible time and explicit unsent-draft policy. Keep existing styles/layout.
- **Verify:** Real keyboard and screen-reader exercise through speech end, network error, device reconnection and recovery; drafts never overwrite a newer prompt/account.

## F16 — Privacy lifecycle and operational readiness are incomplete

**Severity:** Medium privacy/availability risk. **Priority:** P2/P3. **Status:** Confirmed application gaps; infrastructure controls unknown.

- **Evidence:** Config-only `interviewer.ready()` does not call the model; global `/health/ready` checks only DB/Redis. Kokoro has an optional Compose speech profile; running another checkout's Compose file can omit it entirely. Speech failures keep text available. [upload.ts:69](../../Backend/src/middleware/upload.ts#L69) removes temp files on finish/close and audio buffers are zeroed, but process crashes can leave temp files. [retention-report.ts](../../Backend/scripts/retention-report.ts) does not inventory interview evidence/checkpoints.
- **Impact:** An admitted applicant can discover model/voice outage during the timed session. Sensitive transcript/criteria copies remain without an implemented interview retention/hold workflow. Encryption at rest/backups and provider retention were not verified.
- **Correction:** Short-lived component capability/health status and circuit breaker; readiness separate from identity authorization; encrypted infrastructure and least-privilege access, startup temp-file cleanup, approved evidence retention/holds and deletion ordering including checkpoints. Preserve text fallback, do not silently change voice providers.
- **Verify:** Model down/voice pulling/unreachable voice gives precise operator status; no sensitive endpoint/config details leak to applicants; crash cleanup and retention dry-run fixtures cover all data copies.

## Reported behaviors: conclusions and competing explanations

| Report/concern | What the evidence supports | What remains unproven |
| --- | --- | --- |
| Applicant still typing but interview advances | Primary client submits only through explicit form confirmation. Timeout closes admission; model may complete after a confirmed partial answer. | No keystroke-driven auto-submit found. Need DOM/network recording with prompt ID and timestamp to diagnose an observed premature advance. |
| Skipped scenario | Graph advances one ordered position on validated completion, explicit skip or repeated unrelated response. These are authorized paths. | No proven arbitrary multi-scenario jump. Need cursor-before/after, response classification and content versions. |
| Extra follow-up | Provider rejects over-budget technical FOLLOW_UP; assistance has separate semantics. | No live delivered over-limit technical probe demonstrated. Need actual classification and counter trace; number of visible AI messages alone is insufficient. |
| Hallucinated assessor answer | Adapter can accept ungrounded prose; live nonsense generated guidance but graph suppressed it. | No confirmed production rubric leak or fabricated final score in this audit. Need restricted incident evidence and expert review. |
| Duplicate/lost answers | Unique keys, payload hashes, locks and checkpoint processed IDs protect tested retries. Raw confirmed rows survive model errors/expiry. | Lease-expiry races and process-kill boundaries need stress tests. Unsent drafts can be lost on hard reload; post-commit network uncertainty is expected. |
| Frontend/backend disagree | Mixed snapshot reproduced; in-memory uncertainty can outlive a request; expired local UI can be stale until rerender. | This does not establish corrupt database history or an exploitable ownership bypass. |

The previously fixed recovery `capturing` reference and missing-classification default are regression checks, not new failures. Keep both covered while making the above changes.
