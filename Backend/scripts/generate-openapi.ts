import * as setup from '../src/validators/career-setup.schema.js';
import { writeFileSync } from 'node:fs';
import YAML from 'yaml';
import { format } from 'prettier';
import { z } from 'zod';
import * as trainer from '../src/validators/trainer.schema.js';
import * as hiring from '../src/validators/hiring.schema.js';
import * as auth from '../src/validators/auth.schema.js';
import * as career from '../src/validators/career.schema.js';
import * as document from '../src/validators/document.schema.js';
import * as assessment from '../src/validators/assessment.schema.js';
import * as target from '../src/validators/assessment-target.schema.js';
import * as interaction from '../src/validators/assessment-interaction.schema.js';
import * as admin from '../src/validators/admin.schema.js';
import { profileSchema } from '../src/validators/applicant.schema.js';
import { institutionTypes } from '../src/validators/institution.schema.js';
type Schema = Record<string, unknown>;
const str = { type: 'string' },
  id = { type: 'string', format: 'uuid' },
  date = { type: 'string', format: 'date-time' };
const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });
const array = (items: Schema) => ({ type: 'array', items });
const object = (properties: Record<string, unknown>, required: string[] = []) => ({
  type: 'object',
  properties,
  ...(required.length ? { required } : {}),
});
const json = (schema: z.ZodType) => {
  const { $schema: _schema, ...result } = z.toJSONSchema(schema, {
    io: 'input',
    unrepresentable: 'any',
  });
  return result;
};
const schemas: Record<string, Schema> = {
  Error: object(
    {
      error: object(
        {
          code: str,
          message: str,
          requestId: str,
          details: array(object({ path: str, message: str })),
        },
        ['code', 'message', 'requestId'],
      ),
    },
    ['error'],
  ),
  Message: object({ message: str }),
  Csrf: object({ csrfToken: str }, ['csrfToken']),
  Login: object({ csrfToken: str, mfaRequired: { type: 'boolean' } }),
  Principal: object({
    id,
    email: { type: 'string', format: 'email' },
    legalName: str,
    phone: { type: ['string', 'null'] },
    emailVerifiedAt: { type: ['string', 'null'], format: 'date-time' },
    roles: array(str),
    permissions: array(str),
  }),
  Profile: object({
    id,
    legalName: str,
    email: str,
    phone: str,
    emailVerifiedAt: date,
    profile: object({
      id,
      userId: id,
      country: str,
      discipline: str,
      currentlyStudying: { type: ['boolean', 'null'] },
      consentVersion: str,
      consentAt: date,
      createdAt: date,
      updatedAt: date,
    }),
  }),
  Onboarding: object({
    emailVerified: { type: 'boolean' },
    profileComplete: { type: 'boolean' },
    identitySubmitted: { type: 'boolean' },
    documents: array(ref('Document')),
    careerSelected: { type: 'boolean' },
    assessmentScheduled: { type: 'boolean' },
    verificationBlocksOnboarding: { const: false },
  }),
  Document: object({
    id,
    applicantId: id,
    category: {
      type: 'string',
      enum: [...document.identityCategories, ...document.academicCategories],
    },
    title: str,
    courseName: { type: ['string', 'null'] },
    certificationName: { type: ['string', 'null'] },
    issuer: { type: ['string', 'null'] },
    institutionId: { type: ['string', 'null'], format: 'uuid' },
    institutionName: { type: ['string', 'null'] },
    qualificationId: { type: ['string', 'null'], format: 'uuid' },
    transcripts: array(ref('Document')),
    isCurrent: {
      type: 'boolean',
      description: 'False when this file or its parent qualification has a replacement.',
    },
    issuedAt: { type: ['string', 'null'], format: 'date-time' },
    expiresAt: { type: ['string', 'null'], format: 'date-time' },
    verificationUrl: { type: ['string', 'null'] },
    mimeType: str,
    size: { type: 'integer' },
    scanStatus: { type: 'string', enum: ['QUARANTINED', 'CLEAN', 'INFECTED', 'FAILED'] },
    status: {
      type: 'string',
      enum: [
        'UPLOADED',
        'UNDER_REVIEW',
        'ADDITIONAL_EVIDENCE_REQUIRED',
        'AUTHENTICATED',
        'REJECTED',
        'DISPUTED',
      ],
    },
    replacesId: { type: ['string', 'null'], format: 'uuid' },
    createdAt: date,
    updatedAt: date,
  }),
  Review: object({
    id,
    documentId: id,
    reviewerId: id,
    method: str,
    outcome: str,
    reason: str,
    internalNotes: { type: ['string', 'null'] },
    evidenceReference: { type: ['string', 'null'] },
    createdAt: date,
  }),
  Evidence: object({
    id,
    documentId: id,
    authorId: id,
    note: str,
    reference: { type: ['string', 'null'] },
    createdAt: date,
  }),
  StatusHistory: object({
    id,
    documentId: id,
    fromStatus: { type: ['string', 'null'] },
    toStatus: str,
    actorId: id,
    reason: str,
    createdAt: date,
  }),
  VerificationHistory: object({
    reviews: array(object({ id, method: str, outcome: str, reason: str, createdAt: date })),
    history: array(
      object({
        fromStatus: { type: ['string', 'null'] },
        toStatus: str,
        reason: str,
        createdAt: date,
      }),
    ),
    evidence: array(ref('Evidence')),
  }),
  Industry: object({
    id,
    name: str,
    description: str,
    active: { type: 'boolean' },
    createdAt: date,
    updatedAt: date,
  }),
  Company: object({
    id,
    name: str,
    description: str,
    website: { type: ['string', 'null'] },
    country: str,
    active: { type: 'boolean' },
    industries: array(object({ industryId: id, industry: ref('Industry') })),
    createdAt: date,
    updatedAt: date,
  }),
  Career: object({
    id,
    title: str,
    description: str,
    active: { type: 'boolean' },
    industries: array(object({ industryId: id, industry: ref('Industry') })),
    blueprints: array(ref('Blueprint')),
    createdAt: date,
    updatedAt: date,
  }),
  Competency: object({ id, code: str, name: str, description: str }),
  Framework: object({
    id,
    jobRoleId: id,
    version: { type: 'integer' },
    title: str,
    approved: { type: 'boolean' },
    scope: { type: 'string', enum: ['CORE', 'INDUSTRY', 'COMPANY', 'COURSE'] },
    industryId: { type: ['string', 'null'], format: 'uuid' },
    companyId: { type: ['string', 'null'], format: 'uuid' },
    courseName: { type: ['string', 'null'] },
    competencies: array(
      object({
        competencyId: id,
        weight: { type: 'integer' },
        requiredScore: { type: 'integer', minimum: 1, maximum: 100 },
        learningObjective: { type: ['string', 'null'] },
        learningResources: array({ type: 'string', format: 'uri' }),
        competency: ref('Competency'),
      }),
    ),
    createdAt: date,
  }),
  CareerSetupData: json(setup.setupDataSchema),
  Blueprint: object({
    id,
    jobRoleId: id,
    frameworkId: id,
    version: { type: 'integer' },
    title: str,
    durationMinutes: { type: 'integer' },
    interactionPolicy: json(interaction.interactionPolicySchema),
    instructions: str,
    active: { type: 'boolean' },
    requiresAuthenticatedIdentity: { type: 'boolean' },
    requiresAuthenticatedAcademic: { type: 'boolean' },
    onDemandEnabled: { type: 'boolean' },
    onDemandCapacity: { type: 'integer', minimum: 1, maximum: 100 },
    requiresSupervision: { type: 'boolean' },
    requiresEquipment: { type: 'boolean' },
    jobRole: ref('Career'),
    framework: ref('Framework'),
    scenarios: array(object({ blueprintId: id, scenarioId: id, position: { type: 'integer' } })),
    createdAt: date,
  }),
  Eligibility: object({
    targetId: { type: ['string', 'null'], format: 'uuid' },
    attemptId: { type: ['string', 'null'], format: 'uuid' },
    eligible: { type: 'boolean' },
    reasons: array(str),
    identityRecovery: {
      anyOf: [object({ documentId: id }), { type: 'null' }],
      description:
        'Owned current rejected identity to review or replace when no non-rejected current identity is available.',
    },
    blueprints: array(
      object({
        blueprintId: id,
        reasons: array(str),
        onDemand: object({
          enabled: { type: 'boolean' },
          available: { type: 'boolean' },
          remainingCapacity: { type: 'integer' },
          durationMinutes: { type: 'integer' },
          setupMinutes: { type: 'integer' },
          reasons: array(str),
        }),
      }),
    ),
    timezone: str,
  }),
  Slot: object({
    id,
    startsAt: date,
    endsAt: date,
    timezone: str,
    remainingCapacity: { type: 'integer' },
  }),
  BookingEvent: object({
    id,
    bookingId: id,
    actorId: id,
    action: str,
    reason: { type: ['string', 'null'] },
    createdAt: date,
  }),
  Booking: object(
    {
      bookingId: id,
      onDemand: { type: 'boolean' },
      setupExpiresAt: { type: ['string', 'null'], format: 'date-time' },
      slotId: id,
      changePolicy: object({
        deadline: date,
        reschedulesRemaining: { type: 'integer', minimum: 0 },
      }),
      targetId: { type: ['string', 'null'], format: 'uuid' },
      attemptId: { type: ['string', 'null'], format: 'uuid' },
      applicantId: id,
      jobRole: ref('Career'),
      blueprint: object({ id, title: str, version: { type: 'integer' } }),
      startsAt: date,
      endsAt: date,
      timezone: str,
      status: {
        type: 'string',
        enum: ['SCHEDULED', 'CANCELLED', 'RESCHEDULED', 'COMPLETED', 'EXPIRED', 'MISSED'],
      },
      durationMinutes: { type: 'integer' },
      instructions: str,
      rescheduledFromId: { type: ['string', 'null'], format: 'uuid' },
      rescheduleCount: { type: 'integer' },
      events: array(ref('BookingEvent')),
    },
    ['bookingId', 'applicantId', 'startsAt', 'endsAt', 'status'],
  ),
  Availability: object({
    id,
    blueprintId: id,
    startsAt: date,
    endsAt: date,
    capacity: { type: 'integer' },
    minNoticeMinutes: { type: 'integer' },
    maxHorizonDays: { type: 'integer' },
    cancellationNoticeMinutes: { type: 'integer' },
    rescheduleLimit: { type: 'integer' },
    timezone: str,
    active: { type: 'boolean' },
    slots: array(ref('Slot')),
  }),
  Session: object({ id: str, createdAt: date, expiresAt: date, current: { type: 'boolean' } }),
  MfaSetup: object({ provisioningUri: str, recoveryCodes: array(str) }),
  Institution: object({
    id,
    name: str,
    country: str,
    type: { type: 'string', enum: [...institutionTypes] },
    offersTvet: { type: 'boolean' },
    website: { type: ['string', 'null'] },
    active: { type: 'boolean' },
    createdAt: date,
    updatedAt: date,
  }),
  Suggestion: object({
    id,
    applicantId: id,
    name: str,
    website: { type: ['string', 'null'] },
    status: str,
    decisionReason: { type: ['string', 'null'] },
    createdAt: date,
  }),
  Applicant: object({
    id,
    legalName: str,
    email: str,
    phone: { type: ['string', 'null'] },
    status: str,
    createdAt: date,
    profile: ref('Profile'),
    documents: array(ref('Document')),
    assessmentTargets: array(object({ id, jobRoleId: id, status: str, createdAt: date })),
  }),
  AuditLog: object({
    id,
    actorId: { type: ['string', 'null'], format: 'uuid' },
    action: str,
    resourceId: { type: ['string', 'null'] },
    details: { type: ['object', 'null'], additionalProperties: true },
    createdAt: date,
  }),
};
const inputs = {
  CareerSetupSave: setup.setupSaveSchema,
  CareerSetupPublish: setup.setupPublishSchema,
  Register: auth.registerSchema,
  LoginInput: auth.loginSchema,
  VerifyCode: auth.codeSchema,
  EmailInput: auth.emailSchema,
  ResetPassword: auth.resetSchema,
  Reauthenticate: auth.reauthSchema,
  MfaCode: auth.mfaSchema,
  EmailMfaCode: auth.mfaEmailSchema,
  GoogleComplete: auth.googleCompleteSchema,
  ProfileUpdate: profileSchema,
  SuggestionInput: career.suggestionSchema,
  DocumentMetadata: document.documentSchema,
  DocumentUpdate: document.metadataSchema,
  ReviewInput: document.reviewSchema,
  EvidenceInput: document.evidenceSchema,
  BookingInput: assessment.bookingSchema,
  ScenarioApprovalInput: z.object({ approved: z.literal(true) }).strict(),
  OnDemandInput: assessment.onDemandSchema,
  DeliveryInput: assessment.deliverySchema,
  AssessmentTargetInput: target.targetSchema,
  PrepareTargetInput: target.prepareTargetSchema,
  CompleteAttemptInput: target.completeAttemptSchema,
  ApproveAssessmentInput: z
    .object({ results: target.completeAttemptSchema.shape.results.optional() })
    .strict(),
  LearningProgressInput: target.learningProgressSchema,
  CancelInput: assessment.reasonSchema,
  RescheduleInput: assessment.rescheduleSchema,
  AvailabilityInput: assessment.availabilitySchema,
  AvailabilityUpdate: admin.availabilityPatchSchema,
  AccountStatus: admin.accountStatusSchema,
  SuggestionReview: admin.suggestionReviewSchema,
};
for (const [name, schema] of Object.entries(inputs)) schemas[name] = json(schema);
schemas.AssessmentRequirement = object({
  id,
  attemptId: id,
  competencyId: id,
  code: str,
  name: str,
  description: str,
  requiredScore: { type: 'integer' },
  weight: { type: 'integer' },
  sources: array(object({ frameworkId: id, version: { type: 'integer' }, scope: str })),
  learningObjective: str,
  learningResources: array({ type: 'string', format: 'uri' }),
});
schemas.AssessmentResult = object({
  id,
  attemptId: id,
  requirementId: id,
  score: { type: 'integer' },
  gap: { type: 'integer' },
  evidence: str,
  requirement: ref('AssessmentRequirement'),
});
schemas.LearningPlanItem = object({
  id,
  planId: id,
  resultId: id,
  priority: { type: 'integer' },
  objective: str,
  resources: array({ type: 'string', format: 'uri' }),
  status: { type: 'string', enum: ['PENDING', 'IN_PROGRESS', 'COMPLETED'] },
  completedAt: { type: ['string', 'null'], format: 'date-time' },
  result: ref('AssessmentResult'),
});
schemas.LearningPlan = object({
  id,
  attemptId: id,
  status: { type: 'string', enum: ['PENDING', 'IN_PROGRESS', 'COMPLETED'] },
  items: array(ref('LearningPlanItem')),
  createdAt: date,
  completedAt: { type: ['string', 'null'], format: 'date-time' },
});
schemas.AssessmentContext = object({
  schemaVersion: { const: 1 },
  career: ref('Career'),
  industries: array(object({ id, name: str, rank: { type: 'integer' } })),
  companies: array(object({ id, name: str, rank: { type: 'integer' } })),
  education: object({
    discipline: str,
  }),
  qualifications: array(ref('Document')),
  blueprint: ref('Blueprint'),
  frameworks: array(object({ id, version: { type: 'integer' }, scope: str, title: str })),
  scoring: object({
    scale: str,
    thresholdRule: str,
    weightRule: str,
    gapRule: str,
    overallRule: str,
  }),
});
schemas.MockInterview = object(
  {
    id,
    round: { type: 'integer', minimum: 1 },
    scheduledAt: date,
    instructions: str,
    outcome: { type: ['string', 'null'], enum: ['PASSED', 'FAILED', null] },
    recordedAt: {
      type: ['string', 'null'],
      format: 'date-time',
      description: 'Legacy recorded interviews may have no recorded timestamp.',
    },
  },
  ['id', 'round', 'scheduledAt', 'instructions', 'outcome'],
);
schemas.AssessmentAttempt = object({
  id,
  targetId: id,
  blueprintId: id,
  contextSnapshot: ref('AssessmentContext'),
  requirements: array(ref('AssessmentRequirement')),
  results: array(ref('AssessmentResult')),
  learningPlan: { anyOf: [ref('LearningPlan'), { type: 'null' }] },
  mockInterview: {
    anyOf: [ref('MockInterview'), { type: 'null' }],
    description: 'Latest mock interview round.',
  },
  mockInterviewHistory: {
    ...array(ref('MockInterview')),
    description:
      'All rounds for this assessment, newest round first. Recorded outcomes are immutable.',
  },
  startedAt: { type: ['string', 'null'], format: 'date-time' },
  completedAt: { type: ['string', 'null'], format: 'date-time' },
  assessorId: { type: ['string', 'null'], format: 'uuid' },
  overallScore: { type: ['number', 'null'] },
  createdAt: date,
});
schemas.AssessmentTarget = object({
  id,
  applicantId: id,
  jobRoleId: id,
  jobRole: ref('Career'),
  status: { type: 'string', enum: ['DRAFT', 'PREPARED', 'IN_PROGRESS', 'COMPLETED', 'ABANDONED'] },
  industries: array(
    object({ targetId: id, industryId: id, rank: { type: 'integer' }, industry: ref('Industry') }),
  ),
  companies: array(
    object({ targetId: id, companyId: id, rank: { type: 'integer' }, company: ref('Company') }),
  ),
  qualifications: array(object({ targetId: id, documentId: id, document: ref('Document') })),
  attempt: {
    anyOf: [object({ id, blueprintId: id, startedAt: date, completedAt: date }), { type: 'null' }],
  },
  lockedAt: { type: ['string', 'null'], format: 'date-time' },
  completedAt: { type: ['string', 'null'], format: 'date-time' },
  createdAt: date,
  updatedAt: date,
});
schemas.InteractionPolicy = json(interaction.interactionPolicySchema);
schemas.SessionStartInput = json(interaction.sessionStartSchema);
schemas.SessionResumeInput = json(interaction.sessionResumeSchema);
schemas.ConfirmedResponseInput = json(interaction.confirmedResponseSchema);
schemas.BrowserTranscriptionInput = json(interaction.browserTranscriptSchema);
schemas.SpeechInput = json(interaction.speechRequestSchema);
schemas.SpeakerTestInput = json(z.object({ bookingId: z.uuid() }).strict());
schemas.SessionEventInput = json(interaction.sessionEventSchema);
schemas.ScenarioInput = json(interaction.scenarioSchema);
schemas.ScenarioAssignmentInput = json(interaction.scenarioAssignmentSchema);
schemas.AccommodationInput = json(interaction.accommodationSchema);
schemas.Scenario = {
  ...json(interaction.scenarioSchema),
  properties: { ...(json(interaction.scenarioSchema).properties as object), id, createdAt: date },
};
schemas.Transcription = object({
  id,
  sessionId: id,
  status: { enum: ['PENDING', 'COMPLETED', 'FAILED'] },
  provider: str,
  model: { type: ['string', 'null'] },
  language: str,
  originalText: { type: ['string', 'null'] },
  durationMs: { type: ['integer', 'null'] },
  byteLength: { type: ['integer', 'null'] },
  createdAt: date,
});
schemas.AudioUpload = object(
  {
    audio: {
      type: 'string',
      format: 'binary',
      description:
        '16-bit PCM WAV, mono/stereo, 8–48 kHz. Maximum 8 MB and 180 seconds by default. Audio is processed transiently, never persisted.',
    },
  },
  ['audio'],
);
schemas.ConversationMessage = object({
  id,
  sessionId: id,
  sequence: { type: 'integer' },
  role: { enum: ['AI', 'APPLICANT'] },
  text: str,
  scenarioIndex: { type: 'integer' },
  createdAt: date,
});
schemas.SessionProgress = object({
  totalScenarios: { type: 'integer' },
  completedScenarios: { type: 'integer' },
  currentScenario: { type: ['integer', 'null'] },
});
schemas.SpeechConfiguration = object({
  stt: str,
  tts: str,
  language: str,
  maxAudioBytes: { type: 'integer' },
  maxAudioSeconds: { type: 'integer' },
  formats: array(str),
  rawAudioRetained: { const: false },
  videoTransmitted: { const: false },
});
schemas.AssessmentSession = object({
  id,
  bookingId: id,
  attemptId: id,
  status: {
    enum: ['ACTIVE', 'INTERRUPTED', 'AWAITING_REVIEW', 'COMPLETED', 'EXPIRED', 'ABANDONED'],
  },
  mode: { enum: ['TEXT', 'VOICE'] },
  language: str,
  policy: ref('InteractionPolicy'),
  preflight: { type: 'object' },
  messages: array(ref('ConversationMessage')),
  progress: ref('SessionProgress'),
  currentPromptId: { type: ['string', 'null'], format: 'uuid' },
  hasPendingResponse: { type: 'boolean' },
  endsAt: date,
  speech: ref('SpeechConfiguration'),
});
schemas.AssessmentPreflight = object({
  onDemand: { type: 'boolean' },
  setupExpiresAt: { type: ['string', 'null'], format: 'date-time' },
  bookingId: id,
  attemptId: id,
  session: { anyOf: [object({ id, status: str }), { type: 'null' }] },
  startsAt: date,
  endsAt: date,
  timezone: str,
  canStart: { type: 'boolean' },
  blockingReasons: array(str),
  identityRecovery: { anyOf: [object({ documentId: id }), { type: 'null' }] },
  policy: ref('InteractionPolicy'),
  aiReady: { type: 'boolean' },
  speech: ref('SpeechConfiguration'),
  browserReadinessIsSelfReported: { const: true },
  privacy: { type: 'object', additionalProperties: { type: 'string' } },
});
schemas.InteractionResults = {
  oneOf: [
    object({
      provisional: { const: true },
      reviewRequired: { const: true },
      competencies: array(
        object({
          requirementId: id,
          name: str,
          score: { type: 'integer' },
          gap: { type: 'integer' },
          evidence: str,
          requiredScore: { type: 'integer' },
          weight: { type: 'integer' },
        }),
      ),
      message: str,
    }),
    object({
      provisional: { const: false },
      reviewRequired: { const: false },
      attempt: ref('AssessmentAttempt'),
    }),
  ],
};

