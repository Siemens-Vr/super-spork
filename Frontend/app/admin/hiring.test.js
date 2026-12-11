import test from 'node:test';
import assert from 'node:assert/strict';
import { createHiringWorkspace } from './hiring.js';

const flush = () => new Promise(resolve => setImmediate(resolve));
const first = { id: 'failed-round', round: 1, scheduledAt: '2026-01-01T06:00:00Z', outcome: 'FAILED', instructions: '<Private lab>' };
const row = interview => ({ id: 'assessment', target: { applicant: { legalName: '<Learner>' }, jobRole: { title: 'Automation' } }, mockInterview: interview, mockInterviewHistory: [interview, ...(interview.id === first.id ? [] : [first])] });
function setup(read = () => [row(first)], mutate = async () => {}) {
  const handlers = {}, calls = [];
  globalThis.document = { addEventListener: (name, callback) => { handlers[name] = callback; } };
  const workspace = createHiringWorkspace({ client: {
    me: async () => ({ id: 'admin' }),
    request: async (path, options) => { calls.push({ path, options }); if (options) return mutate(path, options); return { rows: read(), hasMore: false }; },
  }, onChange() {}, onAuthError() {} });
  workspace.ensure('admin', ['assessments.review']);
  return { workspace, handlers, calls };
}
function click(handlers, dataset) { handlers.click({ target: { closest: () => ({ dataset }) } }); }
async function submit(handlers, action, values) {
  const original = globalThis.FormData;
  globalThis.FormData = class { constructor() { return Object.entries(values); } };
  try { handlers.submit({ target: { closest: () => ({ dataset: { hiringForm: action, id: 'assessment' } }) }, preventDefault() {} }); await flush(); }
  finally { globalThis.FormData = original; }
}

test('failed interviews expose a retry queue and explicit retry action with escaped history', async () => {
  const { workspace, handlers, calls } = setup(); await flush();
  const html = workspace.view();
  assert.ok(html.includes('Ready for retry')); assert.ok(html.includes('Schedule retry'));
  assert.ok(html.includes('name="previousInterviewId" value="failed-round"'));
  assert.ok(html.includes('&lt;Learner&gt;')); assert.ok(!html.includes('<Learner>'));
  assert.ok(!html.includes('data-hiring-form="outcome"'));
  click(handlers, { hiring: 'stage', stage: 'RETRY' }); await flush();
  assert.ok(calls.at(-1).path.includes('stage=RETRY'));
});
test('a retry sends the failed interview ID and EAT time without overwriting its outcome', async () => {
  let current = first;
  const { workspace, handlers, calls } = setup(() => [row(current)], async () => {
    current = { id: 'second-round', round: 2, scheduledAt: '2031-01-01T06:30:00.000Z', outcome: null, instructions: 'Lab B' };
  }); await flush();
  await submit(handlers, 'retry', { previousInterviewId: first.id, scheduledAt: '2031-01-01T09:30', instructions: 'Lab B' });
  const write = calls.find(call => call.options);
  assert.equal(write.path, '/admin/hiring/interviews/assessment/retry');
  assert.equal(write.options.method, 'POST');
  assert.deepEqual(write.options.body, { previousInterviewId: first.id, scheduledAt: '2031-01-01T06:30:00.000Z', instructions: 'Lab B' });
  const html = workspace.view(); assert.ok(html.includes('Attempt 2')); assert.ok(html.includes('Interview history (2 attempts)'));
  assert.ok(html.includes('&lt;Private lab&gt;')); assert.ok(!html.includes('Schedule retry'));
});
test('outcome submissions identify the current round, and passed interviews have no retry controls', async () => {
  let current = { ...first, id: 'second-round', round: 2, outcome: null };
  const { workspace, handlers, calls } = setup(() => [row(current)], async () => { current = { ...current, outcome: 'PASSED' }; });
  await flush(); assert.ok(workspace.view().includes('name="interviewId" value="second-round"'));
  const original = globalThis.confirm; globalThis.confirm = () => true;
  try { await submit(handlers, 'outcome', { interviewId: current.id, outcome: 'PASSED' }); }
  finally { globalThis.confirm = original; }
  assert.deepEqual(calls.find(call => call.options).options.body, { interviewId: 'second-round', outcome: 'PASSED' });
  assert.ok(workspace.view().includes('Passed')); assert.ok(!workspace.view().includes('data-hiring-form="retry"'));
  assert.ok(!workspace.view().includes('data-hiring-form="schedule"'));
});
test('retry conflicts are shown without automatic replay, and reset discards private late responses', async () => {
  const { workspace, handlers, calls } = setup(undefined, async () => { throw Object.assign(new Error('Refresh the queue'), { status: 409 }); });
  await flush();
  await submit(handlers, 'retry', { previousInterviewId: first.id, scheduledAt: '2031-01-01T09:30', instructions: 'Lab B' });
  assert.ok(workspace.view().includes('Refresh the queue')); assert.equal(calls.filter(call => call.options).length, 1);
  let resolve;
  // A mutation still in flight must not restore the old administrator's rows.
  const delayed = setup(undefined, () => new Promise(done => { resolve = done; })); await flush();
  const pending = submit(delayed.handlers, 'retry', { previousInterviewId: first.id, scheduledAt: '2031-01-01T09:30', instructions: 'Lab B' });
  await Promise.resolve(); await Promise.resolve(); delayed.workspace.reset(); resolve(); await pending;
  assert.ok(!delayed.workspace.view().includes('&lt;Learner&gt;'));
  workspace.reset();
});
