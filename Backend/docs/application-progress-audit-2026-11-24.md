# VML NEXUS application progress audit — 24 November 2026

## Migration follow-up — 24 November 2026

Following the audit, the user authorized applying the pending migrations. `20261117140000_training_delivery` and `20261118100000_trainer_employer_workflows` have now been successfully deployed to the configured local `nexus` database. Prisma reports all 18 existing migrations applied. The Prisma client was regenerated, and read-only training dashboard, ready mock-interview queue, and employer-request queries all succeeded.

This resolves F1's missing local migrations/tables. Its readiness-gate recommendation and F4's separate foreign-key drift finding remain open. The audit findings and validation table below describe the original audit-time state.

## Mock interview retry follow-up — 24 November 2026

F6 is now resolved. Administrators can schedule a new numbered interview after failure from **Hiring operations → Mock interviews → Ready for retry**. Earlier outcomes are immutable and remain visible in administrator and applicant history. Pending rounds and passes block further retries; round-specific IDs prevent stale forms from recording an outcome against a later retake. Retry scheduling creates an audit entry and queued applicant notification. Employer qualification requires a passed round.

`20261124120000_mock_interview_retries` has been applied to the local application database, bringing its applied migration count to 19. It preserves existing interview IDs and employer access references. The Prisma client and frontend/backend builds were updated. Validation passed: **237 backend tests across 17 files**, **214 portal tests**, backend typecheck/lint/build, frontend checks/build, and Prisma schema validation. The migration introduces no additional drift beyond F4's existing five foreign-key differences. The four mock-interview operations are now documented in Swagger; the broader training/hiring documentation gap remains separate. See [training and retry workflow](training-dashboard.md#mock-interview-retries).

## Assessment

NEXUS now implements an applicant-to-employer workflow in code: registration, document review, career selection, assessment, reviewed results, targeted training, mock interviews, and controlled employer profile access. This is substantially beyond the original registration-to-booking milestone. Trainer onboarding and an initial training-delivery workflow are already present in both backend and frontend.

The repository is ready for stabilization and a controlled pilot once the blockers below are resolved. This audit does not establish production readiness. The configured local database is behind the code, operational recovery paths need work, Swagger is incomplete for newer modules, and automated validation is not wired into a checked-in CI workflow.

## Scope and method

- Audited working tree based on commit `a4a68d0`, including existing uncommitted frontend public-page/favicon changes. Those changes were preserved.
- Read Express routes, service policies, Prisma models/migrations, worker adapters, portal entry points/state, test configuration, Docker files, and documentation.
- Used the original pasted specification as historical scope evidence, rather than as an instruction to implement or remove features during this audit.
- Ran backend/frontend checks and tests. Applied all migrations only to a new temporary PostgreSQL database named `nexus_test` on port 55441.
- Read migration status and table metadata from the configured local application database. Did not migrate, truncate, seed, or otherwise modify that application's data.
- Reproduced recovery limitations using synthetic test records and service calls. These are service-level reproductions, not claims of a completed authenticated browser journey.
- Added this report; did not change application behavior, publish, commit, or push code.

## Functional inventory

“Implemented” means there are connected routes/services and frontend behavior where indicated. It does not mean that external services or every browser/device have been validated live.

