import test from 'node:test';
import assert from 'node:assert/strict';
import { createAdminApi } from './api.js';
import { createAdminStore } from './store.js';
import { contentFormValues, contentPayload, contentPages, loadContent, mutateContent, missingCoverage, nextContentVersion } from './content.js';
import { contentDialog, contentPage } from './content-views.js';
import { loadView } from '../../test-utils/load-view.mjs';
const { shell } = await loadView(new URL('./views.js', import.meta.url));
const admin = { id: 'content-admin', legalName: 'Content Admin', emailVerifiedAt: '2026-01-01', roles: ['ADMIN'], permissions: ['careers.manage', 'assessments.manage'] };
const envelope = data => ({ data, meta: { page: 1, limit: 100 } });
const data = () => ({ section: 'careers', careerId: '',
  careers: [{ id: 'career', title: 'PLC Programmer', description: 'Engineering career', active: true, industries: [{ industryId: 'industry' }] }],
  industries: [{ id: 'industry', name: 'Manufacturing' }], companies: [{ id: 'company', name: 'Industrial employer' }],
  competencies: [{ id: 'competency', code: 'PLC_LOGIC', name: 'PLC logic', description: 'Evaluate technical reasoning' }],
  frameworks: [{ id: 'framework', jobRoleId: 'career', title: 'PLC core', scope: 'CORE', version: 1, approved: true, competencies: [{ competencyId: 'competency', weight: 100, requiredScore: 70 }] }],
  blueprints: [{ id: 'blueprint', jobRoleId: 'career', frameworkId: 'framework', title: 'PLC interview', version: 1, durationMinutes: 10, active: false, scenarios: [{ scenarioId: 'scenario', position: 0 }] }],
  scenarios: [{ id: 'scenario', code: 'PLC_FAULT', title: 'Sensor fault', version: 1, prompt: 'Describe a safe diagnostic approach to a sensor fault.', evaluationCriteria: 'Assess systematic reasoning and explicit safe isolation.', competencyIds: ['competency'], approved: true, maxFollowups: 2 }],
});
const all = p => admin.permissions.includes(p);
const fake = (records, overrides = {}) => ({ me: async () => admin, clear() {}, logout: async () => {},
  catalogue: async kind => envelope(records[kind]), blueprints: async () => envelope(records.blueprints), scenarios: async () => envelope(records.scenarios),
  availability: async () => envelope([]), careerSetups: async () => envelope([]), contentIndustries: async () => envelope(records.industries), contentCompanies: async () => envelope(records.companies),
  contentCareers: async () => envelope(records.careers), contentFrameworks: async id => records.frameworks.filter(f => f.jobRoleId === id && f.approved).map(f => ({ ...f, competencies: f.competencies.map(c => ({ ...c, competency: records.competencies.find(item => item.id === c.competencyId) })) })),
  saveCatalogue: async () => ({}), createScenario: async () => ({}), approveScenario: async () => ({}), assignScenarios: async () => ({}), ...overrides });
const fault = (code, status = 409) => Object.assign(new Error(code), { code, status });

