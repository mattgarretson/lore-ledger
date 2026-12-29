// Treats the magic notes as data. Reads the structure you already write (### Red
// with **Max** / **Wall**, "**Red + Blue:** x → y (Reviewed)", "### Name (A + B + C)")
// and joins it across notes, plus each character's `Colors` property.
import { attachedBlock } from './targets.js';
import { isWikiData } from './wikidata.js';
import { collator, parseLink, renderNote, slugify } from './markdown.js';
import { abilityChoices, checkAbilities, growthOn, learnedAt, ownLevel, readAbility, readGrowth, readThemes, summaryOf } from './abilities.js';
import { checkAdvancement, milestoneSteps, readAdvancement, stateOn } from './ladder.js';
import {
  capture,
  BUCKETS,
  CAPILLARY_LEVELS,
  LADDER,
  SOFT_CAP,
  BULLET,
  COMBO_HEADING,
  FIELD,
  LABEL_BULLET,
  MOST_COLORS,
  PAIR_STATUSES,
  SORT_LIST,
  findColorList,
  findSectionList,
  isAbilitiesHeading,
  isAdvancementHeading,
  isColorSection,
  isPairsHeading,
  isQuestionsHeading,
  isSixColorsHeading,
  isSoloBounds,
  pairWording,
  parseSections,
  readLadderSteps,
  readScale,
  readLines,
  readPairSection,
  readVerdict,
  blockEnd,
  sectionSpan,
} from './noteshape.js';
import { getProp, isCharacter, splitColors } from './props.js';
import { pitchesIn, readWallLine, stripMarkup, wallGrammar } from './walls.js';

/** @typedef {import('./types.js').Note} Note */
/** @typedef {import('./types.js').Item} Item */
/** @typedef {import('./types.js').ListItem} ListItem */
/** @typedef {import('./types.js').From} From */
/** @typedef {import('./types.js').Passage} Passage */
/** @typedef {import('./types.js').Holder} Holder */
/** @typedef {import('./types.js').LadderState} LadderState */
/** @typedef {import('./types.js').Color} Color */
/** @typedef {import('./types.js').Gathered} Gathered */
/** @typedef {import('./types.js').Pair} Pair */
/** @typedef {import('./types.js').Triple} Triple */
/** @typedef {import('./types.js').Person} Person */
/** @typedef {import('./types.js').Magic} Magic */
/** @typedef {import('./types.js').Powers} Powers */
/** @typedef {import('./types.js').Ability} Ability */
/** @typedef {import('./types.js').PersonAbility} PersonAbility */
/** @typedef {import('./types.js').Milestone} Milestone */
/** @typedef {import('./noteshape.js').Line} Line */
/** @typedef {import('./noteshape.js').Section} Section */

/**
 * A map only ever asked for keys it holds, so a lookup always finds something.
 * @template V
 * @typedef {Omit<Map<string, V>, 'get'> & { get(key: string): V }} Complete
 */

/**
 * @typedef {object} Context
 * @property {string[]} names
 * @property {Complete<number>} rank
 * @property {(list: string[]) => string[]} canon
 * @property {(list: string[]) => string} keyOf
 * @property {(s: string) => string[] | null} parseCombo
 * @property {(s: string) => string} affirmed
 * @property {import('./walls.js').Grammar} grammar
 * @property {Note[]} notes
 * @property {Complete<Section[]>} sectionsOf
 * @property {(text: string) => string} render
 * @property {(raw: string) => Item} item
 * @property {(raw: string) => ListItem} listItem
 * @property {(note: Note, heading: string) => From} sourceOf
 * @property {Note | undefined} system  the magic note, if there's exactly one
 * @property {Note[]} rivals  the notes that could each be it, when there's more than one
 * @property {Line[]} systemLines
 * @property {string[]} issues
 */

/** The context once the system note is known to exist. @typedef {Context & { system: Note }} SystemContext */

/**
 * What every step below shares: the color names and how to turn text into a page's pieces.
 * @param {import('./vault.js').Vault} vault
 * @param {string[]} names
 * @returns {Context}
 */
