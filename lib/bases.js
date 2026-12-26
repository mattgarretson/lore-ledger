// Renders Obsidian .base files as tables. Covers the filter expressions people
// commonly write; anything else is reported rather than silently misread.
import YAML from 'yaml';
import { esc, linkNames, noteHref, slugify, tagHref } from './markdown.js';
import { getProp, tagMatches, valueText } from './props.js';

/** @typedef {import('./types.js').Note} Note */

/** @param {unknown} value @returns {value is Record<string, unknown>} */
const record = value => !!value && typeof value === 'object' && !Array.isArray(value);

/** @param {unknown} value @returns {value is string} */
const named = value => typeof value === 'string' && !!value.trim();

/** @param {unknown} value @returns {value is {property:string, direction?:string}} */
const sortField = value => record(value) && named(value.property) &&
  (value.direction === undefined || named(value.direction));

/** @param {unknown} value */
function readView(value) {
  if (!record(value)) throw Error('Each view needs a table definition.');
  const { name, filters, order = [], sort = [], groupBy, limit } = value;
  if (!Array.isArray(order) || !order.every(named)) throw Error('Check the column names under order.');
  if (!Array.isArray(sort) || !sort.every(sortField)) throw Error('Each sort needs a property.');
  if (groupBy != null && !sortField(groupBy)) throw Error('Grouping needs a property.');
  return { name: named(name) ? name : 'View', filters, order, sort, groupKey: groupBy?.property,
    limit: typeof limit === 'number' && limit > 0 ? Math.floor(limit) : Infinity };
}

/**
 * @param {string} s
 * @returns {string | number | boolean}
 */
const unquote = (s) => {
  const v = s.trim();
  if (/^".*"$|^'.*'$/.test(v)) return v.slice(1, -1);
  if (v === 'true') return true;
  if (v === 'false') return false;
  if (v !== '' && !Number.isNaN(Number(v))) return Number(v);
  return v;
};

/**
 * @param {Note} note
 * @param {string} field
 */
function fileField(note, field) {
  switch (field) {
    case 'name': return note.name;
    case 'basename': return note.name;
    case 'folder': return note.folder;
    case 'path': return note.path;
    case 'ext': return note.isBase ? 'base' : 'md';
    case 'mtime': return note.mtime;
    case 'tags': return note.tags;
    default: return undefined;
  }
}

/** Columns nothing here can fill: formulas, and facts about a file the wiki doesn't keep.
 * @param {string} key @param {Note} note */
const unknownColumn = (key, note) => /^formula\./.test(key) || (key.startsWith('file.') && fileField(note, key.slice(5)) === undefined);

const WHEN = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

/**
 * @param {Note} note
 * @param {string} ref
 * @returns {unknown}  a property value, as free-form as the YAML
 */
function field(note, ref) {
  const key = ref.trim();
  if (key.startsWith('file.')) return fileField(note, key.slice(5));
  const name = key.replace(/^note\./, '');
  return getProp(note.props, name);
}

/**
 * @param {string} expr
 * @param {Note} note
 * @param {Set<string>} unsupported
 * @returns {boolean | undefined}
 */
