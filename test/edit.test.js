// Saving notes. Runs against a throwaway vault, never the real one.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createApp } from '../lib/app.js';
import { tempWiki } from './helpers.js';
import { noteView } from '../lib/views.js';

const ORIGINAL = '---\nType: Character\n---\n# Mira\n\nFirst draft.\n';

let root;
let vault;
let server;
let base;
let stop;
const file = (rel = 'Characters/Mira.md') => path.join(root, rel);

/** Node's fetch won't let us set Host, and these tests need to. */
function raw(port, { method = 'GET', url, headers = {}, body }) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, method, path: url, headers }, (res) => {
      let data = '';
      res.on('data', (c) => { data += c; });
      res.on('end', () => resolve({ status: res.statusCode, body: data }));
    });
    req.on('error', reject);
    req.end(body);
  });
}

const getSource = async (id = 'Characters/Mira') => (await fetch(`${base}/api/source?id=${encodeURIComponent(id)}`)).json();
const put = (payload, headers = {}) =>
  fetch(`${base}/api/source`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(payload),
  });

before(async () => {
  ({ root, vault, base, stop, server } = await tempWiki({ 'Characters/Mira.md': ORIGINAL }, {}, { host: '127.0.0.1' }));
});
after(() => stop());
beforeEach(async () => {
  await writeFile(file(), ORIGINAL);
  await vault.refresh();
});

test('reads the real file, properties included', async () => {
  const source = await getSource();
  assert.equal(source.text, ORIGINAL);
  assert.equal(source.path, 'Characters/Mira.md');
  assert.ok(source.rev);
});

test('saving changes the file and the wiki straight away', async () => {
  const { rev } = await getSource();
  const res = await put({ id: 'Characters/Mira', rev, text: ORIGINAL.replace('First', 'Second') });
  assert.equal(res.status, 200);
  assert.match(await readFile(file(), 'utf8'), /Second draft/);
  assert.match(noteView(vault, 'Characters/Mira').html, /Second draft/);
  assert.equal((await res.json()).rev, (await getSource()).rev);
});

test('saving leaves no temporary files behind', async () => {
  const { rev } = await getSource();
  await put({ id: 'Characters/Mira', rev, text: 'New.\n' });
  assert.deepEqual(await readdir(path.join(root, 'Characters')), ['Mira.md']);
});

test('a version changed elsewhere is never overwritten', async () => {
  const { rev } = await getSource();
  const phone = ORIGINAL.replace('First draft', 'Written on the phone');
  await writeFile(file(), phone);
  const res = await put({ id: 'Characters/Mira', rev, text: 'Written in the wiki.\n' });
  assert.equal(res.status, 409);
  const body = await res.json();
  assert.equal(body.text, phone, 'the other version comes back to choose from');
  assert.equal(await readFile(file(), 'utf8'), phone);

  // Choosing to keep yours is a deliberate save against the version you were shown.
  assert.equal((await put({ id: 'Characters/Mira', rev: body.rev, text: 'Written in the wiki.\n' })).status, 200);
  assert.equal(await readFile(file(), 'utf8'), 'Written in the wiki.\n');
});

test('a change the wiki has not noticed yet still counts as a conflict', async () => {
  const { rev } = await getSource();
  await writeFile(file(), 'Just arrived from iCloud.\n');
  assert.equal((await put({ id: 'Characters/Mira', rev, text: 'Mine.\n' })).status, 409);
});

test('saving the same text twice is not a conflict', async () => {
  const { rev } = await getSource();
  const text = 'Pressed save twice.\n';
  assert.equal((await put({ id: 'Characters/Mira', rev, text })).status, 200);
  assert.equal((await put({ id: 'Characters/Mira', rev, text })).status, 200);
});

test('a note that vanished is reported, not recreated', async () => {
  const { rev } = await getSource();
  await rm(file());
  assert.equal((await put({ id: 'Characters/Mira', rev, text: 'Hello.\n' })).status, 404);
  await assert.rejects(readFile(file()));
});

test('Windows line endings and a BOM survive an edit', async () => {
  await writeFile(file(), '﻿# Mira\r\n\r\nOld line.\r\n');
  await vault.refresh();
  const { rev, text } = await getSource();
  assert.equal(text, '# Mira\n\nOld line.\n', 'the editor sees plain newlines');
  await put({ id: 'Characters/Mira', rev, text: '# Mira\n\nNew line.\n' });
  assert.equal(await readFile(file(), 'utf8'), '﻿# Mira\r\n\r\nNew line.\r\n');
});