| Area | Current capability | Status and boundary |
| --- | --- | --- |
| Public website | Home, about, contact, and links into shared authentication | Present in working tree. Contact prepares an email in the visitor's mail application; it does not create a server-side support ticket or send a message itself. |
| Authentication | Email/password registration, verification/resend, recovery/reset, Google sign-in/linking/completion, logout, logout-all, session listing/revocation | Backend and portal flows implemented. Real Google/SMTP configuration and deployment behavior need live verification. |
| Authorization | APPLICANT, ADMIN, TRAINER, EMPLOYER; granular permissions; verified-email checks; active-account/session-version enforcement; admin MFA | Implemented. Assessor functions use admin permissions rather than a separate assessor portal/role. |
| Applicant onboarding | Profile, checklist, identity-first document submission, qualifications/transcripts, replacement/history/evidence | Backend and applicant portal implemented. Editable profile fields are deliberately limited; this is not a full CV builder. |
| Document security/review | Private object storage, file validation/quota limits, quarantine, ClamAV workers, protected downloads, independent human review and audit history | Implemented. Malware scanning and authenticity review are distinct. Automated document OCR/name comparison is an interface only. |
| Review notifications | Review emails, applicant notification bell/list, unread count and read acknowledgement | Implemented for document-review updates. Not a general notification center for every workflow. |
| Catalogue and career context | Industries, companies, institutions, careers, competencies, frameworks, company suggestions, selected industries/companies/qualifications | APIs and applicant career flow implemented. Admin content UI focuses on careers, competencies, frameworks, blueprints, and scenarios; do not assume every catalogue API has a dedicated screen. |
| Career authoring | Private multi-step setup drafts, version checks, permission-separated editing/review, atomic publication of career/framework/blueprint/scenarios/delivery | Backend and admin UI implemented. Published-content maintenance remains separate from drafts. |
| Scheduled assessment booking | Eligibility, availability/calendar, slots, capacity controls, idempotency, cancellation/rescheduling, lifecycle expiry and target recovery | Backend, applicant and admin flows implemented. |
| On-demand assessment | Explicit opt-in per blueprint, capacity, private reservation windows, five-minute setup, explicit start, supervision/equipment restrictions | Backend and frontend implemented; provider settings/scenario coverage are still required. |
| Assessment interaction | Device preflight/consent, approved scenarios, confirmed text/voice responses, bounded follow-ups, durable LangGraph state, resume/idempotency | Backend and applicant portal implemented. AI/STT/TTS and physical browser devices are provider-dependent. Camera checks are not remote proctoring or device attestation. |
| Results and learning | Human review of AI proposals, immutable completion, weighted scores/gaps, published learning plans and progress | Backend, applicant and admin flows implemented. AI output alone does not finalize results. |
| Trainer onboarding | Admin invitations, verified acceptance, professional profile, private qualification evidence, malware scanning, submission, approval/change requests/rejection/suspension | Backend, trainer portal and admin views implemented. |
| Training operations | Certified teaching skills, enable/pause, working hours, skill-gap assignment, session scheduling/rescheduling/cancellation, external-payment-reference enrollment, attendance, progress and sign-off | Initial backend/admin/trainer workflow implemented. Configured local database currently lacks its migrations. Enrollment transfer/recovery is incomplete. |
| Applicant training visibility | Assigned trainer/session/progress information in learning plans, mock-interview status/instructions | Implemented through the assessment/learning flow. Not a separate course catalogue or LMS. |
| Mock interviews | Readiness based on reviewed results/trainer sign-offs, admin scheduling, joining instructions, pass/fail recording, employer qualification | Implemented. Failed outcomes currently have no same-assessment retry route. |
| Employer workflow | Admin grants access to an existing verified account; role search; masked qualified candidates; profile requests; admin procurement confirmation; owned approved profile/contact disclosure | Backend and employer portal implemented. External payment/procurement confirmation is manual, and this is not a job-posting/application/offer system. |
| Operations | Encrypted email outbox, BullMQ scan/email workers, booking expiry, health probes, admin bootstrap, retry and retention-report tools, Docker definitions | Present. Runtime readiness checks only PostgreSQL/Redis connectivity; they do not establish schema or provider readiness. |

Primary implementation references, relative to the repository root: `Backend/src/app.ts`, `Backend/src/routes/`, `Backend/src/services/`, `Backend/prisma/schema.prisma`, `Frontend/app/`, and `Frontend/context/`.

## Findings and priorities

### F1 — High: configured local database does not support the newer workflows

`prisma migrate status` found these existing migrations pending against the configured `nexus` database on port 55432:

- `20261117140000_training_delivery`
- `20261118100000_trainer_employer_workflows`

A read-only metadata query confirmed that `TrainerSkill`, `TrainingEnrollment`, `MockInterview`, and `CandidateAccess` are absent. The corresponding routes are mounted in `src/app.ts`. Consequently code-level implementation is ahead of locally usable training and hiring functionality.

The live `/health/ready` endpoint returned `ready` despite this mismatch. `src/server.ts:9` and `src/app.ts:72` check `SELECT 1`, not migration/schema compatibility. Add migration deployment/status verification to the release process before admitting traffic; connectivity alone is insufficient.

