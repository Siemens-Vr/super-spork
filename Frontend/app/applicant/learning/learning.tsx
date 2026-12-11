import styles from './learning.module.css';
import type { PageContext } from '../page-context';
import { directLearningView } from '../../../context/direct-learning-views.js';
import { connectedLearning } from '../../../context/assessment-views.js';
import { learningSection, learningSectionUrl } from '../../../context/learning-sections.js';

export const learning = (context: PageContext): string => {
  const section = learningSection(context.routeParams);
  const courses = section === 'courses';
  const direct = context.directLearningState as { busy?: boolean; status?: string } | undefined;
  const plan = context.learningState as { busy?: boolean; status?: string } | undefined;
  const busy = courses ? direct?.busy || direct?.status === 'loading' : plan?.busy || plan?.status === 'loading';
  return `<section class="${styles.page}">
    <div class="page-heading learning-page-heading"><div><div class="eyebrow">YOUR SKILLS. YOUR NEXT STEP.</div><h1>Learning & training</h1><p>Build skills for your next step. Students and graduates can join training before taking an assessment.</p></div><button type="button" class="btn subtle" ${courses ? 'data-direct-action="refresh"' : 'data-learning-action="reload"'} ${busy ? 'disabled' : ''}>${context.icon('refresh')}<span>${courses ? 'Refresh training' : 'Refresh learning path'}</span></button></div>
    <nav class="learning-tabs" aria-label="Learning sections">
      <a href="${context.escape(learningSectionUrl('courses', context.routeParams))}" ${courses ? 'aria-current="page"' : ''}>${context.icon('book')}<span>Courses</span></a>
      <a href="${context.escape(learningSectionUrl('assessment', context.routeParams))}" ${!courses ? 'aria-current="page"' : ''}>${context.icon('chart')}<span>Assessment learning path</span></a>
    </nav>
    <div class="learning-section" aria-label="${courses ? 'Courses' : 'Assessment learning path'}">${courses ? directLearningView(context.directLearningState, context.icon) : connectedLearning(context)}</div>
  </section>`;
};
