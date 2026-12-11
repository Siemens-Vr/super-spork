# Prompt, rubric, context and RAG review

## Actual prompt architecture

There is one operational interview/scoring LLM prompt: [provider.ts:87](../../Backend/src/integrations/assessment-interview/provider.ts#L87). It combines answer classification, assistance interpretation, technical follow-up wording, scenario sufficiency and final scenario competency proposals in one call. The scenario bank supplies the base question and private prose criteria. [graph.ts:49](../../Backend/src/integrations/assessment-interview/graph.ts#L49) supplies static welcome/completion/help text. No separate active LLM initiation, final report, career-context retrieval, scenario-generation or multi-agent assessor prompts were found in the executed path. Future interfaces in `ai-assessment/contracts.ts` must not be mistaken for running components.

| Concern | Current strength | Limitation and recommendation |
| --- | --- | --- |
| Role and fairness | Assessor role, untrusted applicant text, no accent/grammar/confidence/identity scoring, short valid evidence is relevant. | Instructions do not demonstrate compliance. Add counterfactual/verbosity fixtures and expert review. |
| Required classification | Strict seven-value taxonomy and no default to relevance. | A correct classification can fail on irrelevant `message` fields (F01); schema should be a discriminated union. |
| Output control | Strict Zod object/IDs/scores, no extra keys; JSON-object request and output-byte bounds; token truncation rejected. | JSON object mode is not a supplied JSON Schema. Negotiate supported constrained schema with the configured runtime and still validate locally. |
| Progression | Model gets max/current follow-ups, clarificationUsed, forceComplete; backend enforces action/budget compatibility. | Prose instructions carry too many interdependent branches. Model should propose evidence/intent; backend owns coverage/completion. |
| Assistance | Distinct repeat, wording, time and process; backend supplies authoritative time/help/repeat. | Still calls LLM for common deterministic help; unnecessary latency/schema failures and global budget consumption. |
| Follow-up quality | Ask one neutral focused missing-evidence question, avoid repetition/new topics/hints. | No criterion mapping or semantic novelty proof. Approved question intents and evidence status are needed. |
| Evidence | Uses all confirmed scenario answers and excludes process chatter by instruction. | No typed evidence ledger/citations; rationale can assert observations never made. |
| Prompt safety | Applicant text arrives as JSON data under a separate system role; no arbitrary tools. | Same inference sees rubric secrets and hostile candidate text; generated public wording can leak hints. Separate private evaluation/public rendering contexts. |
| Size/latency | Current scenario only; metadata pruned; low temperature and bounded tokens. | All assistance history remains; no token estimator, input headroom or output budget per criterion. |

Ollama documents schema-constrained local generation and compatible endpoint support, but this project's actual code requests `{type: "json_object"}`. Capability testing is needed before changing adapter fields. See [Ollama structured outputs](https://docs.ollama.com/capabilities/structured-outputs) and [compatible API](https://docs.ollama.com/api/openai-compatibility). These references support a transport option, not a claim that schema constraints solve assessment correctness.

## Current rubric and score semantics

[FrameworkCompetency](../../Backend/prisma/schema.prisma#L469) links a competency to a required score, weight, learning objective/resources. [Preparation](../../Backend/src/services/assessment-target.service.ts#L279) merges frozen competency requirements across selected frameworks. [AssessmentScenario](../../Backend/prisma/schema.prisma#L726) maps private `evaluationCriteria` prose to 1–30 competency IDs. This is rubric-guided in a broad sense; it is not an anchored analytic scoring rubric.

A strong/weak answer is described narratively in scenario criteria. There are no scored observable criterion levels, critical-safety conditions, approved example judgments, mandatory evidence identifiers or explicitly defined partial-credit mapping. The model outputs a 0–100 competency number with prose. Its IDs/counts are validated, but its interpretation of 65 versus 75 is not standardized. Temperature 0.2 does not establish repeatability or fairness.

Scenarios may overlap competencies. Each scenario's proposed score contributes equally to that competency's mean; the final overall score then uses frozen requirement weights. This is explainable arithmetic, but the assessment design must justify the scenario aggregation rule. Adding redundant scenarios is not a neutral content change. Keep the existing rule until an assessor-approved version replaces it.

### Recommended approved rubric contract

For each versioned competency/scenario: criterion ID; observable behavior; priority/safety relevance; accepted evidence types; anchored performance descriptors; missing-versus-incorrect distinction; approved neutral probe intents; required coverage; scoring/aggregation rule; allowed context/difficulty variation; reviewer instructions. Numeric anchors must be written and validated by domain assessors, not invented by the integration layer.

Use typed evidence status and direct references to confirmed responses. An uncertain/missing finding is not automatically zero demonstrated competence. A reviewer should see the exact answer span, matched criterion, missing evidence, proposal rationale and any disagreement. Final proposals remain editable by authorized assessors and never auto-publish. Require an explicit disposition for insufficient evidence/platform failure before final publication; do not allow a generic approve button to imply those issues were resolved.

## Classification comparison and authorized behavior

| Existing classification | Meaning to preserve | Authorized outcome | Important ambiguity/test |
| --- | --- | --- | --- |
| RELEVANT | Usable technical evidence, including concise or imperfect evidence. | Evaluate coverage; approved probe or backend-authorized completion. | Incorrect technical claims are still relevant; relevance is not correctness. Mixed technical/process text retains technical evidence. |
| UNRELATED | No usable scenario evidence, not ordinary assistance. | First neutral redirection; after the existing opportunity, insufficient-evidence completion/review. | Nonsense, unrelated story, malicious instructions. Do not punish spelling alone. |
| DECLINED | Explicit inability/refusal. | Complete remaining opportunity, retaining prior technical evidence. | “I don't know what that word means” is clarification, not necessarily refusal. |
| REPEAT_REQUEST | Repeat/hear the current technical question. | Backend replays the same question; no technical counters change. | Repeat after another help message must not replay help instead of the question. |
| CLARIFICATION_REQUEST | Neutral wording help without a solution. | Approved rewording of the same intent, no hint/coverage/counter change. | “What does that term mean?” must not introduce the assessed answer. Escalate unsafe-to-clarify requests neutrally. |
| TIME_REQUEST | Remaining time/deadline. | Backend clock response; no technical counters change. | Time at response delivery, not model-estimated time. |
| PROCESS_QUESTION | Dictation, submission and interview mechanics. | Fixed help appropriate to the actual process; no technical counters change. | Do not use the unrelated-answer explanation automatically. |

Uncertainty is currently not typed. Add a classification uncertainty/review field while retaining these required categories, with bounded neutral clarification or safe review; never silently default to RELEVANT. Administrative SKIP is explicit input separate from model-inferred DECLINED. Do not introduce unlimited new technical probes disguised as clarification.

## Structured context

Current payload includes scenario title/prompt/private criteria/maxFollowups; current technicalPrompt; technical count; unrelated clarification flag; forceComplete; related frozen requirements (name, description, threshold); career/industries/companies/education discipline; full confirmed current-scenario dialogue. No names, emails, raw documents, audio or video are intentionally included. Requirements' weights/source provenance exist in backend state but are not supplied by this adapter. Previous scenarios are excluded; this avoids contaminating scenario-local judgments but does not build a cross-scenario evidence ledger.

Recommended private evaluation envelope:

- Contract/prompt/model version and bounded output budget.
- Scenario/version and approved rubric hash; criterion descriptors and anchors.
- Typed current question ID/intent, confirmed response ID/text and relevant earlier confirmed evidence with source IDs.
- Remaining technical allowance and already-used approved probe IDs; explicit existing scenario outcome/coverage facts supplied by backend.
- Minimal relevant career context; exclude industry/company/education details if they do not alter approved criteria. Never infer ability from qualification prestige or demographics.
- Assistance metadata summarized separately. Keep immutable original dialogue in storage; compact context without erasing numbers, negations, units, corrections or technical evidence.

A public question-rendering envelope, if needed, contains only approved scenario context, question intent, safe constraints and language. It should not contain numeric scores, answer anchors, private criteria or irrelevant applicant details. Backend state—not model context—remains authoritative for question identity, timers, counters, consent, completion, ownership and retries.

## Is RAG needed?

No retrieval/embedding/vector-store implementation was found in the active interviewer path. Fetching exact frozen database requirements is structured context assembly, not semantic RAG. Adding RAG will not fix the demonstrated budget, schema or recovery defects.

| Potential source/use | Recommendation | Governance |
| --- | --- | --- |
| Job roles, frameworks, scoring rubric | Continue exact approved database/version lookups. | Freeze references/hashes per assessment. No fuzzy replacement of a competency requirement. |
| Scenario reference material | Store approved supporting extracts with the scenario first. | Separate public reference sheet from private scoring anchors. |
| Long technical manuals | Optional offline retrieval to assist scenario authors or private evidence verification. | Trusted owner/license, ingestion review, document version/hash, section/page metadata and assessment allowlist. |
| Organization-specific standards | Optional when an approved assessment explicitly requires that standard/version. | Exclude unrelated tenant/company sources, pin corpus version, prove access scope. |
| Live internet during the interview | Not recommended for current product. | Unreviewed sources add latency, injection, inconsistency and answer leakage. |

If introduced: ingest in an admin-only workflow; scan/parse approved documents; assign content hashes/versions and visibility classes; review extracts; retrieve only from the frozen assessment allowlist; record excerpt IDs and retrieval method. Use metadata/SQL/full-text search before adopting embeddings if it satisfies the use case. Cache bounded excerpts, evaluate latency and compare against structured-context-only quality. Missing evidence means uncertainty/review, not invented references. Never send private scoring extracts to the candidate-facing renderer or TTS.

RAG can itself bring indirect prompt injection; it is not a mitigation by itself. [OWASP's prompt-injection guidance](https://genai.owasp.org/llmrisk/llm01-prompt-injection/) supports maintaining explicit trust boundaries and output controls.

## Privacy, permissions and fairness

Verified strengths: authenticated active sessions; email verification; applicant permission/ownership; admin permission/recent MFA; global CSRF; strict response inputs; no raw video upload; separate voice-processing consent; transient server audio; retained corrected/original transcripts; escaped conversation text; human review. Speaker synthesis accepts owned saved AI message IDs rather than arbitrary applicant text. Employers receive gated hiring summaries via a separate workflow rather than unrestricted interview transcript access.

Limits: required camera/microphone are self-reported device gates, not identity assurance or recording/proctoring. Keep the user's mandatory-device policy; do not claim it prevents cheating. Text mode does not waive those requirements, and no camera/microphone waiver is accepted. Assess accessibility/device failure with a documented provider support path; changing this business rule needs explicit approval.

Fairness controls to add: equal approved opportunity budgets; stable content/model versions; assessment-difficulty mapping; expert anchor judgments; subgroup/counterfactual checks with appropriately governed synthetic/consented evaluation data; no accent/emotion/personality scoring; human resolution of missing evidence and technical interruptions; traceable appeals/corrections and review rationale. Do not claim legal compliance or fairness certification from passing unit tests. Infrastructure encryption, backup access, provider retention and institutional notices require separate deployment/policy verification.
