// Making a new note: one form for every kind. What it asks follows the kind, going by the notes of
// that kind already here: which folder they're in, and which details most of them give.
import { h } from 'preact';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { offerAbility } from './abilities.js';
import { FOLLOWS_WORDS } from './ability-parts.js';
import { PageHead, preactView } from './components.js';
import { index, notesById, save, undoChange, world } from './data.js';
import { DraftBook } from './drafts.js';
import { EntryFeedback, useEntryForm } from './entry-form.js';
import { noteUrl, pluralOf, setPage, toast } from './shared.js';

/** @typedef {import('../lib/types.js').NoteSummary} Summary */
/** @typedef {import('./navigation.js').Scope} Scope */
/**
 * What's in the form. `folder` is null until it's picked, so it can follow the kind.
 * `effects`, `growth` and `limits` are an ability's own sections: rows left empty aren't written.
 * @typedef {{ kind: string, custom: string, name: string, folder: string | null, newFolder: string, colors: string[], lead: string, props: Record<string, string>, text: string,
 *   effects: { kind: string, text: string }[], growth: GrowthRow[], limits: string }} Fields
 * @typedef {{ stage: import('../lib/types.js').GrowthStep, percent: string, color: string, text: string }} GrowthRow
 */

/** Choices that aren't a type of their own. A slash can't start a type these would clash with. */
const UNPICKED = '/unpicked', OTHER = '/other', NEW_FOLDER = '/new';
const MOST_COLORS = 3;
const THEME = 'Theme';
/** Details asked for elsewhere in the form, or that hardly anyone fills in by hand. */
const NOT_ASKED = ['type', 'colors', 'needs', 'led by', 'tags', 'tag', 'aliases', 'alias', 'cssclasses'];

/** @param {string} a @param {string} b */
const same = (a, b) => a.toLowerCase() === b.toLowerCase();

/** The notes of each type, the most used type first. The wiki folder is settings, not writing. */
function notesByType() {
  /** @type {Map<string, { type: string, notes: Summary[] }>} */
  const groups = new Map();
  for (const note of index.notes) {
    if (note.isBase || !note.type || note.id.toLowerCase().startsWith('wiki/')) continue;
    const group = groups.get(note.type.toLowerCase()) ?? { type: note.type, notes: [] };
    group.notes.push(note);
    groups.set(note.type.toLowerCase(), group);
  }
  return [...groups.values()].sort((a, b) => b.notes.length - a.notes.length);
}

/** A type as it's already spelled. @param {string} type */
const spelled = (type) => notesByType().find((g) => same(g.type, type))?.type ?? type;

