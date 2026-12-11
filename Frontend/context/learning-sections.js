export function learningSection(params) {
  const view = params.get('view');
  if (view === 'courses') return 'courses';
  return view === 'assessment' || params.get('booking') ? 'assessment' : 'courses';
}

export function learningSectionUrl(section, params) {
  const query = new URLSearchParams({ view: section });
  const booking = params.get('booking');
  if (booking) query.set('booking', booking);
  return `/learning?${query}`;
}