const uploadProperties = schemas.DocumentMetadata!.properties as Record<string, unknown>;
schemas.Upload = {
  ...schemas.DocumentMetadata,
  properties: {
    ...uploadProperties,
    file: {
      type: 'string',
      format: 'binary',
      description:
        'Required certificate/document file (one PDF, JPEG or PNG, at most 10 MB by default). For OTHER, supply a descriptive title; otherwise its filename becomes the title.',
    },
    transcripts: {
      type: 'array',
      items: { type: 'string', format: 'binary' },
      minItems: 1,
      maxItems: 5,
      description:
        'Required for BACHELOR, MASTER, PHD and DIPLOMA. Repeat this multipart field for each transcript.',
    },
  },
  required: [...(schemas.DocumentMetadata!.required as string[]), 'file'],
  allOf: Object.entries(document.academicDocumentRules).map(([category, rules]) => ({
    if: { properties: { category: { const: category } }, required: ['category'] },
    then: {
      required: [...rules.requiredFields, ...(rules.transcriptsRequired ? ['transcripts'] : [])],
      ...(rules.institutionRequired
        ? {
            oneOf: [
              {
                required: ['institutionId'],
                properties: {
                  institutionId: { type: 'string', format: 'uuid' },
                  institutionName: { const: '' },
                },
              },
              {
                required: ['institutionName'],
                properties: {
                  institutionName: { type: 'string', minLength: 2 },
                  institutionId: { const: '' },
                },
              },
            ],
          }
        : {}),
    },
  })),
};
schemas.IdentityUpload = object(
  {
    category: { type: 'string', enum: [...document.identityCategories] },
    file: { type: 'string', format: 'binary' },
  },
  ['category', 'file'],
);
schemas.Upload.description =
  'Choose category in Try it out. Required fields depend on category; the server enforces these rules.\n\n' +
  '| Category | Required metadata | Transcripts |\n| --- | --- | --- |\n' +
  Object.entries(document.academicDocumentRules)
    .map(
      ([category, rules]) =>
        `| ${category} (${rules.label}) | ${[...rules.requiredFields, ...(rules.institutionRequired ? ['institutionId OR institutionName'] : [])].join(', ')} | ${rules.transcriptsRequired ? '1–5 required' : 'Not accepted as attachments'} |`,
    )
    .join('\n') +
  '\n\nSearch GET /institutions?search=... and send the selected institutionId OR a typed institutionName, never both. Institution is optional for short courses and professional credentials. Swagger exposes all fields; the application frontend controls category-dependent visibility and institution autocomplete. Dates accept YYYY-MM-DD or an ISO datetime. Every file must be PDF, JPEG or PNG, at most 10 MB by default.';
