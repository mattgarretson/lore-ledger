import assert from 'node:assert/strict';
import test from 'node:test';
import { link, mkdir, readFile, rename, symlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { demoFolder } from '../dev/demo-folder.js';
import { temporaryFiles } from '../dev/fixtures.js';
import { settings, world } from '../dev/world.js';
import { Vault } from '../lib/vault.js';
import { writeSource, readSource } from '../lib/edits.js';

async function sandbox(t) {
  const { root, cleanup } = await temporaryFiles({ 'unrelated/Keep.md': 'keep' });
  t.after(async () => {
    try {
      assert.equal(await readFile(path.join(root, 'unrelated/Keep.md'), 'utf8'), 'keep');
    } finally {
      await cleanup();
    }
  });
  return root;
}

test('a real edit survives relaunch, reset restores every byte and clears only demo recovery', async t => {
  const parent = await sandbox(t);
  const root = await demoFolder(parent);
  const vault = new Vault(root, settings);
  await vault.refresh();
  const source = await readSource(vault, 'Salt Choir');
  const edit = await writeSource(vault, source.id, 'Gone!\n', source.rev);
  assert.equal(edit.status, 'saved');
  assert.equal(await demoFolder(parent), root);
  assert.equal((await readSource(vault, source.id)).text, 'Gone!\n');
  assert.equal((await vault.history.list()).length, 1);
  // An undone change keeps a record too, and reset has to recognize it.
  const again = await readSource(vault, source.id);
  const next = await writeSource(vault, source.id, 'Gone again!\n', again.rev);
  assert.equal((await vault.undoChange(next.change)).status, 'saved');
  assert.equal((await vault.history.list()).length, 2);
  await demoFolder(parent, { reset: true });
  assert.deepEqual(await vault.history.list(), []);
  for (const [file, text] of Object.entries(world())) assert.equal(await readFile(path.join(root, file), 'utf8'), text);
});

test('refuse an unmarked or copied directory, even with a plausible filename', async t => {
  const parent = await sandbox(t);
  const root = await demoFolder(parent);
  const other = path.join(parent, 'unrelated');
  await mkdir(path.join(other, '.wiki-demo'));
  await assert.rejects(demoFolder(other, { reset: true }));
  await rename(root, root + '-copy');
  await mkdir(root);
  const marker = '.salt-choir-owner';
  await writeFile(path.join(root, marker), await readFile(path.join(root + '-copy', marker)));
  await assert.rejects(demoFolder(parent, { reset: true }), /Unrecognized/);
});

for (const entry of ['root', 'subfolder', 'history', 'hard link', 'extra file', 'orphan backup']) {
  test('launch and reset refuse ' + entry + ' before modifying any note', async t => {
    const parent = await sandbox(t);
    const other = path.join(parent, 'unrelated');
    const root = path.join(parent, '.wiki-demo');
    const owned = path.join(root, 'Salt Choir.md');
    const junction = dest => symlink(other, dest, process.platform === 'win32' ? 'junction' : 'dir');
    if (entry !== 'root') {
      await demoFolder(parent);
      await writeFile(owned, 'unchanged');
    }
    if (entry === 'subfolder') await rename(path.join(root, 'Canon'), path.join(parent, 'old'));
    try {
      if (entry === 'root') await junction(root);
      else if (entry === 'subfolder') await junction(path.join(root, 'Canon'));
      else if (entry === 'history') await junction(path.join(root, '.wiki-history'));
      else if (entry === 'hard link') await link(owned, path.join(other, 'Also.md'));
    } catch (error) {
      if (error.code === 'EPERM' || error.code === 'ENOTSUP') return t.skip('Cannot create test links here. Run on a filesystem that allows links.');
      throw error;
    }
    if (entry === 'extra file') await writeFile(path.join(root, 'Log/Personal.md'), 'keep');
    if (entry === 'orphan backup') {
      await mkdir(path.join(root, '.wiki-history'));
      await writeFile(path.join(root, '.wiki-history/123-4.old'), 'unknown');
    }
    for (const reset of [true, false]) await assert.rejects(demoFolder(parent, { reset }), /Unsafe|Unexpected|Unrecognized/);
    if (entry !== 'root') assert.equal(await readFile(owned, 'utf8'), 'unchanged');
  });
}

test('fixture paths cannot escape the generated directory', async () => {
  for (const file of ['../outside', 'C:/notes', '/bad', 'bad\\..\\dir', 'file:stream', 'folder./note']) {
    await assert.rejects(temporaryFiles({ [file]: 'bad' }), /Unsafe/);
  }
});
