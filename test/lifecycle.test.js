import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { addressOf, matchPage, sameContext, disposeAll } from '../public/navigation.js';
import { tempWiki } from './helpers.js';
import { world, settings } from '../dev/world.js';

globalThis.document = { querySelector: () => ({}) };
after(() => { delete globalThis.document; });
const data = await import('../public/data.js');
const url = path => new URL(path, 'http://localhost');

test('route parameters decode once, distinguish escaped separators, and tolerate invalid input', () => {
  const routes = [{ prefix: '/n/' }, { prefix: '/browse/' }, { path: '/open' }];
  const parse = path => addressOf(url(path));
  const note = parse("/n/A/O'Brien%20%2B%20%E9%9B%AA%23%2525#%25");
  assert.equal(matchPage(routes, note), routes[0]);
  assert.deepEqual(note.parts, ['n', 'A', "O'Brien + 雪#%25"]);
  assert.equal(note.hash, '%');
  assert.equal(parse('/n/name#%zz').hash, '');
  assert.deepEqual(parse('/browse/Group/A%2FB').parts, ['browse', 'Group', 'A/B']);
  assert.equal(parse('/review?pair=red%2Bblue').params.get('pair'), 'red+blue');
  for (const path of ['/n/%gg', '/n/', '/browse/Group', '/browse/a/b/c', '/unknown']) {
    assert.equal(matchPage(routes, parse(path)), undefined);
  }
  assert.ok(sameContext(url('/n/Test#a'), url('/n/Test#b')));
  assert.ok(!sameContext(url('/pick?from=A'), url('/pick?from=B#test')));
});

test('partial mounts can unwind once in reverse order even after a cleanup throws', t => {
  t.mock.method(console, 'error', () => {});
  const log = [];
  const stack = [({ leaving }) => log.push(leaving), () => { throw Error('failure'); }, () => log.push('last')];
  assert.equal(disposeAll(stack, true), false);
  assert.equal(disposeAll(stack, false), true);
  assert.deepEqual(log, ['last', true]);
});

const stamp = (version, boot = 'server') => ({ boot, version });
const model = version => ({
  ...stamp(version), vaultName: 'Test', demo: false, canEdit: true, tags: [], openTaskCount: 0,
  calendar: { dayZero: null, periods: [] }, notes: [], wanted: [], readErrors: [], colorWords: {}, tree: { folders: [], notes: [] },
  cast: { people: [], relationships: [], gaps: [] }, magic: null,
});
function pause() {
  let release;
  const wait = new Promise(resolve => { release = resolve; });
  return { wait, release };
}

test('all callers wait through a newer invalidation, duplicates share reads and unchanged data is not republished', async t => {
  const gates = [pause(), pause()];
  const second = pause();
  const publications = [];
  data.connect({ afterLoad: () => publications.push(data.index.version), redrawPage: async () => {}, whenSavesFinish() {} });
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async () => {
    const round = Math.floor(calls++ / 2);
    if (round === 1) second.release();
    await gates[round]?.wait;
    return Response.json(model(round === 0 ? 1 : 3));
  });
  let finished = false;
  const first = data.refreshData(stamp(1));
  first.then(() => { finished = true; });
  assert.equal(data.refreshData(stamp(3)), first);
  assert.equal(data.refreshData(stamp(2)), first);
  gates[0].release();
  await second.wait;
  assert.equal(finished, false);
  gates[1].release();
  await first;
  assert.deepEqual(publications, [1, 3]);
  await data.refreshData(stamp(3));
  assert.equal(calls, 4);
  await data.refreshData();
  assert.equal(calls, 6);
  assert.deepEqual(publications, [1, 3]);
});

