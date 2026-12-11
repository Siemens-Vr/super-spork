# Trainer and hiring workflows

Apply the Prisma migrations from Backend with `npm run db:migrate` and generate the client with `npm run db:generate`. The 20261117140000 migration creates the core training models. The 20261118100000 migration adds working hours, milestone progress, verified enrollment, attendance, mock interviews, candidate access requests, and the employer role. `20261124120000_mock_interview_retries` preserves existing interviews as round one and adds numbered retakes without changing employer access references.

For local development, include ports 3000–3003 in the backend CORS allowlist. From Frontend, start the applicant, employer, admin, and trainer portals using the corresponding `dev:applicant`, `dev:employer`, `dev:admin`, and `dev:trainer` npm scripts. Keep the existing backend notification worker running to send training and interview emails.

## Training

1. In **Admin → Training assignments**, certify catalogue teaching skills for approved trainers. Assign published applicant skill gaps to trainers enabled for the corresponding skill.
2. In the **Trainer dashboard**, trainers can pause or enable their certified skills, set weekly working hours, and schedule sessions. Times use East Africa Time. Each enabled skill shows up to 25 unassigned applicants with published gaps, identified by initials and assessed role. Pausing a skill stops new sessions and assignments for that skill. Trainers can still manage existing sessions and assignments.
3. In **Training assignments**, choose a session for an assigned applicant and enter the reference from the verified external payment. An enrollment takes one place in that session. Existing skill assignments require payment verification and enrollment before they appear on a session roster.
4. Trainers can record attendance in the session roster after the session begins and record progress and feedback on the trainee’s milestone. After an enrolled session ends, a trainer can sign off on the milestone. When all assessed gaps have trainer sign-off, the applicant enters the mock interview scheduling queue.

## Direct paid learning

Apply `20261124140000_direct_paid_learning` and regenerate Prisma. Applicant profiles now have optional **Currently studying** (yes/no/not specified). It provides background information and does not gate training.

All verified applicants can open **Learning & training → Browse training**, search every upcoming published trainer session and submit an external payment reference without an assessment, career target, uploaded qualification or graduation. Fees/payment instructions are confirmed with the training team; this change does not introduce a payment gateway. The catalogue shows enabled skills of approved active trainers, 24 sessions per page, with availability. Meeting locations remain private until payment is verified.

Administrators use **Training assignments → Direct training · payment verification** to check payment records and confirm enrolment. Requests do not reserve seats. Verification atomically checks capacity and trainer/session/applicant availability, creates the direct assignment and confirmed enrolment, records the audit and queues a confirmation email. Duplicate verification is safe. Trainers then use the existing roster, attendance and progress tools; rescheduling and cancellation notifications include direct learners.

Applicants see pending requests, confirmed session locations, trainer feedback, attendance and completion under **My training**. Direct sign-off does not create an assessment, clear an assessed gap, schedule a mock interview or qualify an applicant for the employer shortlist. Their later assessment/recruitment path remains independent. Existing assessment recommendations remain available under **Assessment learning plan**.

API: `GET /training?search=&page=1`, `GET /training/mine`, `POST /training/sessions/{id}/request` with `{ "reference": "external-payment-reference" }`; admin `GET /admin/training/requests?page=1` and `POST /admin/training/requests/{id}/approve` with the independently verified reference. All paths use `/api/v1`; writes require CSRF, admin verification requires `trainers.manage` and current MFA. Only the signed-in applicant’s own training is returned.

## Hiring

1. In **Admin → Hiring operations → Mock interviews**, schedule applicants who passed the initial assessment or received trainer sign-off for all assessed gaps. After the scheduled time, record the interview outcome. Applicants can see their interview status and joining instructions on their learning plan. A passing outcome qualifies the candidate for the employer shortlist for that assessed role.
2. In **Hiring operations → Employer requests**, grant employer access to an active, verified account by email. The employer signs in with that account at port 3001 and searches the active technical role catalogue.
3. Before approval, employers see candidate initials, verified skill names, and the qualifying assessment status. An employer requests the full profile for a specific shortlist entry. An administrator confirms the external payment or procurement reference in **Hiring operations → Employer requests**.
4. The requesting employer can then view the full candidate profile and contact details in **Profile requests**. The API checks ownership and approval when serving the profile. Each confirmation is tied to the specific employer request.

## Mock interview retries