const academicUploadProperties = schemas.Upload.properties as Record<string, unknown>;
academicUploadProperties.category = {
  type: 'string',
  enum: [...document.academicCategories],
  description:
    'Select a document category. BACHELOR, MASTER, PHD and DIPLOMA require a certificate plus transcripts.',
};
for (const [field, description] of Object.entries({
  courseName:
    'Course/programme studied, e.g. Software Engineering or Mechatronics Engineering. Required for degrees, diplomas, short courses and standalone transcripts.',
  certificationName: 'Name of the industry certification. Required for INDUSTRY_CERTIFICATION.',
  issuer:
    'Issuing organisation or professional body name. Required for INDUSTRY_CERTIFICATION and PROFESSIONAL_REGISTRATION.',
  title:
    'Descriptive name required for OTHER. Other categories use the uploaded filename as their title.',
  institutionId:
    'Select an active institution using GET /institutions?search=...; leave institutionName blank.',
  institutionName:
    'Type the institution name only when it is not listed; leave institutionId blank. This does not add an entry to the shared catalogue.',
  issuedAt:
    'Optional issue/award date for BACHELOR, MASTER, PHD and DIPLOMA; leave blank if unknown. Required only for industry certifications and professional registrations. Use YYYY-MM-DD or an ISO datetime; do not send the placeholder string.',
  expiresAt:
    'Leave blank for BACHELOR, MASTER, PHD and DIPLOMA. Required for professional registrations; optional for industry certifications. If supplied, use YYYY-MM-DD or an ISO datetime after issuedAt.',
})) {
  academicUploadProperties[field] = { ...(academicUploadProperties[field] as Schema), description };
}
for (const field of ['issuedAt', 'expiresAt']) {
  academicUploadProperties[field] = {
    ...(academicUploadProperties[field] as Schema),
    type: 'string',
    default: '',
    example: '',
  };
}
const paths: Record<string, Record<string, unknown>> = {};
interface Options {
  meta?: Schema;
  input?: string;
  output?: Schema;
  status?: number;
  public?: boolean;
  multipart?: boolean;
  description?: string;
  parameters?: readonly unknown[];
  redirect?: boolean;
  download?: boolean;
}
const query = (name: string, schema: Schema, required = false) => ({
  in: 'query',
  name,
  required,
  schema,
});
const pages = [
  query('page', { type: 'integer', minimum: 1, default: 1 }),
  query('limit', { type: 'integer', minimum: 1, maximum: 100, default: 20 }),
  query('search', str),
];
function add(method: string, path: string, summary: string, tag: string, o: Options = {}) {
  const status = o.status ?? 200;
  const parameters: unknown[] = [
    ...Array.from(path.matchAll(/\{(\w+)\}/g), (m) => ({
      in: 'path',
      name: m[1],
      required: true,
      schema: m[1] === 'id' && path.includes('/sessions/') ? str : id,
    })),
    ...(o.parameters ?? []),
  ];
  if (!['get', 'head', 'options'].includes(method))
    parameters.push({
      in: 'header',
      name: 'X-CSRF-Token',
      required: true,
      schema: str,
      description:
        'Fetch GET /auth/csrf using the same cookie jar. Refresh after login, MFA or reauthentication.',
    });
  const output = o.output ?? ref('Message');
  const responses: Record<string, unknown> = {
    [String(status)]: {
      description: o.redirect ? 'Browser redirect' : status === 204 ? 'No content' : 'Success',
      ...(status === 204
        ? {}
        : o.redirect
          ? { headers: { Location: { schema: { type: 'string', format: 'uri' } } } }
          : {
              content: {
                [o.download ? 'application/octet-stream' : 'application/json']: {
                  schema: o.download
                    ? { type: 'string', format: 'binary' }
                    : object(
                        {
                          data: output,
                          meta:
                            o.meta ??
                            object({
                              page: { type: 'integer' },
                              limit: { type: 'integer' },
                              total: { type: 'integer' },
                            }),
                        },
                        ['data'],
                      ),
                },
              },
            }),
    },
  };
  for (const error of [400, 401, 403, 404, 409, 413, 415, 422, 429, 500, 503])
    responses[String(error)] = {
      description: (
        {
          400: 'Invalid request or code',
          401: 'Authentication required or failed',
          403: 'Permission, CSRF, verification, or MFA required',
          404: 'Resource not found',
          409: 'Workflow, capacity, eligibility, or uniqueness conflict',
          413: 'Request too large',
          415: 'Unsupported file signature or MIME type',
          422: 'Validation failed',
          429: 'Rate limit exceeded',
          500: 'Internal error',
          503: 'External dependency unavailable',
        } as Record<number, string>
      )[error],
      content: { 'application/json': { schema: ref('Error') } },
    };
  paths[path] ??= {};
  paths[path]![method] = {
    operationId: `${method}_${path.replace(/[^a-zA-Z0-9]+/g, '_')}`,
    tags: [tag],
    summary,
    description: o.description,
    security: o.public ? [] : [{ sessionCookie: [] }],
    parameters,
    ...(o.input
      ? {
          requestBody: {
            required: true,
            content: {
              [o.multipart ? 'multipart/form-data' : 'application/json']: { schema: ref(o.input) },
            },
          },
        }
      : {}),
    responses,
  };
}
add('get', '/auth/csrf', 'Obtain synchronizer CSRF token', 'Authentication', {
  public: true,
  output: ref('Csrf'),
});
for (const [path, summary, input, status] of [
  ['register', 'Register applicant', 'Register', 202],
  ['verify-email', 'Verify email OTP', 'VerifyCode', 200],
  ['resend-verification', 'Resend verification OTP', 'EmailInput', 202],
  ['forgot-password', 'Request password recovery OTP', 'EmailInput', 202],
  ['reset-password', 'Recover password and revoke sessions', 'ResetPassword', 200],
] as const)
  add('post', `/auth/${path}`, summary, 'Authentication', {
    public: true,
    input,
    status,
    description:
      'Purpose-bound OTPs expire after five minutes by default. Registration and code requests return a generic message even for an existing or unknown account.',
  });