test('a forced post-write read follows any older flight, and a partial or invalid pair leaves the last publication usable', async t => {
  let calls = 0;
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json(model(++calls <= 2 ? 4 : 5)));
  const a = data.refreshData();
  const b = data.refreshData(undefined, true);
  await a;
  assert.equal(data.index.version, 5);
  await b;
  assert.equal(calls, 4);
  const prior = data.index;
  for (const bad of [{}, model(4), { ...model(6), boot: undefined }, { ...model(6), version: 7 }]) {
    fetch.mock.mockImplementation(async path => Response.json(path.endsWith('index') ? model(6) : bad));
    await assert.rejects(data.refreshData());
    assert.equal(data.index, prior);
    assert.equal(data.world.version, 5);
  }
  for (const invalid of [{ tags: undefined }, { tags: [null] }, { openTaskCount: null }, { calendar: {} }, { readErrors: [null] }, { notes: [{}] }, { tree: { folders: [null], notes: [] } }]) {
    fetch.mock.mockImplementation(async () => Response.json({ ...model(6), ...invalid }));
    await assert.rejects(data.refreshData(), /Incomplete wiki data/);
    assert.equal(data.index, prior);
  }
  fetch.mock.mockImplementation(async () => Response.json(model(6)));
  await data.refreshData();
  assert.equal(data.world.version, 6);
});

test('a broken publication hook and malformed nested edits can recover at the same revision', async t => {
  const w = await tempWiki(world(), settings);
  t.after(w.stop);
  const fetch = globalThis.fetch;
  const snapshot = await (await fetch(w.base + '/api/world')).json();
  let reply = snapshot;
  t.mock.method(globalThis, 'fetch', async path => path === '/api/world' ? Response.json(reply) : fetch(w.base + path));
  let attempts = 0;
  data.connect({ afterLoad() { if (!attempts++) throw Error('sidebar failed'); }, redrawPage: async () => {}, whenSavesFinish() {} });
  const previous = data.index;
  await assert.rejects(data.refreshData(), /sidebar failed/);
  assert.equal(data.index, previous);
  for (const change of [
    m => { m.people[0].milestones = [{ raw: 'no line or section' }]; },
    m => { m.people[0].abilities = [null]; },
    m => { delete m.pairs[0].expected; },
    m => { m.statuses = [null]; },
  ]) {
    reply = structuredClone(snapshot);
    change(reply.magic);
    await assert.rejects(data.refreshData(), /Incomplete/);
    assert.equal(data.index, previous);
  }
  reply = snapshot;
  await data.refreshData();
  assert.equal(data.world.boot, w.vault.boot);
  assert.equal(attempts, 2);
});

test('late note reads cannot refill a newer cache, including after an explicit invalidation', async t => {
  const gate = pause();
  let reads = 0;
  t.mock.method(globalThis, 'fetch', async path => {
    if (!path.startsWith('/api/note')) return Response.json(model(8));
    const count = ++reads;
    if (count === 1) await gate.wait;
    return Response.json({ id: 'A', title: 'A', name: 'A', folder: '', excerpt: '', type: null, isBase: false,
      props: {}, tags: [], mtime: 0, words: 1, openTasks: 0, linkedFromCount: 0, mentionedInCount: 0,
      html: 'answer ' + count, prose: null, headings: [], propsView: [], warnings: [], tasks: [], outgoing: [],
      linkedFrom: [], mentionedIn: [], relationships: [], themes: [], obsidianUrl: '', isCharacter: false },
      { headers: { 'X-Wiki-Boot': 'server', 'X-Wiki-Version': count === 1 ? '7' : '8' } });
  });
  const old = data.loadNote('A');
  assert.equal(old, data.loadNote('A'));
  data.forgetNotes();
  await data.refreshData(stamp(8));
  const fresh = await data.loadNote('A');
  gate.release();
  assert.notEqual((await old).body.html, 'answer 1');
  assert.equal(await data.loadNote('A'), fresh);
});

