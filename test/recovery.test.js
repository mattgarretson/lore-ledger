// Interrupt individual filesystem steps without racing a timer or a real sync client.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { tempWiki } from './helpers.js';
import { History } from '../lib/history.js';

const original = '\uFEFF# Home\r\n\r\n- first\n- second\r\n';
const changed = original.replace('first', 'updated');
const external = original + 'Phone edit.\n';

/** @param {import('node:test').TestContext} t */
async function fixture(t) {
  // Filesystem faults below deliberately exercise error logging on the server.
  t.mock.method(console, 'error', () => {});
  const wiki = await tempWiki({ 'Home.md': original });
  t.after(wiki.stop);
  const file = path.join(wiki.vault.root, 'Home.md');
  const source = async () => (await fetch(wiki.base + '/api/source?id=Home')).json();
  const start = await source();
  return {
    ...wiki, file, source, history: wiki.vault.history,
    save: () => wiki.put('source', { ...start, text: start.text.replace('first', 'updated') }),
    read: () => fs.readFile(file, 'utf8'),
    async clean() {
      assert.deepEqual(await wiki.vault.recentChanges(), []);
      assert.deepEqual((await fs.readdir(wiki.root)).filter((f) => f.endsWith('.tmp')), []);
      const files = await fs.readdir(wiki.vault.history.folder).catch((e) => e.code === 'ENOENT' ? [] : Promise.reject(e));
      assert.deepEqual(files.filter((f) => f !== '.gitignore'), []);
    },
  };
}

for (const fault of ['no copy', 'directory', '.old', '.pending']) {
  test('required history fails closed and cleans up — ' + fault, async (t) => {
    const w = await fixture(t);
    if (fault === 'no copy') t.mock.method(w.history, 'add', async () => null);
    else if (fault === 'directory') t.mock.method(fs, 'mkdir', async () => { throw Error('no directory'); }, { times: 1 });
    else {
      const write = fs.writeFile;
      t.mock.method(fs, 'writeFile', async (/** @type {Parameters<typeof write>} */ ...args) => {
        const [file] = args;
        await write(...args);
        if (String(file).endsWith(fault)) throw Error('partial write');
      });
    }
    const res = await w.save();
    assert.equal(res.status, 500);
    assert.match((await res.json()).error, /recovery copy/);
    assert.equal(await w.read(), original);
    await w.clean();
  });
}

test('external edit between history and rename is a source conflict with the latest text', async (t) => {
  const w = await fixture(t);
  const add = w.history.add.bind(w.history);
  t.mock.method(w.history, 'add', async (/** @type {Parameters<typeof add>[0]} */ data) => {
    const name = await add(data);
    assert.deepEqual(await w.vault.recentChanges(), []);
    await fs.writeFile(w.file, external);
    return name;
  });
  const res = await w.save();
  assert.equal(res.status, 409);
  const reply = await res.json();
  assert.equal(reply.status, 'conflict');
  assert.equal(reply.text, (await w.source()).text);
  assert.equal(await w.read(), external);
  await w.clean();
});

test('a Windows rename retry rechecks the revision before trying again', async (t) => {
  const w = await fixture(t);
  const rename = fs.rename;
  let calls = 0;
  t.mock.method(fs, 'rename', async (/** @type {import('node:fs').PathLike} */ from, /** @type {import('node:fs').PathLike} */ to) => {
    if (to === w.file && calls++ === 0) {
      await fs.writeFile(w.file, external);
      throw Object.assign(Error('locked'), { code: 'EBUSY' });
    }
    return rename(from, to);
  });
  assert.equal((await w.save()).status, 409);
  assert.equal(calls, 1);
  assert.equal(await w.read(), external);
  await w.clean();
});

test('a disappearing note is never recreated by replacement', async (t) => {
  const w = await fixture(t);
  const add = w.history.add.bind(w.history);
  t.mock.method(w.history, 'add', async (/** @type {Parameters<typeof add>[0]} */ data) => {
    const name = await add(data);
    await fs.unlink(w.file);
    return name;
  });
  assert.equal((await w.save()).status, 404);
  await assert.rejects(fs.readFile(w.file), { code: 'ENOENT' });
  await w.clean();
});

test('failed note rename removes pending history and temporary file', async (t) => {
  const w = await fixture(t);
  const rename = fs.rename;
  t.mock.method(fs, 'rename', async (/** @type {import('node:fs').PathLike} */ from, /** @type {import('node:fs').PathLike} */ to) => {
    if (to === w.file) throw Error('rename failed');
    return rename(from, to);
  });
  assert.equal((await w.save()).status, 500);
  assert.equal(await w.read(), original);
  await w.clean();
});