add('post', '/auth/login', 'Sign in and rotate session', 'Authentication', {
  public: true,
  input: 'LoginInput',
  output: ref('Login'),
});
add('get', '/auth/me', 'Read current identity and permissions', 'Authentication', {
  output: ref('Principal'),
});
for (const path of ['logout', 'logout-all'])
  add(
    'post',
    `/auth/${path}`,
    path === 'logout' ? 'Revoke current session' : 'Revoke every session',
    'Authentication',
    { status: 204 },
  );
add('get', '/auth/sessions', 'List active sessions', 'Authentication', {
  output: array(ref('Session')),
});
add('delete', '/auth/sessions/{id}', 'Revoke an owned session', 'Authentication', { status: 204 });
add('post', '/auth/reauthenticate', 'Reauthenticate before account linking', 'Authentication', {
  input: 'Reauthenticate',
  output: ref('Csrf'),
});
add('get', '/auth/google', 'Start Google authorization code flow', 'Authentication', {
  public: true,
  status: 302,
  redirect: true,
  description:
    'Starts a fresh flow with prompt=select_account so Google requests account selection. Does not force repeated consent.',
});
add(
  'get',
  '/auth/google/callback',
  'Validate Google response and establish session',
  'Authentication',
  {
    public: true,
    parameters: [query('state', str, true), query('code', str, true)],
    output: object({
      authenticated: { type: 'boolean' },
      csrfToken: str,
      registrationRequired: { type: 'boolean' },
      requiredFields: array(str),
    }),
    description:
      'OIDC verifies signatures, issuer, audience, expiration, state, nonce and PKCE. JSON clients receive the documented JSON response. Browsers accepting HTML receive a 303 redirect to fixed routes under FRONTEND_URL: /auth/google/callback for login/linking, /register/google for registration, or /login for errors. No authentication tokens are included in redirect URLs. An email collision requires explicit authenticated linking.',
  },
);
add(
  'get',
  '/auth/google/registration',
  'Read the pending Google signup identity',
  'Authentication',
  {
    public: true,
    output: object({ email: { type: 'string', format: 'email' }, name: str, expiresAt: date }),
    description:
      'Requires the cookie-bound pending Google registration. Returns only the verified display identity and the original ten-minute expiry, with Cache-Control: no-store. Reading does not extend expiry. Missing or expired state returns GOOGLE_FLOW_INVALID. No query-supplied identity is accepted.',
  },
);
add(
  'post',
  '/auth/google/complete',
  'Complete Google registration with phone and consent',
  'Authentication',
  { public: true, input: 'GoogleComplete', status: 201, output: ref('Login') },
);
add(
  'post',
  '/auth/google/link',
  'Explicitly link Google after recent reauthentication',
  'Authentication',
  { status: 302, redirect: true },
);
add(
  'post',
  '/auth/mfa/setup',
  'Enroll admin TOTP and receive one-time recovery codes',
  'Authentication',
  {
    output: ref('MfaSetup'),
    description:
      'Admin role and authentication within the preceding five minutes required. Secrets are displayed once; do not log responses.',
  },
);
add(
  'post',
  '/auth/mfa/verify',
  'Verify TOTP or recovery code and rotate session',
  'Authentication',
  { input: 'MfaCode', output: object({ csrfToken: str, mfaVerified: { type: 'boolean' } }) },
);
add(
  'post',
  '/auth/mfa/email/send',
  'Send a session-bound admin MFA code to the verified account email',
  'Authentication',
  {
    output: object({
      expiresInSeconds: { type: 'integer' },
      resendAfterSeconds: { type: 'integer' },
    }),
    description:
      'Admin session and verified email required. Rate limited and subject to resend cooldown. No code is returned.',
  },
);
add(
  'post',
  '/auth/mfa/email/verify',
  'Verify a six-digit email MFA code and rotate session',
  'Authentication',
  {
    input: 'EmailMfaCode',
    output: object({ csrfToken: str, mfaVerified: { type: 'boolean' } }),
    description:
      'Accepts only a six-digit code issued in this browser session. Codes expire, have attempt limits, and are consumed once.',
  },
);
add('get', '/applicants/me', 'Read private applicant profile', 'Applicants', {
  output: ref('Profile'),
});
add('patch', '/applicants/me', 'Update applicant profile', 'Applicants', {
  input: 'ProfileUpdate',
  output: ref('Profile'),
});
add(
  'get',
  '/applicants/me/onboarding',
  'Read independent onboarding and verification tracks',
  'Applicants',
  { output: ref('Onboarding') },
);
add(
  'get',
  '/documents/requirements',
  'Read document categories, required metadata and upload limits',
  'Documents',
  {
    output: object({
      categories: array(
        object({
          category: str,
          label: str,
          institutionRequired: { type: 'boolean' },
          requiredFields: array(str),
          transcriptsRequired: { type: 'boolean' },
        }),
      ),
      maxFileBytes: { type: 'integer' },
      maxTotalBytes: { type: 'integer' },
      maxTranscripts: { type: 'integer' },
    }),
    description:
      'Requires a verified applicant with documents.read.self. Uses the same category rules and configured file limits as upload validation.',
  },
);
const documentListOptions: Options = {
  output: array(ref('Document')),
  parameters: [
    query('limit', { type: 'integer', minimum: 1, maximum: 100, default: 100 }),
    query('cursor', {
      type: 'string',
      maxLength: 512,
      description: 'Opaque nextCursor returned by the previous page.',
    }),
    query('eligibleForAssessment', { type: 'boolean', default: false }),
  ],
  meta: object({
    limit: { type: 'integer' },
    total: { type: 'integer' },
    hasMore: { type: 'boolean' },
    nextCursor: { type: ['string', 'null'] },
    summary: object({ current: { type: 'integer' }, authenticated: { type: 'integer' } }),
  }),
  description:
    'Returns up to 100 owned records ordered by createdAt and UUID descending. Follow nextCursor while hasMore is true; page numbers are not used. Totals and current/authenticated counts cover the entire matching collection, independently of the cursor. isCurrent also excludes transcripts whose qualification was replaced. eligibleForAssessment=true returns only current, clean, non-rejected qualification categories, excluding identity files, transcripts and other documents.',
};
for (const prefix of ['/identity/documents', '/documents']) {
  add('post', prefix, 'Upload private quarantined document', 'Documents', {
    input: prefix.startsWith('/identity') ? 'IdentityUpload' : 'Upload',
    multipart: true,
    status: 201,
    output: ref('Document'),
    description: prefix.startsWith('/identity')
      ? 'Only category and file are required. Title is derived from the filename. Files are limited to 10 MB by default.'
      : String(schemas.Upload.description) +
        ' A current identity document must have been submitted first.',
  });
  add('get', prefix, 'List owned documents', 'Documents', documentListOptions);
  add(
    'post',
    `${prefix}/{id}/replace`,
    'Replace document while retaining prior review history',
    'Documents',
    {
      input: prefix.startsWith('/identity') ? 'IdentityUpload' : 'Upload',
      multipart: true,
      status: 201,
      output: ref('Document'),
      description:
        'Same requirements as a new upload, including fresh transcripts for degrees/diplomas. Prior documents and transcripts remain in the history.',
    },
  );
}
add(
  'get',
  '/identity/status',
  'Read identity submissions and review status',
  'Documents',
  documentListOptions,
);
add('get', '/documents/{id}', 'Read owned document metadata', 'Documents', {
  output: ref('Document'),
});
add(
  'patch',
  '/documents/{id}',
  'Edit metadata before review; use replacement afterward',
  'Documents',
  { input: 'DocumentUpdate', output: ref('Document') },
);
add(
  'get',
  '/documents/{id}/verification',
  'Read applicant-visible review outcomes and history',
  'Documents',
  { output: ref('VerificationHistory') },
);
add(
  'get',
  '/documents/{id}/download',
  'Download owned clean document as an attachment',
  'Documents',
  { download: true },
);
add(
  'post',
  '/documents/{id}/evidence',
  'Respond to additional evidence or dispute review',
  'Documents',
  { input: 'EvidenceInput', output: ref('Evidence'), status: 201 },
);
for (const [path, output] of [
  ['industries', 'Industry'],
  ['institutions', 'Institution'],
  ['companies', 'Company'],
  ['careers', 'Career'],
] as const)
  add('get', `/${path}`, `Browse active ${path}`, 'Career catalogue', {
    output: array(ref(output)),
    parameters:
      path === 'institutions'
        ? [
            ...pages,
            query('type', { type: 'string', enum: [...institutionTypes] }),
            query('offersTvet', { type: 'string', enum: ['true', 'false'] }),
          ]
        : path === 'companies' || path === 'careers'
          ? [
              ...pages,
              query('industryIds', {
                type: 'string',
                description:
                  path === 'careers'
                    ? 'Comma-separated UUIDs for up to three industries; career must match all selected industries.'
                    : 'Comma-separated UUIDs for up to three industries; company must match any selected industry.',
              }),
            ]
          : pages,
    ...(path === 'institutions'
      ? {
          description:
            'Search canonical institution names, abbreviations and alternative/campus names. Paginated results can be filtered by type or offersTvet. These are directory entries for applicant selection, not accreditation determinations.',
        }
      : {}),
  });
