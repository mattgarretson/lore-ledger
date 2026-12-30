// Browsers can't read JSX, so the .jsx files in public/ are turned into plain JavaScript here and
// kept in memory. Each one is served at the same address with .js on the end, and nothing is
// joined together or written to disk, so there's never an old build to run by mistake.
import { promises as fs, readdirSync } from 'node:fs';
import path from 'node:path';
import { transform } from 'esbuild';

/** @typedef {Awaited<ReturnType<typeof clientFiles>>} ClientFiles */

/**
 * One file as JavaScript, or an error that says where the mistake is.
 * @param {string} file
 */
async function build(file) {
  const name = `${path.basename(path.dirname(file))}/${path.basename(file)}`;
  const source = await fs.readFile(file, 'utf8');
  try {
    const { code } = await transform(source, {
      loader: 'jsx',
      jsx: 'automatic',
      jsxImportSource: 'preact',
      // Lets the browser's own tools show the file as it was written, with the right line numbers.
      sourcemap: 'inline',
      sourcefile: path.basename(file),
      charset: 'utf8',
    });
    return code;
  } catch (cause) {
    const [first] = /** @type {Partial<import('esbuild').TransformFailure>} */ (cause).errors ?? [];
    if (!first) throw cause;
    const at = first.location, line = at?.lineText.trim();
    const error = Error(`Can’t read ${name}${at ? `, line ${at.line}` : ''}: ${first.text}${line ? `\n\n  ${line}\n` : ''}`);
    // Where this was called from says nothing about the mistake.
    error.stack = error.message;
    throw error;
  }
}

/**
 * What a folder of browser files can be asked for. Builds every .jsx file first, so a mistake in
 * one is found when the wiki starts and not when a page needs it.
 * @param {string} dir
 */
export async function clientFiles(dir) {
  const asIs = new Set(readdirSync(dir));
  /** @type {Set<string>} */
  const scripts = new Set();
  for (const name of [...asIs].filter((f) => f.endsWith('.jsx'))) {
    const script = name.slice(0, -1);
    if (asIs.has(script)) throw Error(`There’s both a ${script} and a ${name} in ${path.basename(dir)}, and they’d have the same address. Delete the one that isn’t used.`);
    asIs.delete(name);
    scripts.add(script);
  }

  /** @type {Map<string, { stamp: string, code: string }>} */
  const built = new Map();
  /** A built script by the name it's served at. Built again only if its file has changed. @param {string} script */
  async function read(script) {
    const file = path.join(dir, `${script}x`);
    const { mtimeMs, size } = await fs.stat(file);
    const stamp = `${mtimeMs} ${size}`;
    const kept = built.get(script);
    if (kept?.stamp === stamp) return kept.code;
    const code = await build(file);
    built.set(script, { stamp, code });
    return code;
  }
  await Promise.all([...scripts].map(read));
  return { dir, asIs, scripts, read };
}