function evalExpr(expr, note, unsupported) {
  const src = String(expr).trim();
  if (src.startsWith('!')) {
    const match = evalExpr(src.slice(1), note, unsupported);
    return match === undefined ? undefined : !match;
  }

  // Unknown file metadata and expressions differ from an absent note property.
  /** @param {string} ref */
  const supported = ref => ref.startsWith('file.')
    ? fileField(note, ref.slice(5)) !== undefined
    : /^(?:note\.)?[\p{L}\p{N}_ -]+$/u.test(ref);
  let m = /^(.+?)\.(contains|startsWith|endsWith)\(\s*("[^"]*"|'[^']*')\s*\)$/.exec(src);
  if (m?.[1] && m[3] && supported(m[1])) {
    const value = field(note, m[1]);
    const arg = unquote(m[3]);
    if (m[1] === 'file.tags') {
      const tag = String(arg).replace(/^#/, '').toLowerCase();
      return m[2] === 'contains' && note.tags.some((t) => t.toLowerCase() === tag);
    }
    if (Array.isArray(value)) return m[2] === 'contains' && value.map(String).includes(String(arg));
    if (value == null) return false;
    return String(value)[m[2] === 'contains' ? 'includes' : /** @type {'startsWith' | 'endsWith'} */ (m[2])](String(arg));
  }
  m = /^file\.inFolder\(\s*("[^"]*"|'[^']*')\s*\)$/.exec(src);
  if (m?.[1]) {
    const folder = unquote(m[1]);
    return note.folder === folder || note.folder.startsWith(folder + '/');
  }
  m = /^file\.hasTag\(\s*("[^"]*"|'[^']*')\s*\)$/.exec(src);
  if (m?.[1]) {
    const asked = String(unquote(m[1])).replace(/^#/, '');
    return note.tags.some((t) => tagMatches(t, asked));
  }

  m = /^(.+?)\s*(==|!=)\s*(.+)$/.exec(src);
  if (m?.[1] && m[3] && m[1] !== 'file.tags' && supported(m[1]) && /^(?:"[^"]*"|'[^']*'|true|false|-?\d+(?:\.\d+)?)$/.test(m[3])) {
    const same = String(field(note, m[1]) ?? '') === String(unquote(m[3]));
    return m[2] === '==' ? same : !same;
  }
  unsupported.add(src);
  return undefined;
}

/**
 * Unknown expressions stay unknown even under negation. Only a definite false
 * may remove a row. A known condition can still decide an AND or OR.
 * @param {unknown} filter
 * @param {Note} note
 * @param {Set<string>} unsupported
 * @returns {boolean | undefined}
 */
function evalFilter(filter, note, unsupported) {
  if (filter == null) return true;
  if (typeof filter === 'string') return evalExpr(filter, note, unsupported);
  if (record(filter)) {
    for (const op of ['and', 'or', 'not']) {
      const terms = filter[op];
      if (!Array.isArray(terms)) continue;
      let unknown = false;
      for (const term of terms) {
        const result = evalFilter(term, note, unsupported);
        if (result === undefined) unknown = true;
        else if (op === 'and' && !result) return false;
        else if (op !== 'and' && result) return op === 'or';
      }
      return unknown ? undefined : op !== 'or';
    }
  }
  unsupported.add('unrecognized filter');
  return undefined;
}

/**
 * @param {unknown} a
 * @param {unknown} b
 */
const compare = (a, b) => {
  if (a == null && b == null) return 0;
  if (a == null) return 1;
  if (b == null) return -1;
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' });
};

/**
 * @param {string} key
 * @param {Record<string, unknown>} base
 * @returns {string}
 */
const columnLabel = (key, base) => {
  const column = record(base.properties) ? base.properties[key] : undefined;
  if (record(column) && named(column.displayName)) return column.displayName;
  if (key === 'file.name' || key === 'file.basename') return 'Name';
  if (key === 'file.mtime') return 'Modified';
  return key.replace(/^(file|note|formula)\./, '');
};

/**
 * @param {string} source
 * @param {Note[]} notes
 * @param {(note: Note, text: string) => string} [cell]  a value of a note's property as HTML, with its links working
 * @returns {{html: string, warnings: string[]}}
 */
export function renderBase(source, notes, cell = (_note, text) => esc(linkNames(text))) {
  try {
    return table(YAML.parse(source) ?? {}, notes, cell);
  } catch (err) {
    return { html: '', warnings: [`This base file could not be read: ${/** @type {Error} */ (err).message}`] };
  }
}

/** @param {unknown} base @param {Note[]} notes @param {(note: Note, text: string) => string} cell */
function table(base, notes, cell) {
  if (!record(base) || (base.views !== undefined && !Array.isArray(base.views))) {
    throw Error('Check the list of views.');
  }
  const views = base.views?.length ? base.views.map(readView) : [readView({ name: 'All notes' })];
  /** @type {Set<string>} */
  const unsupported = new Set();
  /** @type {Set<string>} */
  const blank = new Set();
  /** @type {Set<string>} */
  const ids = new Set();
  let html = '';
  /** A group's heading id, different from every other one on the page. @param {string} heading */
  const idFor = (heading) => {
    const base = slugify(heading);
    let id = base;
    for (let n = 2; ids.has(id); n++) id = `${base}-${n}`;
    ids.add(id);
    return id;
  };

  for (const view of views) {
    const matching = notes.filter(
      (n) => !n.isBase && evalFilter(base.filters, n, unsupported) !== false && evalFilter(view.filters, n, unsupported) !== false,
    );
    matching.sort((a, b) => {
      for (const s of view.sort) {
        const diff = compare(field(a, s.property), field(b, s.property));
        if (diff) return String(s.direction).toUpperCase() === 'DESC' ? -diff : diff;
      }
      return a.title.localeCompare(b.title);
    });
    const rows = matching.slice(0, view.limit);

    /** @type {string[]} */
    const columns = view.order.length ? view.order : ['file.name'];
    const groupKey = view.groupKey;
    for (const key of [...columns, ...view.sort.map((s) => s.property), groupKey ?? '']) {
      if (rows[0] && unknownColumn(key.trim(), rows[0])) blank.add(key.trim());
    }
    /** @type {Map<string, Note[]>} */
    const groups = new Map();
    for (const row of rows) {
      const key = groupKey ? valueText(field(row, groupKey) ?? 'Ungrouped') : '';
      if (!groups.has(key)) groups.set(key, []);
      /** @type {Note[]} */ (groups.get(key)).push(row);
    }

    const shown = columns.filter((c) => c !== groupKey);
    if (views.length > 1) html += `<h2>${esc(view.name || 'View')}</h2>`;
    for (const [group, members] of groups) {
      const heading = linkNames(group);
      if (group) html += `<h2 id="${esc(idFor(heading))}">${esc(heading)} <small>${members.length}</small></h2>`;
      html += '<div class="table-scroll"><table class="base-table"><thead><tr>';
      for (const c of shown) html += `<th>${esc(columnLabel(c, base))}</th>`;
      html += '</tr></thead><tbody>';
      for (const note of members) {
        html += '<tr>';
        for (const c of shown) {
          if (c === 'file.name' || c === 'file.basename') {
            html += `<td><a class="wl" href="${esc(noteHref(note.id))}" data-note="${esc(note.id)}">${esc(note.title)}</a></td>`;
          } else if (c === 'file.mtime') {
            html += `<td>${esc(WHEN.format(note.mtime))}</td>`;
          } else if (c === 'file.tags') {
            html += `<td>${note.tags.map((t) => `<a class="tag" href="${esc(tagHref(t))}">#${esc(t)}</a>`).join(' ') || '—'}</td>`;
          } else {
            const value = field(note, c) ?? '—';
            html += `<td>${(Array.isArray(value) ? value : [value]).map((v) => cell(note, valueText(v ?? ''))).join(', ')}</td>`;
          }
        }
        html += '</tr>';
      }
      html += '</tbody></table></div>';
    }
    if (!rows.length) html += '<p class="empty">Nothing in the vault matches this view yet.</p>';
  }

  const warnings = [];
  if (unsupported.size) warnings.push(`Some filters aren’t understood here and were ignored, so this table may list too much: ${[...unsupported].join(', ')}`);
  if (blank.size) warnings.push(`Some columns can’t be worked out here, so they’re blank and can’t sort or group the table: ${[...blank].join(', ')}`);
  return { html, warnings };
}
