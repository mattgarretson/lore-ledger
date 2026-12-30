// A throwaway vault for tests, never the real one.
import { once } from 'node:events';
import { temporaryFiles } from '../dev/fixtures.js';
import { currentTargets } from '../lib/targets.js';
import { Vault } from '../lib/vault.js';
import { createApp } from '../lib/app.js';

/** @typedef {Parameters<typeof temporaryFiles>[0]} Files */
/** @typedef {import('../lib/types.js').Config} Config */

/** The comparison fields sent by a rendered note. Snapshot before a simulated phone edit.
 * @param {Vault} vault @param {string} id @param {number} line @param {string} raw */
export function noteTarget(vault, id, line, raw) {
  const targets = currentTargets(vault, id, vault.bodies.get(id) ?? '');
  const matches = [...targets.values()].filter((t) => t.raw === raw);
  const target = matches.find((t) => t.at === line) ?? (matches.length === 1 ? matches[0] : null);
  return { line, raw, scope: target?.scope ?? 'missing', block: target?.block };
}

/** Writes `files` ({ 'Folder/Note.md': text }) to a new folder and reads it as a vault.
 * @param {Files} files @param {Config} [config] */
export async function tempVault(files, config = {}) {
  const made = await temporaryFiles(files);
  try {
    const vault = new Vault(made.root, config);
    await vault.refresh();
    return { ...made, vault };
  } catch (error) {
    await made.cleanup();
    throw error;
  }
}

/** The same, with the wiki running on it. `base` is its address, `host` the name it's reached by.
 * @param {Files} files @param {Config} [config]
 * @param {{host?: 'localhost' | '127.0.0.1', allowAnyHost?: boolean, client?: import('../lib/client.js').ClientFiles}} [options] */
export async function tempWiki(files, config = {}, { host = 'localhost', allowAnyHost = false, client } = {}) {
  const made = await tempVault(files, config);
  const server = createApp(made.vault, { allowAnyHost, client });
  try {
    await once(server.listen(0, '127.0.0.1'), 'listening');
  } catch (error) {
    await made.cleanup();
    throw error;
  }
  const stop = async () => {
    server.closeClients();
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
    await Promise.allSettled(made.vault.queues.values());
    await made.vault.refreshing?.catch(() => {});
    await made.cleanup();
  };
  const address = server.address();
  if (!address || typeof address === 'string') {
    await stop();
    throw Error('Missing temporary TCP address');
  }
  const base = `http://${host}:${address.port}`;
  /** Sends a change the way a page does.
   * @param {string} route @param {unknown} body @param {Record<string, string>} [headers] */
  const put = (route, body, headers = {}) =>
    fetch(`${base}/api/${route}`, { method: 'PUT', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
  return { ...made, server, base, stop, put };
}
