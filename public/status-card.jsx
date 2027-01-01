// A character's latest standing: where they are on the ladder, under their own words. It only
// reads. The one exception is edit mode, when the planned color buttons sit here too.
import { useEffect, useState } from 'preact/hooks';
import { Badge, Collapsible, DescriptionList, Progress, Text } from './entis/index.js';
import { ColorButtons, ColorChip, Mark, Rows, Section, StoryDay } from './components.js';
import { ColorBars, StatusNote, biggestShot, stepName } from './advancement.js';
import { useEditing } from './edit-mode.js';

/** @typedef {import('../lib/types.js').MagicSummary} Magic */
/** @typedef {import('../lib/types.js').Person} Person */
/** @typedef {import('../lib/types.js').Powers} Powers */
/** @typedef {import('../lib/types.js').Calendar} Calendar */

/** Whether the screen is phone-sized, following along if that changes. */
function usePhone() {
  const [query] = useState(() => matchMedia('(max-width: 820px)'));
  const [phone, setPhone] = useState(query.matches);
  useEffect(() => {
    const change = () => setPhone(query.matches);
    query.addEventListener('change', change);
    change();
    return () => query.removeEventListener('change', change);
  }, []);
  return phone;
}

/** Each pair they hold and how far along it is. @param {{ magic: Magic, person: Person, calendar: Calendar }} props */
function Pairs({ magic, person, calendar }) {
  const { now } = person;
  if (!now.pairs.length) return null;
  const capillaries = (/** @type {string | null} */ key) => magic.ladder.capillaryLevels.find((l) => l.key === key)?.label.toLowerCase();
  /** The day their dual system for a pair was built, if a milestone says. @param {string[]} colors */
  const fusedOn = (colors) => person.milestones.find((m) => m.kind === 'dual' && m.colors.every((c) => colors.includes(c)));
  return (<div><h3 class="small-head">{now.pairs.length === 1 ? 'Pair' : 'Pairs'}</h3>
    <Rows label="Pairs" rows={now.pairs.map((p) => {
      const pair = magic.pairs.find((x) => x.key === p.key);
      const dual = p.stage === 'fused' ? fusedOn(p.colors) : undefined;
      return {
        key: p.key, colors: p.colors,
        title: pair ? <a href={`/combo/${p.key}`} data-combo={p.key}>{pair.name}</a> : p.colors.join(' + '),
        text: <>{p.stage === 'fused'
          ? <>fused{dual && <>, dual system <StoryDay day={dual.day} approx={dual.approx} calendar={calendar} compact /></>}</>
          : <>seasoning, led by <ColorChip name={p.lead} />{p.capillaries ? `, capillaries ${capillaries(p.capillaries)}` : ''}</>}
        {p.atCeiling ? <>, <strong class="ceiling">at their ceiling</strong></> : ''}</>,
      };
    })} /></div>);
}

/** What one more color would make. Nothing once they have three. On a phone it starts closed. @param {{ powers: Powers }} props */
function NextColors({ powers }) {
  const phone = usePhone();
  if (!powers.next.length) return null;
  const which = powers.colors.length === 1 ? 'second' : 'third';
  const list = <p class="next-colors">{powers.next.map((n) => (<span key={n.key}><Mark names={[n.add]} /> <a class="gu-link" href={`/combo/${n.key}`} data-combo={n.key}>{n.name}</a></span>))}</p>;
  return (<div class="card-next">{phone
    ? <Collapsible summary={`What a ${which} color would make`}>{list}</Collapsible>
    : <DescriptionList items={[{ term: `A ${which} color would make`, value: list }]} />}</div>);
}

/**
 * The latest standing for one character. Nothing when there's no magic system.
 * @param {{ id: string, world: import('../lib/types.js').World, powers: Powers | null, calendar: Calendar, canEdit: boolean }} props
 */
export function StatusCard({ id, world, powers, calendar, canEdit }) {
  const magic = world.magic;
  const person = magic?.people.find((p) => p.id === id);
  const editMode = useEditing(id);
  if (!magic) return null;
  if (!person || !powers) {
    return <Section id="latest_standing" title="Latest standing"><Text kind="note">Their standing couldn’t be worked out from this note.</Text></Section>;
  }
  const { now } = person;
  const total = magic.ladder.steps.length;
  const step = now.complete ? `All ${total} steps done` : now.step ? `Step ${now.step} of ${total}` : `No steps yet, out of ${total}`;
  const drinker = now.drunk.length > 0;
  const triple = now.triple?.stage === 'fused' ? magic.triples.find(t => t.key === now.triple?.key) : undefined;
  const shot = biggestShot(powers.tier, now, magic.scale);
  return (
    <Section id="latest_standing" title="Latest standing" actions={<Badge>{step}</Badge>}>
      <Progress label={stepName(magic, now)} variant="segments" value={now.complete ? total : now.step} max={total} valueText={step} showValue={false} />
      <StatusNote now={now} />
      {drinker || person.colors.length
        ? (<div class="standing-cols">
          <div><h3 class="small-head">{drinker ? 'Drinking order' : 'Planned, not drunk yet'}</h3>
            <ColorBars magic={magic} now={now} planned={person.colors} />
            {now.colors.some((c) => !c.softCap) && <Text kind="note">A color reaches its soft cap at about {magic.ladder.softCap}%.</Text>}</div>
          <Pairs magic={magic} person={person} calendar={calendar} />
        </div>)
        : <Text kind="note">No colors planned yet. {editMode ? 'Pick them below, in the order they’ll drink them.' : canEdit ? 'Press Edit character to pick them, in the order they’ll drink them.' : <>They go under <code>Colors</code> in this note’s properties, in the order they’ll drink them.</>}</Text>}
      {editMode && (<div class="card-plan"><h3 class="small-head">Planned colors</h3>
        <Text kind="note">Changes save immediately. The numbers show the drinking order.
          {drinker && ' A color they’ve drunk keeps its place.'}
          {person.colors.length >= magic.mostColors && ' That’s the most colors. Remove one to add another.'}</Text>
        {canEdit && <ColorButtons magic={magic} id={id} title={person.title} held={person.colors} />}</div>)}
      {(triple || shot) && <DescriptionList items={[
        ...(triple ? [{ term: <>Fused triple{' '}</>, value: <a class="gu-link" href={'/combo/' + triple.key} data-combo={triple.key}>{triple.name}</a> }] : []),
        ...(shot ? [{ term: <>Biggest shot{' '}</>, value: shot }] : []),
      ]} />}
      <NextColors powers={powers} />
    </Section>
  );
}