test('a file that is not UTF-8 is left alone', async () => {
  const bytes = Buffer.from([0x23, 0x20, 0xff, 0xfe, 0x0a]);
  await writeFile(file(), bytes);
  await vault.refresh();
  const { rev, text } = await getSource();
  assert.equal(text, null);
  assert.equal((await put({ id: 'Characters/Mira', rev, text: 'Oops.\n' })).status, 422);
  assert.deepEqual(await readFile(file()), bytes);
});

test('broken properties save, then warn', async () => {
  const { rev } = await getSource();
  const res = await put({ id: 'Characters/Mira', rev, text: '---\nType: [oops\n---\n# Mira\n' });
  assert.equal(res.status, 200);
  assert.match((await res.json()).warnings.join(), /properties/);
});

test('only notes the wiki found can be written', async () => {
  await writeFile(path.join(root, 'secret.txt'), 'keep');
  for (const id of ['../outside', 'secret.txt', 'Characters/Nobody', '.obsidian/app.json']) {
    assert.equal((await put({ id, rev: 'x', text: 'nope' })).status, 404, id);
    assert.equal((await fetch(`${base}/api/source?id=${encodeURIComponent(id)}`)).status, 404, id);
  }
  assert.equal(await readFile(path.join(root, 'secret.txt'), 'utf8'), 'keep');
});

test('another website can not save', async () => {
  const { rev } = await getSource();
  const res = await put({ id: 'Characters/Mira', rev, text: 'hacked' }, { origin: 'https://evil.example' });
  assert.equal(res.status, 403);
  const form = await fetch(`${base}/api/source`, {
    method: 'PUT',
    headers: { 'content-type': 'text/plain' },
    body: JSON.stringify({ id: 'Characters/Mira', rev, text: 'hacked' }),
  });
  assert.equal(form.status, 415);
  assert.equal(await readFile(file(), 'utf8'), ORIGINAL);
});

test('other methods and malformed saves are refused', async () => {
  assert.equal((await fetch(`${base}/api/source`, { method: 'POST' })).status, 405);
  assert.equal((await fetch(`${base}/api/note`, { method: 'PUT' })).status, 405);
  assert.equal((await put({ id: 'Characters/Mira' })).status, 400);
  const bad = await fetch(`${base}/api/source`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: '{' });
  assert.equal(bad.status, 400);
});

test('the wiki tells this computer it can edit', async () => {
  assert.equal((await (await fetch(`${base}/api/index`)).json()).canEdit, true);
});

test('with --lan, a request addressed to the network address can read but not edit', async () => {
  const lan = createApp(vault, { allowAnyHost: true });
  await new Promise((resolve) => lan.listen(0, '127.0.0.1', resolve));
  const { port } = lan.address();
  const host = { host: '192.168.1.20:4317' };
  const index = await raw(port, { url: '/api/index', headers: host });
  assert.equal(JSON.parse(index.body).canEdit, false);
  assert.equal((await raw(port, { url: '/api/source?id=Characters%2FMira', headers: host })).status, 403);
  const { rev } = await getSource();
  const save = await raw(port, {
    method: 'PUT',
    url: '/api/source',
    headers: { ...host, origin: 'http://192.168.1.20:4317', 'content-type': 'application/json' },
    body: JSON.stringify({ id: 'Characters/Mira', rev, text: 'hacked' }),
  });
  assert.equal(save.status, 403);
  assert.equal(await readFile(file(), 'utf8'), ORIGINAL);
  lan.closeClients();
  await new Promise((resolve) => lan.close(resolve));
});

test('with --lan, a website pointing its own name at this computer can not edit', async () => {
  const lan = createApp(vault, { allowAnyHost: true });
  await new Promise((resolve) => lan.listen(0, '127.0.0.1', resolve));
  const { rev } = await getSource();
  const save = await raw(lan.address().port, {
    method: 'PUT',
    url: '/api/source',
    headers: { host: 'evil.example:4317', origin: 'http://evil.example:4317', 'content-type': 'application/json' },
    body: JSON.stringify({ id: 'Characters/Mira', rev, text: 'hacked' }),
  });
  assert.equal(save.status, 403);
  assert.equal(await readFile(file(), 'utf8'), ORIGINAL);
  lan.closeClients();
  await new Promise((resolve) => lan.close(resolve));
});
