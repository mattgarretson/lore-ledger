// Starts the wiki.  node server.js [--open] [--lan] [--port 4317] [--vault <folder>]
import { exec } from 'node:child_process';
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Vault } from './lib/vault.js';
import { createApp } from './lib/app.js';
import { readConfig, readPort } from './lib/config.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
/** @param {string} name */
const flag = (name) => args.includes(`--${name}`);
/** @param {string} name */
const option = (name) => {
  const at = args.indexOf(`--${name}`);
  return at >= 0 ? args[at + 1] : undefined;
};

const { config, problem } = readConfig(path.join(here, 'config.json'));
if (!config) {
  console.error(`\n${problem}\n\nThen try again.\n`);
  process.exit(1);
}
const vaultSetting = option('vault') || process.env.WIKI_VAULT || config.vault;
if (!vaultSetting) {
  console.error('\nNo vault folder is set. Put its path under "vault" in config.json and try again.\n');
  process.exit(1);
}
const vaultPath = path.normalize(vaultSetting);
const askedPort = option('port') || process.env.WIKI_PORT || config.port || 4317;
const port = readPort(askedPort);
if (port === null) {
  console.error(`\n"${askedPort}" can't be used as the port. Put a number from 1 to 65535 under "port" in config.json, like 4317, and try again.\n`);
  process.exit(1);
}
const lan = flag('lan');
const url = `http://localhost:${port}`;

function openBrowser() {
  const command =
    process.platform === 'win32' ? `start "" "${url}"` : process.platform === 'darwin' ? `open "${url}"` : `xdg-open "${url}"`;
  exec(command, () => {});
}

if (!existsSync(vaultPath)) {
  console.error(`\nCan't find the vault at:\n  ${vaultPath}\n\nFix the "vault" path in config.json and try again.\n`);
  process.exit(1);
}

const vault = new Vault(vaultPath, config);
await vault.refresh();

const server = createApp(vault, { allowAnyHost: lan });

server.on('error', async (/** @type {NodeJS.ErrnoException} */ err) => {
  if (err.code !== 'EADDRINUSE') throw err;
  // Probably already running from an earlier double-click. Just open it.
  try {
    const res = await fetch(`${url}/api/health`);
    const health = await res.json();
    if (health.app === 'lore-ledger') {
      console.log(`The wiki is already running at ${url}`);
      if (flag('open')) openBrowser();
      process.exit(0);
    }
  } catch {
    // Fall through to the error below.
  }
  console.error(`\nPort ${port} is in use by another program. Change "port" in config.json.\n`);
  process.exit(1);
});

server.listen(port, lan ? '0.0.0.0' : '127.0.0.1', () => {
  vault.watch();
  console.log(`\n  ${vault.name}: ${[...vault.notes.values()].filter((n) => !n.isBase).length} notes`);
  console.log(`  Using ${vaultPath}\n`);
  console.log(`  Open  ${url}`);
  if (lan) {
    for (const nets of Object.values(os.networkInterfaces())) {
      for (const net of nets || []) {
        if (net.family === 'IPv4' && !net.internal) console.log(`  Phone http://${net.address}:${port}`);
      }
    }
    console.log('\n  Anyone on this network can read the wiki while this is running. There is no password.');
    console.log('  Editing only works on this computer, not from the network.');
  }
  console.log('\n  Keeps updating as notes change. Close this window to stop.\n');
  if (flag('open')) openBrowser();
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    server.closeClients();
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 300).unref();
  });
}