function makeContext(vault, names) {
  // Only ever asked about color names.
  const rank = /** @type {Complete<number>} */ (new Map(names.map((n, i) => [n, i])));
  const canon = (/** @type {string[]} */ list) => [...list].sort((a, b) => rank.get(a) - rank.get(b));
  const grammar = wallGrammar(names);
  /** @type {Note[]} */
  const notes = [...vault.notes.values()].filter((n) => !n.isBase && !isWikiData(n.id));
  // Only ever asked about these same notes.
  const sectionsOf = /** @type {Complete<Section[]>} */ (new Map(notes.map((n) => [n.id, parseSections(vault.bodies.get(n.id) ?? '')])));
  const render = (/** @type {string} */ text) => vault.renderInline(text);
  const item = (/** @type {string} */ raw) => ({ text: stripMarkup(raw), html: render(raw) });
  const bounded = notes.filter((n) => sectionsOf.get(n.id).some((s) => isSoloBounds(s.text)));
  // A note that only has the heading, like a plan to rethink them, can't stand in for one with the colors.
  const withColors = bounded.filter((n) => sectionsOf.get(n.id).some((s) => isColorSection(s, names)));
  const found = withColors.length ? withColors : bounded;
  // Nothing says which is real: not the name, the folder or the date, which iCloud and saving both change.
  const system = found.length === 1 ? found[0] : undefined;
  const rivals = found.length > 1 ? found : [];
  return {
    names,
    rank,
    canon,
    keyOf: (list) => canon(list).map((c) => c.toLowerCase()).join('+'),
    parseCombo: (s) => {
      const list = s.split('+').map((p) => p.trim());
      return list.every((c) => rank.has(c)) && new Set(list).size === list.length ? list : null;
    },
    affirmed: (s) => s.replace(grammar.negated, ' '),
    grammar,
    notes,
    sectionsOf,
    render,
    item,
    listItem: (raw) => ({ ...item(raw), raw }),
    sourceOf: (note, heading) => ({
      id: note.id,
      title: note.title,
      section: heading,
      slug: note.headings.find((h) => h.text === heading)?.slug ?? slugify(heading),
    }),
    system,
    rivals,
    systemLines: system ? readLines(vault.bodies.get(system.id) ?? '') : [],
    issues: [],
  };
}

/**
 * @param {string} name
 * @param {string} hex
 * @returns {Color}
 */
const emptyColor = (name, hex) => ({
  name,
  key: name.toLowerCase(),
  hex,
  label: '',
  detail: '',
  nature: [],
  max: [],
  wall: [],
  source: null,
  holders: [],
  questions: [],
  elsewhere: [],
  handedTo: [],
});

/** Everything a pair or triple collects from other notes, starting empty. */
/** @returns {Gathered} */
const gathered = () => ({ holders: [], fromWalls: [], ruledOut: [], pitched: [], elsewhere: [], questions: [] });

/** The list's color names go to their pages. Only the name that starts each item, so colors mentioned in a description stay plain. */
/**
 * @param {Note} system
 * @param {string} heading
 * @param {Complete<Color>} colors
 */
function linkSixColors(system, heading, colors) {
  const start = system.html.search(new RegExp(`<h[1-6] id="${slugify(heading)}"`));
  if (start < 0) return;
  const after = system.html.slice(start + 1).search(/<h[1-6][ >]/);
  const end = after < 0 ? system.html.length : start + 1 + after;
  const section = system.html.slice(start, end).replace(
    /(<li[^>]*>\s*<strong>)(<span class="hue"[^>]*>([^<]+)<\/span>)/g,
    (/** @type {string} */ all, /** @type {string} */ open, /** @type {string} */ hue, /** @type {string} */ name) => {
      const c = colors.get(name);
      return c ? `${open}<a class="mention" href="/colors/${c.key}" data-color="${c.key}">${hue}</a>` : all;
    },
  );
  system.html = system.html.slice(0, start) + section + system.html.slice(end);
}

/**
 * The system note's "The six colors" list and each color's Max, Wall and Nature.
 * @param {Context} ctx
 * @param {Complete<Color>} colors
 */
function readColors(ctx, colors) {
  const { system, systemLines, names, listItem, sourceOf } = /** @type {SystemContext} */ (ctx);
  const secs = ctx.sectionsOf.get(system.id);
  const six = secs.find((s) => isSixColorsHeading(s.text));
  for (const line of six?.lines ?? []) {
    const m = LABEL_BULLET.exec(line);
    if (!m?.[1] || !colors.has(m[1])) continue;
    const c = colors.get(m[1]);
    const words = capture(m, 2);
    const cut = /^([^.]*)\.\s*(.*)$/.exec(words);
    c.label = cut?.[1] ?? words;
    c.detail = cut?.[2] ?? '';
  }
  if (six) linkSixColors(system, six.text, colors);
  for (const sec of secs) if (isColorSection(sec, names)) colors.get(sec.text).source = sourceOf(system, sec.text);
  for (const c of colors.values()) {
    for (const bucket of BUCKETS) c[/** @type {'max' | 'wall' | 'nature'} */ (bucket)] = (findColorList(systemLines, c.name, bucket)?.bullets ?? []).map((b) => listItem(b.words));
  }
}

/** @param {Context} ctx */
function readQuestions(ctx) {
  const found = findSectionList(ctx.systemLines, isQuestionsHeading);
  return found && found.bullets.map((b) => ctx.listItem(b.words));
}

/**
 * The Pairs section: "**A + B:** first → Name, what it is. (Reviewed.)" with sub-bullets.
 * @param {Context} ctx
 */
