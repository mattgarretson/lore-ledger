// A mistake in config.json should say what to fix, not show the wiki's code.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { temporaryFiles } from '../dev/fixtures.js';
import { readConfig, readPort } from '../lib/config.js';

test('config.json is read, and each mistake gets its own advice', async (t) => {
  const made = await temporaryFiles({
    'good.json': '\uFEFF{ "vault": "C:/Vault", "port": 4400 }',
    'slashes.json': '{ "vault": "C:\\Users\\me\\Vault" }',
    'comma.json': '{ "vault": "C:/Vault" "port": 4400 }',
    'escaped.json': '{ "vault": "C:\\\\Vault" "port": 4400 }',
    'list.json': '[]',
    'number.json': '{ "vault": 5 }',
  });
  t.after(made.cleanup);
  const read = (/** @type {string} */ name) => readConfig(path.join(made.root, name));
  assert.deepEqual(read('good.json'), { config: { vault: 'C:/Vault', port: 4400 }, problem: null });
  assert.match(read('missing.json').problem ?? '', /There's no config\.json here:[\s\S]*missing\.json[\s\S]*"vault": "C:\/Users/);
  assert.match(read('slashes.json').problem ?? '', /single backslashes/);
  for (const name of ['comma.json', 'escaped.json']) assert.match(read(name).problem ?? '', /missing comma or quote mark/);
  assert.match(read('list.json').problem ?? '', /should look something like this/);
  assert.match(read('number.json').problem ?? '', /path in quotes/);
});

test('only a real port number is used', () => {
  assert.equal(readPort('4317'), 4317);
  assert.equal(readPort(80), 80);
  for (const bad of ['abc', '', ' ', '-1', '70000', '43.5', undefined, null]) assert.equal(readPort(bad), null, String(bad));
});