add('get', '/careers/{id}', 'Read career and assessment blueprints', 'Career catalogue', {
  output: ref('Career'),
});
add(
  'get',
  '/careers/{id}/competencies',
  'Read approved versioned competency frameworks',
  'Career catalogue',
  { output: array(ref('Framework')) },
);
add('post', '/companies/suggestions', 'Suggest a company for moderation', 'Career catalogue', {
  input: 'SuggestionInput',
  output: ref('Suggestion'),
  status: 201,
});
add(
  'get',
  '/assessments/eligibility',
  'Read assessment eligibility and unmet policy requirements',
  'Assessments',
  { output: ref('Eligibility') },
);
add(
  'get',
  '/assessments/blueprints/{id}',
  'Read approved role assessment information',
  'Assessments',
  { output: ref('Blueprint') },
);
add(
  'get',
  '/assessments/available-slots',
  'Read generated UTC slots with remaining capacity',
  'Assessments',
  {
    output: array(ref('Slot')),
    parameters: [query('blueprintId', id, true), query('from', date), query('to', date)],
  },
);
const idem = {
  in: 'header',
  name: 'Idempotency-Key',
  required: true,
  schema: { type: 'string', minLength: 8, maxLength: 128, pattern: '^[a-zA-Z0-9_-]+$' },
  description:
    'Unique per applicant and operation. Retry with the same key and payload; changed payload returns 409.',
};
add('get', '/assessments/targets', 'Read assessment target history', 'Assessments', {
  output: array(ref('AssessmentTarget')),
  parameters: pages,
});
add('post', '/assessments/targets', 'Choose one career and its assessment context', 'Assessments', {
  input: 'AssessmentTargetInput',
  output: ref('AssessmentTarget'),
  status: 201,
  description:
    'One active target per applicant. Choose 1–3 career-linked industries, 0–3 companies operating in those industries, and up to 10 of your current clean qualification documents. With no qualification documents, the profile discipline supplies course background. Complete the current assessment before creating another target.',
});
add(
  'get',
  '/assessments/targets/{id}',
  'Read owned career, industries, companies and qualifications',
  'Assessments',
  { output: ref('AssessmentTarget') },
);
add(
  'put',
  '/assessments/targets/{id}',
  'Replace choices while the target is a draft',
  'Assessments',
  { input: 'AssessmentTargetInput', output: ref('AssessmentTarget') },
);
add(
  'post',
  '/assessments/targets/{id}/prepare',
  'Freeze assessment context and approved competency requirements',
  'Assessments',
  {
    input: 'PrepareTargetInput',
    output: ref('AssessmentAttempt'),
    description:
      'Pins the core blueprint and snapshots the latest approved matching INDUSTRY, COMPANY and COURSE frameworks. Duplicate competencies use the highest required score and summed weights; missing context frameworks add no invented requirements. Course background never reduces core thresholds. Repeated preparation with the same blueprint returns the same attempt. Prepared choices and rubric rows are immutable.',
  },
);
add(
  'get',
  '/assessments/attempts/{id}',
  'Read owned frozen context, rubric, results and learning plan',
  'Assessments',
  { output: ref('AssessmentAttempt') },
);
add(
  'post',
  '/assessments/attempts/{id}/start',
  'Start the prepared assessment during its booked slot',
  'Assessments',
  {
    output: ref('AssessmentAttempt'),
    description:
      'Requires a scheduled booking for this target within its start/end window. Repeated starts while in progress return the same attempt. This records an assessment session; it does not launch an AI interviewer.',
  },
);
add(
  'get',
  '/assessments/learning-plans/{id}',
  'Read an owned upskilling plan and its assessed skill gaps',
  'Assessments',
  { output: ref('LearningPlan') },
);
add(
  'patch',
  '/assessments/learning-plans/{id}/items/{itemId}',
  'Record learning progress without changing assessment results',
  'Assessments',
  {
    input: 'LearningProgressInput',
    output: ref('LearningPlan'),
    description:
      'Progress is self-reported. Completing learning items does not certify mastery or remove the historical assessed gap; demonstrate improvement in another assessment.',
  },
);
add('post', '/assessments/on-demand', 'Reserve an immediate assessment place', 'Assessments', {
  input: 'OnDemandInput',
  output: ref('Booking'),
  status: 201,
  parameters: [idem],
  description:
    'Opt-in assessments without supervision or equipment only. Rechecks ownership, prepared target, identity, qualifications, approved scenario coverage and provider readiness. Admissions are serialized against per-blueprint concurrent capacity. Five minutes for device checks and consent; the full assessment duration begins at explicit start. Retry the same payload/key to recover the original booking. Scheduled bookings cannot be bypassed. Unstarted reservations can be cancelled; expired reservations release capacity.',
});
add(
  'patch',
  '/admin/blueprints/{id}/delivery',
  'Configure assessment delivery and immediate capacity',
  'Administration',
  {
    input: 'DeliveryInput',
    output: ref('Blueprint'),
    description:
      'Requires assessments.manage, ADMIN and recent MFA. Defaults to scheduled-only. Supervision or equipment requirements forbid on-demand access. Capacity cannot be reduced below occupied places; disabling admissions preserves existing reservations.',
  },
);
add('post', '/assessments/bookings', 'Reserve assessment capacity transactionally', 'Assessments', {
  input: 'BookingInput',
  output: ref('Booking'),
  status: 201,
  parameters: [idem],
  description:
    'One active booking per applicant. Binds the booking to the active prepared target. Create and explicitly prepare an assessment target before booking. Complete the current assessment before creating the next target. Successful retries return the original booking.',
});
add(
  'post',
  '/assessments/targets/{id}/abandon',
  'Abandon an unstarted or expired owned assessment target',
  'Assessments',
  {
    input: 'CancelInput',
    output: object({ id: str, status: str }),
    description: 'Started live assessments require administrator recovery. History is preserved.',
  },
);
add(
  'post',
  '/admin/assessment-targets/{id}/abandon',
  'Recover an interrupted assessment by abandoning its target',
  'Administration',
  {
    input: 'CancelInput',
    output: object({ id: str, status: str }),
    description:
      'Requires assessments.manage, ADMIN and recent MFA. Completed results remain immutable; evidence is retained.',
  },
);
add('get', '/assessments/bookings', 'Read booking history and upcoming assessment', 'Assessments', {
  output: array(ref('Booking')),
  parameters: pages,
});
add(
  'get',
  '/assessments/bookings/{id}',
  'Read owned booking confirmation and event history',
  'Assessments',
  { output: ref('Booking') },
);
add(
  'post',
  '/assessments/bookings/{id}/cancel',
  'Cancel booking under its availability policy',
  'Assessments',
  { input: 'CancelInput', output: object({ id, status: { const: 'CANCELLED' } }) },
);
add(
  'post',
  '/assessments/bookings/{id}/reschedule',
  'Reschedule atomically and preserve previous booking',
  'Assessments',
  { input: 'RescheduleInput', output: ref('Booking'), status: 201, parameters: [idem] },
);
const adminDescription =
  'Requires ADMIN role, the operation-specific permission, verified email, and a recent successful MFA verification. All consequential changes are audited.';
