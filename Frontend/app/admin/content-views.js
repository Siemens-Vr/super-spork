import { escapeHtml as e } from '../../components/html.js';
import { contentSections, contentSection, nextContentVersion, missingCoverage, coreRequirements } from './content.js';
const link = (title, href) => `<a class="btn subtle" href="${e(href)}">${e(title)}</a>`;
const button = (title, action, kind = '', id = '', extra = '') => `<button type="button" class="btn subtle" data-content-action="${e(action)}" data-kind="${e(kind)}" data-id="${e(id)}" ${extra}>${e(title)}</button>`;
const card = (title, body) => `<section class="card"><div class="card-head"><h2>${e(title)}</h2></div><div class="card-body">${body}</div></section>`;
const flag = (yes, trueLabel = 'Approved', falseLabel = 'Draft') => `<span class="badge ${yes ? 'green' : 'amber'}">${yes ? trueLabel : falseLabel}</span>`;
const field = (title, name, value = '', attrs = '', type = 'text', id = name) => `<div class="field"><label for="${e(id)}">${e(title)}</label><input id="${e(id)}" name="${e(name)}" type="${type}" value="${e(value ?? '')}" ${attrs}></div>`;
const area = (title, name, value = '', attrs = '', id = name) => `<div class="field"><label for="${e(id)}">${e(title)}</label><textarea id="${e(id)}" name="${e(name)}" rows="4" ${attrs}>${e(value ?? '')}</textarea></div>`;
const select = (title, name, options, value = '', attrs = '', id = name, emptyLabel = `Select ${title.toLowerCase()}`) => `<div class="field"><label for="${e(id)}">${e(title)}</label><select id="${e(id)}" name="${e(name)}" ${attrs}><option value="" ${String(value) === '' ? 'selected' : ''}>${e(emptyLabel)}</option>${options.map(([v, t]) => `<option value="${e(v)}" ${String(v) === String(value) ? 'selected' : ''}>${e(t)}</option>`).join('')}</select></div>`;
const yesNo = (title, name, value) => select(title, name, [['false', 'No'], ['true', 'Yes']], String(!!value), 'required');
const choices = (title, name, records, selected = [], caption = r => r.name || r.title) => `<fieldset class="content-choices"><legend>${e(title)}</legend>${records.length ? records.map(r => `<label class="check"><input type="checkbox" name="${e(name)}" value="${e(r.id)}" ${selected.includes(r.id) ? 'checked' : ''}><span>${e(caption(r))}</span></label>`).join('') : '<p>No matching records. Create the required content first.</p>'}</fieldset>`;
const careerName = (data, id) => data.careers.find(c => c.id === id)?.title || id;
const competencyName = (data, id) => data.competencies.find(c => c.id === id)?.name || id;
const heading = (title, subtitle, actions = '') => `<div class="page-heading"><div><div class="eyebrow">BUILD A CLEAR ASSESSMENT PATH</div><h1 id="page-title" tabindex="-1">${e(title)}</h1><p>${e(subtitle)}</p></div><div class="inline-actions">${actions}</div></div>`;
export const contentUrl = (section, careerId = '', search = '', page = 1) => '/content?' + new URLSearchParams({ section, ...(careerId ? { careerId } : {}), ...(search ? { search } : {}), ...(page > 1 ? { page } : {}) });
function recordContext(kind, r, data) {
  if (kind === 'careers') return (r.industries || []).map(i => data.industries.find(a => a.id === i.industryId)?.name || i.industryId).join(', ');
  if (kind === 'competencies') return data.frameworks.some(f => f.approved && f.competencies.some(c => c.competencyId === r.id)) ? 'Approved definition · create a new code to change' : 'Editable definition';
  if (kind === 'scenarios') return `${r.competencyIds.length} competencies · v${r.version}`;
  return `${careerName(data, r.jobRoleId)} · ${r.scope || `${r.durationMinutes} minutes`} · v${r.version}`;
}
function recordDetails(kind, r, data) {
  if (kind === 'careers' || kind === 'competencies') return `<p class="admin-preserve-lines">${e(r.description)}</p>`;
  if (kind === 'frameworks') return `<p>${e(r.scope)} framework${r.courseName ? ` · ${e(r.courseName)}` : ''}</p><ul>${r.competencies.map(c => `<li><strong>${e(competencyName(data, c.competencyId))}</strong> · Weight ${e(c.weight)} · Required ${e(c.requiredScore)}<p>${e(c.learningObjective || 'No additional learning objective')}</p>${c.learningResources?.length ? `<ul>${c.learningResources.map(url => `<li>${e(url)}</li>`).join('')}</ul>` : ''}</li>`).join('')}</ul>`;
  if (kind === 'scenarios') return `<h3>Applicant question</h3><p class="admin-preserve-lines">${e(r.prompt)}</p><h3>Private evaluation criteria</h3><p class="admin-preserve-lines">${e(r.evaluationCriteria)}</p><p>Follow-up limit: ${e(r.maxFollowups)}</p><ul>${r.competencyIds.map(id => `<li>${e(competencyName(data, id))}</li>`).join('')}</ul>`;
  const f = data.frameworks.find(f => f.id === r.frameworkId);
  return `<p class="admin-preserve-lines">${e(r.instructions)}</p><p>Core framework: ${e(f?.title || r.frameworkId)} · ${e(r.durationMinutes)} minutes</p><p>Identity authentication: ${r.requiresAuthenticatedIdentity ? 'Required' : 'Not required'} · Academic authentication: ${r.requiresAuthenticatedAcademic ? 'Required' : 'Not required'}</p><p>Text answers: ${r.interactionPolicy?.allowText !== false ? 'Allowed' : 'Voice only'}. Camera and microphone checks remain required.</p><ol>${(r.scenarios || []).map(a => `<li>${e(data.scenarios.find(s => s.id === a.scenarioId)?.title || a.scenarioId)}</li>`).join('')}</ol>`;
}
const sectionGuidance = {
  careers: {
    title: 'About careers',
    paragraphs: [
      'Careers are the job roles applicants can explore and choose for assessment, such as PLC Programmer. Each career has a description and belongs to one or more industries.',
      'Create career opens a guided setup for skills, scoring, assessment, scenarios and availability. Save a draft to resume later; the career stays hidden until you review and publish the complete setup. Use Edit to maintain existing careers.',
    ],
  },
  competencies: {
    title: 'About competencies',
    paragraphs: [
      'Competencies are the individual skills an assessment measures, such as diagnosing PLC logic faults. Each has a unique code, a name and a clear definition of the skill.',
      'This is a shared library across careers; the career filter does not apply to this list. Add competencies to scoring frameworks to set their weights and required scores. A definition used in an approved framework needs a new code to change.',
    ],
  },
  frameworks: {
    title: 'About scoring frameworks',
    paragraphs: [
      'A scoring framework defines how a career is assessed: which competencies matter, their weights and required scores, and the learning guidance for skill gaps. Competency weights must total 100%.',
      'Use a core framework for the career’s essential skills, or an industry, company or course framework for additional context. Save a draft, review and approve it before use. Create a new version when its content needs to change.',
    ],
  },
  blueprints: {
    title: 'About assessment blueprints',
    paragraphs: [
      'A blueprint defines the assessment experience for a career: its approved core scoring framework, duration, applicant instructions, answer options and verification requirements.',
      'New blueprints start inactive. Assign approved scenarios covering every core competency, review and activate the blueprint, then publish scheduled or on-demand capacity in Assessment availability. Use a new version to change the assessment content.',
    ],
  },
  scenarios: {
    title: 'About the scenario bank',
    paragraphs: [
      'Scenarios are the questions or practical situations presented during an assessment. Each includes the applicant question, private evaluation criteria describing what a good answer should demonstrate, assessed competencies and a follow-up limit.',
      'This is a shared library across careers; the career filter does not apply to this list. Save a draft, review and approve it, then assign it to a blueprint in presentation order. Applicants cannot see the evaluation criteria. Create a new version to change approved content.',
    ],
  },
};
export function contentPage(state, filters, can) {
  const data = state.data, section = contentSection(filters.section, can);
  if (!section) return heading('Access required', 'Career or assessment management access is required.');
  const careerId = data.careerId || '', search = (filters.search || '').trim().toLowerCase();
  let records = data[section].filter(r => {
    if (!careerId) return true;
    if (section === 'careers') return r.id === careerId;
    return ['frameworks', 'blueprints'].includes(section) ? r.jobRoleId === careerId : true;
  });
  if (search) records = records.filter(r => [r.title, r.name, r.code, r.description].some(v => String(v || '').toLowerCase().includes(search)));
  const page = Math.max(1, Number(filters.page) || 1), rows = records.slice((page - 1) * 20, page * 20);
  const tabs = `<nav class="content-tabs" aria-label="Career content sections">${Object.entries(contentSections).filter(([, s]) => can(s.permission)).map(([key, s]) => `<a href="${e(contentUrl(key, careerId))}" ${key === section ? 'aria-current="page"' : ''}>${e(s.title)}</a>`).join('')}</nav>`;
  const guidance = sectionGuidance[section];
  const workflow = guidance.paragraphs.map(text => `<p>${e(text)}</p>`).join('') + (!can('careers.manage') ? '<p>Career definitions and scoring frameworks are managed by a career administrator.</p>' : '') + (!can('assessments.manage') ? '<p>An assessment administrator manages blueprints, scenarios and assessment availability.</p>' : '');
  const filtersForm = `<form data-admin-form="content-filters" class="admin-filter-bar"><input type="hidden" name="section" value="${section}">${select('Filter by career', 'careerId', data.careers.map(c => [c.id, `${c.title}${c.active ? '' : ' (inactive)'}`]), careerId, '', 'careerId', can('careers.manage') ? 'All careers' : 'Select career')}${field('Search this section', 'search', filters.search || '', 'maxlength="200"')}<button class="btn subtle">Apply filters</button></form>`;
  const drafts = data.drafts?.length ? card('Career setup drafts', `<p>Resume a saved setup. Drafts remain hidden from applicants until publication.</p><ul class="setup-draft-list">${data.drafts.map(d => `<li><div><strong>${e(d.title)}</strong><p>Step ${e(d.step + 1)} of 6</p></div>${button('Resume setup', 'resume-setup', 'careers', d.id)}</li>`).join('')}</ul>`) : '';
  const row = r => {
    const immutable = section === 'competencies' && data.frameworks.some(f => f.approved && f.competencies.some(c => c.competencyId === r.id));
    const actions = ['careers', 'competencies'].includes(section)
      ? immutable ? button('New definition', 'new-definition', section, r.id) : button('Edit', 'edit', section, r.id)
      : `${button('New version', 'new-version', section, r.id)}${['frameworks', 'scenarios'].includes(section) && !r.approved ? button('Review & approve', 'approve', section, r.id) : ''}${section === 'blueprints' ? `${button('Assign scenarios', 'assign', section, r.id)}${button(r.active ? 'Deactivate' : 'Review & activate', 'activate', section, r.id)}` : ''}`;
    return `<tr><td><strong>${e(r.title || r.name)}</strong>${r.code ? `<small>${e(r.code)}</small>` : ''}</td><td>${['careers', 'blueprints'].includes(section) ? flag(r.active, 'Active', 'Inactive') : section === 'competencies' ? '—' : flag(r.approved)}${section === 'blueprints' ? `<p>${missingCoverage(data, r).length ? 'Core scenario coverage incomplete' : 'Core scenarios ready'}</p>` : ''}</td><td><div class="inline-actions">${button('View content', 'view', section, r.id, 'aria-haspopup="dialog"')}${actions}</div></td></tr>`;
  };
  const list = rows.length ? `<div class="table-wrap"><table><thead><tr><th>Content</th><th>Status</th><th>Actions</th></tr></thead><tbody>${rows.map(row).join('')}</tbody></table></div>` : '<p>No content matches these filters. Create a record or adjust the filters.</p>';
  const pagination = `<div class="admin-pagination"><span>${records.length} records · Page ${page}</span><div class="inline-actions">${page > 1 ? link('Previous', contentUrl(section, careerId, filters.search, page - 1)) : ''}${page * 20 < records.length ? link('Next', contentUrl(section, careerId, filters.search, page + 1)) : ''}</div></div>`;
  return '<div class="admin-career-content">' + heading('Career & assessment content', 'Build and maintain the careers applicants can be assessed against.', `<button class="btn subtle" data-admin-action="refresh">Refresh</button>${button(`Create ${section === 'competencies' ? 'competency' : section === 'frameworks' ? 'framework' : section === 'blueprints' ? 'blueprint' : section === 'scenarios' ? 'scenario' : 'career'}`, 'create', section, '', state.mutationUncertain ? 'disabled' : '')}`) + card(guidance.title, workflow) + tabs + drafts + filtersForm + card(contentSections[section].title, list + pagination) + '</div>';
}
export function frameworkRow(data, index, r = {}) {
  const id = name => `rubric-${name}-${index}`;
  return `<section class="content-edit-row" data-content-row data-index="${index}"><h3 data-row-title>Competency ${index + 1}</h3><div class="form-grid">${select('Competency', 'competencyId', data.competencies.map(c => [c.id, `${c.code} · ${c.name}`]), r.competencyId, 'required', id('competency'))}${field('Weight (%)', 'weight', r.weight ?? 100, 'required min="1" max="100" step="1"', 'number', id('weight'))}${field('Required score', 'requiredScore', r.requiredScore ?? 70, 'required min="1" max="100" step="1"', 'number', id('score'))}</div>${area('Learning objective (optional)', 'learningObjective', r.learningObjective, 'minlength="10" maxlength="2000"', id('objective'))}${area('Learning resource links (one per line)', 'learningResources', r.learningResources?.join('\n'), '', id('resources'))}${button('Remove competency', 'remove-row')}</section>`;
}
export function assignmentRow(data, index, scenarioId = '') {
  return `<section class="content-edit-row" data-content-row data-index="${index}"><h3 data-row-title>Scenario ${index + 1}</h3>${select('Approved scenario', 'scenarioIds', data.scenarios.filter(s => s.approved).map(s => [s.id, `${s.title} · ${s.code} v${s.version}`]), scenarioId, 'required', `scenario-${index}`)}<div class="inline-actions">${button('Move up', 'move-up')}${button('Move down', 'move-down')}${button('Remove scenario', 'remove-row')}</div></section>`;
}
export function frameworkOptions(data, careerId, selected = '') {
  return `<option value="">Select an approved core framework</option>${data.frameworks.filter(f => f.jobRoleId === careerId && f.approved && f.scope === 'CORE').map(f => `<option value="${e(f.id)}" ${f.id === selected ? 'selected' : ''}>${e(f.title)} · v${e(f.version)}</option>`).join('')}`;
}
export function contentDialog(data, kind, intent, source, can) {
  if (!contentSections[kind] || !can(contentSections[kind].permission)) return '';
  if (intent === 'view') {
    if (!source) return '';
    const status = ['careers', 'blueprints'].includes(kind) ? flag(source.active, 'Active', 'Inactive') : kind === 'competencies' ? '' : flag(source.approved);
    return `<dialog class="admin-modal admin-content-modal" data-admin-dialog aria-labelledby="content-dialog-title"><header><h2 id="content-dialog-title">View content</h2><button type="button" class="icon-button" data-admin-action="close-dialog" aria-label="Close dialog">×</button></header><div class="admin-modal-body"><div class="content-record-heading"><h3>${e(source.title || source.name)}</h3><p>${source.code ? `${e(source.code)} · ` : ''}${source.version ? `Version ${e(source.version)} ` : ''}${status}</p></div><div class="content-record-details"><h3>Record details</h3><p class="admin-preserve-lines">${e(recordContext(kind, source, data))}</p>${recordDetails(kind, source, data)}</div><div class="inline-actions content-form-actions"><button type="button" class="btn subtle" data-admin-action="close-dialog">Close</button></div></div></dialog>`;
  }
  const existing = source || {}, clone = intent === 'new-version', edit = intent === 'edit';
  const r = { ...existing };
  if (clone) r.version = nextContentVersion(data, kind, r);
  if (intent === 'new-definition') r.code = '';
  const selectedCareer = r.jobRoleId || data.careerId || data.careers[0]?.id || '';
  const roleSelect = kind === 'blueprints' && !can('careers.manage') ? `<input type="hidden" name="jobRoleId" value="${e(selectedCareer)}"><p>Career: ${e(careerName(data, selectedCareer))}. Use Filter by career on the content page to choose another career.</p>` : select('Career', 'jobRoleId', data.careers.map(c => [c.id, c.title]), selectedCareer, 'required');
  const singular = { careers: 'career', competencies: 'competency', frameworks: 'scoring framework', blueprints: 'assessment blueprint', scenarios: 'scenario' };
  const title = edit ? 'Edit content' : clone ? 'Create a new version' : intent === 'new-definition' ? 'Create a competency definition' : intent === 'approve' ? 'Review & approve' : intent === 'activate' ? existing.active ? 'Deactivate assessment' : 'Review & activate' : intent === 'assign' ? 'Assign assessment scenarios' : `Create ${singular[kind]}`;
  let action = 'content-save', body = '';
  if (intent === 'approve' || intent === 'activate') {
    action = intent === 'approve' ? 'content-approve' : 'content-activate';
    body = `<h3>${e(r.title)}</h3>${recordDetails(kind, r, data)}${intent === 'activate' ? `<input type="hidden" name="active" value="${!r.active}"><p>${r.active ? 'Stop new applicants from preparing this blueprint. Existing attempts retain their saved content.' : 'Activation makes this blueprint available for preparation. Configure availability after activating it.'}</p>` : '<p>Approval confirms this content is ready for use. Create a new version to change its content later.</p>'}<label class="check"><input type="checkbox" name="confirm" value="true" required><span>I have reviewed the content and confirm this change.</span></label>`;
  } else if (intent === 'assign') {
    action = 'content-assign';
    const assigned = r.scenarios?.map(s => s.scenarioId) || [];
    body = `<h3>${e(r.title)}</h3><p>Choose approved scenarios in presentation order. Cover every core competency: ${e(coreRequirements(data, r).map(id => competencyName(data, id)).join(', ') || 'Select an approved core framework first')}.</p><div data-content-rows="assignment">${(assigned.length ? assigned : ['']).map((id, i) => assignmentRow(data, i, id)).join('')}</div>${button('Add scenario', 'add-row')}<p>Contextual frameworks may require additional scenarios. Existing interview snapshots remain unchanged.</p><label class="check"><input type="checkbox" name="confirm" value="true" required><span>I confirm this order and competency coverage.</span></label>`;
  } else if (kind === 'careers') {
    body = field('Career title', 'title', r.title, 'required minlength="2" maxlength="200"') + area('Description', 'description', r.description, 'required minlength="5" maxlength="4000"') + yesNo('Visible to applicants', 'active', edit && r.active) + choices('Industries (choose 1–10)', 'industryIds', data.industries, r.industries?.map(i => i.industryId)) + '<p>An active career appears in Explore careers. Its assessment still needs approved content and availability.</p>';
  } else if (kind === 'competencies') {
    body = field('Competency code', 'code', r.code, 'required pattern="[A-Z0-9_-]+" maxlength="60"') + field('Competency name', 'name', r.name, 'required minlength="3" maxlength="200"') + area('Definition', 'description', r.description, 'required minlength="5" maxlength="4000"');
  } else if (kind === 'frameworks') {
    body = `<div class="form-grid">${roleSelect}${field('Framework title', 'title', r.title, 'required minlength="3" maxlength="200"')}${field('Version', 'version', r.version || nextContentVersion(data, kind, { jobRoleId: selectedCareer }), 'required min="1" step="1"', 'number')}${select('Framework scope', 'scope', ['CORE', 'INDUSTRY', 'COMPANY', 'COURSE'].map(s => [s, s === 'CORE' ? 'Core career skills' : s === 'COURSE' ? 'Course / discipline context' : `${s[0]}${s.slice(1).toLowerCase()} context`]), r.scope || 'CORE', 'required')}</div><div data-scope="INDUSTRY">${select('Industry', 'industryId', data.industries.map(i => [i.id, i.name]), r.industryId)}</div><div data-scope="COMPANY">${select('Company', 'companyId', data.companies.map(c => [c.id, c.name]), r.companyId)}</div><div data-scope="COURSE">${field('Course or discipline', 'courseName', r.courseName, 'minlength="2" maxlength="200"')}</div><p>Weights must total 100. Scores and learning recommendations are reviewed before approval.</p><div data-content-rows="framework">${(r.competencies?.length ? r.competencies : [{}]).map((c, i) => frameworkRow(data, i, c)).join('')}</div><p data-rubric-total role="status"></p>${button('Add competency', 'add-row')}<p>This framework will be saved as a draft. Review and approve it from the list.</p>`;
  } else if (kind === 'blueprints') {
    const policy = r.interactionPolicy || {};
    body = `<div class="form-grid">${roleSelect}<div class="field"><label for="frameworkId">Approved core framework</label><select id="frameworkId" name="frameworkId" required>${frameworkOptions(data, selectedCareer, r.frameworkId)}</select></div>${field('Blueprint title', 'title', r.title, 'required minlength="3" maxlength="200"')}${field('Version', 'version', r.version || nextContentVersion(data, kind, { jobRoleId: selectedCareer }), 'required min="1" step="1"', 'number')}${field('Duration (minutes)', 'durationMinutes', r.durationMinutes || 10, 'required min="10" max="240" step="1"', 'number')}${field('Interview language', 'language', policy.language || 'en', 'required minlength="2" maxlength="20"')}${yesNo('Allow typed answers', 'allowText', policy.allowText !== false)}${yesNo('Require authenticated identity', 'requiresAuthenticatedIdentity', r.requiresAuthenticatedIdentity)}${yesNo('Require authenticated academic evidence', 'requiresAuthenticatedAcademic', r.requiresAuthenticatedAcademic)}</div>${area('Applicant instructions', 'instructions', r.instructions, 'required minlength="10" maxlength="4000"')}${area('Camera and microphone purpose', 'cameraPurpose', policy.cameraPurpose || 'Camera and microphone checks are required. Camera preview stays on the applicant’s device; no video is recorded or uploaded.', 'required minlength="10" maxlength="1000"')}${area('Device and accommodation guidance', 'accommodationInstructions', policy.accommodationInstructions || 'Contact your assessment provider if the required camera or microphone is unavailable. Text input does not waive device requirements.', 'required minlength="10" maxlength="1000"')}<p>This blueprint starts inactive. Approve and assign its scenarios before activation. Configure supervision, equipment and delivery in Assessment availability.</p>`;
  } else if (kind === 'scenarios') {
    body = `<div class="form-grid">${field('Scenario code', 'code', r.code, 'required pattern="[A-Z0-9_-]+" maxlength="60"')}${field('Version', 'version', r.version || 1, 'required min="1" step="1"', 'number')}${field('Scenario title', 'title', r.title, 'required minlength="3" maxlength="200"')}${field('Maximum follow-ups', 'maxFollowups', r.maxFollowups ?? 2, 'required min="0" max="3" step="1"', 'number')}</div>${area('Question shown to the applicant', 'prompt', r.prompt, 'required minlength="20" maxlength="6000"')}${area('Private evaluation criteria', 'evaluationCriteria', r.evaluationCriteria, 'required minlength="20" maxlength="6000"')}${choices('Assessed competencies (choose 1–30)', 'competencyIds', data.competencies, r.competencyIds, c => `${c.code} · ${c.name}`)}<p>Saved as a draft. Review and approve it before assigning it to a blueprint.</p>`;
  }
  return `<dialog class="admin-modal admin-content-modal" data-admin-dialog aria-labelledby="content-dialog-title"><header><h2 id="content-dialog-title">${e(title)}</h2><button type="button" class="icon-button" data-admin-action="close-dialog" aria-label="Close dialog">×</button></header><div class="admin-modal-body"><div id="admin-dialog-error" class="admin-error" role="alert" tabindex="-1" hidden></div><form data-admin-form="${action}" data-kind="${kind}" data-id="${edit || ['approve', 'activate', 'assign'].includes(intent) ? e(r.id) : ''}"><input type="hidden" name="kind" value="${kind}"><fieldset>${body}<div class="inline-actions content-form-actions"><button class="btn primary" data-submit-label="${intent === 'assign' ? 'Save scenario order' : intent === 'approve' ? 'Approve content' : intent === 'activate' ? 'Confirm activation change' : 'Save content'}">${intent === 'assign' ? 'Save scenario order' : intent === 'approve' ? 'Approve content' : intent === 'activate' ? 'Confirm activation change' : 'Save content'}</button><button type="button" class="btn subtle" data-admin-action="close-dialog">Cancel</button></div></fieldset></form></div></dialog>`;
}
