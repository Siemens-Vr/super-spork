export const COURSES_PER_PAGE = 4;

// Direct learning never depends on bookings, qualifications or assessment results.
export function createDirectLearningStore({ client, onChange = () => {}, onUnauthorized = () => {} }) {
  const empty = () => ({ owner: '', status: 'idle', catalogue: { items: [], total: 0, page: 1 }, courses: { items: [], total: 0, page: 1 }, mine: [], search: '', page: 1, busy: false, error: '', notice: '', drafts: {} });
  let state = empty(), version = 0;
  const fail = error => { state.error = error.message || 'Unable to load training. Please try again.'; if (error.status === 401) onUnauthorized(); };
  const store = {
    snapshot: () => state,
    reset() { version++; state = empty(); },
    draft(id, value) { state.drafts[id] = value; },
    async load(owner, force = false, search = state.search, page = state.page) {
      if (!owner) return;
      if (owner !== state.owner) { store.reset(); state.owner = owner; search = ''; page = 1; }
      if (state.busy || (state.status === 'loading' && !force) || (!force && state.status !== 'idle')) return;
      const v = ++version;
      state = { ...state, status: 'loading', search, page, error: '' };
      // Caller renders loading; completion triggers a render without recursive loads.
      try {
        const [catalogue, mine, courses] = await Promise.all([
          client.request('/training?' + new URLSearchParams({ search, page })), client.request('/training/mine'), client.request('/training/courses?' + new URLSearchParams({ search, page, pageSize: COURSES_PER_PAGE })),
        ]);
        if (v !== version) return;
        state = { ...state, status: 'ready', catalogue, mine, courses };
      } catch (error) { if (v !== version) return; state.status = 'error'; fail(error); }
      onChange();
    },
    async request(sessionId, reference) {
      if (state.busy || state.status !== 'ready') return false;
      const owner = state.owner, v = version;
      state.busy = true; state.error = ''; state.notice = ''; state.drafts[sessionId] = reference; onChange();
      try {
        const principal = await client.me();
        if (v !== version) return false;
        if (principal.id !== owner) { store.reset(); onUnauthorized(); onChange(); return false; }
        await client.request(`/training/sessions/${encodeURIComponent(sessionId)}/request`, { method: 'POST', body: { reference } });
        if (v !== version) return false;
        state.busy = false;
        state.notice = 'Payment reference submitted. Your place and training access are confirmed after payment verification.';
        delete state.drafts[sessionId];
        await store.load(owner, true);
        return true;
      } catch (error) { if (v === version) fail(error); return false; }
      finally { if (state.owner === owner && (v === version || !state.busy)) { state.busy = false; onChange(); } }
    },
  };
  return store;
}
