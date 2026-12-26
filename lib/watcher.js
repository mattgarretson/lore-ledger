// Runs as its own process: reports file changes to the wiki server.
// Node's Windows file watcher can abort the whole process on some paths, and an
// abort can't be caught, so it lives here where a crash can't take the wiki down.
import { watch } from 'node:fs';

const root = process.argv[2];
if (!root) throw Error('Missing watch directory');

const watcher = watch(root, { recursive: true }, (_event, filename) => {
  if (filename?.startsWith('.')) return; // .obsidian churns constantly
  process.send?.('changed');
});
watcher.on('error', () => process.exit(1));

// Exit along with the server.
process.on('disconnect', () => process.exit(0));