function readPairs(ctx) {
  const { canon, keyOf, parseCombo, item, listItem, sourceOf, system, systemLines, issues } = /** @type {SystemContext} */ (ctx);
  /** @type {Map<string, Pair>} */
  const pairs = new Map();
  const section = readPairSection(systemLines);
  for (const entry of section?.entries ?? []) {
    const list = parseCombo(entry.label);
    if (list?.length !== 2) continue;
    const key = keyOf(list);
    // The first definition is displayed. A save also checks its original wording.
    if (pairs.has(key)) {
      issues.push(`The pair ${canon(list).join(' + ')} has two lines under ${/** @type {{ title: string }} */ (section).title}. The first one is used.`);
      continue;
    }
    const { rest, status, note } = readVerdict(entry.rest);
    const { early, name, gist } = pairWording(rest);
    const [first, second] = canon(list);
    if (!first || !second) continue;
    pairs.set(key, {
      expected: entry.line.raw,
      raw: { early: early ?? '', gist },
      key,
      colors: [first, second],
      name: name || `${first} + ${second}`,
      early: early ? item(early) : null,
      gist: gist ? item(gist.charAt(0).toUpperCase() + gist.slice(1)) : null,
      status,
      statusNote: note ? listItem(note) : null,
      details: entry.details.map((d) => listItem(d.words)),
      source: sourceOf(system, /** @type {{ title: string }} */ (section).title),
      ...gathered(),
    });
  }
  return pairs;
}

/**
 * Headings like "### Name (A + B + C)" in any note, and any tier sort lists.
 * @param {Context} ctx
 */
function readTriples(ctx) {
  const { canon, keyOf, parseCombo, item, sourceOf, issues } = ctx;
  /** @type {Map<string, Triple>} */
  const triples = new Map();
  /** @type {Record<string, string>} */
  const tierNotes = {};
  /** @type {{ tier: string, note: string, names: string[] }[]} */
  const sortLists = [];
  for (const note of ctx.notes) {
    if (ctx.rivals.includes(note)) continue;
    const secs = ctx.sectionsOf.get(note.id);
    for (const sec of secs) {
      const m = COMBO_HEADING.exec(sec.text);
      if (!m) continue;
      const list = parseCombo(capture(m, 2));
      if (list?.length !== MOST_COLORS) continue;
      /** @type {string[]} */
      const summary = [];
      /** @type {Triple['fields']} */
      const fields = [];
      /** @type {Item | null} */
      let verdict = null;
      for (const line of sec.lines) {
        const bullet = BULLET.exec(line);
        if (bullet) {
          const raw = capture(bullet, 2);
          const f = FIELD.exec(raw);
          const label = f ? capture(f, 1) : null;
          const value = item(f ? capture(f, 2) : raw);
          if (label && /^verdict$/i.test(label)) verdict = value;
          else fields.push({ label, ...value, raw });
        } else if (line.trim()) {
          summary.push(line.trim());
        }
      }
      const key = keyOf(list);
      // As with pairs, the first definition is the one shown and edited.
      const first = triples.get(key);
      if (first) {
        issues.push(`Two entries claim ${canon(list).join(' + ')}: ${first.name} and ${capture(m, 1)}. The first one is used.`);
        continue;
      }
      triples.set(key, {
        key,
        colors: canon(list),
        name: capture(m, 1),
        tier: sec.parent || 'Unsorted',
        summary: summary.length ? item(summary.join(' ')) : null,
        fields,
        verdict,
        source: sourceOf(note, sec.text),
        ...gathered(),
      });
    }
    for (const line of secs.flatMap((s) => s.lines)) {
      const m = SORT_LIST.exec(line);
      // The note in brackets is optional, so "- Allies: Tam, Oren" in any note reads like a sort list.
      if (m?.[3]?.includes(',')) sortLists.push({ tier: capture(m, 1), note: m[2] ?? '', names: m[3].split(',').map((s) => s.trim()) });
    }
  }
  const byName = new Map([...triples.values()].map((t) => [t.name.toLowerCase(), t]));
  const tiers = [...new Set([...triples.values()].map((t) => t.tier))];
  for (const list of sortLists) {
    if (!tiers.includes(list.tier)) continue;
    if (list.note) tierNotes[list.tier] = list.note;
    for (const name of list.names) {
      const t = byName.get(name.toLowerCase());
      if (!t) issues.push(`The ${list.tier} sort list names "${name}", but no combo has that name.`);
      else if (t.tier !== list.tier) issues.push(`${t.name} is listed under ${list.tier} but filed under ${t.tier}.`);
    }
  }
  return { triples, tiers, tierNotes };
}

/**
 * Every pair and triple the colors allow should have an entry.
 * @param {Context} ctx
 * @param {Map<string, Pair>} pairs
 * @param {Map<string, Triple>} triples
 */
