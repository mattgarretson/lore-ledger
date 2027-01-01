// Turning .jsx files into scripts a browser can run. Uses made-up files in a temporary folder.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { temporaryFiles } from '../dev/fixtures.js';
import { clientFiles } from '../lib/client.js';
import { tempWiki } from './helpers.js';

const PANEL = "import { name } from './name.js';\n\nexport const Panel = () => <p class=\"none\">Hello {name}</p>;\n";
const NAME = "export const name = 'Mira';\n";

/** A wiki whose browser files are these. */
async function wikiWith(t, files) {
  const made = await temporaryFiles(files);
  t.after(made.cleanup);
  const client = await clientFiles(made.root);
  const wiki = await tempWiki({ 'Note.md': 'Hello.\n' }, {}, { client });
  t.after(wiki.stop);
  return { client, file: (name) => path.join(made.root, name), get: (address) => fetch(wiki.base + address) };
}

test('a .jsx file is served as a script, and a .js file just as it’s written', async (t) => {
  const { get } = await wikiWith(t, { 'panel.jsx': PANEL, 'name.js': NAME });
  const built = await get('/panel.js');
  assert.equal(built.status, 200);
  assert.match(built.headers.get('content-type'), /javascript/);
  const code = await built.text();
  assert.match(code, /from "preact\/jsx-runtime"/);
  assert.match(code, /from "\.\/name\.js"/, 'imports keep the address they were written with');
  assert.doesNotMatch(code, /<p class/);
  assert.match(code, /sourceMappingURL=data:/, 'the browser can point at the real line');
  assert.equal(await (await get('/name.js')).text(), NAME);
});

test('the .jsx address doesn’t give out the source', async (t) => {
  const { get } = await wikiWith(t, { 'panel.jsx': PANEL, 'name.js': NAME });
  const res = await get('/panel.jsx');
  assert.match(res.headers.get('content-type'), /html/, 'it’s just the app page, like any unknown address');
  assert.doesNotMatch(await res.text(), /Hello \{name\}/);
});

test('a changed file is built again on the next request, and an unchanged one isn’t', async (t) => {
  const { client, file, get } = await wikiWith(t, { 'panel.jsx': PANEL, 'name.js': NAME });
  const first = await client.read('panel.js');
  assert.equal(await client.read('panel.js'), first);
  await writeFile(file('panel.jsx'), PANEL.replace('Hello', 'Good evening'));
  assert.match(await (await get('/panel.js')).text(), /Good evening/);
});

test('a mistake stops the wiki from starting, and says which file and line', async (t) => {
  const made = await temporaryFiles({ 'fine.jsx': PANEL, 'broken.jsx': 'const a = 1;\nexport const B = () => <p>Hello</b>;\n' });
  t.after(made.cleanup);
  await assert.rejects(clientFiles(made.root), (error) => {
    assert.match(error.message, /broken\.jsx, line 2: /);
    assert.match(error.message, /<p>Hello<\/b>/);
    return true;
  });
});

test('a mistake made while it’s running fails only that script, until it’s fixed', async (t) => {
  const { file, get } = await wikiWith(t, { 'panel.jsx': PANEL, 'other.jsx': PANEL, 'name.js': NAME });
  const said = t.mock.method(console, 'error', () => {});
  await writeFile(file('panel.jsx'), 'export const Panel = () => <p>Hello</b>;\n');
  const broken = await get('/panel.js');
  assert.equal(broken.status, 500);
  assert.match(await broken.text(), /panel\.jsx, line 1: /);
  assert.match(String(said.mock.calls[0].arguments[0]), /panel\.jsx, line 1: /);
  assert.equal((await get('/other.js')).status, 200);
  await writeFile(file('panel.jsx'), PANEL);
  assert.equal((await get('/panel.js')).status, 200);
});

test('two files that would share an address are refused', async (t) => {
  const made = await temporaryFiles({ 'panel.jsx': PANEL, 'panel.js': NAME });
  t.after(made.cleanup);
  await assert.rejects(clientFiles(made.root), /both a panel\.js and a panel\.jsx/);
});

test('every .jsx file the wiki has can be built', async () => {
  const folder = new URL('../public/', import.meta.url);
  const pages = (await readdir(folder)).filter((f) => f.endsWith('.jsx')).map((f) => f.slice(0, -1));
  const { scripts } = await clientFiles(path.resolve(import.meta.dirname, '../public'));
  assert.deepEqual([...scripts].sort(), [...pages, 'entis/index.css', 'entis/index.js'].sort());
});

test('a copy without the Entis parts says so instead of showing blank pages', async (t) => {
  const made = await temporaryFiles({ 'page.jsx': "import { Button } from './entis/index.js';\nexport const Page = () => <Button>Save</Button>;\n" });
  t.after(made.cleanup);
  await assert.rejects(clientFiles(made.root), /public\/entis is missing.*copy it over/);
});

test('the Entis parts are joined into one script and one stylesheet, and use the page’s own Preact', async (t) => {
  const client = await clientFiles(path.resolve(import.meta.dirname, '../public'));
  const wiki = await tempWiki({ 'Note.md': 'Hello.\n' }, {}, { client });
  t.after(wiki.stop);
  const script = await fetch(wiki.base + '/entis/index.js');
  assert.match(script.headers.get('content-type'), /javascript/);
  const code = await script.text();
  assert.match(code, /from ?"preact\/hooks"/, 'a second copy of Preact would break every part');
  assert.match(code, /export ?\{[^}]*\bButton\b/);
  const styles = await fetch(wiki.base + '/entis/index.css');
  assert.match(styles.headers.get('content-type'), /css/);
  assert.match(await styles.text(), /\.gu-button/);
  assert.match((await fetch(wiki.base + '/entis/Button.tsx')).headers.get('content-type'), /html/, 'the source itself isn’t given out');
});
