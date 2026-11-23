export const contentSections = {
  careers: { title: 'Careers', permission: 'careers.manage' },
  competencies: { title: 'Competencies', permission: 'careers.manage' },
  frameworks: { title: 'Scoring frameworks', permission: 'careers.manage' },
  blueprints: { title: 'Assessment blueprints', permission: 'assessments.manage' },
  scenarios: { title: 'Scenario bank', permission: 'assessments.manage' },
};
export const contentAccess = can => Object.values(contentSections).some(s => can(s.permission));
export const contentSection = (requested, can) => can(contentSections[requested]?.permission) ? requested : Object.keys(contentSections).find(key => can(contentSections[key].permission));
export async function contentPages(read, current = () => true) {
  const rows = [];
  for (let page = 1; current(); page++) {
    const result = await read({ page, limit: 100 });
    if (!current()) return [];
    if (!Array.isArray(result.data)) throw new Error('The content list could not be read. Refresh the page.');
    rows.push(...result.data);
    if (result.data.length < 100) return rows;
  }
  return [];
}
export async function loadContent(client, can, filters, current) {
  if (!contentAccess(can)) throw new Error('Career or assessment management access is required.');
  const careerManager = can('careers.manage'), assessmentManager = can('assessments.manage');
  const careers = await contentPages(p => careerManager ? client.catalogue('careers', p) : client.contentCareers(p), current);
  if (!current()) return null;
  const careerId = careers.some(c => c.id === filters.careerId) ? filters.careerId : careerManager ? '' : careers[0]?.id || '';
  const [industries, companies, frameworks, competencies, blueprints, scenarios, drafts] = await Promise.all([
    contentPages(p => client.contentIndustries(p), current),
    contentPages(p => client.contentCompanies(p), current),
    careerManager ? contentPages(p => client.catalogue('frameworks', p), current) : careerId ? client.contentFrameworks(careerId) : [],
    careerManager ? contentPages(p => client.catalogue('competencies', p), current) : [],
    assessmentManager ? contentPages(p => client.blueprints(p), current) : [],
    assessmentManager ? contentPages(p => client.scenarios(p), current) : [],
    contentPages(p => client.careerSetups(p), current),
  ]);
  return { careers, industries, companies, frameworks, competencies: careerManager ? competencies : [...new Map(frameworks.flatMap(f => f.competencies.map(c => [c.competencyId, c.competency])).filter(([, c]) => c)).values()],
    blueprints, scenarios, drafts, careerId, section: contentSection(filters.section, can) };
}
export function contentFormValues(formData) {
  const values = Object.fromEntries(formData);
  for (const key of ['industryIds', 'competencyIds', 'competencyId', 'weight', 'requiredScore', 'learningObjective', 'learningResources', 'scenarioIds']) values[key] = formData.getAll(key);
  return values;
}
const list = value => Array.isArray(value) ? value : value ? [value] : [];
const text = value => String(value ?? '').trim();
function check(condition, message) { if (!condition) throw new Error(message); }
function integer(value, min, max, title) {
  const n = Number(value); check(text(value) && Number.isInteger(n) && n >= min && n <= max, `${title} must be a whole number from ${min} to ${max}.`); return n;
}
function selection(ids, records, min, max, title) {
  check(ids.length >= min && ids.length <= max && new Set(ids).size === ids.length && ids.every(id => records.some(r => r.id === id)), `Choose ${min}–${max} distinct ${title} from the current list.`);
  return ids;
}
export function coreRequirements(data, blueprint) {
  return data.frameworks.find(f => f.id === blueprint.frameworkId)?.competencies.map(c => c.competencyId) || [];
}
export function missingCoverage(data, blueprint, scenarioIds = blueprint.scenarios?.map(s => s.scenarioId) || []) {
  const required = coreRequirements(data, blueprint);
  if (!required.length) return ['approved core framework'];
  return required.filter(id => !data.scenarios.some(s => scenarioIds.includes(s.id) && s.approved && s.competencyIds.includes(id)));
}
export function nextContentVersion(data, kind, record) {
  return Math.max(0, ...data[kind].filter(r => kind === 'scenarios' ? r.code === record.code : r.jobRoleId === record.jobRoleId).map(r => r.version)) + 1;
}
export function contentPayload(kind, input, data) {
  if (kind === 'careers') return {
    title: text(input.title), description: text(input.description), active: input.active === 'true',
    industryIds: selection(list(input.industryIds), data.industries, 1, 10, 'active industries'),
  };
  if (kind === 'competencies') {
    check(/^[A-Z0-9_-]{1,60}$/.test(text(input.code)), 'Competency code must use uppercase letters, numbers, hyphens or underscores.');
    return { code: text(input.code), name: text(input.name), description: text(input.description) };
  }
  if (kind === 'frameworks') {
    selection([input.jobRoleId], data.careers, 1, 1, 'career');
    const ids = selection(list(input.competencyId), data.competencies, 1, 100, 'competencies');
    const competencies = ids.map((competencyId, i) => {
      const resources = text(list(input.learningResources)[i]).split(/\r?\n/).map(v => v.trim()).filter(Boolean);
      check(resources.length <= 20 && resources.every(value => { try { return ['http:', 'https:'].includes(new URL(value).protocol); } catch { return false; } }), 'Learning resources must contain at most 20 HTTP or HTTPS links per competency, one per line.');
      const objective = text(list(input.learningObjective)[i]);
      return { competencyId, weight: integer(list(input.weight)[i], 1, 100, 'Weight'), requiredScore: integer(list(input.requiredScore)[i], 1, 100, 'Required score'), ...(objective ? { learningObjective: objective } : {}), learningResources: resources };
    });
    check(competencies.reduce((n, c) => n + c.weight, 0) === 100, 'Competency weights must total 100.');
    const body = { jobRoleId: input.jobRoleId, title: text(input.title), version: integer(input.version, 1, 2147483647, 'Version'), scope: input.scope, approved: false, competencies };
    check(['CORE', 'INDUSTRY', 'COMPANY', 'COURSE'].includes(body.scope), 'Choose a framework scope.');
    if (body.scope === 'INDUSTRY') { selection([input.industryId], data.industries, 1, 1, 'industry'); body.industryId = input.industryId; }
    if (body.scope === 'COMPANY') { selection([input.companyId], data.companies, 1, 1, 'company'); body.companyId = input.companyId; }
    if (body.scope === 'COURSE') { check(text(input.courseName).length >= 2, 'Enter the course or discipline name.'); body.courseName = text(input.courseName); }
    return body;
  }
  if (kind === 'blueprints') {
    const framework = data.frameworks.find(f => f.id === input.frameworkId && f.jobRoleId === input.jobRoleId && f.approved && f.scope === 'CORE');
    check(framework, 'Choose an approved core framework for the selected career.');
    return { jobRoleId: input.jobRoleId, frameworkId: input.frameworkId, title: text(input.title), version: integer(input.version, 1, 2147483647, 'Version'), durationMinutes: integer(input.durationMinutes, 10, 240, 'Duration'), instructions: text(input.instructions), active: false,
      requiresAuthenticatedIdentity: input.requiresAuthenticatedIdentity === 'true', requiresAuthenticatedAcademic: input.requiresAuthenticatedAcademic === 'true',
      interactionPolicy: { cameraRequired: true, microphoneRequired: true, allowText: input.allowText === 'true', language: text(input.language), cameraPurpose: text(input.cameraPurpose), accommodationInstructions: text(input.accommodationInstructions) } };
  }
  if (kind === 'scenarios') {
    check(/^[A-Z0-9_-]{1,60}$/.test(text(input.code)), 'Scenario code must use uppercase letters, numbers, hyphens or underscores.');
    return { code: text(input.code), version: integer(input.version, 1, 2147483647, 'Version'), title: text(input.title), prompt: text(input.prompt), evaluationCriteria: text(input.evaluationCriteria),
      competencyIds: selection(list(input.competencyIds), data.competencies, 1, 30, 'competencies'), maxFollowups: integer(input.maxFollowups, 0, 3, 'Follow-up limit'), approved: false };
  }
  throw new Error('Choose a supported content type.');
}
export async function mutateContent(client, data, can, action, id, input) {
  const kind = input.kind;
  check(contentSections[kind] && can(contentSections[kind].permission), 'Your account does not have permission to manage this content.');
  const record = id && data?.[kind]?.find(r => r.id === id);
  if (action !== 'content-save') check(record, 'Refresh this page before changing the selected record.');
  if (id) check(record, 'Refresh this page before changing the selected record.');
  if (action === 'content-save') {
    check(!id || ['careers', 'competencies'].includes(kind), 'Create a new version to change this content.');
    if (id && kind === 'competencies') check(!data.frameworks.some(f => f.approved && f.competencies.some(c => c.competencyId === id)), 'This competency is used by an approved framework. Create a new competency code.');
    const body = contentPayload(kind, input, data);
    if (kind === 'scenarios') await client.createScenario(body);
    else await client.saveCatalogue(kind, id, body);
    return kind === 'careers' || kind === 'competencies' ? 'Content saved.' : 'Draft saved. Review it before approval or activation.';
  }
  check(input.confirm === 'true', 'Confirm that you have reviewed this change.');
  if (action === 'content-approve') {
    check(['frameworks', 'scenarios'].includes(kind), 'This content type cannot be approved here.');
    if (kind === 'scenarios') await client.approveScenario(id);
    else await client.saveCatalogue(kind, id, { approved: true });
    return 'Reviewed content approved.';
  }
  if (action === 'content-activate') {
    check(kind === 'blueprints' && record, 'Choose an assessment blueprint.');
    const active = input.active === 'true';
    if (active) check(!missingCoverage(data, record).length && data.frameworks.some(f => f.id === record.frameworkId && f.approved && f.scope === 'CORE'), 'Assign approved scenarios covering every core competency before activating this blueprint.');
    await client.saveCatalogue(kind, id, { active });
    return active ? 'Assessment blueprint activated. Configure its scheduled or on-demand availability next.' : 'Assessment blueprint deactivated for new applicants.';
  }
  if (action === 'content-assign') {
    check(kind === 'blueprints' && record, 'Choose an assessment blueprint.');
    const ids = selection(list(input.scenarioIds), data.scenarios.filter(s => s.approved), 1, 20, 'approved scenarios');
    check(!missingCoverage(data, record, ids).length, 'Selected scenarios must cover every core competency.');
    await client.assignScenarios(id, ids);
    return 'Approved scenarios assigned in the displayed order. Existing session snapshots are preserved.';
  }
  throw new Error('Unknown content action.');
}