After recording **Failed**, open **Hiring operations → Mock interviews → Ready for retry** (or **Outcomes recorded**). Choose **Schedule retry**, enter a future time in EAT and joining instructions. This creates the next numbered round for the same assessment; previous results remain visible in interview history. Applicants see the latest schedule and their earlier outcomes on their learning plan, and receive a queued scheduling email.

Only an administrator with `assessments.review`, verified email, recent MFA and CSRF may schedule a retry. Readiness is checked again. A pending round must be completed before another retry, and a passed interview cannot be retried. Failed rounds can be retried again without an arbitrary attempt cap; each requires an explicit administrator action. Passing a later round qualifies that round's candidate reference for employer discovery; failed and pending rounds do not qualify.

API contracts (also available in Swagger):

- `GET /api/v1/admin/hiring/interviews?stage=RETRY&page=1`: returns up to 25 assessments, their latest `mockInterview`, all rounds in `mockInterviewHistory` newest first, and `hasMore`.
- `PUT /api/v1/admin/hiring/interviews/{attemptId}`: `{ "interviewId": null, "scheduledAt": "2031-01-01T09:00:00+03:00", "instructions": "Join Lab A" }` for the first interview. Rescheduling requires the current pending interview UUID instead of null.
- `POST /api/v1/admin/hiring/interviews/{attemptId}/retry`: `{ "previousInterviewId": "<latest failed interview UUID>", "scheduledAt": "2031-01-01T09:00:00+03:00", "instructions": "Join Lab B" }`.
- `POST /api/v1/admin/hiring/interviews/{attemptId}/outcome`: `{ "interviewId": "<pending interview UUID>", "outcome": "PASSED" }` (or `FAILED`) after its scheduled time.

The IDs are required to prevent stale forms from modifying a later round. Conflicts return 409; refresh the queue before acting again. The server serializes changes per assessment, prevents duplicate pending rounds and records each retry/outcome in the audit log. Recorded rounds cannot be edited or deleted. Legacy outcomes retain a null `recordedAt` rather than inventing a historical timestamp. Apply the migration and restart the API and worker with the rebuilt code; refresh open admin pages to use the updated request contracts.

## Verification

Run the backend unit suite with `npm run test:unit`. To run the training and hiring integration tests, apply migrations to an isolated PostgreSQL database named `nexus_test` and point `TEST_DATABASE_URL` at it before running `npx vitest run tests/integration/training.test.ts tests/integration/hiring-retries.test.ts`.


## Seeded pilot courses

`20261125100000_seedable_course_catalogue` adds reusable `TrainingCourse` records, separate from session dates and enrolments. From **Backend**:

```sh
npm run db:generate
npm run db:migrate
npm run db:seed:courses
```

The standalone course seed needs the existing base career and competency catalogue; on a new database run `npm run db:seed` instead, which now also seeds courses. Missing dependencies produce a clear error and roll back the entire course seed. Stable slugs prevent duplicates. Rerunning inserts missing entries and preserves existing prices, outlines and publication status.

The five beginner, trainer-led pilots are Engineering Fundamentals for Mechatronics (6 hours), PLC Programming Fundamentals (8 hours), Python for Industrial Applications (8 hours), Sensors and Actuators in Mechatronics (6 hours), and Engineering Safety and Professional Practice (4 hours). Each has four module outlines, outcomes, equipment, a practical project and completion criteria. Source: `prisma/data/training-courses.ts`; seeder: `prisma/seed-courses.ts`.

The seed publishes course outlines but does not create trainers, schedules, prices, payment records or learner progress. Fees start as `null` (confirm before enrolment), currency `KES`. Store approved prices in `feeAmountMinor` (e.g. 750000 means KES 7,500.00). Seed content is an introductory curriculum outline, not uploaded lesson videos, an accredited qualification or recruitment evidence.

Applicants see courses in **Learning & training → Browse training** even without dates. Trainers with the matching approved teaching skill can choose a course when scheduling a real session. Existing standalone sessions remain supported. A session’s course stays fixed on rescheduling; the database enforces matching course and teaching competency. Unpublished courses cannot receive new sessions or direct enrolments; existing verified enrolments retain their history. `GET /api/v1/training/courses?search=&page=1&pageSize=4` (page size 1–24, default 24) searches course title, summary, skill and career. Public outlines do not expose meeting links.

The applicant Learning & training page has separate Courses and Assessment learning path sections. Courses show four per page. Links containing an assessment booking open the assessment path by default; changing sections preserves the booking.
