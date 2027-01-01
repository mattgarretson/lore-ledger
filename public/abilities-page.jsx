// Every ability in one place, sorted into groups the way you ask for. Nothing here is saved.
import { useState } from 'preact/hooks';
import { Empty, Grid } from './entis/index.js';
import { NewLink, PageHead, preactView, Rows, Section, Toggles } from './components.js';
import { ComboLink, Needs, NoteLink } from './world-components.js';
import { byTheme, pairByKey, tripleByKey } from './world-parts.js';
import { AbilitySummary } from './ability-parts.js';
import { plural, setPage, stored, store } from './shared.js';
import { world } from './data.js';

/** @typedef {import('../lib/types.js').Ability} Ability */
/** @typedef {[string, Ability[]]} Group */

/** Ability lists by what each one of them gives, in the order the keys are first met, with a last group for none.
 * @param {Ability[]} list @param {string[]} keys @param {(a: Ability) => string[]} of @param {string} none @returns {Group[]} */
const group = (list, keys, of, none) => [
  ...keys.map((key) => /** @type {Group} */ ([key, list.filter((a) => of(a).includes(key))])),
  /** @type {Group} */ ([none, list.filter((a) => !of(a).length)]),
].filter(([, found]) => found.length);

/** @type {{ key: string, label: string, groups: (list: Ability[]) => Group[] }[]} */
const WAYS = [
  { key: 'theme', label: 'Theme', groups: (list) => byTheme(list).map((g) => [g.theme || 'No theme yet', g.list]) },
  { key: 'color', label: 'Color', groups: (list) => group(list, world.magic?.names ?? [], (a) => a.colors, 'No colors yet') },
  { key: 'who', label: 'Who has it', groups: (list) => group(list, [...new Set(list.flatMap((a) => a.users.map((u) => u.title)))].sort((a, b) => a.localeCompare(b)), (a) => a.users.map((u) => u.title), 'Nobody yet') },
  { key: 'needs', label: 'What it takes', groups: (list) => [
    /** @type {Group} */ (['One color', list.filter((a) => a.colors.length < 2)]),
    /** @type {Group} */ (['Two colors, one leading', list.filter((a) => a.colors.length > 1 && a.needs === 'seasoning')]),
    /** @type {Group} */ (['A fused pair', list.filter((a) => a.colors.length === 2 && a.needs !== 'seasoning')]),
    /** @type {Group} */ (['A fused triple', list.filter((a) => a.colors.length > 2)]),
  ].filter(([, found]) => found.length) },
];

/** @param {{ list: Ability[] }} props */
function Abilities({ list }) {
  const [by, setBy] = useState(stored('wiki-abilities')[0] ?? 'theme');
  const way = WAYS.find((w) => w.key === by) ?? WAYS[0];
  if (!way) return null;
  return <>
    <PageHead title="Abilities" meta={<span>{plural(list.length, 'ability')}</span>}><NewLink main label="New ability" type="Ability" /></PageHead>
    {list.length > 0 ? <>
      <Toggles label="Group by" value={[way.key]} marks={WAYS.map((w) => ({ 'data-group-by': w.key }))} options={WAYS.map((w) => ({ value: w.key, label: w.label }))}
        onValueChange={([next]) => { if (next) { setBy(next); store('wiki-abilities', [next]); } }} />
      <Grid className="ability-groups" layout="columns" size="large" label="Abilities">{way.groups(list).map(([name, found]) => (<Section key={way.key + name} title={name} lead={found.length}>
        <Rows label={name} rows={found.map((a) => {
          const combo = a.needs !== 'seasoning' && a.colors.length > 1 ? pairByKey(a.key) ?? tripleByKey(a.key) : undefined;
          return { key: a.id, colors: a.colors, title: <NoteLink of={a} />, text: <AbilitySummary ability={a} />, end: combo ? <ComboLink of={combo} /> : a.colors.length > 1 ? <span class="ability-needs"><Needs ability={a} /></span> : undefined };
        })} /></Section>))}</Grid></>
      : <Empty kind="list" title="No abilities yet">Each one is a note of its own, with the colors it uses.</Empty>}
  </>;
}

/** @returns {import('./navigation.js').View} */
export function viewAbilities() {
  setPage('Abilities', [{ label: 'Abilities' }]);
  return preactView('', <Abilities list={world.magic?.abilities ?? []} />);
}