add(
  'get',
  '/admin/assessment-attempts/{id}',
  'Inspect an assessment for authorised grading',
  'Administration',
  {
    output: ref('AssessmentAttempt'),
    description: `${adminDescription} Requires assessments.review.`,
  },
);
add(
  'post',
  '/admin/assessment-attempts/{id}/complete',
  'Record assessor evidence, calculate skill gaps and create the learning plan',
  'Administration',
  {
    input: 'CompleteAttemptInput',
    output: ref('AssessmentAttempt'),
    parameters: [idem],
    description: `${adminDescription} Requires assessments.review and a started attempt. Submit exactly one 0–100 score and supporting evidence for each frozen requirement. Results, booking completion, target completion and learning recommendations commit atomically. The same idempotency key/results may be retried; changed results return 409. Overall score is the weighted mean; each skill gap is max(requiredScore-score,0). No employer selection or hiring decision is made.`,
  },
);
add('get', '/admin/applicants', 'Search applicants', 'Administration', {
  output: array(ref('Applicant')),
  parameters: [
    ...pages,
    query('status', { type: 'string', enum: ['ACTIVE', 'SUSPENDED', 'CLOSED'] }),
  ],
  description: adminDescription,
});
add('get', '/admin/applicants/{id}', 'Inspect private applicant record', 'Administration', {
  output: ref('Applicant'),
  description: adminDescription,
});
add(
  'patch',
  '/admin/applicants/{id}/status',
  'Restrict or reactivate applicant and revoke sessions',
  'Administration',
  { input: 'AccountStatus', output: object({ id, status: str }), description: adminDescription },
);
add('get', '/admin/documents', 'List identity and academic submissions', 'Administration', {
  output: array(ref('Document')),
  parameters: [
    ...pages,
    query('status', str),
    query('applicantId', id),
    query('identity', { type: 'string', enum: ['true', 'false'] }),
  ],
  description: adminDescription,
});
add(
  'get',
  '/admin/documents/{id}',
  'Inspect document, private notes, evidence and history',
  'Administration',
  {
    output: {
      allOf: [
        ref('Document'),
        object({
          reviews: array(ref('Review')),
          evidence: array(ref('Evidence')),
          history: array(ref('StatusHistory')),
        }),
      ],
    },
    description: adminDescription,
  },
);
add(
  'get',
  '/admin/documents/{id}/download',
  'Download clean document for authorized review',
  'Administration',
  { download: true, description: adminDescription },
);
add(
  'post',
  '/admin/documents/{id}/reviews',
  'Record an independent verification decision',
  'Administration',
  {
    input: 'ReviewInput',
    output: object({ id, status: str }),
    status: 201,
    description: `${adminDescription} AI-assisted analysis cannot authenticate a document. Authentication requires independent evidence.`,
  },
);
add(
  'post',
  '/admin/documents/{id}/evidence',
  'Record independent review evidence',
  'Administration',
  { input: 'EvidenceInput', output: ref('Evidence'), status: 201, description: adminDescription },
);
for (const [path, schema, output] of [
  ['industries', admin.industrySchema, 'Industry'],
  ['companies', admin.companySchema, 'Company'],
  ['careers', admin.roleSchema, 'Career'],
  ['institutions', admin.institutionSchema, 'Institution'],
  ['competencies', admin.competencySchema, 'Competency'],
  ['frameworks', admin.frameworkSchema, 'Framework'],
  ['blueprints', admin.blueprintSchema, 'Blueprint'],
] as const) {
  const name = `Admin_${path}`;
  schemas[name] = json(schema);
  schemas[`${name}_update`] = json(
    path === 'frameworks'
      ? z.object({ approved: z.literal(true) }).strict()
      : path === 'blueprints'
        ? admin.activationSchema
        : path === 'industries'
          ? admin.industryPatchSchema
          : path === 'companies'
            ? admin.companyPatchSchema
            : path === 'careers'
              ? admin.rolePatchSchema
              : path === 'institutions'
                ? admin.institutionPatchSchema
                : admin.competencySchema.partial(),
  );
  if (['industries', 'companies', 'careers', 'institutions'].includes(path))
    schemas[`${name}_update`] = { ...schemas[`${name}_update`], minProperties: 1 };
  add('get', `/admin/${path}`, `List ${path} including inactive records`, 'Administration', {
    output: array(ref(output)),
    parameters: pages,
    description: adminDescription,
  });
  add('post', `/admin/${path}`, `Create ${path} record`, 'Administration', {
    input: name,
    output: ref(output),
    status: 201,
    description: adminDescription,
  });
  add('patch', `/admin/${path}/{id}`, `Update ${path} record`, 'Administration', {
    input: `${name}_update`,
    output: ref(output),
    description: `${adminDescription} Published competency definitions and blueprint contents are immutable; create a new version to change them.`,
  });
}
add('get', '/admin/company-suggestions', 'List moderated company suggestions', 'Administration', {
  output: array(ref('Suggestion')),
  parameters: pages,
  description: adminDescription,
});
add(
  'post',
  '/admin/company-suggestions/{id}/review',
  'Approve or reject a company suggestion',
  'Administration',
  { input: 'SuggestionReview', output: ref('Suggestion'), description: adminDescription },
);
add('get', '/admin/availability', 'List assessment availability policies', 'Administration', {
  output: array(ref('Availability')),
  parameters: pages,
  description: adminDescription,
});
add(
  'post',
  '/admin/availability',
  'Configure availability and generate assessment slots',
  'Administration',
  {
    input: 'AvailabilityInput',
    output: ref('Availability'),
    status: 201,
    description: `${adminDescription} Uses explicit timezone-aware start/end timestamps; windows for the same blueprint cannot overlap.`,
  },
);
add(
  'patch',
  '/admin/availability/{id}',
  'Activate availability or change unused capacity',
  'Administration',
  { input: 'AvailabilityUpdate', output: ref('Availability'), description: adminDescription },
);
add(
  'get',
  '/admin/bookings',
  'Filter assessment bookings by status, date and applicant',
  'Administration',
  {
    output: array(ref('Booking')),
    parameters: [
      ...pages,
      query('status', str),
      query('from', date),
      query('to', date),
      query('applicantId', id),
    ],
    description: adminDescription,
  },
);
add(
  'get',
  '/admin/bookings/{id}',
  'Inspect booking confirmation and audit history',
  'Administration',
  { output: ref('Booking'), description: adminDescription },
);
add(
  'post',
  '/admin/bookings/{id}/cancel',
  'Cancel assessment with an audited reason',
  'Administration',
  {
    input: 'CancelInput',
    output: object({ id, status: { const: 'CANCELLED' } }),
    description: adminDescription,
  },
);
add('get', '/admin/audit-logs', 'Read authorized audit trail', 'Administration', {
  output: array(ref('AuditLog')),
  parameters: [...pages, query('resourceId', str)],
  description: adminDescription,
});
add(
  'get',
  '/assessments/{bookingId}/preflight',
  'Read booking entry policies without revealing scenarios',
  'Assessment sessions',
  {
    output: ref('AssessmentPreflight'),
    description:
      'Checks ownership. Readiness is reported by the browser, not attested by the backend. Preflight can be read before the booked start time.',
  },
);
add(
  'post',
  '/assessments/{bookingId}/start',
  'Confirm equipment, consent and start one interaction session',
  'Assessment sessions',
  {
    input: 'SessionStartInput',
    output: ref('AssessmentSession'),
    description:
      'Requires the scheduled start window and approved scenario coverage. Initialization is idempotent per prepared attempt. Camera and microphone READY status is required for every assessment, including text mode and existing attempts. Readiness is self-reported by the client and does not attest hardware access. Device permission does not imply recording consent. No video is uploaded.',
  },
);
add(
  'get',
  '/assessment-sessions/{id}',
  'Read your persisted assessment conversation',
  'Assessment sessions',
  { output: ref('AssessmentSession') },
);
add(
  'get',
  '/assessment-sessions/{id}/current-scenario',
  'Read the current presented prompt only',
  'Assessment sessions',
  {
    output: object({
      progress: ref('SessionProgress'),
      prompt: { anyOf: [ref('ConversationMessage'), { type: 'null' }] },
    }),
  },
);
add(
  'post',
  '/assessment-sessions/{id}/responses',
  'Submit a confirmed text or voice-transcribed answer',
  'Assessment sessions',
  {
    input: 'ConfirmedResponseInput',
    output: ref('AssessmentSession'),
    parameters: [idem],
    description:
      'Partial transcriptions cannot advance the graph. Original transcripts and corrections are retained; raw audio is not. Retry with the same key and payload; use resume after interruption.',
  },
);
add(
  'post',
  '/assessment-sessions/{id}/audio/transcribe',
  'Transcribe transient WAV audio or register a final browser transcript',
  'Assessment sessions',
  {
    input: 'AudioUpload',
    output: ref('Transcription'),
    multipart: true,
    description:
      'Multipart field audio for the compatible STT adapter, or application/json BrowserTranscriptionInput when STT_PROVIDER=browser. Requires recorded audio-processing consent and an active owned session. Browser text is self-reported and must still be confirmed as an answer.',
  },
);
const transcriptionOperation = paths['/assessment-sessions/{id}/audio/transcribe']!.post as {
  requestBody: { content: Record<string, unknown> };
};
transcriptionOperation.requestBody.content['application/json'] = {
  schema: ref('BrowserTranscriptionInput'),
};
add(
  'post',
  '/assessment-sessions/{id}/speech/synthesize',
  'Speak an existing interviewer message',
  'Assessment sessions',
  {
    input: 'SpeechInput',
    output: object({ provider: { const: 'browser' }, text: str, language: str }),
    description:
      'Only a message ID belonging to this session is accepted; arbitrary text is rejected. Browser mode returns authoritative text for SpeechSynthesis. Compatible mode returns transient audio/wav. Failures do not advance the assessment.',
  },
);
add(
  'post',
  '/assessment-sessions/speech/test',
  'Play a fixed speaker check for an owned assessment booking',
  'Assessment sessions',
  {
    input: 'SpeakerTestInput',
    description:
      'Requires an owned booking, verified applicant, scheduling permission and CSRF. Rate limited. The server speaks fixed sample text; no arbitrary input text is accepted. Compatible TTS returns transient WAV audio without starting an assessment.',
  },
);
const speakerTestOperation = paths['/assessment-sessions/speech/test']!.post as {
  responses: Record<string, { content: Record<string, unknown> }>;
};
speakerTestOperation.responses['200']!.content = {
  'audio/wav': { schema: { type: 'string', format: 'binary' } },
};
const speechOperation = paths['/assessment-sessions/{id}/speech/synthesize']!.post as {
  responses: Record<string, { content: Record<string, unknown> }>;
};
speechOperation.responses['200']!.content['audio/wav'] = {
  schema: { type: 'string', format: 'binary' },
};
add(
  'get',
  '/assessment-sessions/{id}/progress',
  'Read scenario completion progress',
  'Assessment sessions',
  {
    output: object({
      status: str,
      totalScenarios: { type: 'integer' },
      completedScenarios: { type: 'integer' },
      currentScenario: { type: ['integer', 'null'] },
      hasPendingResponse: { type: 'boolean' },
    }),
  },
);
add(
  'post',
  '/assessment-sessions/{id}/resume',
  'Resume persisted LangGraph checkpoints after interruption',
  'Assessment sessions',
  { input: 'SessionResumeInput', output: ref('AssessmentSession') },
);
add(
  'post',
  '/assessment-sessions/{id}/events',
  'Record a device or network interruption',
  'Assessment sessions',
  { input: 'SessionEventInput' },
);
add(
  'get',
  '/assessment-sessions/{id}/results',
  'Read provisional AI proposals or final reviewed competency results',
  'Assessment sessions',
  { output: ref('InteractionResults') },
);
add(
  'get',
  '/admin/scenarios',
  'List private scenario bank and evaluation criteria',
  'Administration',
  { output: array(ref('Scenario')), description: adminDescription },
);
add(
  'post',
  '/admin/scenarios',
  'Create a versioned scenario and record approval',
  'Administration',
  { input: 'ScenarioInput', output: ref('Scenario'), status: 201, description: adminDescription },
);
add(
  'put',
  '/admin/blueprints/{id}/scenarios',
  'Assign approved scenarios in presentation order',
  'Administration',
  { input: 'ScenarioAssignmentInput', description: adminDescription },
);
add('get', '/admin/career-setups', 'List private resumable career setup drafts', 'Administration', {
  output: array(
    object({
      id,
      title: str,
      version: { type: 'integer' },
      step: { type: 'integer' },
      updatedAt: date,
    }),
  ),
  description:
    'Requires careers.manage or assessments.manage and recent admin MFA. Returns metadata only; drafts are never applicant catalogue records.',
});
add('get', '/admin/career-setups/{id}', 'Read a saved career setup draft', 'Administration', {
  output: object({
    id,
    version: { type: 'integer' },
    step: { type: 'integer' },
    data: json(setup.setupDataSchema),
    publishedAt: { type: ['string', 'null'], format: 'date-time' },
    publishedCareerId: { type: ['string', 'null'], format: 'uuid' },
    publishedBlueprintId: { type: ['string', 'null'], format: 'uuid' },
  }),
  description:
    'Requires careers.manage or assessments.manage and recent MFA. Scenario questions and private evaluation criteria are omitted without assessments.manage.',
});
add(
  'put',
  '/admin/career-setups/{id}',
  'Save one career setup step with optimistic version checking',
  'Administration',
  {
    input: 'CareerSetupSave',
    description:
      'Use a client-generated UUID and version 0 for the first save. Career and skills steps require careers.manage; assessment, scenarios and availability require assessments.manage. Section values follow CareerSetupData. Incomplete bounded drafts are allowed. Version conflicts require an explicit reload. Writes are audited; payloads are limited to 3 MB.',
  },
);
add(
  'get',
  '/admin/career-setups/{id}/review',
  'Check saved setup completeness and publication readiness',
  'Administration',
  {
    output: object({
      version: { type: 'integer' },
      ready: { type: 'boolean' },
      canPublish: { type: 'boolean' },
      issues: array(object({ step: { type: 'integer' }, message: str })),
    }),
    description:
      'Requires careers.manage or assessments.manage with recent MFA. Issues are limited to steps the administrator may edit. Full publication readiness requires both permissions.',
  },
);
add(
  'post',
  '/admin/career-setups/{id}/publish',
  'Approve and publish a complete career assessment atomically',
  'Administration',
  {
    input: 'CareerSetupPublish',
    output: object({ careerId: id, blueprintId: id }),
    description:
      'Requires both careers.manage and assessments.manage and recent MFA. Explicitly approves the rubric and new scenarios. Validates current references, weights, coverage and scheduled/on-demand delivery, then commits all content, capacity and publication audit together. Failed transactions expose no partial career; repeat publication returns its original outcome.',
  },
);
add(
  'patch',
  '/admin/scenarios/{id}/approve',
  'Approve a draft assessment scenario',
  'Administration',
  {
    input: 'ScenarioApprovalInput',
    output: ref('Scenario'),
    description:
      'Requires ADMIN, verified email, assessments.manage and recent MFA. Approval is audited and repeatable; scenario content is unchanged. Create a new version to change its questions or criteria.',
  },
);
add(
  'put',
  '/admin/assessment-attempts/{id}/accommodation',
  'Approve an equipment or text accommodation before session start',
  'Administration',
  {
    input: 'AccommodationInput',
    output: object({
      id,
      attemptId: id,
      waiveCamera: { type: 'boolean' },
      waiveMicrophone: { type: 'boolean' },
      allowText: { type: 'boolean' },
      reason: str,
      approvedById: id,
      createdAt: date,
    }),
    description: adminDescription,
  },
);
add(
  'get',
  '/admin/assessment-sessions',
  'List assessment sessions for assessor review',
  'Administration',
  {
    output: array({ type: 'object' }),
    parameters: [
      ...pages,
      query('status', {
        type: 'string',
        enum: ['ACTIVE', 'INTERRUPTED', 'AWAITING_REVIEW', 'COMPLETED', 'EXPIRED', 'ABANDONED'],
      }),
    ],
    description:
      adminDescription +
      ' Requires assessments.review. Returns applicant and assessment identifiers without exposing the scenario bank.',
  },
);
add(
  'get',
  '/admin/assessment-sessions/{id}',
  'Review a conversation and proposed AI scores',
  'Administration',
  {
    output: {
      ...schemas.AssessmentSession,
      properties: {
        ...(schemas.AssessmentSession!.properties as object),
        evaluation: { type: ['array', 'null'], items: { type: 'object' } },
      },
    },
    description: adminDescription,
  },
);
add(
  'post',
  '/admin/assessment-sessions/{id}/approve-results',
  'Publish assessor-reviewed results and the skill-gap report',
  'Administration',
  {
    input: 'ApproveAssessmentInput',
    output: ref('AssessmentAttempt'),
    parameters: [idem],
    description:
      adminDescription +
      ' Review the conversation and evidence first. Optionally submit corrected results using the CompleteAttemptInput schema; otherwise approve the proposals. Results are immutable after publication. New answers close at the booking deadline; an on-time accepted pending response has a bounded AI processing grace period.',
  },
);