function checkComplete({ names, keyOf, issues }, pairs, triples) {
  /** @type {(size: number, from?: number, acc?: string[]) => string[][]} */
  const combos = (size, from = 0, acc = []) =>
    acc.length === size
      ? [acc]
      : names.slice(from).flatMap((n, i) => combos(size, from + i + 1, [...acc, n]));
  for (const list of combos(2)) if (!pairs.has(keyOf(list))) issues.push(`No entry for the pair ${list.join(' + ')}.`);
  for (const list of combos(MOST_COLORS)) if (!triples.has(keyOf(list))) issues.push(`No entry for the triple ${list.join(' + ')}.`);
}

/**
 * Every note with Type: Ability, by id. Problems with an ability's own properties and its Growth
 * section show on its page.
 * @param {import('./vault.js').Vault} vault
 * @param {Context} ctx
 * @returns {Map<string, Ability>}
 */
function readAbilities(vault, { notes, names, keyOf }) {
  /** @type {Map<string, Ability>} */
  const abilities = new Map();
  // Themes that differ only in capitals are one theme, like tags. The first spelling is kept.
  /** @type {Map<string, string>} */
  const spellings = new Map();
  const spelled = (/** @type {string} */ theme) => {
    const kept = spellings.get(theme.toLowerCase()) ?? theme;
    spellings.set(theme.toLowerCase(), kept);
    return kept;
  };
  for (const note of notes.filter((n) => String(n.type ?? '').toLowerCase() === 'ability')) {
    const { colors, needs, ledBy, problems } = readAbility(note, names);
    const { growth, problems: growthProblems } = readGrowth(vault.bodies.get(note.id) ?? '', { colors, needs, ledBy }, names);
    for (const problem of [...problems, ...growthProblems]) note.warnings.push(problem);
    const key = keyOf(colors);
    const render = (/** @type {string} */ words) => vault.renderInline(words);
    abilities.set(note.id, {
      id: note.id, title: note.title, colors, needs, ledBy, key, themes: [...new Set(readThemes(note.props).map(spelled))],
      growth: growth.map((stage) => ({ ...stage, html: render(stage.rest) })), summary: render(summaryOf(vault.bodies.get(note.id) ?? '')), users: [],
    });
  }
  return abilities;
}

/**
 * What a character lists under Abilities, checked against their plan and their climb.
 * @param {import('./vault.js').Vault} vault
 * @param {Context} ctx
 * @param {Map<string, Ability>} abilities
 * @param {{ note: import('./types.js').Note, held: string[], milestones: Milestone[], problems: string[] }} who
 * @returns {PersonAbility[]}
 */
function readTheirAbilities(vault, { names, render: inline }, abilities, { note, held, milestones, problems }) {
  const body = vault.bodies.get(note.id) ?? '';
  const lines = body.split(/\r?\n/);
  const checked = checkAbilities(body, { resolve: (t) => vault.resolveId(t), abilityOf: (id) => abilities.get(id), held, milestones, names });
  for (const problem of checked.problems) problems.push(problem);
  const render = (/** @type {string} */ words) => words ? inline(words) : '';
  const now = stateOn(milestones, Infinity, names);
  // A line listing an ability twice is flagged; its page still lists them once.
  const listed = new Set();
  return checked.lines.map(({ entry, target, display, ability }) => {
    const html = render(entry.rest);
    const full = ability && !listed.has(ability.id) ? abilities.get(ability.id) : undefined;
    if (ability) listed.add(ability.id);
    const progress = entry.progress.map((p) => ({
      day: p.day, approx: p.approx, level: p.level, softCap: p.softCap, html: render(p.rest), note: p.rest, line: p.line.i, raw: p.line.raw,
      block: attachedBlock(lines, p.line.i), notesHtml: '',
    }));
    // How practiced they are with it is its own level, whatever their colors are at.
    const { level, since } = full ? ownLevel(entry, Infinity) : { level: null, since: null };
    const growth = full ? growthOn(full, now, level) : [];
    const learned = full ? learnedAt(full, entry, milestones, names) : [];
    const how = entry.learned;
    const who = how?.who ? parseLink(how.who) : null;
    /** @type {import('./types.js').LearnedHow | null} */
    const learnedHow = how && {
      way: how.way, firstTried: how.firstTried, approx: how.approx, note: how.rest, html: render(how.rest), raw: how.line.raw, notesHtml: '',
      who: who && how.who ? { id: vault.resolveId(who.target), name: who.display, link: how.who, target: who.target } : null,
    };
    full?.users.push({ id: note.id, title: note.title, day: entry.day, approx: entry.approx, html, progress, level, since, growth, learnedAt: learned, learnedHow });
    return {
      target, id: ability ? ability.id : null, name: ability ? ability.title : display, day: entry.day, approx: entry.approx, html, note: entry.rest,
      line: entry.line.i, raw: entry.line.raw, section: entry.line.section, link: entry.link, block: attachedBlock(lines, entry.line.i), progress, level, since, growth, learnedAt: learned, learnedHow, learnedLine: how?.line.i ?? -1,
    };
  });
}