test('failed temp sync cleans up both files', async (t) => {
  const w = await fixture(t);
  const open = fs.open;
  t.mock.method(fs, 'open', async (/** @type {Parameters<typeof open>} */ ...args) => {
    const [file] = args;
    const handle = await open(...args);
    if (String(file).endsWith('.tmp')) handle.sync = async () => { throw Error('disk full'); };
    return handle;
  });
  assert.equal((await w.save()).status, 500);
  assert.equal(await w.read(), original);
  await w.clean();
});

test('pruning and refresh failures cannot turn a committed edit into a failed save', async (t) => {
  const w = await fixture(t);
  t.mock.method(w.history, 'prune', async () => { throw Error('busy'); });
  t.mock.method(w.vault, 'refresh', async () => { throw Error('unavailable'); });
  const res = await w.save();
  assert.equal(res.status, 200);
  const reply = await res.json();
  assert.ok(reply.change);
  assert.match(reply.warning, /refresh/i);
  assert.equal(await w.read(), changed);
  assert.equal(String(await w.history.oldVersion(reply.change)), original);
  assert.equal((await w.vault.recentChanges())[0]?.canUndo, true);
});

test('mixed line endings and BOM survive a real edit, a no-op and Undo', async (t) => {
  const w = await fixture(t);
  const { change } = await (await w.save()).json();
  assert.equal(await w.read(), changed);
  assert.equal((await w.save()).status, 200);
  assert.equal((await w.history.list()).length, 1);
  const undone = await (await w.put('undo', { change })).json();
  assert.equal(await w.read(), original);
  // A restart in between must not lose the way back.
  w.vault.history = new History(w.vault.root);
  assert.equal((await w.put('undo', { change: undone.change })).status, 200);
  assert.equal(await w.read(), changed);
  assert.deepEqual((await w.vault.recentChanges()).map(c => [c.undone, c.canUndo]), [[false, true]]);
});

for (const fault of ['no copy', '.old', '.pending', 'rename']) {
  for (const step of ['Undo', 'Redo']) {
    test(step + ' leaves the note alone if it can’t keep what it replaces — ' + fault, async t => {
      const w = await fixture(t);
      let { change } = await (await w.save()).json();
      if (step === 'Redo') ({ change } = await (await w.put('undo', { change })).json());
      const before = await w.read();
      const rows = await w.vault.recentChanges();
      const files = await fs.readdir(w.vault.history.folder);
      if (fault === 'no copy') t.mock.method(w.history, 'add', async () => null);
      else if (fault === 'rename') {
        const rename = fs.rename;
        t.mock.method(fs, 'rename', async (/** @type {import('node:fs').PathLike} */ from, /** @type {import('node:fs').PathLike} */ to) => {
          if (to === w.file) throw Error('rename failed');
          return rename(from, to);
        });
      } else {
        const write = fs.writeFile;
        t.mock.method(fs, 'writeFile', async (/** @type {Parameters<typeof write>} */ ...args) => {
          await write(...args);
          if (String(args[0]).endsWith(fault)) throw Error('partial write');
        });
      }
      const res = await w.put('undo', { change });
      assert.equal(res.status, 500);
      if (fault !== 'rename') assert.match((await res.json()).error, /recovery copy/);
      assert.equal(await w.read(), before);
      assert.deepEqual(await w.vault.recentChanges(), rows);
      assert.equal(rows[0]?.canUndo, true);
      assert.deepEqual(await fs.readdir(w.vault.history.folder), files);
      assert.deepEqual((await fs.readdir(w.root)).filter(f => f.endsWith('.tmp')), []);
    });
  }
}

test('an undo whose record can’t be listed says where the replaced text is', async t => {
  const w = await fixture(t);
  const { change } = await (await w.save()).json();
  const rename = fs.rename;
  t.mock.method(fs, 'rename', (/** @type {import('node:fs').PathLike} */ from, /** @type {import('node:fs').PathLike} */ to) => {
    if (String(from).endsWith('.pending')) throw Error('unavailable');
    return rename(from, to);
  });
  const res = await w.put('undo', { change });
  assert.equal(res.status, 200);
  const reply = await res.json();
  assert.equal(reply.change, undefined);
  assert.match(reply.warning, /^Undone\. Redo is unavailable\./);
  assert.equal(String(await w.history.oldVersion(reply.warning.match(/(\d+-\d+)\.old/)[1])), changed);
  assert.equal(await w.read(), original);
});

