// The HTTP side: JSON API, static files, vault attachments, and live updates.
import http from 'node:http';
import { createReadStream, promises as fs } from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { ACTIONS, answerFor } from './actions.js';
import { clientFiles } from './client.js';
import { search } from './search.js';
import { browse, dayView, indexView, missingView, noteView } from './views.js';

/** @typedef {import('node:http').IncomingMessage} IncomingMessage */
/** @typedef {import('node:http').ServerResponse} ServerResponse */
/** @typedef {import('./vault.js').Vault} Vault */
/** @typedef {import('./actions.js').Action} Action */
/** The wiki's server, which can also end every live-update stream so it can close. @typedef {http.Server & { closeClients: () => void }} WikiServer */
/** @typedef {(vault: Vault, url: URL, req: IncomingMessage) => [number, object] | Promise<[number, object]>} Read */

const PUBLIC_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
/** Built as the wiki starts, so a mistake in one stops it there and says which file. */
const CLIENT = await clientFiles(PUBLIC_DIR);
const MODULES_DIR = path.join(PUBLIC_DIR, '..', 'node_modules');
/**
 * The browser libraries the pages use, served straight from where npm installed them, so their
 * version is whatever package.json says. index.html's import map gives each its usual name.
 * Only these exact files are served from node_modules.
 * @type {Record<string, string>}
 */
const VENDOR = {
  '/vendor/preact.js': 'preact/dist/preact.mjs',
  '/vendor/preact-hooks.js': 'preact/hooks/dist/hooks.mjs',
  // What the built .jsx files call to make each element.
  '/vendor/preact-jsx-runtime.js': 'preact/jsx-runtime/dist/jsxRuntime.mjs',
};

/** @type {Record<string, string>} */
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.bmp': 'image/bmp',
  '.pdf': 'application/pdf',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

/**
 * @param {ServerResponse} res
 * @param {number} status
 * @param {unknown} body
 */
function json(res, status, body) {
  const data = JSON.stringify(body);
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(data);
}

/**
 * @param {ServerResponse} res
 * @param {string} file
 * @param {{ nosniff?: boolean }} [options]
 * @returns {Promise<boolean>}
 */
async function sendFile(res, file, { nosniff = false } = {}) {
  try {
    if (nosniff && path.relative(file, await fs.realpath(file)) !== '') return false;
    const stat = await fs.stat(file);
    if (!stat.isFile()) throw new Error('not a file');
    /** @type {Record<string, string | number>} */
    const headers = {
      'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
      'content-length': stat.size,
      'cache-control': 'no-cache',
    };
    if (nosniff) {
      headers['x-content-type-options'] = 'nosniff';
      // Vault SVGs open as images, never as pages that can run scripts.
      headers['content-security-policy'] = "default-src 'none'; style-src 'unsafe-inline'; sandbox";
    }
    // The browser may have hung up while the file was being checked. There's no one to answer, and
    // opening the file anyway would leave it open.
    if (res.destroyed) return true;
    res.writeHead(200, headers);
    // A file can fail partway, like one iCloud hasn't finished downloading. That ends this answer, not the wiki.
    pipeline(createReadStream(file), res, () => {});
    return true;
  } catch {
    return false;
  }
}

/**
 * A script built from a .jsx file, or the joined Entis parts. A mistake made while the wiki is running fails this one script
 * and says where it is in the server's window, so fixing the file and reloading is enough.
 * @param {ServerResponse} res
 * @param {import('./client.js').ClientFiles} client
 * @param {string} script
 */
async function sendScript(res, client, script) {
  let code;
  try {
    code = await client.read(script);
  } catch (err) {
    console.error(err);
    res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' });
    res.end(err instanceof Error ? err.message : String(err));
    return;
  }
  res.writeHead(200, { 'content-type': MIME[path.extname(script)] ?? 'text/plain', 'content-length': Buffer.byteLength(code), 'cache-control': 'no-cache' });
  res.end(code);
}

const MAX_NOTE_BYTES = 20 * 1024 * 1024;
const LOCAL_NAMES = ['localhost', '127.0.0.1', '[::1]'];
/** @param {IncomingMessage} req */
const hostName = (req) => (req.headers.host || '').replace(/:\d+$/, '').toLowerCase();

/**
 * Editing is for the computer running the wiki. --lan has no password, so a phone
 * or anyone else on the network can read but not write. Checking the name as well
 * as the connection stops a website pointing its own domain at 127.0.0.1.
 * @param {IncomingMessage} req
 */
function canEdit(req) {
  const from = req.socket.remoteAddress;
  return ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(/** @type {string} */ (from)) && LOCAL_NAMES.includes(hostName(req));
}

/**
 * Browsers name the site asking. Only the wiki's own pages may save.
 * @param {IncomingMessage} req
 */
function sameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    return new URL(origin).host === req.headers.host;
  } catch {
    return false;
  }
}

