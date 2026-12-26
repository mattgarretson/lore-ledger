// Before the wiki changes a note, a copy of the old version goes in a hidden folder in the
// vault. That's what Undo restores, and the copies are plain files if the wiki isn't running.
// Undo is a change like any other: it keeps what it replaces, which is what Redo restores.
// Obsidian and the wiki's own scan both skip folders starting with a dot.
import { promises as fs } from 'node:fs';
import { randomInt, createHash } from 'node:crypto';
import path from 'node:path';
import { noteId } from './files.js';

const FOLDER = '.wiki-history';
const KEEP = 100;
/** Beyond those, every note keeps its own newest few, so a busy day in one doesn't cost another its copies. */
const KEEP_EACH = 5;

/**
 * One kept change, as its .json file records it.
 * @typedef {object} HistoryEntry
 * @property {string} name
 * @property {string} id
 * @property {string} title
 * @property {string} path
 * @property {string} label
 * @property {number} at
 * @property {string} [afterRev]
 * @property {string} [beforeRev]  absent on older entries
 * @property {string} [undid]  on an undo: the name the undone change was first saved under
 * @property {string} [redid]  on a redo: the name the change was first saved under
 * @property {boolean} [created]  the change made the note, so undoing it takes the file away
 */

const NAME = /^\d+-\d+$/;
/** Where a change comes in the order they were made. @param {string} name */
const order = name => parseInt(name, 10);

export class History {
  /** @param {string} root */
  constructor(root) {
    this.folder = path.join(root, FOLDER);
    this.sequence = 0;
    /** Which file each older change was to. A change's record never changes, so it's read once. @type {Map<string, string>} */
    this.paths = new Map();
  }

  async checkFolder() {
    // A synced junction must never redirect backups or pruning elsewhere.
    if (!(await fs.lstat(this.folder)).isDirectory()) throw Error('Unexpected history folder');
  }

  /** @param {string} leaf */
  async readFile(leaf) {
    const file = path.join(this.folder, leaf);
    if (path.relative(file, await fs.realpath(file)) !== '') throw Error('Redirected history file');
    return fs.readFile(file);
  }

  /**
   * Prepare both files before replacement. Only publish() makes a change visible to Undo.
   * @param {{ id: string, title: string, path: string, label: string, before: Uint8Array | string, afterRev?: string, undid?: string, redid?: string, created?: boolean }} change
   * @returns {Promise<string | null>}
   */
  async add({ id, title, path: notePath, label, before, afterRev, undid, redid, created }) {
    await fs.mkdir(this.folder, { recursive: true });
    await this.checkFolder();
    await fs.writeFile(path.join(this.folder, '.gitignore'), '*\n', { flag: 'wx' }).catch(() => {});
    const at = Date.now();
    if (!this.sequence) {
      // The clock can move backwards between launches. Keep the next
      // change ahead of previous ones even if the newest bytes repeat.
      const newest = Number((await this.metadataFiles())[0]?.split('-')[0]);
      if (Number.isSafeInteger(newest)) this.sequence = Math.max(this.sequence, newest);
    }
    this.sequence = Math.max(at * 1000, this.sequence + 1);
    const name = `${this.sequence}-${randomInt(1000000000)}`;
    const beforeRev = createHash('sha256').update(before).digest('hex');
    const metadata = { id, title, path: notePath, label, at, beforeRev, afterRev, undid, redid, created };
    try {
      await fs.writeFile(path.join(this.folder, name + '.old'), before, { flag: 'wx', flush: true });
      await fs.writeFile(path.join(this.folder, name + '.pending'), JSON.stringify(metadata, null, 1), { flag: 'wx', flush: true });
      return name;
    } catch (err) {
      // An exclusive-create collision means the existing files belong to another writer.
      if (/** @type {NodeJS.ErrnoException} */ (err).code !== 'EEXIST') await this.discard(name);
      throw err;
    }
  }

  /** @param {string} name */
  async discard(name) {
    await Promise.all(['.pending', '.old'].map((suffix) =>
      fs.rm(path.join(this.folder, name + suffix), { force: true })
        .catch((err) => console.error('Could not remove unused recovery file', err))));
  }

  /** @param {string} name */
  async publish(name) {
    await fs.rename(path.join(this.folder, name + '.pending'), path.join(this.folder, name + '.json'));
    try {
      await this.prune();
    } catch (err) {
      console.error('Could not prune older history', err);
    }
  }

