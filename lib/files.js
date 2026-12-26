// Reading and writing a note's file, with its original BOM and newline style.
import { createHash, randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';

// Table.base and Table.base.md must have distinct identities even when only
// one currently exists. Keep the suffix through repeated .md extensions too.
/** @param {string} rel */
export function noteId(rel) {
  return /\.base(?:\.md)+$/i.test(rel) ? rel : rel.replace(/\.md$/i, '');
}

/**
 * A file as the editor sees it. `rev` fingerprints the exact bytes, so any change
 * from any device is noticed, while iCloud merely touching a file's date is not.
 * The editor works in plain \n text; the BOM and line endings are put back on save.
 * @param {Buffer} buf
 * @returns {Omit<SourceFile, 'buf'>}
 */
export function decodeSource(buf) {
  const rev = createHash('sha256').update(buf).digest('hex');
  let raw;
  try {
    raw = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(buf);
  } catch {
    return { rev, text: null };
  }
  const bom = raw.startsWith('﻿');
  const body = bom ? raw.slice(1) : raw;
  const crlf = (body.match(/\r\n/g) || []).length;
  const lf = (body.match(/\n/g) || []).length - crlf;
  return { rev, text: body.replace(/\r\n?/g, '\n'), bom, crlf: crlf > lf };
}

/** @typedef {import('./types.js').SourceFile} SourceFile */

/**
 * Why a new note or folder can't have this name, in words. Null if it can. Some of these stop a
 * file, on this computer or another it syncs to. The rest would break every [[link]] to it.
 * @param {string} name
 * @returns {string | null}
 */
export function nameProblem(name) {
  if (!name) return 'Give it a name first.';
  if (/[\\/:*?"<>|#^[\]]|%%/.test(name)) return 'A name can’t have any of these in it: \\ / : * ? " < > | # ^ [ ] %%';
  if (/[\p{Cc}\p{Cs}\u2028\u2029]/u.test(name)) return 'That name has a hidden character in it that a file can’t have. Try typing it again.';
  if (/^\.|\.$/.test(name)) return 'A name can’t start or end with a full stop.';
  if (/\.(?:md|base)$/i.test(name)) return 'Leave off the ending. The wiki adds .md itself.';
  if (name.length > 120) return 'That name is too long. Keep it to 120 characters.';
  if (/^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/i.test(name)) return 'Windows keeps that name for itself, so pick another.';
  return null;
}

/**
 * @param {Pick<SourceFile, 'bom' | 'crlf' | 'buf' | 'text'>} current
 * @param {string} text
 * @returns {Buffer}
 */
export function encodeSource(current, text) {
  const source = Buffer.from(current.buf).toString('utf8');
  /** @type {string[]} */
  const endings = source.match(/\r\n?|\n/g) ?? [];
  const usual = current.crlf ? '\r\n' : endings.includes('\r') && !endings.includes('\n') ? '\r' : '\n';
  let body = text;
  if (endings.some(end => end !== usual)) {
    // Textareas and the line writers use LF. Anchor unchanged runs at both ends,
    // then match surviving interior lines in order. New lines use the majority style.
    const old = (current.text ?? '').split('\n');
    const next = text.split('\n');
    let tail = 0;
    while (tail < Math.min(old.length, next.length) && old.at(-1 - tail) === next.at(-1 - tail)) tail++;
    /** @type {Map<string, number[]>} */
    const positions = new Map();
    for (let i = old.length - tail - 1; i >= 0; i--) {
      const line = old[i];
      if (line === undefined) continue;
      const bucket = positions.get(line) ?? [];
      bucket.push(i);
      positions.set(line, bucket);
    }
    let cursor = 0;
    body = next.map((line, i) => {
      if (i === next.length - 1) return line;
      const rest = next.length - i;
      if (rest <= tail) return line + (endings[old.length - rest] ?? usual);
      const matches = positions.get(line) ?? [];
      while ((matches.at(-1) ?? cursor) < cursor) matches.pop();
      const match = matches.pop();
      const at = match ?? (rest === old.length - cursor ? cursor : -1);
      if (at >= 0) cursor = at + 1;
      return line + (endings[at] ?? usual);
    }).join('');
  } else if (usual !== '\n') body = text.replace(/\n/g, usual);
  return Buffer.from((current.bom ? '\uFEFF' : '') + body, 'utf8');
}

/**
 * A file's contents, decoded. Null if it isn't there.
 * @param {string} full
 * @returns {Promise<SourceFile | null>}
 */
export async function readSourceFile(full) {
  try {
    // The last scan may predate a note or parent being replaced by a link.
    if (path.relative(full, await fs.realpath(full)) !== '') return null;
    const buf = await fs.readFile(full);
    return { ...decodeSource(buf), buf };
  } catch (err) {
    if (/** @type {NodeJS.ErrnoException} */ (err).code === 'ENOENT') return null;
    throw err;
  }
}

/** Windows refuses while a sync client or editor has the file open for a moment. @param {unknown} err @param {number} attempt */
async function waitIfBusy(err, attempt) {
  if (attempt >= 6 || !['EPERM', 'EBUSY', 'EACCES'].includes(/** @type {string} */ (/** @type {NodeJS.ErrnoException} */ (err).code))) throw err;
  await new Promise((resolve) => setTimeout(resolve, 150 * (attempt + 1)));
}

/**
 * Write a file that isn't there yet. Opening it this way fails if anything has the name, so it
 * can't land on a note that synced in a moment ago, as a rename would. (A hard link would be all
 * at once too, but a synced folder can refuse those.)
 * @param {string} full
 * @param {Uint8Array} buf
 * @returns {Promise<boolean>} false if something is there already
 */
export async function createFile(full, buf) {
  let handle;
  try {
    handle = await fs.open(full, 'wx');
  } catch (err) {
    if (/** @type {NodeJS.ErrnoException} */ (err).code === 'EEXIST') return false;
    throw err;
  }
  try {
    try {
      await handle.writeFile(buf);
      await handle.sync();
    } finally {
      await handle.close();
    }
  } catch (err) {
    // Half a note is worse than none, and this one was never anyone else's.
    await fs.rm(full, { force: true }).catch((e) => console.error('Could not clean up an unfinished note', e));
    throw err;
  }
  return true;
}

/**
 * Take a file away, as long as it's still exactly the version named.
 * @param {string} full
 * @param {string} expectedRev
 * @returns {Promise<SourceFile | null | undefined>} undefined on success, otherwise what's there
 */
export async function removeFile(full, expectedRev) {
  for (let attempt = 0; ; attempt++) {
    const current = await readSourceFile(full);
    if (current?.rev !== expectedRev) return current;
    try {
      await fs.unlink(full);
      return;
    } catch (err) {
      await waitIfBusy(err, attempt);
    }
  }
}

/**
 * Swap the new text in all at once, so a crash can't leave half a note for iCloud to sync.
 * @param {string} full
 * @param {Buffer | string} buf
 * @param {string} expectedRev
 * @returns {Promise<SourceFile | null | undefined>} undefined on success, otherwise what changed
 */
export async function replaceFile(full, buf, expectedRev) {
  const temp = path.join(path.dirname(full), `.${path.basename(full)}.${randomUUID()}.tmp`);
  const handle = await fs.open(temp, 'wx');
  let renamed = false;
  try {
    try {
      await handle.writeFile(buf);
      await handle.sync();
    } finally {
      await handle.close();
    }
    for (let attempt = 0; ; attempt++) {
      // Independent writers don't share our queue. This narrows the race on every
      // attempt, but an external write between this read and rename can still win or be lost.
      const current = await readSourceFile(full);
      if (current?.rev !== expectedRev) return current;
      try {
        await fs.rename(temp, full);
        renamed = true;
        return;
      } catch (err) {
        await waitIfBusy(err, attempt);
      }
    }
  } finally {
    if (!renamed) await fs.rm(temp, { force: true }).catch((err) => console.error('Could not clean up temporary file', err));
  }
}