/**
 * Each milestone with the step its character is on once it has happened, so a page can show where
 * the step went up. Same-day milestones count in the order written, as stateOn does.
 * @param {import('./ladder.js').ParsedMilestone[]} milestones
 * @param {string[]} names
 * @param {(line: number) => string} notesFor  what's written under the milestone on that line
 * @param {(words: string) => string} render  inline Markdown in this character's note
 * @returns {import('./types.js').PersonMilestone[]}
 */
function withSteps(milestones, names, notesFor, render) {
  return milestoneSteps(milestones, names).map(({ words, ...m }) => ({
    ...m, html: render(words), notesHtml: notesFor(m.line),
  }));
}

/**
 * What a character wrote in their Advancement and Abilities sections besides the rows their page
 * lists. Their page leaves these sections out of the prose, so this is where the rest shows:
 * notes indented under a row go under that row, and anything else goes after the list.
 * @param {import('./vault.js').Vault} vault
 * @param {string} id
 * @param {number[]} rows  the lines their page lists, as milestones or abilities
 */
function sectionWriting(vault, id, rows) {
  const body = vault.bodies.get(id) ?? '';
  // Keep the original indentation for the same blocks as the editor.
  const parsed = readLines(body);
  const raw = parsed.map((l) => l.raw);
  const lines = parsed.map((l) => l.code ? l.raw : l.text);
  const shown = new Set();
  /** @type {Map<number, string>} */
  const notes = new Map();
  // Reuse the complete note's heading IDs when a panel renders only a few lines.
  const slugs = new Map(vault.notes.get(id)?.headings.map(h => [h.line, h.slug]));
  /** @param {string[]} part @param {number} start */
  const render = (part, start) => part.some(l => l.trim())
    ? renderNote(vault.md, part.join('\n'), vault.makeEnv(id), { headingSlug: line => slugs.get(start + line) }).html
    : '';
  for (const row of rows) {
    const end = blockEnd(raw, row);
    for (let i = row; i < end; i++) shown.add(i);
    // Another row inside this one's block shows on its own, with what's under it.
    const inside = new Set();
    for (const other of rows) {
      if (other <= row || other >= end) continue;
      for (let i = other; i < blockEnd(raw, other); i++) inside.add(i);
    }
    // Written indented under the row: take that indent off, so it reads as its own list or text.
    const under = lines.slice(row + 1, end).map((l, k) => inside.has(row + 1 + k) ? '' : l);
    const indent = under.reduce((min, l) => l.trim() ? Math.min(min, l.search(/\S/)) : min, Infinity);
    notes.set(row, render(under.map(l => l.slice(indent)), row + 1));
  }
  const advancement = sectionSpan(parsed, isAdvancementHeading);
  const abilities = sectionSpan(parsed, isAbilitiesHeading);
  /** @param {{ from: number, to: number } | null} span @param {{ from: number, to: number } | null} other */
  const rest = (span, other) => {
    if (!span) return '';
    // A section written inside this one shows in its own place, not here as well.
    const inside = other && other.from > span.from && other.from < span.to ? other : null;
    return render(lines.slice(span.from + 1, span.to).map((l, k) => {
      const i = span.from + 1 + k;
      return shown.has(i) || (inside && i >= inside.from && i < inside.to) ? '' : l;
    }), span.from + 1);
  };
  return {
    notesFor: (/** @type {number} */ row) => notes.get(row) ?? '',
    extra: { advancement: rest(advancement, abilities), abilities: rest(abilities, advancement) },
  };
}

/**
 * Who holds what: each character's Colors property is what's planned, and the milestones under
 * Advancement in their note say how far along they are.
 * @param {import('./vault.js').Vault} vault
 * @param {Context} ctx
 * @param {Complete<Color>} colors
 * @param {Map<string, Pair>} pairs
 * @param {Map<string, Triple>} triples
 * @param {Map<string, Ability>} abilities
 * @returns {Person[]}
 */