test('a record that isn’t clearly an undo or a redo unlocks nothing', async t => {
  const w = await fixture(t);
  await w.save();
  const next = await (await w.put('source', { ...await w.source(), text: 'next' })).json();
  const { change } = await (await w.put('undo', { change: next.change })).json();
  assert.deepEqual((await w.vault.recentChanges()).map(c => c.canUndo), [true, true]);
  const file = path.join(w.history.folder, change + '.json');
  const metadata = JSON.parse(await fs.readFile(file, 'utf8'));
  assert.equal(metadata.undid, next.change);
  for (const marks of [{ undid: null }, { undid: '' }, { undid: 3 }, { undid: '../1-2' }, { undid: ['1-2'] }, { redid: next.change }]) {
    await fs.writeFile(file, JSON.stringify({ ...metadata, ...marks }));
    assert.deepEqual((await w.vault.recentChanges()).map(c => c.canUndo), [false], JSON.stringify(marks));
    assert.equal((await w.put('undo', { change })).status, 404);
    assert.equal(await w.read(), changed);
  }
});

test('Undo rechecks after reading the backup and keeps it on conflict', async (t) => {
  const w = await fixture(t);
  const { change } = await (await w.save()).json();
  const read = w.history.oldVersion.bind(w.history);
  t.mock.method(w.history, 'oldVersion', async (/** @type {string} */ name) => {
    const buf = await read(name);
    await fs.writeFile(w.file, external);
    return buf;
  });
  assert.equal((await w.put('undo', { change })).status, 409);
  assert.equal(await w.read(), external);
  assert.equal(String(await read(change)), original);
  assert.equal((await w.vault.recentChanges())[0]?.canUndo, false);
});

test('a damaged recovery copy cannot replace the note', async (t) => {
  const w = await fixture(t);
  const { change } = await (await w.save()).json();
  const beforeUndo = await w.read();
  await fs.writeFile(path.join(w.history.folder, change + '.old'), 'truncated');
  assert.equal((await w.vault.recentChanges())[0]?.canUndo, false);
  assert.equal((await w.put('undo', { change })).status, 409);
  assert.equal(await w.read(), beforeUndo);
});

test('publication failure leaves a usable copy and reports the committed change accurately', async (t) => {
  const w = await fixture(t);
  const rename = fs.rename;
  t.mock.method(fs, 'rename', (/** @type {import('node:fs').PathLike} */ from, /** @type {import('node:fs').PathLike} */ to) => {
    if (String(from).endsWith('.pending')) throw Error('unavailable');
    return rename(from, to);
  });
  const res = await w.save();
  assert.equal(res.status, 200);
  const reply = await res.json();
  assert.equal(reply.change, undefined);
  assert.match(reply.warning, /Undo is unavailable/);
  const name = reply.warning.match(/(\d+-\d+)\.old/)[1];
  assert.equal(String(await w.history.oldVersion(name)), original);
  assert.equal(await w.read(), changed);
  assert.deepEqual(await w.vault.recentChanges(), []);
});

test('repeated file contents only allow Undo of the newest matching change', async (t) => {
  const w = await fixture(t);
  const first = await (await w.save()).json();
  const middle = (await w.source()).text.replace('updated', 'different');
  const second = await (await w.put('source', { ...await w.source(), text: middle })).json();
  const last = await (await w.put('source', { ...await w.source(), text: changed.slice(1) })).json();
  assert.equal(first.rev, last.rev);
  assert.deepEqual((await w.vault.recentChanges()).map((c) => [c.change, c.canUndo]),
    [[last.change, true], [second.change, false], [first.change, false]]);
  assert.equal((await w.put('undo', { change: first.change })).status, 409);
  assert.equal(await w.read(), changed);
  assert.equal((await w.put('undo', { change: last.change })).status, 200);
  assert.equal((await w.source()).text, middle);
});

for (const fault of ['truncated', 'pending', 'invalid label', 'missing']) {
  test('repeated bytes cannot unlock an older Undo behind ' + fault + ' metadata', async t => {
    const w = await fixture(t);
    const first = await (await w.save()).json();
    // Unlike a second wiki edit, this intervening version has no history entry.
    const intervening = original.replace('first', 'outside change');
    await fs.writeFile(w.file, intervening);
    const newest = await (await w.put('source', { ...await w.source(), text: changed.slice(1) })).json();
    assert.equal(newest.rev, first.rev);
    const base = path.join(w.history.folder, newest.change);
    const file = base + '.json';
    const metadata = await fs.readFile(file, 'utf8');
    if (fault === 'pending') await fs.rename(file, base + '.pending');
    else if (fault === 'missing') await fs.unlink(file);
    else if (fault === 'truncated') await fs.writeFile(file, '{');
    else await fs.writeFile(file, JSON.stringify({ ...JSON.parse(metadata), label: null }));
    const rows = await w.vault.recentChanges();
    assert.equal(rows.find(r => r.change === first.change)?.canUndo, false);
    assert.equal((await w.put('undo', { change: first.change })).status, 409);
    assert.equal(await w.read(), changed);
    assert.equal(String(await w.history.oldVersion(newest.change)), intervening);
    if (fault === 'pending') await fs.rename(base + '.pending', file);
    else await fs.writeFile(file, metadata);
    assert.equal((await w.put('undo', { change: newest.change })).status, 200);
    assert.equal(await w.read(), intervening);
  });
}

