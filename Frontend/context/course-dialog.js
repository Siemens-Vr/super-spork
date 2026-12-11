export function createCourseOutlineDialogs() {
  let dialog = null, trigger = null, oldOverflow = '';
  function finish(restore = true) {
    if (!dialog) return;
    dialog = null;
    document.body.style.overflow = oldOverflow;
    if (restore && trigger?.isConnected) trigger.focus({ preventScroll: true });
    trigger = null;
  }
  function close(restore = true) {
    if (!dialog) return;
    const current = dialog;
    finish(restore);
    current.close();
  }
  function selectTab(tab, focus = true) {
    if (!dialog?.contains(tab)) return;
    const key = tab.dataset.courseOutlineTab;
    for (const button of dialog.querySelectorAll('[data-course-outline-tab]')) {
      const selected = button === tab;
      button.setAttribute('aria-selected', String(selected));
      button.tabIndex = selected ? 0 : -1;
    }
    for (const panel of dialog.querySelectorAll('[data-course-outline-panel]')) panel.hidden = panel.dataset.courseOutlinePanel !== key;
    dialog.querySelector('.course-outline-dialog-body').scrollTop = 0;
    if (focus) tab.focus({ preventScroll: true });
  }
  document.addEventListener('keydown', event => {
    const tab = event.target.closest('[data-course-outline-tab]');
    if (!dialog?.contains(tab) || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const tabs = [...dialog.querySelectorAll('[data-course-outline-tab]')];
    const step = event.key === 'ArrowLeft' ? -1 : 1;
    const index = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : (tabs.indexOf(tab) + step + tabs.length) % tabs.length;
    selectTab(tabs[index]);
  });
  document.addEventListener('click', event => {
    const source = event.target.closest('[data-course-outline]');
    if (source) {
      const next = document.getElementById(source.dataset.courseOutline);
      if (!next?.matches('dialog.course-outline-dialog')) return;
      close(false);
      dialog = next; trigger = source;
      oldOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      next.addEventListener('close', () => { if (dialog === next && !next.open) finish(); }, { once: true });
      selectTab(next.querySelector('[data-course-outline-tab]'), false);
      for (const module of next.querySelectorAll('.course-module')) module.open = false;
      next.showModal();
      next.querySelector('.course-outline-dialog-body').scrollTop = 0;
      return;
    }
    if (!dialog) return;
    const tab = event.target.closest('[data-course-outline-tab]');
    if (tab && dialog.contains(tab)) selectTab(tab);
    else if (event.target.closest('[data-course-outline-close]')) close();
    else if (event.target === dialog) {
      const bounds = dialog.getBoundingClientRect();
      if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) close();
    }
  });
  return { reset: () => close(false) };
}
