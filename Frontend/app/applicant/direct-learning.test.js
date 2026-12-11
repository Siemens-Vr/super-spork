import test from 'node:test';
import assert from 'node:assert/strict';
import { createDirectLearningStore } from '../../context/direct-learning.js';
import { directLearningView } from '../../context/direct-learning-views.js';
import { createProfileStore } from '../../context/profile.js';
const catalogue = { items: [{ id: 'session', title: '<script>bad</script>', startsAt: '2027-01-20T09:00:00Z', endsAt: '2027-01-20T10:00:00Z', capacity: 10, _count: { enrollments: 1 }, skill: { competency: { name: 'Software' }, trainer: { user: { legalName: 'Teacher' } } } }], total: 1, page: 1 };
const client = overrides => ({ me: async () => ({ id: 'student' }), request: async path => path === '/training/mine' ? [] : path.startsWith('/training/courses') ? {items:[],total:0,page:1} : catalogue, ...overrides });
test('learners without bookings can browse and submit payment with no assessment calls', async () => {
  const calls = [];
  const store = createDirectLearningStore({ client: client({ request: async (path, options) => { calls.push([path, options]); return path === '/training/mine' ? [] : path.startsWith('/training/courses') ? {items:[],total:0,page:1} : catalogue; } }) });
  await store.load('student');
  assert.equal(store.snapshot().status, 'ready');
  assert.equal(await store.request('session', 'payment-ref'), true);
  const submitted = calls.find(([path]) => path.endsWith('/request'));
  assert.deepEqual(submitted, ['/training/sessions/session/request', { method: 'POST', body: { reference: 'payment-ref' } }]);
  assert.ok(calls.every(([path]) => path.startsWith('/training')));
  assert.match(store.snapshot().notice, /after payment verification/);
});
test('late data cannot survive a change of signed-in applicant', async () => {
  const promises = [];
  const second = createDirectLearningStore({ client: client({ request: () => new Promise(r => promises.push(r)) }) });
  const loading = second.load('student'); second.reset();
  promises[0](catalogue); promises[1]([]); promises[2]({items:[],total:0,page:1}); await loading;
  assert.equal(second.snapshot().catalogue.items.length, 0);
});
test('failed payment requests preserve the reference and mismatched cookie accounts cannot submit', async () => {
  let posts = 0, unauthorized = 0;
  const api = client({ request: async (path, options) => { if (options) { posts++; throw new Error('Payment unavailable'); } return path === '/training/mine' ? [] : path.startsWith('/training/courses') ? {items:[],total:0,page:1} : catalogue; } });
  const store = createDirectLearningStore({ client: api, onUnauthorized: () => unauthorized++ });
  await store.load('student');
  assert.equal(await store.request('session', 'keep-this'), false);
  assert.equal(store.snapshot().drafts.session, 'keep-this');
  assert.equal(store.snapshot().busy, false);
  api.me = async () => ({ id: 'another-account' });
  await store.request('session', 'blocked');
  assert.equal(posts, 1); assert.equal(unauthorized, 1); assert.equal(store.snapshot().owner, '');
});
test('catalogue escapes content and unpaid requests do not present learning access', async () => {
  const store = createDirectLearningStore({ client: client() }); await store.load('student');
  let html = directLearningView(store.snapshot());
  assert.match(html, /&lt;script&gt;/); assert.doesNotMatch(html, /<script>/);
  assert.match(html, /Submit payment reference/);
  store.snapshot().mine = [{ session: { id: 'session', title: 'Course', startsAt: '2027-01-20T09:00:00Z', endsAt: '2027-01-20T10:00:00Z', competency: 'Software' }, assignment: null }];
  html = directLearningView(store.snapshot());
  assert.match(html, /Update payment reference/); assert.match(html, /Awaiting verification/); assert.doesNotMatch(html, /Venue \/ meeting link:/);
});
test('profile saves studying as a nullable boolean, preserving a false answer', async () => {
  let sent;
  const data = { id: 'student', legalName: 'Name', profile: { country: 'KE', discipline: 'CS' } };
  const store = createProfileStore({ client: { applicantProfile: async () => data, applicantOnboarding: async () => ({}), updateApplicantProfile: async body => { sent = body; return data; } } });
  await store.load('student');
  for (const [value, expected] of [['true', true], ['false', false], ['', null]]) {
    await store.save({ legalName: 'Name', phone: '0712345678', country: 'KE', discipline: 'CS', currentlyStudying: value });
    assert.equal(sent.currentlyStudying, expected);
  }
});

test('seeded course outlines remain browsable before dates or payment exist', async () => {
  const course = { id:'course', slug:'plc-programming-fundamentals', title:'PLC <fundamentals>', summary:'Learn using simulation.', level:'BEGINNER', durationHours:8, feeAmountMinor:null, currency:'KES', outcomes:['Build ladder logic'], prerequisites:['No prior assessment required'], equipment:['Computer'], modules:[{title:'Logic basics',topics:['Inputs & outputs'],activity:'Build a simulated control.'}], practicalProject:'A simulated conveyor', completionCriteria:'Trainer reviews the project.', competency:{name:'Problem solving'}, jobRole:{title:'PLC Programmer'}, _count:{sessions:0} };
  const store = createDirectLearningStore({client:client({ request:async path => path.startsWith('/training/courses') ? {items:[course],total:1,page:1} : path === '/training/mine' ? [] : {items:[],total:0,page:1} })});
  await store.load('student');
  const html=directLearningView(store.snapshot());
  assert.match(html,/PLC &lt;fundamentals&gt;/);assert.doesNotMatch(html,/Fee to be confirmed|Training dates coming soon/);assert.match(html,/Explore course outline/);assert.match(html,/Practical project/);assert.match(html,/Inputs &amp; outputs/);
  assert.doesNotMatch(html,/data-direct-form="request"/);
});
test('course search and paging use the catalogue endpoint alongside session search', async () => {
  const calls=[];
  const store=createDirectLearningStore({client:client({request:async path=>{calls.push(path);return path === '/training/mine' ? [] : {items:[],total:50,page:2};}})});
  await store.load('student');await store.load('student',true,'PLC & safety',2);
  assert.ok(calls.includes('/training/courses?search=PLC+%26+safety&page=2&pageSize=4'));
  const html=directLearningView(store.snapshot());assert.doesNotMatch(html,/data-direct-action="next" disabled/);
});

test('four-course pagination keeps the fifth course reachable and stops at the last page', async () => {
  const store=createDirectLearningStore({client:client({request:async path=>path === '/training/mine' ? [] : path.startsWith('/training/courses') ? {items:[],total:5} : {items:[],total:0}})});
  await store.load('student');
  assert.doesNotMatch(directLearningView(store.snapshot()), /data-direct-action="next" disabled/);
  await store.load('student',true,'',2);
  const html=directLearningView(store.snapshot());
  assert.match(html,/data-direct-action="next" disabled/);
  assert.doesNotMatch(html,/data-direct-action="previous" disabled/);
});