  /** @returns {Promise<string[]>} */
  async metadataFiles() {
    const files = await this.checkFolder().then(() => fs.readdir(this.folder)).catch((err) => {
      if (err.code === 'ENOENT') return [];
      throw err;
    });
    // An orphaned copy is evidence of a possible newer write, even
    // when a sync or interrupted cleanup has removed all its metadata.
    const present = new Set(files);
    return files.filter((f) => {
      if (/^\d+-\d+\.(json|pending)$/.test(f)) return true;
      if (!/^\d+-\d+\.old$/.test(f)) return false;
      const name = f.slice(0, -4);
      return !present.has(name + '.json') && !present.has(name + '.pending');
    })
      .sort((a, b) => order(b) - order(a) || b.localeCompare(a));
  }

  async prune() {
    const published = (await this.metadataFiles()).filter(file => file.endsWith('.json'));
    if (published.length <= KEEP) return;
    /** @type {Map<string, number>} */
    const kept = new Map();
    for (const [i, file] of published.entries()) {
      const name = file.slice(0, -5);
      const notePath = this.paths.get(name) ?? (await this.read(name))?.path;
      if (notePath !== undefined) this.paths.set(name, notePath);
      const newer = notePath === undefined ? KEEP_EACH : kept.get(notePath) ?? 0;
      if (notePath !== undefined) kept.set(notePath, newer + 1);
      if (i < KEEP || newer < KEEP_EACH) continue;
      await this.remove(name);
      this.paths.delete(name);
    }
  }

  async list() {
    return (await this.review()).map(row => row.entry);
  }

  // A pending save may already be on disk. Matching bytes alone cannot
  // distinguish that save from an older one with the same result. If we
  // cannot even identify the affected file, no older Undo is provably safe.
  //
  // `latest` marks the next step each way for a file. Undo takes the newest change, whatever has
  // been undone since. Redo takes the newest undo, until a save made after it ends that line. A
  // redone change counts from when it was first saved, so redoing one step leaves the next.
  async review() {
    const out = [];
    /** What the newer records did to each file. @type {Map<string, { change: number, undone: boolean }>} */
    const newer = new Map();
    let complete = true;
    for (const file of await this.metadataFiles()) {
      const pending = file.endsWith('.pending');
      const entry = file.endsWith('.old') ? null : await this.read(path.parse(file).name, pending);
      if (!entry) {
        complete = false;
        continue;
      }
      const { change, undone } = newer.get(entry.path) ?? { change: -1, undone: false };
      const next = entry.undid ? !undone && change < order(entry.name) : change === -1;
      if (!pending) out.push({ entry, latest: complete && next });
      newer.set(entry.path, {
        change: pending ? Infinity : entry.undid ? change : Math.max(change, order(entry.redid ?? entry.name)),
        undone: undone || !!entry.undid,
      });
    }
    return out;
  }

  /**
   * @param {string} name
   * @param {boolean} [pending]
   * @returns {Promise<HistoryEntry | null>}
   */
  async read(name, pending = false) {
    if (!NAME.test(String(name))) return null;
    try {
      const data = JSON.parse((await this.readFile(name + (pending ? '.pending' : '.json'))).toString('utf8'));
      if (!data || typeof data.id !== 'string' || typeof data.path !== 'string' || !Number.isFinite(data.at)
          || typeof data.title !== 'string' || typeof data.label !== 'string') return null;
      const marks = [data.undid, data.redid].filter(mark => mark !== undefined);
      if (marks.length > 1 || !marks.every(mark => typeof mark === 'string' && NAME.test(mark))) return null;
      if (data.created !== undefined && data.created !== true) return null;
      // Older records dropped the last extension even for Table.base.md.
      // Only accept a known spelling of the recorded file's identity.
      const id = noteId(data.path);
      if (data.id !== id && data.id !== data.path.replace(/\.md$/i, '')) return null;
      return { ...data, id, name };
    } catch {
      return null;
    }
  }

  /** @param {string} name */
  oldVersion(name) {
    return this.readFile(name + '.old');
  }

  /** @param {HistoryEntry} entry */
  async verifiedCopy(entry) {
    const bytes = await this.oldVersion(entry.name).catch(() => null);
    if (!bytes || (entry.beforeRev !== undefined && createHash('sha256').update(bytes).digest('hex') !== entry.beforeRev)) return null;
    return bytes;
  }

  /** @param {string} name */
  async remove(name) {
    await fs.rm(path.join(this.folder, `${name}.json`), { force: true });
    await fs.rm(path.join(this.folder, `${name}.old`), { force: true });
  }
}