/**
 * @param {IncomingMessage} req
 * @returns {Promise<string | null>}
 */
async function readBody(req) {
  /** @type {Buffer[]} */
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_NOTE_BYTES) return null;
    chunks.push(chunk);
  }
  try {
    return new TextDecoder('utf8', { fatal: true }).decode(Buffer.concat(chunks));
  } catch {
    return ''; // rejected as malformed JSON
  }
}

/**
 * What a page can ask to read: route -> [http code, body].
 * @type {Record<string, Read>}
 */
const READS = {
  '/api/health': (vault) => [200, { app: 'lore-ledger', vault: vault.name, version: vault.version }],
  '/api/index': (vault, _url, req) => [200, { ...indexView(vault), canEdit: canEdit(req) }],
  '/api/note': (vault, url) => {
    const id = url.searchParams.get('id') || '';
    // A renamed-case or short-form link still finds its note.
    const found = noteView(vault, id) ?? noteView(vault, /** @type {string} */ (vault.resolveId(id)));
    return found ? [200, found] : [404, { missing: missingView(vault, id) }];
  },
  '/api/search': (vault, url) => [200, { results: search(vault, url.searchParams.get('q') || '') }],
  '/api/world': (vault, _url, req) => {
    const { magic, cast, version, boot } = vault;
    // Only detail pages show the (potentially huge) passage lists. Preserve
    // the full API for other readers, including tabs open across a restart.
    if (!magic || req.headers['x-wiki-view'] !== 'summary') return [200, { magic, cast, version, boot }];
    const compact = { ...magic,
      colors: magic.colors.map(({ elsewhere, ...item }) => item),
      pairs: magic.pairs.map(({ elsewhere, ...item }) => item),
      triples: magic.triples.map(({ elsewhere, ...item }) => item),
    };
    return [200, { magic: compact, cast, version, boot }];
  },
  '/api/passages': ({ magic }, url) => {
    const key = url.searchParams.get('key');
    const item = magic && [...magic.colors, ...magic.pairs, ...magic.triples].find(x => x.key === key);
    return item ? [200, { elsewhere: item.elsewhere }] : [404, { error: 'No such color or combination.' }];
  },
  '/api/day': (vault, url) => {
    const asked = url.searchParams.get('day');
    const day = asked === null || asked === '' ? null : Number(asked);
    if (day !== null && (!Number.isSafeInteger(day) || day < 0)) return [400, { error: 'A day is a whole number, 0 or more.' }];
    const view = dayView(vault, day);
    return view ? [200, view] : [404, { error: 'The magic system isn’t set up, so there’s no one to show.' }];
  },
  '/api/tasks': (vault) => [200, { tasks: vault.tasks }],
  '/api/changes': async (vault) => [200, { changes: await vault.recentChanges() }],
  '/api/browse': (vault, { searchParams: q }) => [200, {
    notes: browse(vault, {
      key: q.get('key') || undefined,
      value: q.get('value') || undefined,
      tag: q.get('tag') || undefined,
      folder: q.has('folder') ? /** @type {string} */ (q.get('folder')) : undefined,
    }),
  }],
};

/**
 * A page asking to change something: checks who's asking and what they sent, then does it.
 * @param {IncomingMessage} req
 * @param {ServerResponse} res
 * @param {Vault} vault
 * @param {Action} action
 * @param {URL} url
 */
async function handleAction(req, res, vault, action, url) {
  if (!canEdit(req)) return json(res, 403, { error: 'Editing only works on the computer running the wiki.' });
  // Only actions with a read get this far without PUT: createApp() turns the rest away.
  if (req.method !== 'PUT') return json(res, ...(await /** @type {NonNullable<Action['read']>} */ (action.read)(vault, url)));
  if (!sameOrigin(req)) return json(res, 403, { error: 'Only the wiki itself can save notes.' });
  // A JSON body also means a browser won't send this from another site without asking first.
  if (!/^application\/json\b/i.test(req.headers['content-type'] || '')) return json(res, 415, { error: 'Expected JSON.' });
  const raw = await readBody(req);
  if (raw === null) return json(res, 413, { error: 'That note is too big to save here.' });
  /** @type {unknown} */
  let body;
  try {
    body = JSON.parse(raw);
  } catch {
    return json(res, 400, { error: 'Expected JSON.' });
  }
  const run = action.prepare(body);
  if (!run) return json(res, 400, { error: action.missing });
  // A link target, ability rule or Settings note can change before the watcher
  // fires. Refresh those inputs, then still read the edited file inside its queue.
  if (url.pathname !== '/api/source' && url.pathname !== '/api/undo') await vault.refresh();
  return json(res, ...answerFor(action, await run(vault)));
}

/**
 * A page listening for changes, until it goes away.
 * @param {IncomingMessage} req
 * @param {ServerResponse} res
 * @param {Vault} vault
 * @param {Set<ServerResponse>} clients
 */