test('only a genuinely absent hash qualifies as legacy history', async t => {
  const w = await fixture(t);
  const { change } = await (await w.save()).json();
  const file = path.join(w.history.folder, change);
  const metadata = JSON.parse(await fs.readFile(file + '.json', 'utf8'));
  await fs.writeFile(file + '.old', 'damaged');
  for (const beforeRev of [null, false, '', 0, [], {}]) {
    await fs.writeFile(file + '.json', JSON.stringify({ ...metadata, beforeRev }));
    assert.equal((await w.vault.recentChanges())[0]?.canUndo, false);
    assert.equal((await w.put('undo', { change })).status, 409);
    assert.equal(await w.read(), changed);
  }
  await fs.writeFile(file + '.old', original);
  delete metadata.beforeRev;
  await fs.writeFile(file + '.json', JSON.stringify(metadata));
  assert.equal((await w.put('undo', { change })).status, 200);
  assert.equal(await w.read(), original);
});

test('a restart after a clock correction preserves Undo order', async t => {
  const w = await fixture(t);
  const now = Date.now();
  const clock = t.mock.method(Date, 'now', () => now + 1000);
  const first = await (await w.save()).json();
  clock.mock.restore();
  w.vault.history = new History(w.vault.root);
  const last = await (await w.put('source', { ...await w.source(), text: 'last' })).json();
  assert.equal((await w.vault.recentChanges())[0]?.change, last.change);
  assert.equal((await w.put('undo', { change: last.change })).status, 200);
  assert.equal(await w.read(), changed);
  assert.equal((await w.put('undo', { change: first.change })).status, 200);
  assert.equal(await w.read(), original);
});

test('a redirected history folder or a redirected parent cannot receive a save', async t => {
  const w = await tempWiki({ 'Notes/A.md': 'one', 'Notes/A.png': 'image', '.other/A.md': 'one', '.other/A.png': 'other' });
  t.after(w.stop);
  t.mock.method(console, 'error', () => {});
  const source = await (await fetch(w.base + '/api/source?id=Notes/A')).json();
  const save = () => w.put('source', { ...source, text: 'two' });
  const other = path.join(w.root, '.other');
  const folder = path.join(w.root, 'Notes');
  const kind = process.platform === 'win32' ? 'junction' : 'dir';
  try {
    await fs.symlink(other, w.vault.history.folder, kind);
  } catch (error) {
    if (error instanceof Error && 'code' in error && ['EPERM', 'ENOTSUP'].includes(String(error.code))) {
      return t.skip('Run on a filesystem that allows temporary links.');
    }
    throw error;
  }
  assert.equal((await save()).status, 500);
  assert.deepEqual((await fs.readdir(other)).sort(), ['A.md', 'A.png']);
  assert.equal(await fs.readFile(path.join(folder, 'A.md'), 'utf8'), 'one');
  await fs.unlink(w.vault.history.folder);
  await fs.rename(folder, folder + '-old');
  await fs.symlink(other, folder, kind);
  assert.equal((await save()).status, 404);
  assert.equal((await fetch(w.base + '/file/Notes/A.png')).status, 404);
  assert.equal(await fs.readFile(path.join(other, 'A.md'), 'utf8'), 'one');
  assert.deepEqual(await w.vault.recentChanges(), []);
});

test('cleanup failure after Undo warns about history without claiming the note failed', async (t) => {
  const w = await fixture(t);
  const { change } = await (await w.save()).json();
  t.mock.method(w.history, 'remove', async () => { throw Error('locked'); });
  const res = await w.put('undo', { change });
  assert.equal(res.status, 200);
  const reply = await res.json();
  assert.match(reply.warning, /^Undone\. The old history entry/);
  assert.equal(await w.read(), original);
  // The entry left behind can't be used again, and doesn't get in the way of Redo.
  assert.deepEqual((await w.vault.recentChanges()).map(c => [c.change, c.canUndo]), [[reply.change, true], [change, false]]);
  assert.equal((await w.put('undo', { change })).status, 409);
  assert.equal((await w.put('undo', { change: reply.change })).status, 200);
  assert.equal(await w.read(), changed);
});