// Trainer onboarding is separate from applicant identity records and assessment scoring.
for (const [name, schema] of Object.entries({
  TrainerInviteInput: trainer.trainerInviteSchema,
  TrainerAcceptInput: trainer.acceptTrainerInviteSchema,
  TrainerProfileInput: trainer.trainerProfileSchema,
  TrainerVersionInput: trainer.trainerVersionSchema,
  TrainerQualificationInput: trainer.trainerQualificationSchema,
  TrainerReviewInput: trainer.trainerReviewSchema,
}))
  schemas[name] = json(schema);
schemas.TrainerQualification = object({
  id,
  category: str,
  title: str,
  issuer: str,
  issuedAt: date,
  expiresAt: { type: ['string', 'null'], format: 'date-time' },
  mimeType: str,
  size: { type: 'integer' },
  scanStatus: { type: 'string', enum: ['QUARANTINED', 'CLEAN', 'INFECTED', 'FAILED'] },
  withdrawnAt: { type: ['string', 'null'], format: 'date-time' },
  createdAt: date,
});
schemas.TrainerReview = object({
  id,
  fromStatus: str,
  outcome: str,
  reason: str,
  evidenceReference: { type: ['string', 'null'] },
  createdAt: date,
});
schemas.TrainerProfile = object({
  id,
  userId: id,
  headline: str,
  biography: str,
  country: str,
  region: str,
  yearsExperience: { type: 'integer' },
  expertise: array(str),
  status: { type: 'string', enum: [...trainer.trainerStatuses] },
  version: { type: 'integer' },
  submittedAt: { type: ['string', 'null'], format: 'date-time' },
  reviewedAt: { type: ['string', 'null'], format: 'date-time' },
  user: object({
    id,
    legalName: str,
    email: str,
    phone: { type: ['string', 'null'] },
    status: str,
    emailVerifiedAt: date,
  }),
  qualifications: array(ref('TrainerQualification')),
  reviews: array(ref('TrainerReview')),
  csrfToken: str,
  createdAt: date,
  updatedAt: date,
});
schemas.TrainerSummary = object({
  id,
  userId: id,
  headline: str,
  status: str,
  version: { type: 'integer' },
  submittedAt: date,
  updatedAt: date,
  user: object({ legalName: str, email: str }),
  _count: object({ qualifications: { type: 'integer' } }),
});
schemas.TrainerInvitation = object({
  id,
  email: str,
  status: { type: 'string', enum: ['PENDING', 'ACCEPTED', 'REVOKED'] },
  expiresAt: date,
  acceptedAt: { type: ['string', 'null'], format: 'date-time' },
  createdAt: date,
});
schemas.TrainerQualificationUpload = {
  ...schemas.TrainerQualificationInput,
  properties: {
    ...(schemas.TrainerQualificationInput!.properties as object),
    file: { type: 'string', format: 'binary' },
  },
  required: [...(schemas.TrainerQualificationInput!.required as string[]), 'file'],
};
const trainerPolicy =
  'Requires a verified signed-in TRAINER with the corresponding self permission. Draft, changes-requested and rejected profiles can be edited. Version must match the current record; refresh after a conflict. Submitted/approved/suspended profiles are locked. No learner identity or scoring access is granted.';
add('post', '/trainers/invitations/accept', 'Accept a single-use trainer invitation', 'Trainers', {
  input: 'TrainerAcceptInput',
  output: ref('TrainerProfile'),
  description:
    'Sign in with the exact verified invited email. Public registration remains applicant-only. Invitation links expire after seven days and are sent through the encrypted email outbox. Acceptance rotates the session, invalidates old sessions, and adds only trainer onboarding permissions. The invitation token is provided in the request body, never a query parameter.',
});
add(
  'get',
  '/trainers/me',
  'Read private trainer profile, qualifications and review feedback',
  'Trainers',
  { output: ref('TrainerProfile'), description: trainerPolicy },
);
add('patch', '/trainers/me', 'Update the trainer professional profile', 'Trainers', {
  input: 'TrainerProfileInput',
  output: ref('TrainerProfile'),
  description: trainerPolicy,
});
add('post', '/trainers/me/submit', 'Submit completed trainer onboarding for review', 'Trainers', {
  input: 'TrainerVersionInput',
  output: ref('TrainerProfile'),
  description:
    trainerPolicy +
    ' A complete profile and at least one unexpired qualification are required. Every current evidence file must have a clean malware verdict.',
});
add(
  'post',
  '/trainers/me/qualifications',
  'Upload private trainer qualification evidence',
  'Trainers',
  {
    input: 'TrainerQualificationUpload',
    multipart: true,
    output: ref('TrainerProfile'),
    status: 201,
    description:
      trainerPolicy +
      ' Attach one PDF/JPEG/PNG, limited to MAX_UPLOAD_MB (10 MB by default). MIME and signature must match. A separate applicant identity document is not required. Qualification evidence remains quarantined until the worker scans it.',
  },
);
add(
  'delete',
  '/trainers/me/qualifications/{id}',
  'Withdraw qualification while preserving review evidence',
  'Trainers',
  { input: 'TrainerVersionInput', output: ref('TrainerProfile'), description: trainerPolicy },
);
add(
  'get',
  '/trainers/me/qualifications/{id}/download',
  'Download owned clean qualification evidence',
  'Trainers',
  { download: true, description: trainerPolicy },
);
for (const [method, path, summary, options] of [
  [
    'get',
    '/admin/trainer-invitations',
    'List trainer invitation history',
    { output: array(ref('TrainerInvitation')), parameters: pages },
  ],
  [
    'post',
    '/admin/trainer-invitations',
    'Invite a trainer by email',
    { input: 'TrainerInviteInput', output: ref('TrainerInvitation'), status: 201 },
  ],
  [
    'post',
    '/admin/trainer-invitations/{id}/revoke',
    'Revoke a pending invitation',
    { output: object({ id, status: { const: 'REVOKED' } }) },
  ],
  [
    'get',
    '/admin/trainers',
    'Search trainers and filter onboarding status',
    {
      output: array(ref('TrainerSummary')),
      parameters: [
        ...pages,
        query('status', { type: 'string', enum: [...trainer.trainerStatuses] }),
      ],
    },
  ],
  [
    'get',
    '/admin/trainers/{id}',
    'Inspect a trainer profile by user ID',
    { output: ref('TrainerProfile') },
  ],
  [
    'post',
    '/admin/trainers/{id}/reviews',
    'Record a trainer approval, rejection, change request or suspension',
    { input: 'TrainerReviewInput', output: ref('TrainerProfile'), status: 201 },
  ],
  [
    'get',
    '/admin/trainer-qualifications/{id}/download',
    'Download private clean trainer evidence for review',
    { download: true },
  ],
] as const)
  add(method, path, summary, 'Trainer administration', {
    ...options,
    description:
      adminDescription +
      ' Requires trainers.manage. Profile detail/review IDs identify the trainer User. Review reasons are visible to the trainer; approvals require an independent verification reference. Self-approval and stale versions are rejected. Profile and qualification snapshots, status history and audit entries are preserved. Invitations never return raw tokens or file-storage keys.',
  });

