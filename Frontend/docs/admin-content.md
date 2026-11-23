# Career and assessment content

Open **Career content** in the administrator sidebar (`/content`). The screen uses the existing admin layout, cards, forms and responsive navigation.

## Guided career setup

**Create career** opens a six-step popup using the current theme and 12px text:

1. **Career:** enter a title, description and 1–10 active industries.
2. **Skills & scoring:** name the core framework. Use **Select existing competencies** to search and select multiple definitions, or **Create competency** to open a focused editor. Added competencies appear in a compact table with weights and required scores editable in place. **Edit** opens the definition and optional learning guidance; reused definitions stay read-only. Weights must total 100%, with a live remaining/over indicator. **Remove** only removes the row from this career setup. Cancel discards editor changes; Save draft & close also retains unfinished editor work. Existing saved drafts appear in the same table.
3. **Assessment:** set the blueprint title, 10–240 minute duration, instructions, language, answer options and verification requirements. Camera and microphone checks remain required.
4. **Scenarios:** write new questions and private evaluation criteria or reuse approved scenarios. Select the assessed competencies and order the scenarios. Every core competency needs scenario coverage.
5. **Availability:** choose on-demand delivery with concurrent capacity and no supervision/equipment requirements, or a future scheduled window with capacity, timezone and booking/change policies.
6. **Review & publish:** inspect all content, resolve the linked validation issues, explicitly approve it and publish.

Continue, Back, the progress buttons, Save draft & close, and the popup close control save the current editable step. Incomplete drafts are allowed. Unsaved edits trigger the browser's normal leave-page warning. Saved drafts appear under **Career setup drafts** and can be resumed after refresh or by another authorized administrator. No draft content is stored in browser storage. Closing a new unchanged popup does not create an empty draft.

Nothing is added to the applicant catalogue during setup. The backend revalidates current references, competency weights, scenario coverage and delivery policies, then commits the career, approved core framework, active blueprint, approved new scenarios, ordered assignments and delivery capacity in one database transaction. Failure leaves the draft available and creates no partial career. Repeated publication returns its original outcome without duplicating content. New content starts at version 1; existing approved scenarios and competency definitions are reused without modification.

The existing tabs remain available for maintaining published content and creating later versions. Optional industry, company and course frameworks are managed there; scenario coverage for their additional competencies is checked when an applicant starts an assessment. A configured AI interviewer and working storage/scanning services are operational prerequisites for applicants to start.

## Permissions and versioning

`careers.manage` controls careers, competencies and frameworks. `assessments.manage` controls blueprints, scenarios and assignments. Assessment managers without career management access choose an active career and use its approved framework references. Draft career and skills steps require `careers.manage`; assessment, scenarios and availability require `assessments.manage`. Draft metadata and shared setup information are available to either group, but private scenario content requires assessment management access. Final publication requires both permissions and an explicit review acknowledgement. All writes retain backend role, permission, recent MFA and CSRF checks.

Career descriptions and unused competency definitions can be edited. A competency used in an approved framework needs a new definition/code. Frameworks, blueprints and scenarios use new versions for content changes. Draft frameworks and scenarios require explicit review before approval. Existing interview snapshots retain their saved content and scoring criteria.

Lists load every page and provide search, Filter by career and display pagination. Tables show Content, Status and Actions; industries, career associations and other details are available in View content. **View content** in each row's Actions column opens a read-only popup; Close or Escape returns focus to the row's button. Career content uses 12px body text in the lists, forms and popups. Validation errors preserve entered values. Unconfirmed writes require a refresh before another mutation; actions are not replayed after MFA or session expiry.

## Backend additions and validation

Admin blueprint lists now include scenario assignment IDs in presentation order. `PATCH /api/v1/admin/scenarios/:id/approve` approves a draft without changing its content, audits the change, and safely accepts repeated approval. Applicant blueprint responses continue to omit scenario assignments and private evaluation criteria. The guided wizard adds `/api/v1/admin/career-setups` list/read/save/review/publish endpoints and a `CareerSetupDraft` table. Saves use optimistic versions and publication uses a transaction lock. Conflicting or unconfirmed writes require an explicit reload rather than automatic replay.

Deployment: apply `20261119000000_career_setup_drafts` with `npm run db:migrate` from Backend, run `npm run db:generate`, rebuild/restart the backend, and rebuild the frontend. The migration adds the private draft table and preserves existing career and assessment records.

Frontend tests cover API payloads, pagination, separate permission sets, validation, versions, approval, coverage, ordering, stale sessions and uncertain writes. Backend integration tests cover scenario approval permissions/MFA, auditing, assignment order and applicant response privacy. Browser QA exercises saving, reloading and resuming a draft, weight/coverage validation, all six steps, explicit approval and atomic publication against a real isolated PostgreSQL-backed API using synthetic data. Desktop and mobile layouts are checked.
