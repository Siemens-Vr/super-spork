import { escapeHtml as e } from '../components/html.js';
const list = rows => `<ul>${rows.map(row => `<li>${e(row)}</li>`).join('')}</ul>`;
export function courseCard(course, icon = (_name) => '') {
  const modules = Array.isArray(course.modules) ? course.modules : [];
  const outlineId = `course-outline-${course.slug}`;
  const fee = course.feeAmountMinor == null ? '' : `${e(course.currency)} ${(course.feeAmountMinor / 100).toLocaleString('en-KE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  return `<article class="direct-course course-outline" id="course-${e(course.slug)}">
    <div class="course-card-top"><span class="course-card-icon" aria-hidden="true">${icon(({ 'engineering-fundamentals': 'book', 'safety-and-professional-practice': 'shield', 'plc-programming-fundamentals': 'cpu', 'python-for-industrial-applications': 'code', 'sensors-and-actuators': 'activity' })[course.slug] || 'book')}</span><span class="badge">${e(course.level === 'BEGINNER' ? 'Beginner' : course.level)}</span></div>
    <div class="course-card-copy"><h3>${e(course.title)}</h3><p>${e(course.summary)}</p></div>
    <dl class="course-card-details"><div><dt>Career</dt><dd>${e(course.jobRole.title)}</dd></div><div><dt>Skill</dt><dd>${e(course.competency.name)}</dd></div></dl>
    ${fee ? `<p class="course-card-fee"><strong>${fee}</strong></p>` : ''}
    ${course._count.sessions ? `<a class="course-session-link" href="#training-dates">Browse upcoming training dates (${course._count.sessions})</a>` : ''}
    <div class="course-card-footer"><span class="course-card-duration">${icon('clock')}<span><strong>${e(course.durationHours)} hours</strong><span>Trainer-led</span></span></span><button type="button" class="btn subtle course-outline-trigger" data-course-outline="${e(outlineId)}" aria-haspopup="dialog" aria-controls="${e(outlineId)}"><span>Explore course outline</span>${icon('arrow')}</button></div>
    <dialog id="${e(outlineId)}" class="course-outline-dialog" aria-labelledby="${e(outlineId)}-title">
      <header class="course-outline-dialog-header"><div><span class="eyebrow">Course outline</span><h2 id="${e(outlineId)}-title">${e(course.title)}</h2><div class="course-outline-meta"><span class="badge">${e(course.level === 'BEGINNER' ? 'Beginner' : course.level)}</span><span>${icon('clock')}${e(course.durationHours)} guided hours</span><span>${modules.length} ${modules.length === 1 ? 'module' : 'modules'}</span></div></div><button type="button" class="course-outline-close" data-course-outline-close aria-label="Close course outline" autofocus>×</button></header>
      <div class="course-outline-tabs" role="tablist" aria-label="Course outline sections">${[['overview', 'Overview'], ['modules', 'Modules'], ['project', 'Project & completion']].map(([key, label], i) => `<button type="button" role="tab" id="${e(outlineId)}-tab-${key}" data-course-outline-tab="${key}" aria-controls="${e(outlineId)}-panel-${key}" aria-selected="${i === 0}" tabindex="${i === 0 ? '0' : '-1'}">${label}</button>`).join('')}</div>
      <div class="course-outline-dialog-body">
        <section class="course-outline-panel" id="${e(outlineId)}-panel-overview" role="tabpanel" aria-labelledby="${e(outlineId)}-tab-overview" tabindex="0" data-course-outline-panel="overview">
          <p class="course-overview-summary">${e(course.summary)}</p>
          <h3>What you will learn</h3><ul class="course-outcomes">${course.outcomes.map(outcome => `<li>${icon('check')}<span>${e(outcome)}</span></li>`).join('')}</ul>
          <div class="course-readiness"><section><h3>${icon('shield')}Before you start</h3>${list(course.prerequisites)}</section><section><h3>${icon('settings')}Equipment and materials</h3>${list(course.equipment)}</section></div>
        </section>
        <section class="course-outline-panel" id="${e(outlineId)}-panel-modules" role="tabpanel" aria-labelledby="${e(outlineId)}-tab-modules" tabindex="0" data-course-outline-panel="modules" hidden>
          <div class="course-module-list">${modules.map((module, i) => { const topics = Array.isArray(module.topics) ? module.topics : []; return `<details class="course-module" name="${e(outlineId)}-modules"><summary><span class="course-module-number">${String(i + 1).padStart(2, '0')}</span><span class="course-module-heading"><strong>${e(module.title)}</strong><small>${topics.length} ${topics.length === 1 ? 'topic' : 'topics'}</small></span><span class="course-module-chevron">${icon('arrow')}</span></summary><div class="course-module-body">${list(topics)}<div class="course-practical-activity"><strong>Practical activity</strong><p>${e(module.activity)}</p></div></div></details>`; }).join('')}</div>
        </section>
        <section class="course-outline-panel" id="${e(outlineId)}-panel-project" role="tabpanel" aria-labelledby="${e(outlineId)}-tab-project" tabindex="0" data-course-outline-panel="project" hidden>
          <div class="course-project"><span class="course-project-icon">${icon('file')}</span><div><h3>Practical project</h3><p>${e(course.practicalProject)}</p></div></div>
          <div class="course-completion"><h3>${icon('check')}Completion</h3><p>${e(course.completionCriteria)}</p></div>
        </section>
      </div>
    </dialog>
  </article>`;
}
