// Exercise the browser save helper with controlled responses and a disposable wiki.
import { tempWiki } from './helpers.js';
import { world, settings } from '../dev/world.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';

// Just enough of a page for the shared helpers to load. The frame around the page says the messages.
globalThis.document = { querySelector: () => ({}) };
after(() => { delete globalThis.document; });
const { putJson, frame } = await import('../public/shared.js');
const data = await import('../public/data.js');
const summary = { vaultName: 'Test', demo: false, canEdit: true, tags: [], openTaskCount: 0,
  calendar: { dayZero: null, periods: [] }, notes: [], tree: { folders: [], notes: [] }, wanted: [], readErrors: [], colorWords: {}, version: 1, boot: 'client' };
const joined = { cast: { people: [], relationships: [], gaps: [] }, magic: null, version: 1, boot: 'client' };

test('a second task or pair save can use the comparison fields from the first', async t => {
  const wiki = await tempWiki(world(), settings);
  t.after(wiki.stop);
  const fetch = globalThis.fetch;
  t.mock.method(globalThis, 'fetch', (url, options) => fetch(wiki.base + url, options));
  const task = wiki.vault.tasks.find(t => t.raw === '- [ ] Identify the extra passenger');
  const done = await putJson('/api/task', { id: task.id, raw: task.raw, scope: task.scope, action: 'done' });
  assert.ok(done.ok, done.error);
  const reopened = await putJson('/api/task', { id: task.id, raw: done.raw, scope: done.scope, action: 'reopen' });
  assert.equal(reopened.raw, task.raw);

  const pair = wiki.vault.magic.pairs.find(p => p.status === 'unreviewed');
  const target = { id: pair.source.id, key: pair.key, note: '' };
  const marked = await putJson('/api/pair', { ...target, expected: pair.expected, status: 'reviewed' });
  assert.ok(marked.ok, marked.error);
  const cleared = await putJson('/api/pair', { ...target, expected: marked.raw, status: 'unreviewed' });
  assert.equal(cleared.raw, pair.expected);
});

test('a broken connection or malformed success response is unconfirmed', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => { throw Error('disconnected'); });
  for (const response of [null, new Response(''), Response.json({}), Response.json({ status: 'changed' })]) {
    if (response) fetch.mock.mockImplementation(async () => response);
    const result = await putJson('/api/bullet', {});
    assert.equal(result.ok, false);
    assert.equal(result.reached, false);
    assert.match(result.error, /Check the note/);
  }
});

test('rejected or overlapping saves leave the draft alone', async (t) => {
  let cleared = false;
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ error: 'Keep this draft' }, { status: 409 }));
  const attempt = () => data.save('/api/pair-fields', {}, { onSaved: () => { cleared = true; } });
  const first = attempt();
  assert.equal(data.isSaving(), true);
  assert.match((await attempt()).error, /in progress/);
  assert.equal((await first).error, 'Keep this draft');
  assert.equal(fetch.mock.callCount(), 1);
  assert.equal(cleared, false);
  assert.equal(data.isSaving(), false);
});

test('source and task editors cannot accept success without the next comparison fields', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({ status: 'saved' }));
  for (const route of ['source', 'task']) {
    const result = await putJson('/api/' + route, {});
    assert.equal(result.reached, false);
    assert.match(result.error, /Check the note/);
  }
});

test('a successful PUT followed by a failed redraw is still saved', async (t) => {
  t.mock.method(console, 'error', () => {});
  t.mock.method(globalThis, 'setTimeout', () => 0);
  t.mock.method(globalThis, 'fetch', async (_, options) =>
    options?.method === 'PUT' ? Response.json({ status: 'saved', rev: 'a'.repeat(64), raw: '- [x] Done', scope: 'after' }) : Response.json({}, { status: 503 }));
  let cleared = false;
  const said = [];
  t.mock.method(frame, 'say', (message) => said.push(message));
  const result = await data.save('/api/task', {}, { onSaved: () => { cleared = true; } });
  assert.equal(result.ok, true);
  assert.equal(cleared, true);
  assert.equal(result.kind, 'saved-stale');
  assert.equal(said.length, 1);
  assert.equal(said[0].tone, 'warning');
  assert.match(`${said[0].title}${said[0].description ?? ''}`, /Saved.*refresh/);
});

