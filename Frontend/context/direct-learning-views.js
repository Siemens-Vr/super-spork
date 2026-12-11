import { COURSES_PER_PAGE } from './direct-learning.js';
import { courseCard } from './course-views.js';
import { escapeHtml as e } from '../components/html.js';
const when = value => new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Nairobi' }).format(new Date(value));
export function directLearningView(state, icon = (_name) => '') {
  if (!state) return '';
  const { catalogue, mine, busy, search, page, drafts } = state;
  const courses = state.courses || { items: [], total: 0 };
  const pageTotal = Math.max(Math.ceil(catalogue.total / 24), Math.ceil(courses.total / COURSES_PER_PAGE));
  const loading = state.status === 'loading';
  const disabled = busy || loading ? 'disabled' : '';
  const enrolled = new Map(mine.map(row => [row.session.id, row]));
  return `<div class="direct-learning">
    ${state.error ? `<p class="notice" role="alert">${e(state.error)}</p>` : ''}${state.notice ? `<p class="notice" role="status">${e(state.notice)}</p>` : ''}
    <section class="course-catalogue" aria-labelledby="course-catalogue-title">
      <div class="course-catalogue-toolbar"><div class="course-catalogue-heading"><h2 id="course-catalogue-title">Browse courses</h2>${!loading && state.status !== 'error' ? `<span>${courses.total} ${courses.total === 1 ? 'course' : 'courses'}</span>` : ''}</div><form data-direct-form="search" class="course-search"><div class="course-search-field">${icon('search')}<input id="training-search" name="search" aria-label="Search course or skill" maxlength="100" placeholder="Search course or skill" value="${e(search)}"></div><button class="btn primary" ${disabled}>Search</button></form></div>
      ${loading ? '<p role="status">Loading training…</p>' : ''}
      <div class="direct-learning-grid course-catalogue-grid">${courses.items.map(course => courseCard(course, icon)).join('') || (!loading && state.status !== 'error' ? `<p>${page > 1 ? 'No courses on this page. Use Previous to see earlier results.' : search ? 'No courses match your search.' : 'Course outlines will appear here once published.'}</p>` : '')}</div>
      <nav class="direct-pagination" aria-label="Course and training pages"><button type="button" class="btn subtle" data-direct-action="previous" ${page <= 1 || busy || loading ? 'disabled' : ''}>${icon('arrow')}<span>Previous</span></button><span>Page <strong>${page}</strong> of ${Math.max(1, pageTotal)}</span><button type="button" class="btn subtle" data-direct-action="next" ${page >= pageTotal || busy || loading ? 'disabled' : ''}><span>Next</span>${icon('arrow')}</button></nav>
      <section class="course-schedule ${!catalogue.items.length ? 'is-empty' : ''}" aria-labelledby="training-dates"><div class="course-schedule-heading">${icon('calendar')}<h3 id="training-dates" class="course-dates-heading">Upcoming training dates</h3></div>
      <div class="direct-learning-grid">${catalogue.items.map(session => {
        const request = enrolled.get(session.id), remaining = Math.max(0, session.capacity - session._count.enrollments);
        return `<article class="direct-course"><span class="badge">${e(session.skill.competency.name)}</span><h3>${e(session.title)}</h3>${session.course ? `<p>Course: ${e(session.course.title)}</p>` : ''}<p>With ${e(session.skill.trainer.user.legalName)}</p><p>${when(session.startsAt)} – ${when(session.endsAt)} EAT</p><p>${remaining} ${remaining === 1 ? 'place' : 'places'} available</p>
          ${request?.assignmentId ? '<p class="notice">You are enrolled in this training.</p>' : remaining ? `<form data-direct-form="request" data-session="${e(session.id)}"><fieldset ${disabled}><div class="field"><label for="payment-${e(session.id)}">Payment reference</label><input id="payment-${e(session.id)}" name="reference" value="${e(drafts[session.id] ?? request?.paymentReference ?? '')}" minlength="2" maxlength="150" required></div><button class="btn primary">${request ? 'Update payment reference' : 'Submit payment reference'}</button>${request ? '<small>Awaiting verification. Your place is confirmed after payment is verified.</small>' : ''}</fieldset></form>` : '<p>Fully booked</p>'}
        </article>`;
      }).join('') || (!loading ? `<p>${state.status === 'error' ? 'Training could not be loaded. Use Refresh training to try again.' : search ? 'No upcoming training dates match your search.' : 'No training dates are available yet. Check back for upcoming courses.'}</p>` : '')}</div>
      </section>
    </section>
    <p class="learning-note">Training completion records your learning. Assessment and any required qualification checks remain part of the recruitment process.</p>
  </div>`;
}