function handleEvents(req, res, vault, clients) {
  res.writeHead(200, {
    'content-type': 'text/event-stream',
    'cache-control': 'no-store',
    connection: 'keep-alive',
  });
  res.write(`event: hello\ndata: ${JSON.stringify({ version: vault.version, boot: vault.boot })}\n\n`);
  clients.add(res);
  const ping = setInterval(() => res.write(': ping\n\n'), 25000);
  req.on('close', () => {
    clearInterval(ping);
    clients.delete(res);
  });
}

/**
 * An attachment from the vault. Only files the vault scan found are servable, so there is
 * no path to traverse out of the vault with, and dot-folders are never included.
 * @param {ServerResponse} res
 * @param {Vault} vault
 * @param {string} route
 */
async function handleAttachment(res, vault, route) {
  let rel;
  try {
    rel = decodeURIComponent(route.slice('/file/'.length));
  } catch {
    res.writeHead(400).end();
    return;
  }
  const known = vault.attachments.get(rel.toLowerCase());
  if (known && (await sendFile(res, path.join(vault.root, known), { nosniff: true }))) return;
  res.writeHead(404).end('Not found');
}

/**
 * @param {IncomingMessage} req
 * @param {ServerResponse} res
 * @param {Vault} vault
 * @param {Set<ServerResponse>} clients
 * @param {URL} url
 * @param {import('./client.js').ClientFiles} client
 */
async function handleRequest(req, res, vault, clients, url, client) {
  const route = url.pathname;
  const action = ACTIONS[route];
  if (action) return handleAction(req, res, vault, action, url);
  if (READS[route]) {
    // Synchronous projections describe exactly the model at call time.
    // History and raw source read fresh disk contents independently.
    if (route !== '/api/changes') {
      res.setHeader('X-Wiki-Boot', vault.boot);
      res.setHeader('X-Wiki-Version', vault.version);
    }
    return json(res, ...(await READS[route](vault, url, req)));
  }
  if (route === '/api/events') return handleEvents(req, res, vault, clients);
  if (route.startsWith('/api/')) return json(res, 404, { error: 'Not found' });
  if (route.startsWith('/file/')) return handleAttachment(res, vault, route);
  const file = route.slice(1);
  if (client.scripts.has(file)) return sendScript(res, client, file);
  if (client.asIs.has(file) && (await sendFile(res, path.join(client.dir, file)))) return undefined;
  if (Object.hasOwn(VENDOR, route) && VENDOR[route] && (await sendFile(res, path.join(MODULES_DIR, VENDOR[route])))) return undefined;
  // Every other path is a page in the client-side app.
  return sendFile(res, path.join(PUBLIC_DIR, 'index.html'));
}

/**
 * @param {Vault} vault
 * @param {{ allowAnyHost?: boolean, client?: import('./client.js').ClientFiles }} [options]
 *   client  the browser's files, when they aren't the ones in public/. Only the tests need that.
 * @returns {WikiServer}
 */
export function createApp(vault, { allowAnyHost = false, client = CLIENT } = {}) {
  /** @type {Set<ServerResponse>} */
  const clients = new Set();
  const unsubscribe = vault.onChange((change) => {
    const payload = `event: changed\ndata: ${JSON.stringify({ ...change, version: vault.version, boot: vault.boot })}\n\n`;
    for (const res of clients) res.write(payload);
  });

  const server = /** @type {WikiServer} */ (http.createServer(async (req, res) => {
    // Another website could show the wiki in a hidden frame and trick you into clicking its buttons.
    res.setHeader('x-frame-options', 'DENY');
    // Without this check, a malicious website could point its own domain at
    // 127.0.0.1 and read the wiki from your browser (DNS rebinding).
    if (!allowAnyHost && !LOCAL_NAMES.includes(hostName(req))) {
      res.writeHead(403).end('Forbidden');
      return;
    }
    let url;
    try {
      url = new URL(/** @type {string} */ (req.url), 'http://localhost');
    } catch {
      res.writeHead(400).end();
      return;
    }
    const action = ACTIONS[url.pathname];
    const reading = req.method === 'GET' || req.method === 'HEAD';
    if (!(reading && (!action || action.read)) && !(req.method === 'PUT' && action)) {
      res.writeHead(405).end();
      return;
    }
    try {
      await handleRequest(req, res, vault, clients, url, client);
    } catch (err) {
      console.error(err);
      if (res.headersSent) res.end();
      else {
        const saving = req.method === 'PUT';
        json(res, 500, { error: saving ? 'The note could not be saved. The file may be busy, so try again in a moment.' : 'Something went wrong reading the vault.' });
      }
    }
  }));
  server.once('close', unsubscribe);
  server.closeClients = () => {
    for (const res of clients) res.end();
    clients.clear();
  };
  return server;
}