test('content APIs use exact protected paths, pagination, CSRF and explicit payloads', async () => {
  const calls = [];
  const api = createAdminApi({ base: '/api/v1', fetcher: async (url, options) => { calls.push({ url, ...options }); return Response.json({ data: url.endsWith('/csrf') ? { csrfToken: 'csrf' } : [], meta: { page: 2 } }); } });
  await api.catalogue('careers', { page: 2, limit: 100 }); await api.contentIndustries({ limit: 100 }); await api.contentCompanies({ page: 1 }); await api.contentCareers({ page: 2 }); await api.contentFrameworks('career/id'); await api.scenarios({ page: 2 });
  await api.saveCatalogue('careers', '', { title: 'PLC Programmer' }); await api.saveCatalogue('frameworks', 'rubric/id', { approved: true });
  await api.createScenario({ code: 'NEW_SCENARIO' }); await api.approveScenario('scenario/id'); await api.assignScenarios('blueprint/id', ['first', 'second']);
  assert.ok(calls.some(c => c.url === '/api/v1/admin/careers?page=2&limit=100'));
  assert.ok(calls.some(c => c.url === '/api/v1/careers/career%2Fid/competencies'));
  const approval = calls.find(c => c.url.endsWith('/scenarios/scenario%2Fid/approve'));
  assert.equal(approval.method, 'PATCH'); assert.deepEqual(JSON.parse(approval.body), { approved: true });
  const assignment = calls.find(c => c.url.endsWith('/blueprints/blueprint%2Fid/scenarios'));
  assert.equal(assignment.method, 'PUT'); assert.deepEqual(JSON.parse(assignment.body), { scenarioIds: ['first', 'second'] });
  assert.ok(calls.filter(c => ['POST', 'PUT', 'PATCH'].includes(c.method)).every(c => c.headers['X-CSRF-Token'] === 'csrf' && c.credentials === 'include'));
});
test('content loads every page and stops further pagination after an account changes', async () => {
  const pages = [], rows = Array.from({ length: 101 }, (_, i) => ({ id: String(i) }));
  assert.equal((await contentPages(async p => { pages.push(p.page); return envelope(rows.slice((p.page - 1) * 100, p.page * 100)); })).length, 101);
  assert.deepEqual(pages, [1, 2]);
  let current = true, calls = 0;
  const result = await contentPages(async () => { calls++; current = false; return envelope(rows.slice(0, 100)); }, () => current);
  assert.deepEqual(result, []); assert.equal(calls, 1);
});
test('career-only managers enter the workspace and load content without assessment permissions', async () => {
  const records = data(), calls = [], user = { ...admin, permissions: ['careers.manage'] };
  const store = createAdminStore({ client: fake(records, { me: async () => user, catalogue: async kind => { calls.push(kind); return envelope(records[kind]); }, blueprints: async () => { throw new Error('Forbidden request'); }, scenarios: async () => { throw new Error('Forbidden request'); } }) });
  await store.boot(); assert.equal(store.snapshot().auth, 'ready'); await store.load('content', {});
  assert.equal(store.snapshot().data.careers[0].id, 'career'); assert.ok(calls.includes('frameworks'));
  assert.deepEqual(store.snapshot().data.blueprints, []);
  const html = contentPage(store.snapshot(), {}, store.can);
  assert.match(html, /Scoring frameworks/); assert.doesNotMatch(html, /Scenario bank/); assert.match(shell(store.snapshot(), 'content', ''), /Career content/);
});
test('assessment-only managers use active career references and approved frameworks without privileged career reads', async () => {
  const records = data(), can = p => p === 'assessments.manage';
  const result = await loadContent(fake(records, { catalogue: async () => { throw new Error('Forbidden private career request'); } }), can, { section: 'blueprints' }, () => true);
  assert.equal(result.careerId, 'career'); assert.equal(result.competencies[0].id, 'competency'); assert.equal(result.frameworks[0].approved, true);
  const html = contentDialog(result, 'blueprints', 'create', null, can);
  assert.match(html, /Use Filter by career/); assert.doesNotMatch(html, /<select id="jobRoleId"/);
  assert.equal(contentDialog(result, 'careers', 'create', null, can), '');
});
test('forms preserve repeated selections and rubric rows and reject invalid weights or resource links', () => {
  const values = new FormData(); values.append('industryIds', 'first'); values.append('industryIds', 'second'); values.append('weight', '40'); values.append('weight', '60');
  assert.deepEqual(contentFormValues(values).industryIds, ['first', 'second']); assert.deepEqual(contentFormValues(values).weight, ['40', '60']);
  const input = { jobRoleId: 'career', title: 'Industry rubric', version: '2', scope: 'INDUSTRY', industryId: 'industry', companyId: 'company', courseName: 'Irrelevant context', competencyId: ['competency'], weight: ['100'], requiredScore: ['80'], learningObjective: ['Practise safe fault diagnosis'], learningResources: ['https://example.test/course\nhttps://example.test/manual'] };
  const payload = contentPayload('frameworks', input, data());
  assert.equal(payload.approved, false); assert.equal(payload.industryId, 'industry'); assert.ok(!('companyId' in payload)); assert.ok(!('courseName' in payload)); assert.equal(payload.competencies[0].learningResources.length, 2);
  assert.throws(() => contentPayload('frameworks', { ...input, weight: ['99'] }, data()), /total 100/);
  assert.throws(() => contentPayload('frameworks', { ...input, learningResources: ['javascript:alert(1)'] }, data()), /HTTP or HTTPS/);
});
test('blueprints use an approved same-career core rubric, mandatory device policy and start inactive', () => {
  const input = { jobRoleId: 'career', frameworkId: 'framework', title: 'PLC assessment', version: '2', durationMinutes: '10', instructions: 'Explain your reasoning safely.', language: 'en', allowText: 'true', cameraPurpose: 'Local camera preview only', accommodationInstructions: 'Contact the assessment provider for help', active: 'true' };
  const payload = contentPayload('blueprints', input, data());
  assert.equal(payload.active, false); assert.equal(payload.interactionPolicy.cameraRequired, true); assert.equal(payload.interactionPolicy.microphoneRequired, true);
  assert.throws(() => contentPayload('blueprints', { ...input, jobRoleId: 'another-career' }, data()), /approved core/);
  assert.throws(() => contentPayload('blueprints', { ...input, durationMinutes: '5' }, data()), /Duration/);
});
test('versioned definitions cannot be edited and publication requires coverage and explicit review', async () => {
  const records = data(), writes = [], client = fake(records, { saveCatalogue: async (...args) => writes.push(args), assignScenarios: async (...args) => writes.push(args) });
  await assert.rejects(mutateContent(client, records, all, 'content-save', 'competency', { kind: 'competencies', code: 'PLC_LOGIC', name: 'Changed', description: 'Updated text' }), /approved framework/);
  await assert.rejects(mutateContent(client, records, all, 'content-save', 'framework', { kind: 'frameworks' }), /new version/);
  await assert.rejects(mutateContent(client, records, all, 'content-activate', 'blueprint', { kind: 'blueprints', active: 'true' }), /Confirm/);
  await assert.rejects(mutateContent(client, { ...records, scenarios: [] }, all, 'content-activate', 'blueprint', { kind: 'blueprints', active: 'true', confirm: 'true' }), /covering every core/);
  assert.equal(writes.length, 0);
  await mutateContent(client, records, all, 'content-activate', 'blueprint', { kind: 'blueprints', active: 'true', confirm: 'true' });
  assert.deepEqual(writes[0], ['blueprints', 'blueprint', { active: true }]);
  await assert.rejects(mutateContent(client, records, all, 'content-assign', 'blueprint', { kind: 'blueprints', scenarioIds: ['scenario', 'scenario'], confirm: 'true' }), /distinct/);
  await mutateContent(client, records, all, 'content-assign', 'blueprint', { kind: 'blueprints', scenarioIds: ['scenario'], confirm: 'true' });
  assert.deepEqual(writes[1], ['blueprint', ['scenario']]); assert.deepEqual(missingCoverage(records, records.blueprints[0]), []);
});
test('draft scenario and framework approvals use the protected exact mutations', async () => {
  const records = data(), writes = [], client = fake(records, { approveScenario: async id => writes.push(['scenario', id]), saveCatalogue: async (...args) => writes.push(args) });
  await mutateContent(client, records, all, 'content-approve', 'scenario', { kind: 'scenarios', confirm: 'true' });
  await mutateContent(client, records, all, 'content-approve', 'framework', { kind: 'frameworks', confirm: 'true' });
  assert.deepEqual(writes, [['scenario', 'scenario'], ['frameworks', 'framework', { approved: true }]]);
  await assert.rejects(mutateContent(client, records, () => false, 'content-approve', 'scenario', { kind: 'scenarios', confirm: 'true' }), /permission/);
});
test('unknown content writes block repetitions until refresh while validation failures preserve the form', async () => {
  const records = data(); let calls = 0, fail = true;
  const store = createAdminStore({ client: fake(records, { saveCatalogue: async () => { calls++; if (fail) throw fault('NETWORK_ERROR', 0); return {}; } }) });
  await store.boot(); await store.load('content', {});
  const input = { kind: 'careers', title: 'New career', description: 'Engineering work', active: 'false', industryIds: ['industry'] };
  assert.equal(await store.mutate('content-save', '', input), false); assert.equal(store.snapshot().mutationUncertain, true);
  await store.mutate('content-save', '', input); assert.equal(calls, 1);
  fail = false; await store.load('content', {}, true); assert.equal(await store.mutate('content-save', '', input), true); assert.equal(calls, 2);
  const invalid = { ...input, industryIds: [] }; assert.equal(await store.mutate('content-save', '', invalid), false); assert.equal(store.snapshot().mutationUncertain, false); assert.equal(calls, 2);
});
test('late content reads and mutations cannot restore private data after logout, and expired MFA clears content', async () => {
  const records = data(); let finish;
  const store = createAdminStore({ client: fake(records, { catalogue: kind => kind === 'careers' ? new Promise(resolve => { finish = resolve; }) : Promise.resolve(envelope(records[kind])) }) });
  // Boot through a different protected permission so the pending career read belongs to the page.
  await store.boot(); const pending = store.load('content', {}); await store.logout(); finish(envelope(records.careers)); await pending;
  assert.equal(store.snapshot().auth, 'login'); assert.equal(store.snapshot().data, null);
  const mfa = createAdminStore({ client: fake(records, { saveCatalogue: async () => { throw fault('MFA_REQUIRED', 403); } }) });
  await mfa.boot(); await mfa.load('content', {});
  await mfa.mutate('content-approve', 'framework', { kind: 'frameworks', confirm: 'true' });
  assert.equal(mfa.snapshot().auth, 'mfa'); assert.equal(mfa.snapshot().data, null);
});
test('content views escape private text, show complete approval controls and suggest globally unique versions', () => {
  const records = data(); records.scenarios[0].evaluationCriteria = '<script>private</script>';
  const html = contentPage({ data: records }, { section: 'scenarios' }, all);
  assert.doesNotMatch(html, /<script>|Private evaluation criteria|<details>/);
  assert.match(html, /<td><div class="inline-actions"><button[^>]*data-content-action="view"[^>]*>View content<\/button>/);
  const preview = contentDialog(records, 'scenarios', 'view', records.scenarios[0], all);
  assert.match(preview, /<dialog[^>]*aria-labelledby="content-dialog-title"/);
  assert.match(preview, /Private evaluation criteria/); assert.match(preview, /&lt;script&gt;/);
  assert.doesNotMatch(preview, /<script>|<form|data-admin-form=/);
  for (const kind of ['careers', 'competencies', 'frameworks', 'blueprints', 'scenarios']) {
    assert.match(contentDialog(records, kind, 'view', records[kind][0], all), /data-admin-action="close-dialog"/);
    assert.equal(contentDialog(records, kind, 'view', records[kind][0], () => false), '');
  }
  const edit = contentDialog(records, 'frameworks', 'new-version', records.frameworks[0], all);
  assert.match(edit, /data-admin-form="content-save"/); assert.match(edit, /name="version"[^>]*value="2"/); assert.match(edit, /name="competencyId"/);
  const approval = contentDialog(records, 'scenarios', 'approve', records.scenarios[0], all);
  assert.match(approval, /name="confirm" value="true" required/); assert.match(approval, /&lt;script&gt;/);
  records.frameworks.push({ ...records.frameworks[0], id: 'context', version: 5, scope: 'INDUSTRY' });
  assert.equal(nextContentVersion(records, 'frameworks', records.frameworks[0]), 6);
});