function readHolders(vault, ctx, colors, pairs, triples, abilities) {
  const { names, notes, issues } = ctx;
  const lookup = new Map(names.map((n) => [n.toLowerCase(), n]));
  /** @type {Person[]} */
  const people = [];
  for (const note of notes.filter(isCharacter)) {
    /** @type {string[]} */
    const held = [];
    // Everything wrong with this character, for the top of their page and Needs fixing.
    /** @type {string[]} */
    const problems = [];
    for (const part of splitColors(getProp(note.props, 'colors'))) {
      const name = lookup.get(part.toLowerCase());
      if (!name) problems.push(`"${part}" under Colors isn’t one of the colors (${names.join(', ')}).`);
      else if (held.includes(name)) problems.push(`${name} is listed twice under Colors. A repeat dose does nothing.`);
      else held.push(name);
    }
    if (held.length > MOST_COLORS) problems.push(`Colors lists ${held.length}, but the ladder stops at three.`);
    const { milestones, unread } = readAdvancement(vault.bodies.get(note.id) ?? '', names);
    for (const line of unread) problems.push(`Advancement: “${line}” wasn’t read as a milestone. The README’s “How advancement gets read” lists what a milestone can say.`);
    const climb = checkAdvancement(milestones, held, names);
    for (const problem of climb) problems.push(problem);
    for (const problem of climb) issues.push(`${note.title}: ${problem}`);
    const theirAbilities = readTheirAbilities(vault, ctx, abilities, { note, held, milestones, problems });
    for (const problem of problems) note.warnings.push(problem);
    // Progress notes are rows of their own, so what's under each shows with it and not twice.
    const progressRows = theirAbilities.flatMap((a) => [...a.progress.map((p) => p.line), ...(a.learnedLine !== undefined && a.learnedLine >= 0 ? [a.learnedLine] : [])]);
    const writing = sectionWriting(vault, note.id, [...milestones.map((m) => m.line), ...theirAbilities.map((a) => a.line), ...progressRows]);
    // Kept in the order written, which is the order they're drunk in.
    people.push({
      id: note.id,
      title: note.title,
      colors: held,
      milestones: withSteps(milestones, names, writing.notesFor, (words) => vault.md.renderInline(words, vault.makeEnv(note.id))),
      now: stateOn(milestones, Infinity, names),
      choices: abilityChoices([...abilities.values()], held, milestones, names),
      problems,
      abilities: theirAbilities.map((a) => {
        // What's indented under a progress or Learned note shows with it, here and on the ability's page.
        for (const p of a.progress) p.notesHtml = writing.notesFor(p.line);
        if (a.learnedHow && a.learnedLine !== undefined && a.learnedLine >= 0) a.learnedHow.notesHtml = writing.notesFor(a.learnedLine);
        return { ...a, notesHtml: writing.notesFor(a.line) };
      }),
      extra: writing.extra,
    });
  }
  for (const person of people) {
    const { now } = person;
    // Planned colors, plus any drunk that aren't planned (which their note warns about).
    const involved = [...person.colors, ...now.drunk.filter((c) => !person.colors.includes(c))];
    /** @param {string} stage @param {Partial<Holder>} [more] @returns {Holder} */
    const holder = (stage, more = {}) => ({ id: person.id, title: person.title, stage, ...more });
    for (const c of involved) {
      const drunk = now.colors.find((x) => x.name === c);
      colors.get(c).holders.push(holder(drunk ? (drunk.softCap ? 'soft cap' : 'growing') : 'planned'));
    }
    for (const pair of pairs.values()) {
      if (!pair.colors.every((c) => involved.includes(c))) continue;
      const progress = now.pairs.find((p) => p.key === pair.key);
      pair.holders.push(progress
        ? holder(progress.stage, { lead: progress.lead, capillaries: progress.capillaries, atCeiling: progress.atCeiling })
        : holder('planned'));
    }
    for (const triple of triples.values()) {
      if (!triple.colors.every((c) => involved.includes(c))) continue;
      triple.holders.push(holder(now.triple?.key === triple.key ? now.triple.stage : 'planned'));
    }
  }
  return people;
}

/**
 * The ten step names from the magic note's list under "The Ladder", or the built-in wording
 * if that list isn't there or doesn't have ten steps.
 * @param {Context} ctx
 */
function readLadder({ system, systemLines, issues }) {
  const written = readLadderSteps(systemLines);
  if (system && written.length !== LADDER.length) {
    issues.push(written.length
      ? `The list under The Ladder has ${written.length} steps, but the wiki expects ${LADDER.length}. Step names come from the wiki’s own wording until it has ${LADDER.length} again.`
      : `No numbered list under a heading called The Ladder was found, so steps use the wiki’s own wording.`);
  }
  return written.length === LADDER.length ? written : LADDER.map((s) => s.fallback);
}

/**
 * What each wall line says, sent to where it belongs.
 * @param {Context} ctx
 * @param {Complete<Color>} colors
 * @param {Map<string, Pair>} pairs
 * @param {Map<string, Triple>} triples
 */