schemas.MockInterviewScheduleInput = json(hiring.scheduling);
schemas.MockInterviewRetryInput = json(hiring.retryScheduling);
schemas.MockInterviewOutcomeInput = json(hiring.outcome);
const interviewPolicy =
  adminDescription +
  ' Requires assessments.review. Only completed assessments with reviewed results and every required training milestone signed off are eligible. Read the queue again after a conflict; requests are never implicitly applied to a different interview round.';
add(
  'get',
  '/admin/hiring/interviews',
  'List mock interviews and retry candidates',
  'Hiring administration',
  {
    parameters: [
      query('page', { type: 'integer', minimum: 1, default: 1 }),
      query('stage', { type: 'string', enum: hiring.interviewStage.options, default: 'READY' }),
    ],
    output: object({
      rows: array(
        object({
          id,
          target: object({
            applicant: object({ legalName: str }),
            jobRole: object({ title: str }),
          }),
          mockInterview: { anyOf: [ref('MockInterview'), { type: 'null' }] },
          mockInterviewHistory: array(ref('MockInterview')),
        }),
      ),
      page: { type: 'integer' },
      hasMore: { type: 'boolean' },
    }),
    description:
      interviewPolicy +
      ' Pages contain up to 25 assessments. READY has no interview, SCHEDULED has a pending round, RETRY has failed outcomes with no pending round or pass, and RECORDED has outcomes with no pending round. History includes every round, newest first.',
  },
);
add(
  'put',
  '/admin/hiring/interviews/{attemptId}',
  'Schedule or reschedule a pending mock interview',
  'Hiring administration',
  {
    input: 'MockInterviewScheduleInput',
    status: 204,
    description:
      interviewPolicy +
      ' Send interviewId:null for the initial interview, or the current pending interview ID to reschedule. Choose a future scheduledAt with an explicit timezone offset. Recorded outcomes cannot be changed; use the retry endpoint after failure.',
  },
);
add(
  'post',
  '/admin/hiring/interviews/{attemptId}/retry',
  'Schedule a new round after a failed mock interview',
  'Hiring administration',
  {
    input: 'MockInterviewRetryInput',
    status: 204,
    description:
      interviewPolicy +
      ' previousInterviewId must identify the latest failed round. Creates a new numbered interview, preserving previous IDs, dates and outcomes. Concurrent or stale requests return 409; a pending round or a pass blocks retries. Repeated failures can be retried by an authorized administrator without repeating the initial assessment. Audit and encrypted email notification are committed with scheduling.',
  },
);
add(
  'post',
  '/admin/hiring/interviews/{attemptId}/outcome',
  'Record the outcome of a specific mock interview round',
  'Hiring administration',
  {
    input: 'MockInterviewOutcomeInput',
    status: 204,
    description:
      interviewPolicy +
      ' interviewId must identify the pending round and its scheduled time must have arrived. PASSED qualifies the candidate for employer discovery; FAILED allows an explicit administrator-scheduled retry. Outcomes and their recordedAt timestamps are immutable. Stale, early or duplicate outcome requests return 409.',
  },
);

schemas.TrainingCourse = object({
  id,
  slug: str,
  title: str,
  summary: str,
  level: str,
  deliveryMode: str,
  durationHours: { type: 'integer' },
  outcomes: array(str),
  prerequisites: array(str),
  equipment: array(str),
  modules: array(object({ title: str, topics: array(str), activity: str })),
  practicalProject: str,
  completionCriteria: str,
  feeAmountMinor: {
    type: ['integer', 'null'],
    description: 'Minor currency units; null means confirm the fee before enrolment.',
  },
  currency: str,
  competency: object({ name: str }),
  jobRole: object({ title: str }),
  _count: object({ sessions: { type: 'integer' } }),
});
add(
  'get',
  '/training/courses',
  'Browse reusable course outlines, including courses without dates',
  'Training',
  {
    output: object({
      items: array(ref('TrainingCourse')),
      total: { type: 'integer' },
      page: { type: 'integer' },
    }),
    parameters: [
      { name: 'search', in: 'query', schema: { type: 'string', maxLength: 100 } },
      {
        name: 'page',
        in: 'query',
        schema: { type: 'integer', minimum: 1, maximum: 100000, default: 1 },
      },
      {
        name: 'pageSize',
        in: 'query',
        schema: { type: 'integer', minimum: 1, maximum: 24, default: 24 },
      },
    ],
    description:
      'Requires a verified active APPLICANT. No assessment or graduation required. Returns up to 24 active courses linked to active careers, with learning outcomes, public module outlines, practical projects, equipment and fees. Counts only future sessions from enabled skills of approved active trainers. Meeting locations and payment references are omitted. Null fees are not free courses: confirm the price with the training team.',
  },
);

// Paid learning is available before assessment and uses manual payment verification.
schemas.DirectPaymentInput = json(
  z.object({ reference: z.string().trim().min(2).max(150) }).strict(),
);
const directPolicy =
  'Requires a verified active APPLICANT. No assessment, graduation, career target or qualification prerequisite. Direct training never changes assessment results or recruitment eligibility.';
const trainingPage = {
  name: 'page',
  in: 'query',
  schema: { type: 'integer', minimum: 1, maximum: 100000, default: 1 },
};
add('get', '/training', 'Browse upcoming trainer-led courses', 'Training', {
  output: object({
    items: array(
      object({
        id,
        title: str,
        startsAt: date,
        endsAt: date,
        capacity: { type: 'integer' },
        skill: object({
          competency: object({ name: str }),
          trainer: object({ user: object({ legalName: str }) }),
        }),
        _count: object({ enrollments: { type: 'integer' } }),
      }),
    ),
    total: { type: 'integer' },
    page: { type: 'integer' },
  }),
  parameters: [
    trainingPage,
    { name: 'search', in: 'query', schema: { type: 'string', maxLength: 100 } },
  ],
  description:
    directPolicy +
    ' Returns 24 sessions per page, ordered by date. Only enabled skills of approved active trainers are listed. Private meeting locations are omitted.',
});
add('get', '/training/mine', 'Read your direct learning and pending payments', 'Training', {
  output: array({ type: 'object' }),
  description:
    directPolicy +
    ' Only the current applicant’s requests are returned. Session locations are returned only after administrator payment verification. Cancelled sessions and trainer progress remain visible.',
});
add(
  'post',
  '/training/sessions/{id}/request',
  'Submit or update a training payment reference',
  'Training',
  {
    input: 'DirectPaymentInput',
    output: { type: 'object' },
    description:
      directPolicy +
      ' Uses the signed-in applicant identity. This is an unverified request and does not reserve capacity or grant access. Repeated requests update the existing reference; approved requests are immutable. Contact the training team for fees and payment instructions.',
  },
);
add('get', '/admin/training/requests', 'List pending direct learning payments', 'Training', {
  output: object({
    items: array({ type: 'object' }),
    total: { type: 'integer' },
    page: { type: 'integer' },
  }),
  parameters: [trainingPage],
  description:
    adminDescription +
    ' Requires trainers.manage. Returns up to 50 pending requests for upcoming active sessions, oldest first.',
});
add(
  'post',
  '/admin/training/requests/{id}/approve',
  'Verify payment and enrol a direct learner',
  'Training',
  {
    input: 'DirectPaymentInput',
    status: 204,
    description:
      adminDescription +
      ' Requires trainers.manage. The administrator must check payment independently. Atomically verifies availability and capacity, creates a direct assignment and confirmed enrollment, audits the action and queues confirmation email. Concurrent approvals cannot oversell capacity; repeat approval is idempotent. Direct assignments have no assessment learning item.',
  },
);

const spec = {
  openapi: '3.1.0',
  info: {
    title: 'VML NEXUS API',
    version: '0.1.0',
    description:
      'Applicant onboarding, private credential review, one-career assessment targets, scheduling, assessor-recorded competency results and upskilling plans. Assessment inputs and approved rubrics are frozen per attempt; completion unlocks another career target. A configurable AI interviewer supports approved scenarios, confirmed text/voice answers, persistent checkpoints and assessor-reviewed results. Trainer-led paid courses are available before assessment, with administrator payment verification and trainer attendance/progress. Fetch /auth/csrf first; send its token with every state-changing request. Swagger UI fetches it automatically for Try it out. Cookies are managed by the browser. See docs/authentication.md for the admin MFA flow.',
  },
  servers: [{ url: '/api/v1' }],
  tags: [
    'Authentication',
    'Applicants',
    'Documents',
    'Career catalogue',
    'Assessments',
    'Assessment sessions',
    'Administration',
    'Trainers',
    'Trainer administration',
    'Hiring administration',
    'Training',
  ].map((name) => ({ name })),
  paths,
  components: {
    securitySchemes: {
      sessionCookie: {
        type: 'apiKey',
        in: 'cookie',
        name: 'nexus.sid',
        description:
          'Signed HTTP-only session cookie. Production uses __Host-nexus.sid over HTTPS. Obtain through login; never copy session credentials into source code.',
      },
    },
    schemas,
  },
};
writeFileSync(
  'docs/openapi.yaml',
  await format(YAML.stringify(spec, { lineWidth: 100, aliasDuplicateObjects: false }), {
    parser: 'yaml',
    singleQuote: true,
    printWidth: 100,
  }),
);
console.log(
  `OpenAPI 3.1: ${Object.values(paths).reduce((sum, p) => sum + Object.keys(p).length, 0)} operations generated.`,
);
