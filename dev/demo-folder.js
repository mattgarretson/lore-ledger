// A persistent demo has a fixed leaf, a directory-bound marker and an allowlist.
// No recursive removal. Check the entire tree before unlinking even one file.
import { lstat, mkdir, readFile, readdir, realpath, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { History } from '../lib/history.js';
import { problems, world } from './world.js';
import { writeFixtures } from './fixtures.js';

const marker = '.salt-choir-owner';

/** @param {string} file @param {boolean} directory */
async function check(file, directory) {
  const info = await lstat(file, { bigint: true });
  if (info.isSymbolicLink() || (directory ? !info.isDirectory() : !info.isFile() || info.nlink !== 1n)
      || path.relative(file, await realpath(file)) !== '') {
    throw Error(`Unsafe demo path (link or unexpected file type): ${file}`);
  }
  return info;
}

/** The parent is the module's project root, or a private temp directory in tests.
 * @param {string} parent @param {{ reset?: boolean, faults?: boolean }} [options] */
export async function demoFolder(parent, { reset = false, faults = false } = {}) {
  await check(parent, true);
  const root = path.join(parent, faults ? '.wiki-faults' : '.wiki-demo');
  const files = faults ? problems() : world();
  const stamp = path.join(root, marker);
  let fresh = true;
  try {
    await mkdir(root);
  } catch (err) {
    if (/** @type {NodeJS.ErrnoException} */ (err).code !== 'EEXIST') throw err;
    fresh = false;
  }
  const { dev, ino } = await check(root, true);
  const owner = JSON.stringify(['Salt Choir v1', root, String(dev), String(ino)]);
  if (fresh) {
    await writeFile(stamp, owner, { flag: 'wx' });
  } else {
    await check(stamp, false);
    if (await readFile(stamp, 'utf8') !== owner) throw Error('Unrecognized demo directory. Leave it untouched.');
    const history = new History(root);
    const names = Object.keys(files);
    /** @type {string[]} */
    const found = [];
    /** @param {string} prefix */
    async function inspect(prefix) {
      for (const leaf of await readdir(path.join(root, prefix))) {
        const rel = prefix + leaf;
        if (rel === marker) continue;
        const full = path.join(root, rel);
        if (rel === '.wiki-history' || names.some(name => name.startsWith(rel + '/'))) {
          await check(full, true);
          await inspect(rel + '/');
          continue;
        }
        await check(full, false);
        if (!Object.hasOwn(files, rel) && rel !== '.wiki-history/.gitignore'
            && !/^\.wiki-history\/\d+-\d+\.(old|json)$/.test(rel)) {
          throw Error(`Unexpected file in demo: ${rel}. Move it aside first.`);
        }
        found.push(rel);
      }
    }
    await inspect('');
    // Check both halves and the hash, after excluding all redirected paths.
    for (const rel of found.filter(name => name.startsWith('.wiki-history/'))) {
      if (rel.endsWith('/.gitignore')) {
        if (await readFile(path.join(root, rel), 'utf8') !== '*\n') throw Error('Unknown history ignore file.');
        continue;
      }
      const name = path.parse(rel).name;
      if (rel.endsWith('.old') && found.includes(`.wiki-history/${name}.json`)) continue;
      const entry = await history.read(name);
      if (!entry?.beforeRev || !Object.hasOwn(files, entry.path) || !await history.verifiedCopy(entry)) {
        throw Error(`Unrecognized demo history: ${rel}`);
      }
    }
    if (!reset) return root;
    for (const rel of found) {
      const file = path.join(root, rel);
      await check(file, false);
      await unlink(file);
    }
  }
  await writeFixtures(root, files);
  return root;
}