function routeWalls(ctx, colors, pairs, triples) {
  const { names, keyOf, parseCombo, render, affirmed, grammar } = ctx;
  /** @type {import('./types.js').Decision[]} */
  const undecided = [];
  /** @type {import('./types.js').Pitch[]} */
  const pitches = [];
  const combo = (/** @type {string} */ key) => pairs.get(key) ?? triples.get(key);
  for (const c of colors.values()) {
    if (!c.source) continue;
    const from = { id: c.source.id, title: c.source.title, section: c.source.section, slug: c.source.slug };
    /** @type {(text: string, lead?: string) => Passage} */
    const passageOf = (text, lead = '') => ({
      text: lead ? `${stripMarkup(lead)} ${stripMarkup(text)}` : stripMarkup(text),
      html: `${lead ? `<span class="lead-in">${render(lead)}</span> ` : ''}${render(text)}`,
      from,
    });
    for (const line of c.wall) {
      line.reads = readWallLine(line.raw, c.name, names).map((read) => {
        const passage = { ...passageOf(read.text, read.lead), line: { color: c.name, raw: line.raw } };
        if (read.kind === 'solo') {
          colors.get(read.color).handedTo.push(passage);
          return { kind: 'solo', color: read.color };
        }
        if (read.kind === 'undecided') {
          undecided.push({ ...passage, color: c.name, raw: line.raw });
          return { kind: 'undecided' };
        }
        const key = keyOf(read.colors);
        const target = combo(key);
        if (target) (read.kind === 'ruledOut' ? target.ruledOut : target.fromWalls).push(passage);
        return { kind: read.kind, key, how: read.how, part: passage };
      });
      line.pitches = pitchesIn(line.raw, c.name, names).map((idea) => {
        const keys = idea.reads.filter((r) => r.colors && r.kind === 'combo').map((r) => keyOf(/** @type {string[]} */ (r.colors)));
        const pitch = { ...passageOf(idea.text), color: c.name, raw: line.raw, clause: idea.clause, keys };
        pitches.push(pitch);
        for (const key of keys) combo(key)?.pitched.push(pitch);
        return { keys };
      });
    }
    // Max and Nature describe the color rather than route anything, so a combo there is only a mention.
    for (const line of [...c.max, ...c.nature]) {
      for (const m of affirmed(line.text).matchAll(grammar.comboRe)) {
        const list = parseCombo(m[0]);
        const target = list && combo(keyOf(list));
        if (target) target.elsewhere.push({ text: line.text, html: line.html, from });
      }
    }
  }
  return { undecided, pitches };
}

/**
 * Passages that name a color or combo, anywhere in the vault.
 * @param {Context} ctx
 * @param {Complete<Color>} colors
 * @param {Map<string, Pair>} pairs
 * @param {Map<string, Triple>} triples
 */
function gatherMentions(ctx, colors, pairs, triples) {
  const { system, keyOf, parseCombo, item, affirmed, grammar } = ctx;
  for (const note of ctx.notes) {
    if (ctx.rivals.includes(note)) continue;
    for (const block of note.blocks) {
      const fromSystem = note.id === system?.id;
      const inDefinitions = fromSystem && (isSixColorsHeading(block.section) || isPairsHeading(block.section));
      const inQuestions = fromSystem && isQuestionsHeading(block.section);
      const inBounds = fromSystem && colors.has(block.section);
      // Milestones already show as who has what, so listing them here too would only repeat them.
      if (inDefinitions || inBounds || isAdvancementHeading(block.section)) continue;
      const passage = () => ({
        ...item(block.text),
        from: { id: note.id, title: note.title, section: block.section, slug: block.slug },
      });
      const shown = affirmed(block.text);
      /** @type {Set<string>} */
      const keys = new Set();
      for (const m of shown.matchAll(grammar.comboRe)) {
        const list = parseCombo(m[0]);
        if (list) keys.add(keyOf(list));
      }
      for (const key of keys) {
        const target = pairs.get(key) ?? triples.get(key);
        if (target) (inQuestions ? target.questions : target.elsewhere).push(passage());
      }
      for (const word of new Set([...shown.matchAll(grammar.colorRe)].map((m) => m[0]))) {
        const c = colors.get(word);
        (inQuestions ? c.questions : c.elsewhere).push(passage());
      }
    }
  }
}

/**
 * How each color leans on the others.
 * @param {Context} ctx
 * @param {Complete<Color>} colors
 * @param {Map<string, Triple>} triples
 */
function linkPartners({ names, keyOf }, colors, triples) {
  /** @type {(color: Color, key: string) => Passage[]} */
  const partsFor = (color, key) => color.wall.flatMap((w) => (w.reads ?? []).flatMap(r => r.kind === 'combo' && r.key === key ? [r.part] : []));
  for (const c of colors.values()) {
    c.partners = names
      .filter((n) => n !== c.name)
      .map((other) => {
        const key = keyOf([c.name, other]);
        return { color: other, key, needs: partsFor(c, key), neededBy: partsFor(colors.get(other), key) };
      });
    c.triples = [...triples.values()].filter((t) => t.colors.includes(c.name)).map((t) => t.key);
  }
}

/**
 * @param {import('./vault.js').Vault} vault
 * @returns {Magic | null}
 */