test('an incomplete or mismatched note never fills the cache and retry keeps the same version', async t => {
  const w = await tempWiki({ 'Dock.md': '# Dock\nShips here.', 'Coast/Quay.md': '# Quay' });
  t.after(w.stop);
  const fetch = globalThis.fetch;
  const read = path => fetch(w.base + path);
  const bad = [null, [], { id: 'Coast/Quay' }, { outgoing: null }, { headings: [null] }, { propsView: [{}] },
    { propsView: [{ key: 'Type', items: [null] }] }, { outgoing: [null] }, { linkedFrom: [{ id: 'A', title: 'A', items: [null] }] }];
  t.mock.method(globalThis, 'fetch', async (path, options) => {
    if (!path.startsWith('/api/note') || !bad.length) return fetch(w.base + path, options);
    const res = await read(path);
    const fields = bad.shift();
    const body = !fields || Array.isArray(fields) ? fields : { ...await res.json(), ...fields };
    return Response.json(body, { headers: { 'X-Wiki-Boot': w.vault.boot, 'X-Wiki-Version': String(w.vault.version) } });
  });
  await data.refreshData();
  const version = data.index.version;
  for (let i = bad.length; i > 0; i--) await assert.rejects(data.loadNote('Dock'), /Incomplete/);
  const note = await data.loadNote('Dock');
  assert.equal(note.body.id, 'Dock');
  assert.match(note.body.html, /Ships here/);
  assert.equal((await data.loadNote('Quay')).body.id, 'Coast/Quay');
  assert.equal(data.index.version, version);
});

test('compact world and independently requested passages reconstruct all color and combo lists at the same version', async t => {
  const w = await tempWiki(world(), settings);
  t.after(w.stop);
  const get = (suffix, headers) => fetch(w.base + '/api/' + suffix, { headers });
  const full = await (await get('world')).json();
  const compact = await (await get('world', { 'X-Wiki-View': 'summary' })).json();
  for (const kind of ['colors', 'pairs', 'triples']) {
    for (const item of compact.magic[kind]) {
      assert.ok(!('elsewhere' in item));
      const res = await get('passages?key=' + encodeURIComponent(item.key));
      assert.equal(res.headers.get('x-wiki-boot'), compact.boot);
      assert.equal(Number(res.headers.get('x-wiki-version')), compact.version);
      Object.assign(item, await res.json());
    }
  }
  assert.deepEqual(compact, full);
  for (const suffix of ['note?id=missing', 'tasks', 'browse?tag=x', 'day']) {
    const res = await get(suffix);
    assert.equal(res.headers.get('x-wiki-boot'), full.boot);
    assert.equal(Number(res.headers.get('x-wiki-version')), full.version);
    await res.json();
  }
});

test('a failed in-flight pair cannot consume a change queued during the read', async t => {
  const gate = pause();
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async () => {
    if (++calls <= 2) {
      await gate.wait;
      throw Error('interrupted pair');
    }
    return Response.json(model(11));
  });
  const first = data.refreshData(stamp(10));
  const second = data.refreshData(stamp(11));
  gate.release();
  await Promise.all([first, second]);
  assert.equal(data.index.version, 11);
  assert.equal(calls, 4);
});

test('card reads reject missing comparisons and malformed review fields before mounting', async t => {
  const task = { id: 'A', title: 'A', raw: '- [ ] tide', scope: 'original',
    html: 'tide', checked: false, dropped: false, notesReadOnly: false, notes: ['Wait'], notesHtml: ['Wait'] };
  let row = task;
  t.mock.method(globalThis, 'fetch', async path => path === '/api/tasks'
    ? Response.json({ tasks: [row] }, { headers: { 'X-Wiki-Boot': 'server', 'X-Wiki-Version': '12' } })
    : Response.json(model(12)));
  await data.refreshData(stamp(12));
  const signal = new AbortController().signal;
  assert.deepEqual(await data.readTasks(signal), [task]);
  for (const invalid of [{ scope: null }, { raw: 1 }, { notes: [null] }, { notesHtml: {} }, { notesReadOnly: 'no' }, { checked: 'yes' }]) {
    row = { ...task, ...invalid };
    await assert.rejects(data.readTasks(signal), /Incomplete tasks/);
  }
  await assert.rejects(data.readTasks(AbortSignal.abort()), { name: 'AbortError' });
});