test('index and world are published together, including after a server restart', async (t) => {
  const payloads = [
    { ...summary, boot: 'old' }, { ...joined, boot: 'new' },
    { ...summary, version: 2, boot: 'new' }, { ...joined, version: 2, boot: 'new' },
  ];
  t.mock.method(globalThis, 'fetch', async () => Response.json(payloads.shift()));
  await data.refreshData();
  assert.equal(data.index.boot, 'new');
  assert.equal(data.index.version, 2);
  assert.equal(data.world.version, 2);
  assert.equal(payloads.length, 0);
});

test('a saved status alone cannot confirm a write or supply Undo comparisons', async (t) => {
  const rev = 'a'.repeat(64);
  for (const [route, extra] of [
    ['bullet', {}], ['source', { rev: '' }], ['pair', { rev }], ['undo', {}],
    ['task', { rev, scope: 'x', raw: '' }], ['note-bullet', { rev, line: -1 }], ['note-bullet', { rev, line: 0 }],
    ['colors', { rev, warning: [] }], ['ability', { rev, change: 3 }],
  ]) {
    const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ status: 'saved', ...extra }));
    const result = await putJson('/api/' + route, { action: 'below' });
    fetch.mock.restore();
    assert.equal(result.ok, false, route);
    assert.equal(result.kind, 'unconfirmed');
  }
});

test('a local callback failure cannot turn a committed save into a retry', async (t) => {
  t.mock.method(console, 'error', () => {});
  t.mock.method(globalThis, 'setTimeout', () => 0);
  t.mock.method(globalThis, 'fetch', async url => Response.json(url === '/api/bullet'
    ? { status: 'saved', rev: 'a'.repeat(64) } : { ...summary, ...joined }));
  const result = await data.save('/api/bullet', {}, { onSaved() { throw Error('detached view'); } });
  assert.equal(result.ok, true);
  assert.match(result.warning, /Saved/);
  assert.equal(data.isSaving(), false);
});

test('save outcomes distinguish recovery, refusal, stale data and unknown commit state', async t => {
  const fetch = t.mock.method(globalThis, 'fetch');
  for (const [code, status, kind] of [
    [500, 'backup-failed', 'recovery'], [409, 'bad-copy', 'recovery'],
    [409, 'breaks-ladder', 'refused'], [409, 'changed', 'conflict'], [404, 'gone', 'missing'],
    [500, undefined, 'unconfirmed'], [409, 'saved', 'unconfirmed'],
  ]) {
    fetch.mock.mockImplementation(async () => Response.json({ status, error: 'message' }, { status: code }));
    const reply = await putJson('/api/milestone', {});
    assert.equal(reply.kind, kind);
    assert.equal(reply.code, code);
    assert.equal(reply.ok, false);
    if (kind !== 'unconfirmed') assert.equal(reply.error, 'message');
  }
  const reply = await putJson('/api/bullet', { value: 1n });
  assert.equal(reply.kind, 'unexpected');
  assert.equal(fetch.mock.callCount(), 7);
});

test('a draft submission captures the payload before waiting, settles before refresh and releases the lock', async t => {
  const { DraftBook } = await import('../public/drafts.js');
  const book = new DraftBook('bullet', v => v.text);
  const draft = book.create('Mira', { scope: 'scope' }, { text: '' });
  draft.update({ text: 'sent' });
  let finish;
  const wait = new Promise(resolve => { finish = resolve; });
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls.push(url);
    if (options?.method === 'PUT') {
      await wait;
      assert.equal(JSON.parse(options.body).text, 'sent');
      return Response.json({ status: 'saved', rev: 'a'.repeat(64) });
    }
    assert.equal(draft.pending, false);
    assert.equal(data.isSaving(), true);
    return Response.json({ ...summary, ...joined });
  });
  const attempt = () => data.save('/api/bullet', draft.value, { draft });
  const job = attempt();
  assert.equal(draft.pending, true);
  assert.equal(data.isSubmitting(), true);
  assert.equal((await attempt()).kind, 'busy');
  draft.update({ text: 'later' });
  finish();
  assert.equal((await job).ok, true);
  assert.deepEqual(calls, ['/api/bullet', '/api/index', '/api/world']);
  assert.equal(data.isSaving(), false);
  assert.equal(draft.copy(), 'later');
  assert.equal(draft.failure.kind, 'changed-input');
  draft.discard();
  assert.equal((await attempt()).kind, 'unexpected');
  assert.equal(calls.length, 3);
});