/** The value that comes up most. @template T @param {T[]} list @returns {T | undefined} */
function mostCommon(list) {
  /** @type {Map<T, number>} */
  const counts = new Map();
  for (const item of list) counts.set(item, (counts.get(item) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0];
}

/** Every folder a note can go in. */
function folders() {
  /** @type {string[]} */
  const list = [];
  const add = (/** @type {import('../lib/types.js').FolderNode} */ node) => {
    for (const folder of node.folders) {
      if (same(folder.path, 'wiki')) continue;
      list.push(folder.path);
      add(folder);
    }
  };
  add(index.tree);
  return list;
}

/** Where a kind of note usually goes. With none yet, a folder named after it. @param {string} type */
function usualFolder(type) {
  if (!type) return '';
  const kept = notesByType().find((g) => same(g.type, type));
  if (kept) return mostCommon(kept.notes.map((n) => n.folder)) ?? '';
  const plural = pluralOf(type);
  return folders().find((f) => [type, plural].some((name) => same(f.split('/').pop() ?? '', name))) ?? plural;
}

/** The details at least half of a kind's notes give, and whether each is a list. @param {string} type */
function usualDetails(type) {
  const notes = notesByType().find((g) => same(g.type, type))?.notes ?? [];
  /** @type {Map<string, { key: string, values: unknown[] }>} */
  const found = new Map();
  for (const note of notes) {
    for (const [key, value] of Object.entries(note.props)) {
      const one = found.get(key.toLowerCase()) ?? { key, values: [] };
      one.values.push(value);
      found.set(key.toLowerCase(), one);
    }
  }
  return [...found.values()]
    .filter(({ key, values }) => values.length * 2 >= notes.length && !NOT_ASKED.includes(key.toLowerCase())
      // One with more properties inside it can't be asked for in one box.
      && !values.flat().some((v) => v && typeof v === 'object'))
    .map(({ key, values }) => ({ key, list: values.filter(Array.isArray).length * 2 > values.length }));
}

/** What's between the commas. Commas inside a [[link]] belong to it. @param {string} text */
const parts = (text) => text.match(/(?:\[\[.*?\]\]|[^,])+/g) ?? [];

/** The themes abilities already have, by name: all of them, or only where one of these colors is used. @param {string[]} [colors] */
function themes(colors) {
  const all = world.magic?.abilities ?? [];
  return [...new Set((colors ? all.filter((a) => a.colors.some((c) => colors.includes(c))) : all).flatMap((a) => a.themes))]
    .sort((a, b) => a.localeCompare(b));
}

/** The themes typed in the box. One that's already there keeps its spelling, so fire and Fire stay
 * one group. @param {string} text */
function themesIn(text) {
  const known = themes();
  return [...new Set(parts(text).map((t) => t.trim()).filter(Boolean).map((t) => known.find((k) => same(k, t)) ?? t))];
}

/** The kinds to offer: any with more than one note, and the ones the wiki knows. @param {string} asked */
function kinds(asked) {
  const known = notesByType();
  const offered = known.filter((g) => g.notes.length > 1).map((g) => g.type);
  for (const type of ['Character', world.magic && 'Ability', asked]) {
    if (type && !offered.some((o) => same(o, type))) offered.push(spelled(type));
  }
  return { offered, rest: known.map((g) => g.type).filter((type) => !offered.includes(type)) };
}

/** An ability's themes: a box to type any in, and a button for each one its colors already have.
 * The box is what's saved. The buttons only write in it.
 * @param {{ text: string, colors: string[], set: (text: string) => void }} props */
function Themes({ text, colors, set }) {
  const picked = themesIn(text), near = themes(colors);
  // The browser matches a suggestion against the whole box, so each one starts with what's before the last comma.
  const before = text.slice(0, text.lastIndexOf(',') + 1);
  const left = [...new Set([...near, ...themes()])].filter((t) => !themesIn(before).includes(t));
  return (<div><label class="new-field">Themes <small>Optional. For more than one, put commas between them. It’s listed under each.</small>
      <input type="text" list="themes" value={text} placeholder="Light, sound" onInput={(/** @type {Event} */ e) => set(/** @type {HTMLInputElement} */ (e.currentTarget).value)} />
      <datalist id="themes">{left.map((t) => <option key={t} value={before ? `${before} ${t}` : t}></option>)}</datalist></label>
    {near.length > 0 && (<div class="theme-picks" role="group" aria-label="Themes you already have">{near.map((t) => (<button key={t} type="button" aria-pressed={picked.includes(t)}
      onClick={() => set((picked.includes(t) ? picked.filter((p) => p !== t) : [...picked, t]).join(', '))}>{t}</button>))}</div>)}</div>);
}

/** What the form comes to: the kind, its folder and the rest, worked out from its fields. @param {Fields} fields */
function settle(fields) {
  const { magic } = world;
  const type = fields.kind === UNPICKED ? '' : fields.kind === OTHER ? spelled(fields.custom.trim()) : fields.kind;
  const picked = fields.kind !== UNPICKED && (fields.kind !== OTHER || !!type);
  const isAbility = same(type, 'ability'), isCharacter = same(type, 'character');
  const usual = usualFolder(type);
  const folder = fields.folder === NEW_FOLDER ? fields.newFolder.trim() : fields.folder ?? usual;
  const name = fields.name.replace(/\s+/g, ' ').trim();
  const twin = name ? index.notes.find((n) => !n.isBase && same(n.name, name)) : undefined;
  const wantsColors = !!magic && (isAbility || isCharacter);
  const colors = wantsColors ? fields.colors : [];
  // Two colors are fused, unless one of them only leads the other.
  const lead = isAbility && colors.length === 2 && colors.includes(fields.lead) ? fields.lead : '';
  // An ability's theme has a box of its own.
  const hasTheme = isAbility && wantsColors;
  const details = usualDetails(type).filter(({ key }) => !(hasTheme && same(key, THEME)));
  const problem = isAbility ? partProblem(fields) : '';
  const ready = picked && !!name && !twin && !(isAbility && wantsColors && !colors.length) && !(fields.folder === NEW_FOLDER && !folder) && !problem;
  return { type, picked, isAbility, isCharacter, usual, folder, name, twin, wantsColors, colors, lead, hasTheme, details, ready, problem };
}

/** One draft at a time, since there's one form. */
const KEY = 'New note';
/** @type {DraftBook<null, Fields>} */
const forms = new DraftBook('new note', (d) => [d.name && `# ${d.name}`, ...Object.entries(d.props).filter(([, v]) => v.trim()).map(([k, v]) => `${k}: ${v}`), d.text,
  ...d.effects.filter((e) => e.text.trim()).map((e) => `${e.kind}: ${e.text}`), ...d.growth.filter((g) => g.text.trim()).map((g) => `${stageLabel(g)}: ${g.text}`), d.limits].filter(Boolean).join('\n\n'));

/** @type {[import('../lib/types.js').GrowthStep, string][]} */
const STAGES = [['first', 'At first'], ['around', 'Around a level…'], ['soft cap', 'At soft cap'], ['past', 'Past soft cap']];
/** A Growth row's stage in words. @param {GrowthRow} g */
const stageLabel = (g) => g.stage === 'around' ? `Around ${g.percent || '…'}%` : STAGES.find(([s]) => s === g.stage)?.[1] ?? '';
/** The kinds of effect offered first. Any other word works too. */
const KINDS = ['Sight', 'Sound', 'Smell', 'Feel', 'Heat', 'Taste'];
/** What a new ability's sections start as. */
const freshParts = () => ({
  effects: [{ kind: 'Sight', text: '' }, { kind: 'Sound', text: '' }],
  growth: /** @type {GrowthRow[]} */ ([{ stage: 'first', percent: '', color: '', text: '' }, { stage: 'soft cap', percent: '', color: '', text: '' }, { stage: 'past', percent: '', color: '', text: '' }]),
  limits: '',
});

/** The sections an ability's rows ask for, leaving out empty ones. A row follows their skill with
 * the ability unless it picks one of the ability's colors.
 * @param {Fields} fields @param {string[]} colors @returns {import('../lib/types.js').PartLine[]} */
function partsOf(fields, colors) {
  return [
    ...fields.effects.filter((e) => e.text.trim()).map((e) => ({ part: /** @type {const} */ ('Effects'), kind: e.kind, text: e.text })),
    ...fields.growth.filter((g) => g.text.trim()).map((g) => ({
      part: /** @type {const} */ ('Growth'), stage: g.stage, percent: g.stage === 'around' && /^\d+$/.test(g.percent) ? Number(g.percent) : null,
      color: colors.includes(g.color) ? g.color : null, text: g.text,
    })),
    ...fields.limits.split('\n').filter((l) => l.trim()).map((text) => ({ part: /** @type {const} */ ('Limitations'), text })),
  ];
}

/** Why a row can't be written yet, if it can't. @param {Fields} fields */
function partProblem(fields) {
  if (fields.effects.some((e) => e.text.trim() && !e.kind.trim())) return 'Say what kind each effect is, like Sight or Sound.';
  if (fields.effects.some((e) => /[:[\]#]/.test(e.kind))) return 'Keep each kind of effect to a word or two, without colons or brackets.';
  if (fields.growth.some((g) => g.text.trim() && g.stage === 'around' && !(/^\d+$/.test(g.percent) && Number(g.percent) > 0 && Number(g.percent) < 100))) return 'Give each “Around” stage a level from 1 to 99.';
  return '';
}

/** What the address asks for. @param {URLSearchParams} params @returns {Fields} */
function asked(params) {
  const colors = (params.get('colors') ?? '').split(',').flatMap((c) => world.magic?.names.find((n) => same(n, c)) ?? []);
  // A link can name its folder too: [[Coast/Quay]].
  const path = (params.get('name') ?? '').split('/');
  const name = path.pop() ?? '';
  const type = params.get('type');
  // Made for someone with only one color in their plan: it can only be that one, to start with.
  const plan = planOf(params);
  if (!colors.length && plan.length === 1 && type !== null && same(type, 'ability')) colors.push(...plan);
  return {
    kind: type === null ? UNPICKED : spelled(type), custom: '', name,
    folder: path.length ? path.join('/') : params.get('folder'), newFolder: '',
    colors: [...new Set(colors)].slice(0, MOST_COLORS), lead: '', props: {}, text: '', ...freshParts(),
  };
}

/** The colors the character an ability is being made for plans to drink. @param {URLSearchParams} params */
const planOf = (params) => world.magic?.people.find((p) => p.id === params.get('for'))?.colors ?? [];

/** Somewhere in the wiki to go back to, never another site. @param {string | null} path */
const inside = (path) => (path && /^\/(?![/\\])/.test(path) ? path : null);

/** @param {{ scope: Scope, params: URLSearchParams }} props */
function NewNote({ scope, params }) {
  const { magic } = world;
  const [session, setSession] = useState(() => forms.find(KEY) ?? forms.create(KEY, null, asked(params)));
  const { draft, busy, set, submit } = useEntryForm(session, () => {});
  const form = useRef(/** @type {HTMLFormElement | null} */ (null));
  // The usual folder is nearly always right, so it's only asked about when it isn't.
  const [moving, setMoving] = useState(draft.folder === NEW_FOLDER);
  const folderField = useRef(/** @type {HTMLSelectElement | null} */ (null));
  useLayoutEffect(() => { if (moving) folderField.current?.focus(); }, [moving]);
  useLayoutEffect(() => {
    const first = form.current?.querySelector(draft.kind === UNPICKED ? '[name="kind"]' : draft.name ? 'textarea' : '[data-name]');
    if (first instanceof HTMLElement) first.focus({ preventScroll: true });
  }, []);

  const { type, picked, isAbility, isCharacter, usual, folder, name, twin, wantsColors, colors, lead, hasTheme, details, ready, problem } = settle(draft);
  const forWhom = isAbility ? notesById.get(params.get('for') ?? '') : undefined;
  const plan = forWhom ? planOf(params) : [];
  const { offered, rest } = kinds(params.get('type') ?? '');
  const existing = folders();
  const listed = [...new Set([usual, ...(draft.folder && draft.folder !== NEW_FOLDER ? [draft.folder] : []), ...existing])].filter(Boolean);
  const isNew = (/** @type {string} */ f) => !!f && !existing.some((e) => same(e, f));

  /** @param {Event} e */
  const valueOf = (e) => /** @type {HTMLInputElement} */ (e.currentTarget).value;
  /** @param {string} kind */
  const pickKind = (kind) => {
    // Only choosing a kind isn't work to warn about losing.
    if (session.guarded || !session.discard()) return set({ kind });
    setSession(forms.create(KEY, null, { ...session.value, kind }));
  };
  /** @param {string} color */
  const toggle = (color) => set({ colors: draft.colors.includes(color) ? draft.colors.filter((c) => c !== color) : [...draft.colors, color] });

  /** @param {Event} e */
  const create = (e) => {
    e.preventDefault();
    return submit(async (_edit, fields) => {
      // From the fields as they are now. What's drawn can be one key behind.
      const now = settle(fields);
      if (!now.ready) return;
      const themed = now.hasTheme ? themesIn(fields.props[THEME] ?? '') : [];
      const res = await save('/api/new-note', {
        name: now.name, folder: now.folder, type: now.type, colors: now.colors, text: fields.text,
        ...(now.isAbility && now.wantsColors ? { parts: partsOf(fields, now.colors) } : {}),
        needs: now.isAbility && now.wantsColors ? (now.lead ? 'seasoning' : now.colors.length > 1 ? 'fused' : 'solo') : '',
        ledBy: now.lead,
        props: [
          ...(now.hasTheme ? [{ key: THEME, value: themed.length > 1 ? themed : themed[0] ?? '' }] : []),
          ...now.details.map(({ key, list }) => ({ key, value: list ? parts(fields.props[key] ?? '') : fields.props[key] ?? '' })),
        ],
      }, { draft: session, quiet: true, redraw: false });
      const { id, change } = res;
      if (!res.ok || !id) return;
      if (!res.warning) {
        toast(`Created ${now.name}.`, { action: change ? { label: 'Undo', run: () => undoChange(change) } : null });
      }
      if (forWhom) offerAbility(forWhom.id, id);
      if (scope.isCurrent()) scope.go(forWhom ? noteUrl(forWhom.id) : inside(params.get('from')) ?? noteUrl(id));
    });
  };

  const back = forWhom ? noteUrl(forWhom.id) : inside(params.get('from')) ?? '/';
  const what = type ? type.toLowerCase() : 'note';
  return <>
    <PageHead title={`New ${what}`} meta={forWhom && <span>For {forWhom.title}. You’ll go back to their page to add it.</span>} />
    <form class="new-note" ref={form} data-draft={session.serial} aria-label={`New ${what}`} inert={busy} aria-busy={busy}
      aria-describedby={session.issue ? 'issue-' + session.serial : undefined} onSubmit={create}>
      {!forWhom && (<fieldset class="new-choices"><legend>What are you adding?</legend>
        {[...offered.map((o) => [o, o]), ['', 'Plain note'], [OTHER, 'Something else']].map(([value = '', label]) => (<label key={value}>
          <input type="radio" name="kind" value={value} checked={draft.kind === value} onChange={() => pickKind(value)} />{label}</label>))}
        {draft.kind === OTHER && (<label class="new-field">What kind is it? <input type="text" list="other-kinds" value={draft.custom} placeholder="Vehicle, creature, song…" onInput={(/** @type {Event} */ e) => set({ custom: valueOf(e) })} />
          <datalist id="other-kinds">{rest.map((r) => <option key={r} value={r}></option>)}</datalist></label>)}
      </fieldset>)}
      <div><label class="new-field">Name <input type="text" data-name autocomplete="off" spellcheck={true} value={draft.name} onInput={(/** @type {Event} */ e) => set({ name: valueOf(e) })} /></label>
      <p class="new-hint is-problem" role="status">{twin && <>There’s already a note called <a href={noteUrl(twin.id)} data-note={twin.id}>{twin.name}</a>. Links couldn’t tell the two apart, so pick another name.</>}</p></div>
      {magic && wantsColors && (<fieldset class="new-choices new-colors"><legend>{isAbility ? 'Which colors does it use?' : 'Colors they plan to drink, in order'}{' '}<small>{isCharacter ? 'Optional. Up to three.' : 'Pick one, or two or three for a combination.'}</small></legend>
        {magic.names.map((c) => {
          const at = colors.indexOf(c);
          const outside = plan.length > 0 && !plan.includes(c);
          return (<button key={c} type="button" class={'color-toggle' + (outside ? ' outside-plan' : '')} style={`--c:${magic.hexes[c]}`} aria-pressed={at >= 0}
            aria-description={outside ? `Not in ${forWhom?.title}’s plan` : undefined}
            disabled={at < 0 && colors.length >= MOST_COLORS} onClick={() => toggle(c)}><i></i>{isCharacter && at >= 0 ? `${at + 1}. ` : ''}{c}{at >= 0 && <span class="color-check" aria-hidden="true">✓</span>}</button>);
        })}
        {forWhom && plan.length > 0 && <p class="new-hint">{forWhom.title} plans to drink {plan.join(', ')}. {plan.length < magic.names.length ? 'The others are faded, since they couldn’t use an ability with those.' : ''}</p>}
      </fieldset>)}
      {isAbility && colors.length === 2 && (<fieldset class="new-choices"><legend>How do the two work together?</legend>
        {[['', 'Fused'], ...colors.map((c) => [c, `${c} leads, with some ${colors.find((o) => o !== c)}`])].map(([value = '', label]) => (<label key={value}>
          <input type="radio" name="lead" value={value} checked={lead === value} onChange={() => set({ lead: value })} />{label}</label>))}
      </fieldset>)}
      {hasTheme && h(Themes, { text: draft.props[THEME] ?? '', colors, set: (/** @type {string} */ text) => set({ props: { ...draft.props, [THEME]: text } }) })}
      <label class="new-field">{isAbility ? 'What does it do?' : isCharacter ? 'Who are they?' : 'What do you want to say about it?'} <small>Optional</small>
        <textarea rows={6} value={draft.text} onInput={(/** @type {Event} */ e) => set({ text: valueOf(e) })}></textarea></label>
      {isAbility && wantsColors && <>
        <fieldset class="new-part"><legend>Effects <small>Optional. What people notice when it’s used: how it looks, sounds or smells.</small></legend>
          {draft.effects.map((row, i) => (<div class="new-part-row" key={i}>
            <input type="text" class="new-part-kind" aria-label={`Kind of effect ${i + 1}`} list="effect-kinds" value={row.kind} placeholder="Kind"
              onInput={(/** @type {Event} */ e) => set({ effects: draft.effects.map((r, j) => j === i ? { ...r, kind: valueOf(e) } : r) })} />
            <input type="text" aria-label={`${row.kind || 'Effect'}: what it’s like`} value={row.text} placeholder={i === 0 ? 'The candles flicker first' : i === 1 ? 'A low hum' : ''}
              onInput={(/** @type {Event} */ e) => set({ effects: draft.effects.map((r, j) => j === i ? { ...r, text: valueOf(e) } : r) })} />
          </div>))}
          <datalist id="effect-kinds">{KINDS.map((k) => <option key={k} value={k}></option>)}</datalist>
          <button type="button" class="bullet-add" onClick={() => set({ effects: [...draft.effects, { kind: '', text: '' }] })}>+ Another kind</button>
        </fieldset>
        <fieldset class="new-part"><legend>Growth <small>Optional. What it can do as they get stronger. Fill in the stages you know.</small></legend>
          <p class="new-hint">{FOLLOWS_WORDS}</p>
          {draft.growth.map((row, i) => {
            /** @param {Partial<GrowthRow>} change */
            const change = (change) => set({ growth: draft.growth.map((r, j) => j === i ? { ...r, ...change } : r) });
            return (<div class="new-part-row" key={i}>
              <select aria-label={`Stage ${i + 1}`} value={row.stage} onChange={(/** @type {Event} */ e) => change({ stage: /** @type {GrowthRow['stage']} */ (valueOf(e)) })}>
                {STAGES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
              {row.stage === 'around' && (<label class="new-part-percent"><input type="number" min="1" max="99" step="1" inputmode="numeric" aria-label={`Stage ${i + 1} level`} value={row.percent}
                onInput={(/** @type {Event} */ e) => change({ percent: valueOf(e) })} />%</label>)}
              {colors.length > 0 && (<select aria-label={`Stage ${i + 1} follows`} value={row.color} onChange={(/** @type {Event} */ e) => change({ color: valueOf(e) })}>
                <option value="">Their skill with it</option>{colors.map((c) => <option key={c} value={c}>Their {c} level</option>)}</select>)}
              <input type="text" aria-label={`${stageLabel(row)}: what it can do`} value={row.text} placeholder={row.stage === 'first' ? 'One candle, close enough to touch' : ''}
                onInput={(/** @type {Event} */ e) => change({ text: valueOf(e) })} />
            </div>);
          })}
          <button type="button" class="bullet-add" onClick={() => set({ growth: [...draft.growth, { stage: 'around', percent: '', color: '', text: '' }] })}>+ Another stage</button>
        </fieldset>
        <label class="new-field">Limitations <small>Optional. What it can’t do, or what it costs. One per line.</small>
          <textarea rows={3} value={draft.limits} onInput={(/** @type {Event} */ e) => set({ limits: valueOf(e) })}></textarea></label>
      </>}
      {details.length > 0 && (<fieldset class="new-details"><legend>Details <small>Optional</small></legend>
        {details.map(({ key, list }) => (<label key={key} class="new-field">{key} <input type="text" value={draft.props[key] ?? ''} placeholder={list ? 'Separate with commas' : ''}
          onInput={(/** @type {Event} */ e) => set({ props: { ...draft.props, [key]: valueOf(e) } })} /></label>))}
      </fieldset>)}
      {moving && (<div class="new-folder">
        <label class="new-field">Folder <select ref={folderField} value={draft.folder ?? usual} onChange={(/** @type {Event} */ e) => set({ folder: valueOf(e) })}>
          <option value="">Top of the vault</option>
          {listed.map((f) => <option key={f} value={f}>{f}{isNew(f) ? ' (new folder)' : ''}</option>)}
          <option value={NEW_FOLDER}>New folder…</option>
        </select></label>
        {draft.folder === NEW_FOLDER && <label class="new-field">Its name <input type="text" value={draft.newFolder} onInput={(/** @type {Event} */ e) => set({ newFolder: valueOf(e) })} /></label>}
      </div>)}
      {h(EntryFeedback, { session, title: 'Not saved. That would start them out breaking the ladder.' })}
      {problem && <p class="new-hint is-problem" role="status">{problem}</p>}
      <p class="new-hint">{picked && name && !twin ? <>Makes <code>{folder ? `${folder}/` : ''}{name}.md</code>{isNew(folder) ? ' in a new folder' : ''}</>
        : !picked ? 'Pick what you’re adding to start.' : 'Give it a name and it’s ready. You can fill in the rest later.'}{picked && !moving && <> <button type="button" class="link-button" onClick={() => setMoving(true)}>Change folder</button></>}</p>
      <div class="new-actions">
        <button type="submit" class="button-solid" disabled={!ready || busy}>{session.pending ? 'Creating…' : `Create ${what}`}</button>
        <a class="button-link" href={back}>Cancel</a>
      </div>
    </form>
  </>;
}

/** @param {Scope} scope @returns {import('./navigation.js').View} */
export function viewNew(scope) {
  setPage('New note', [{ label: 'New note' }]);
  if (!index.canEdit) return { html: '<p class="message">New notes can only be made on the computer running the wiki. <a href="/">Back to the overview</a>.</p>' };
  return preactView('wide narrow', h(NewNote, { scope, params: scope.address.params }));
}