Recommended next action: apply the reviewed pending migrations as a controlled update, regenerate/build as needed, and verify the API and worker together. This audit intentionally left application data unchanged.

### F2 — High: verified enrollments can prevent recovery from a suspended trainer

`src/services/training.service.ts:177` refuses reassignment whenever any enrollment exists for the assignment. It does not distinguish canceled sessions. The routes expose enrollment creation but no audited transfer/withdrawal/recovery operation.

Synthetic reproduction:

1. Assign an unfinished published skill gap to trainer A; trainer B is approved for the same skill.
2. Verify enrollment in A's future session, then cancel that session.
3. Reassign the learner to B: `409 TRAINING_ENROLLED`.
4. Suspend A and retry reassignment: still `409 TRAINING_ENROLLED`.

Cancellation alone permits future work with the same trainer, but suspension removes that option. Administrators need a supported transfer/recovery workflow that preserves payment, enrollment, attendance, and assignment history rather than deleting records or silently moving them.

### F3 — Medium: Swagger does not cover training and hiring

The current OpenAPI document has **125 paths and 144 operations**. All **24 operations** declared in `src/routes/training.routes.ts` and `src/routes/hiring.routes.ts` are absent from both `docs/openapi.yaml` and `scripts/generate-openapi.ts`:

- `/admin/training`: dashboard, skill certification, assignments, enrollments.
- `/trainers/training`: dashboard, sessions, working hours, skills, progress, attendance.
- `/employer`: roles, candidates, requests and approved profile details.
- `/admin/hiring`: employer provisioning, procurement confirmation, interview scheduling/outcomes.

Document schemas, role/MFA/CSRF requirements, pagination, conflict/error states, and manual payment boundaries. A route-to-OpenAPI parity check would prevent this recurring as features are added.

### F4 — Medium: migration chain and Prisma schema have foreign-key drift

All 18 migrations apply successfully to an empty database, and `prisma validate` passes. Nevertheless, `prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code` returns **2**, identifying five foreign-key differences in `TrainerSkill`, `TrainingAssignment`, and `TrainingSession`.

`prisma/migrations/20261117140000_training_delivery/migration.sql` omits `ON UPDATE CASCADE`; the Prisma relations expect it. This is a reproducible difference on a freshly migrated database, separate from F1's pending local migrations. UUID updates are uncommon, so this does not show routine booking/training failure, but the schema and migration history should agree. Choose explicit referential actions and reconcile them through a forward migration or matching schema declarations, then require an empty drift check.

### F5 — Medium: passing default checks conceal validation gaps

- `.github/workflows/` is empty and `git ls-files .github` returns no workflow files. Existing documentation's CI claims do not match this checkout.
- `Frontend/package.json:12` runs applicant/admin/trainer tests only; public-page tests are separate, and the shared-layout test is omitted.
- Running `components/dashboard-layout/dashboard-layout.test.mjs` separately fails at line 22: it expects hash links such as `#/applicant-only`, while `components/sidebar/sidebar.tsx:12` now renders pathname links such as `/applicant-only`. This is a stale test assertion, not evidence that pathname navigation is broken.
- There are no dedicated employer-portal or admin-hiring frontend test files. `tests/integration/training.test.ts` exercises a useful training-to-hiring service journey, but it is one test; it does not establish complete HTTP/UI coverage for the new modules.
- Frontend TypeScript checking does not enable `checkJs`; substantial state/event logic remains JavaScript and is covered by syntax/tests rather than strict type checking.

Recommended next action: update the stale navigation assertion, aggregate every test suite, add targeted hiring/recovery tests, and restore a CI workflow that runs checks plus PostgreSQL integration/migration validation.

### F6 — Medium: failed mock interviews have no explicit retry path

`MockInterview.attemptId` is unique (`prisma/schema.prisma:1063`). `src/services/hiring.service.ts:308` rejects scheduling if any outcome exists, and outcome recording requires `outcome: null`. Synthetic reproduction of rescheduling a failed interview returns `409 INTERVIEW_NOT_READY`.

The existing workflow therefore treats failure as terminal for that assessment's mock interview. Decide the retry/remediation policy and, if retakes are intended, implement a history-preserving attempt model and scheduling controls. This is a product/workflow limitation, not a claimed authentication bypass.

