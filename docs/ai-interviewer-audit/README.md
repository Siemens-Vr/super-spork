# VML NEXUS AI interviewer audit

Audit date: 25 November 2026 (Africa/Nairobi). Repository: `/home/xie/Documents/Projects/super-spork`; HEAD `a4a68d0` **plus the existing uncommitted working tree**, not HEAD alone. The separate `Projects/vr` checkout is not covered. Findings describe inspected source and the controlled tests below, not an attestation of a deployed release.

## Assessment

The application has a working, rubric-guided assessment workflow with useful integrity controls. It is not simply a chatbot, and progression is not determined by arbitrary generated text. Express services authorize entry and submissions; a LangGraph graph selects approved scenarios in order; an adapter validates model decisions; PostgreSQL stores answers and graph checkpoints; a human assessor publishes final results. Keep these foundations and improve them within the existing backend.

It is **not ready for unsupervised production competency decisions**. Valid JSON and valid competency IDs do not establish correct interpretation, fair scores, sufficient evidence, or a single focused question. Recovery preserves confirmed answer rows, but availability and consistency problems remain. No automatic final hiring decision should be added.

## Most important findings

| Priority | Finding | Evidence strength |
| --- | --- | --- |
| P0 | Ordinary assistance consumes a separate global response budget and can prevent later technical answers, despite leaving technical follow-up counters unchanged (F02). | Reproduced with synthetic PostgreSQL sessions. |
| P0 | Saved on-time answers lose automatic processing recovery after a short grace period; the evidence remains, but the session can expire during an AI outage (F05). | Confirmed code/policy; existing boundary tests pass. |
| P0 | Graph checkpoint writes are not fenced by the execution lease; a sufficiently delayed old worker could write after a takeover (F06). | Confirmed missing guard; harmful interleaving still needs a race test. |
| P1 | Repeat requests can fail because the model returns an empty `message`, although the backend will replace that message anyway (F01). | Reproduced against local Qwen; captured output below. |
| P1 | A read can combine newer graph progress with older committed messages (F04). | Reproduced the pre-projection state using synthetic checkpoints. |
| P1 | The model decides substantive sufficiency and proposes early completion; the backend validates structure/budgets but not criterion coverage (F03). | Confirmed code; fabricated evidence accepted in a controlled adapter probe. |
| P1 | One-question, no-hints and evidence-grounding rules are mostly prompt instructions (F07/F08). | Two-question message accepted by adapter; one live partial-answer follow-up requested multiple things. |
| P1 | Frozen content lacks a pinned model/prompt/contract decision record; scores are prose-guided rather than anchored criterion judgments (F09/F10). | Confirmed models and context construction. |
| P3 | Multiple recovery banners expose technical validator messages without a clear answer-receipt status (F11). | Confirmed frontend rendering and error mapping. |

The supplied classification/follow-up error proves that a guard rejected a model decision, **not** that a forbidden extra follow-up was delivered. Missing classification is already rejected in this working tree. The old `capturing` recovery crash is already fixed and its regression tests pass; neither should be presented as a new unfixed defect.

## Confirmed local model observation

The configuration names `qwen3.5:9b` through a compatible local endpoint. A read-only Ollama model inventory confirmed that model is installed (9B, Q4_K_M). Three synthetic calls were made through the actual adapter: repeat failed validation; partial technical evidence returned `RELEVANT/FOLLOW_UP`; nonsense returned `UNRELATED/FOLLOW_UP`. A fourth call captured the repeat failure:

```json
{"action":"FOLLOW_UP","responseKind":"REPEAT_REQUEST","message":"","evaluations":[]}
```

The adapter requires a message of at least 10 characters. The graph would generate the repeat text itself, but never receives this rejected result. This is a specific verified contract mismatch, not a diagnosis of all historical failures. The standalone probe created no answer record: the adapter's claim that an answer “remains saved” is only justified when called through the submission service.

The nonsense output also contained solution-like guidance. The graph replaces that particular `UNRELATED` message with fixed neutral guidance, so this observation does **not** establish that applicants received it.

## Recommended architecture

Keep Express, TypeScript, Prisma, PostgreSQL, and LangGraph. Make a transactional, versioned interview aggregate authoritative. The model returns bounded interpretation and criterion evidence; backend rules choose authorized transitions and approved question intents. Accept answers in a short transaction, process them durably, then atomically publish the next question with the turn result. Expose a read-only receipt/status contract for safe reconciliation. No new microservices or vector database is justified now.

Fix integrity/recovery first, then criterion coverage and follow-up selection, then improve prompts, content, voice and UX. Preserve immediate assessment defaults and explicit exceptions, required camera/microphone checks, explicit answer confirmation, approved scenarios, frozen competency requirements, technical follow-up limits and human final approval. Any timing compensation or accommodation-policy change needs product approval.

## Documents

- [Current architecture and lifecycle](current-architecture.md)
- [Failure analysis and evidence](failure-analysis.md)
- [Proposed architecture and recovery contracts](proposed-architecture.md)
- [Prompt, rubric, context, RAG and fairness review](prompt-and-rubric-review.md)
- [Executed checks and evaluation plan](evaluation-plan.md)
- [Prioritized implementation roadmap](implementation-roadmap.md)

## Validation and limits

Executed during this audit: **115 backend unit/security tests**, **113 existing PostgreSQL workflow tests**, **105 selected frontend/admin tests**, and **3 additional database probes**, all passed. Passing defect probes means the asserted undesirable behavior was reproduced, not corrected. Adapter probes accepted a two-question follow-up and an early completion containing unsupported evidence. Four live synthetic calls are observations, not an accuracy benchmark.

Database tests used a newly initialized temporary PostgreSQL cluster on `127.0.0.1:55467`, database `nexus_test`, with existing migrations and synthetic fixtures. No live applicant answers were submitted, no applicant assessment records were changed, and no production database was used. Application code, prompts, schema and configuration were not changed by this audit; only this documentation directory was added. Test harnesses/logs were written under `/tmp`. Real hardware audibility, screen-reader navigation, distributed lease races and expert scoring agreement remain unverified.
