// Reads config.json, and says in plain words what's wrong with it if it can't be used.
import { readFileSync } from 'node:fs';

/** @typedef {import('./types.js').Config} Config */

const EXAMPLE = `  {
    "vault": "C:/Users/you/Documents/My Vault"
  }`;

/**
 * @param {string} file
 * @returns {{ config: Config, problem: null } | { config: null, problem: string }}
 */
export function readConfig(file) {
  /** @param {string} problem @returns {{ config: null, problem: string }} */
  const stop = (problem) => ({ config: null, problem });
  let text;
  try {
    // Some editors start a file with an invisible mark, which JSON doesn't allow.
    text = readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
  } catch (err) {
    if (/** @type {NodeJS.ErrnoException} */ (err).code !== 'ENOENT') return stop(`config.json couldn't be opened:\n  ${/** @type {Error} */ (err).message}`);
    return stop(`There's no config.json here:\n  ${file}\n\nMake one that says where your vault is, like this:\n\n${EXAMPLE}`);
  }
  let config;
  try {
    config = JSON.parse(text);
  } catch (err) {
    // A path pasted from File Explorer has single backslashes, which mean something else in JSON.
    const slashes = /"vault"\s*:\s*"[^"\n]*(?<!\\)\\(?!\\)/.test(text);
    return stop(`config.json has a typo in it:\n  ${/** @type {Error} */ (err).message.split('\n')[0]}\n\n${slashes
      ? 'The vault path has single backslashes. Use forward slashes instead, like this:'
      : 'Check for a missing comma or quote mark. It should look something like this:'}\n\n${EXAMPLE}`);
  }
  if (!config || typeof config !== 'object' || Array.isArray(config)) return stop(`config.json should look something like this:\n\n${EXAMPLE}`);
  if (config.vault !== undefined && typeof config.vault !== 'string') return stop(`The "vault" in config.json should be a path in quotes, like this:\n\n${EXAMPLE}`);
  return { config, problem: null };
}

/** The port to use, or null if it isn't one. @param {unknown} value */
export function readPort(value) {
  const port = typeof value === 'string' && !value.trim() ? NaN : Number(value);
  return Number.isInteger(port) && port > 0 && port < 65536 ? port : null;
}