### F7 — Medium: documentation and release configuration need consolidation

`docs/implementation-status.md:5` says employer portals/course delivery are outside the implementation and line 11 reports 98 operations. `docs/implementation-checklist.md` and the README also contain outdated frontend/delivery statements. Newer `docs/training-dashboard.md` describes the actual training/hiring flow. Historical audit reports should retain their original dates and findings, but current status pages should clearly supersede them.

`Frontend/lib/config.js:3` also hard-codes localhost API/workspace origins. Deployment needs environment-specific public configuration, consistent trusted origins and same-site HTTPS session hosting. No production-domain configuration, deployed image verification, backup restore, provider failover, or load benchmark was established in this audit.

## Validation results

| Check | Result |
| --- | --- |
| Backend `npm run check` | Passed: strict typecheck, lint, 107 non-integration tests, production compilation. The 127 integration tests skip without `TEST_DATABASE_URL`. |
| Full backend `npm test` with explicit isolated `TEST_DATABASE_URL` | **234 passed, 16 files, no skipped tests.** |
| Frontend `npm run check` | Passed: configured syntax checks, TypeScript checking and all four portal builds. |
| Frontend `npm test` | **209 passed:** applicant 136, admin 54, trainer 19. |
| Frontend `npm run test:public` | **2 passed.** |
| Separate shared-layout test | **1 failed:** stale hash-link assertion described in F5. |
| Fresh PostgreSQL migration deployment | All **18 migrations** applied successfully. |
| Prisma schema validation | Passed; schema has **66 models and 16 enums**. |
| Fresh-database schema drift | Failed: five foreign-key update-action differences, F4. |
| Configured local application database | Two pending migrations; missing training/hiring tables, F1. |
| Local API readiness | Returned `ready`; does not detect F1. |
| Training/hiring recovery probes | Confirmed F2 and F6 with synthetic records. |

Initial HTTP/redirect test attempts were restricted by sandbox socket permissions. Those tests were rerun with local socket access before recording final results. The separate shared-layout assertion still fails with those permissions and is an actual test issue.

The PostgreSQL suite uses real transactions/constraints. Google, SMTP, object storage, scanner verdicts and assessment/speech provider boundaries are fixtures/mocks in relevant tests. Passing tests do not prove delivery of real emails, live ClamAV signatures, provider assessment quality, browser microphone/camera operation, or deployed service capacity. Dependency advisory scans, production image builds and a complete four-role authenticated browser journey were not performed in this audit. Older reports' test counts/advisory results are historical evidence, not current validation results.

## Functionality not yet present as a complete product

- Automated academic authenticity/OCR/institution checks: contracts exist; the operational process is human review.
- A full LMS: no course-content authoring/delivery, lesson assets, graded course assessments or certificate issuance workflow was found. Sessions and trainer milestone sign-off are present.
- Automated payment processing: enrollment and candidate access use administrator-recorded external references, without payment-provider checkout/webhooks/refunds/reconciliation.
- Job adverts, applications, interview pipelines with employers, offers and employment tracking: the current employer scope is discovery and gated profile access.
- A standalone verifiable/exportable Skills Passport with certificate verification/sharing controls.
- Dedicated ASSESSOR/SUPER_ADMIN portals, or role-administration and access-revocation screens covering every role.
- Challenges, industry projects, and Futures/demand analytics modules from the broader original vision.
- An approved operational data-retention/deletion workflow: `scripts/retention-report.ts` is explicitly report-only.

These are scope boundaries, not a requirement to implement all of them before an onboarding/assessment pilot.

## Suggested execution order

1. Align the local/runtime database and reconcile fresh-schema drift; add a deployment migration gate.
2. Implement enrollment transfer/suspension recovery and agree on failed-interview remediation, with focused regression tests.
3. Complete Swagger for the 24 training/hiring operations; update the current capability/status documents.
4. Repair and aggregate test coverage, restore CI, and add employer/admin-hiring workflow checks.
5. Validate one synthetic journey through all four portals with actual configured workers/providers, then verify HTTPS deployment, backup restoration, monitoring and realistic concurrency before a pilot.
6. Choose the next product milestone deliberately: a limited training pilot, then richer training/payment/Skills Passport capabilities as needed.
