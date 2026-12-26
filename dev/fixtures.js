// Only write into new private trees, or the demo after its ownership checks.
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

/** @param {string} root @param {Record<string, string | Uint8Array>} files */
export async function writeFixtures(root, files) {
  const made = new Set();
  for (const [rel, content] of Object.entries(files)) {
    if (rel.split('/').some(part => !part || /[\\:]|[. ]$/.test(part))) throw Error(`Unsafe fixture path: ${rel}`);
    const file = path.join(root, rel);
    const dir = path.dirname(file);
    if (!made.has(dir)) {
      await mkdir(dir, { recursive: true });
      made.add(dir);
    }
    await writeFile(file, content, { flag: 'wx' });
  }
}

/** Cleanup closes over exactly one mkdtemp result, never a supplied path.
 * @param {Record<string, string | Uint8Array>} files */
export async function temporaryFiles(files) {
  const root = await mkdtemp(path.join(await realpath(tmpdir()), 'wiki-test-'));
  const cleanup = () => rm(root, { recursive: true, force: true, maxRetries: 4 });
  try {
    await writeFixtures(root, files);
    return { root, cleanup };
  } catch (error) {
    await cleanup();
    throw error;
  }
}