export function buildMagic(vault) {
  /** @type {Record<string, string>} */
  const hexes = vault.config.colorWords || {};
  const names = Object.keys(hexes);
  if (!names.length) return null;

  const ctx = makeContext(vault, names);
  const { system, rivals, issues, rank } = ctx;
  // Only ever asked about color names.
  const colors = /** @type {Complete<Color>} */ (new Map(Object.entries(hexes).map(([name, hex]) => [name, emptyColor(name, hex)])));
  /** @type {Map<string, Pair>} */
  let pairs = new Map();
  /** @type {ListItem[] | null} */
  let questions = null;
  if (system) {
    readColors(ctx, colors);
    questions = readQuestions(ctx);
    pairs = readPairs(ctx);
  } else if (rivals.length) {
    issues.push(`There’s more than one magic note: ${rivals.map((n) => `“${n.id}”`).join(' and ')} each have a Solo Bounds section. The wiki won’t guess which is real, so it isn’t reading or changing the magic in any of them. In Obsidian, keep one and rename the Solo Bounds heading in the others, or move them out of the vault.`);
  } else {
    issues.push('No note with a "Solo Bounds" heading was found, so colors have no limits to show.');
  }
  const { triples, tiers, tierNotes } = readTriples(ctx);
  // While there are two magic notes, everything would be missing, burying the one thing to fix.
  if (!rivals.length) checkComplete(ctx, pairs, triples);
  const abilities = readAbilities(vault, ctx);
  const people = readHolders(vault, ctx, colors, pairs, triples, abilities);
  const steps = readLadder(ctx);
  const { undecided, pitches } = routeWalls(ctx, colors, pairs, triples);
  gatherMentions(ctx, colors, pairs, triples);
  linkPartners(ctx, colors, triples);

  return {
    names,
    hexes,
    colors: [...colors.values()],
    pairs: [...pairs.values()].sort((a, b) => rank.get(a.colors[0]) - rank.get(b.colors[0]) || rank.get(a.colors[1]) - rank.get(b.colors[1])),
    triples: [...triples.values()],
    tiers,
    tierNotes,
    people,
    issues,
    undecided,
    pitches,
    questions,
    system: system ? { id: system.id, title: system.title } : null,
    rivals: rivals.map((n) => ({ id: n.id, title: n.title })),
    statuses: PAIR_STATUSES,
    mostColors: MOST_COLORS,
    ladder: { steps, capillaryLevels: CAPILLARY_LEVELS, softCap: SOFT_CAP },
    scale: readScale(ctx.systemLines),
    abilities: [...abilities.values()].sort((a, b) => collator.compare(a.title, b.title)),
  };
}

/**
 * The name of the step a character is on.
 * @param {Magic} magic
 * @param {LadderState} state
 */
export function stepName(magic, state) {
  if (state.complete) return 'At the top of the ladder';
  if (state.step === 0) return 'Not a drinker yet';
  return magic.ladder.steps[state.step - 1] ?? `Step ${state.step}`;
}

/**
 * The biggest tier someone's power has reached, as the Scale section sorts them.
 * @param {import('./types.js').LadderState} state
 * @returns {'solo' | 'pair' | 'triple' | null}
 */
export function tierOf(state) {
  if (state.triple?.stage === 'fused') return 'triple';
  if (state.pairs.some((p) => p.stage === 'fused')) return 'pair';
  if (state.colors.some((c) => c.softCap)) return 'solo';
  return null;
}

/**
 * What a character's colors add up to, and where each next step leads.
 * @param {Magic | null} magic
 * @param {string} id
 * @returns {Powers | null}
 */
export function powersFor(magic, id) {
  const person = magic?.people.find((p) => p.id === id);
  if (!magic || !person) return null;
  const has = person.colors;
  const covers = (/** @type {Pair | Triple} */ combo) => combo.colors.every((c) => has.includes(c));
  const stageOf = (/** @type {Pair | Triple} */ combo) => combo.holders.find((h) => h.id === id) ?? { stage: 'planned', lead: undefined };
  const brief = (/** @type {Pair | Triple} */ x) => ({ key: x.key, name: x.name, colors: x.colors });
  const pairOf = (/** @type {string[]} */ list) => magic.pairs.find((p) => list.every((c) => p.colors.includes(c)));
  const tripleOf = (/** @type {string[]} */ list) => magic.triples.find((t) => list.every((c) => t.colors.includes(c)));
  const others = magic.names.filter((n) => !has.includes(n));
  /** @type {{ add: string, leads: Pair | Triple | undefined }[]} */
  let next = [];
  if (has.length === 1) next = others.map((c) => ({ add: c, leads: pairOf([...has, c]) })).filter((n) => n.leads);
  if (has.length === 2) next = others.map((c) => ({ add: c, leads: tripleOf([...has, c]) })).filter((n) => n.leads);
  return {
    colors: has,
    pairs: magic.pairs.filter(covers).map((p) => ({ ...brief(p), stage: stageOf(p).stage, lead: stageOf(p).lead })),
    triples: magic.triples.filter(covers).map((t) => ({ ...brief(t), stage: stageOf(t).stage })),
    next: next.map((n) => ({ add: n.add, ...brief(/** @type {Pair | Triple} */ (n.leads)) })),
    now: person.now,
    stepName: stepName(magic, person.now),
    tier: tierOf(person.now),
  };
}
