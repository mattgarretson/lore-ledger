// Deliberately separate from server.js. No personal configuration, path
// overrides, LAN mode or "open whichever server already uses the port".
import { exec } from 'node:child_process';
import { closeSync, openSync, realpathSync, unlinkSync } from 'node:fs';
import { once } from 'node:events';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from '../lib/app.js';
import { Vault } from '../lib/vault.js';
import { demoFolder } from './demo-folder.js';
import { settings } from './world.js';

const args = process.argv.slice(2);
if (args.some(arg => !['--reset', '--problems', '--open'].includes(arg))) throw Error('Only --reset, --problems and --open are supported.');
const faults = args.includes('--problems');
const reset = args.includes('--reset');
const project = realpathSync.native(fileURLToPath(new URL('../', import.meta.url)));
const lock = path.join(project, '.wiki-demo.lock');
try {
  closeSync(openSync(lock, 'wx'));
} catch (cause) {
  throw Error('Cannot lock the demo. Stop the other demo before launching or resetting. See README for interrupted runs.', { cause });
}
process.on('exit', () => unlinkSync(lock));

const root = await demoFolder(project, { reset, faults });
const vault = new Vault(root, { ...settings, demo: true });
vault.name = faults ? 'DEMO · Intentional problems' : 'DEMO · Salt Choir';
await vault.refresh();
if (vault.readErrors.length || !vault.magic || !vault.notes.has('Salt Choir')) {
  throw Error('Incomplete demo. Stop and reset it before trying again.');
}
console.log(`${vault.name} — ${root}`);
if (reset) {
  console.log('Restored the generated notes and cleared demo history.');
} else {
  const server = createApp(vault);
  const port = 4318;
  const url = `http://127.0.0.1:${port}/`;
  await once(server.listen(port, '127.0.0.1'), 'listening');
  const unwatch = vault.watch();
  console.log(`Open ${url} — Ctrl+C to stop.`);
  const stop = async () => {
    unwatch();
    server.closeClients();
    server.close();
    server.closeAllConnections();
    await Promise.allSettled(vault.queues.values());
    await vault.refreshing?.catch(() => {});
  };
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGBREAK', 'SIGHUP']) process.once(signal, stop);
  if (process.connected) process.once('disconnect', stop);

  // Only open a tab after our own demo has acquired the port.
  if (args.includes('--open')) {
    const open = process.platform === 'win32' ? 'start ""' : process.platform === 'darwin' ? 'open' : 'xdg-open';
    exec(`${open} "${url}"`, error => {
      if (error) console.warn(`Couldn’t open your browser. Visit ${url} to see the demo.`);
    });
  }
}
