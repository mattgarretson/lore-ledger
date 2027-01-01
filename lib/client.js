// Browsers can't read JSX, so the .jsx files in public/ are turned into plain JavaScript here and
// kept in memory. Each one is served at the same address with .js on the end. The Entis parts in
// public/entis are many small files with styles of their own, so those are joined into one script
// and one stylesheet. Nothing is written to disk, so there's never an old build to run by mistake.
import { promises as fs, existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { build as join, transform } from 'esbuild';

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

/** The Entis parts, and the two addresses they're served at once joined. */
const PARTS = 'entis', PARTS_JS = `${PARTS}/index.js`, PARTS_CSS = `${PARTS}/index.css`;

/** An id for each part that asks for one, the same for as long as it's on the page. */
const IDS = `import { useState } from 'preact/hooks';
let last = 0;
export const useId = () => useState(() => 'entis-' + ++last)[0];`;

/**
 * Every Entis part as one script and one stylesheet. Preact stays outside, so the parts and the
 * wiki's own pages share the copy the browser already has.
 * @param {string} dir  the folder holding them
 * @returns {Promise<Map<string, string>>} each one by the address it's served at
 */
async function joinParts(dir) {
  const { outputFiles } = await join({
    entryPoints: [path.join(dir, 'index.ts')], outdir: dir, bundle: true, write: false, format: 'esm',
    jsx: 'automatic', jsxImportSource: 'preact', charset: 'utf8', logLevel: 'silent', minify: true,
    plugins: [{ name: 'the-wikis-own', setup(made) {
      made.onResolve({ filter: /^preact(\/hooks|\/jsx-runtime)?$/ }, ({ path }) => ({ path, external: true }));
      // Preact numbers its automatic ids afresh for everything drawn on its own, and a page here has
      // many such pieces. Two fields with one id would share a label, so these count once for them all.
      made.onLoad({ filter: /\.tsx$/ }, async ({ path: file }) => ({
        contents: (await fs.readFile(file, 'utf8')).replace(/(import \{[^}]*?)\buseId\b,?([^}]*\} from "preact\/compat";)/, '$1$2\nimport { useId } from "the-wikis-ids";'),
        loader: 'tsx',
      }));
      made.onResolve({ filter: /^the-wikis-ids$/ }, ({ path }) => ({ path, namespace: 'ids' }));
      made.onLoad({ filter: /./, namespace: 'ids' }, () => ({ resolveDir: dir, loader: 'js', contents: IDS }));
      // The look asks Google for its fonts. The wiki works offline and has the same ones in public/.
      made.onResolve({ filter: /^https:/ }, ({ path }) => ({ path, namespace: 'nothing' }));
      made.onLoad({ filter: /./, namespace: 'nothing' }, () => ({ contents: '', loader: 'css' }));
    } }],
  });
  return new Map(outputFiles.map((file) => [`${PARTS}/${path.basename(file.path)}`, file.text]));
}

/** Changes whenever one of the parts does. @param {string} dir */
async function stampOf(dir) {
  const stats = await Promise.all((await fs.readdir(dir)).map((name) => fs.stat(path.join(dir, name))));
  return stats.map(({ mtimeMs, size }) => `${mtimeMs} ${size}`).join('|');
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
  const parts = path.join(dir, PARTS);
  const hasParts = existsSync(path.join(parts, 'index.ts'));
  /** @type {{ stamp: string, files: Promise<Map<string, string>> } | undefined} */
  let joined;
  /** One of the two joined files. Both come from one go, even when they're asked for together. @param {string} name */
  async function readParts(name) {
    const stamp = await stampOf(parts);
    if (joined?.stamp !== stamp) joined = { stamp, files: joinParts(parts) };
    const code = (await joined.files).get(name);
    if (code === undefined) throw Error(`There’s no ${name}`);
    return code;
  }
  const [, ...ready] = await Promise.all([hasParts && readParts(PARTS_JS), ...[...scripts].map(read)]);
  // That folder stays out of the repo, so a fresh copy hasn't got it, and every page would just be blank.
  if (!hasParts && ready.some((code) => code.includes(`"./${PARTS_JS}"`))) {
    throw Error(`The folder public/${PARTS} is missing, and the wiki draws its pages with what’s in it. It isn’t kept in the repo, so copy it over from a computer where the wiki works.`);
  }
  if (hasParts) for (const name of [PARTS_JS, PARTS_CSS]) scripts.add(name);
  return { dir, asIs, scripts, read: (/** @type {string} */ name) => (name.startsWith(`${PARTS}/`) ? readParts(name) : read(name)) };
}
