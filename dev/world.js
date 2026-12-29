import { system, triples } from './magic.js';

/** @typedef {Record<string, string>} Files */
export const settings = {
  aliasProperties: ['Full name'],
  colorWords: { Red: '#d64533', Orange: '#e08a1e', Yellow: '#d9b81c', Green: '#3f9d5a', Blue: '#2f7fd1', Violet: '#8a55c9' },
};

/** @returns {Files} */
export function world() {
  /** @type {Files} */
  const files = {
    'Canon/The Six Wells.md': system,
    'Canon/Threefold arts.md': triples,
    'wiki/Settings.md': '---\nColors:\n' + Object.entries(settings.colorWords).map(([name, hex]) => `  - "${name} ${hex}"`).join('\n') + '\n---\n',
    'wiki/Calendar.md': '---\nDay 0: 2032-03-17\n---\n\n## Periods\n\n- Day 0: The drowning\n- Day 90: The lean tide\n- Day 180: Homecoming\n',
    'Crew.base': 'filters: file.inFolder("Characters")\nviews:\n  - type: table\n    name: Watch bill\n    order: [file.name, Group, Colors, Trade]\n',
    'Salt Choir.md': `---
Type: Canon
aliases: [The drowned coast]
tags: [shoreline, draft]
---
# Salt Choir

The first time the drowned came ashore, the watch rang the flood bell. All of them stopped to listen. That was Day 0.

Now [[Mira Fen|Mira]] has heard her brother singing under [[Bell Quay#Low tide|the old pier]]. She wants one last ringing. The [[Quiet Guild]] would sooner sink the tower.

> [!question] Third act
> Does a human voice still count as a bell? Follow [[The Six Wells#Open Questions]].

![[Bell Quay#The tower]]

## Leads

- The bronze tongue is gone.
  - Check [[Watch ledger#^receipt]] before blaming Nilo.
- A strip of blue cloth is tied to the rope.
- The skiff came back dry.

## Crossing order

1. Wait for the gulls to settle.
2. Lower the silent oars.
3. Count everyone twice.[^1]

[^1]: Orrin refuses to be counted the first time.

![[Tide song]]

See also [[Crew.base]] and [[The Seventh Buoy]]. #plot/bell
`,
    'Coast/East/Bell Quay.md': `---
Type: Location
Keeper: "[[Nilo Quill]]"
---
# Bell Quay

The last dry stop on the tram. Mira Fen comes here at first light.

![[tide-mark.svg|160]]

## Low tide

A child could walk to the bell at low water. The drowned do it every night.

## The tower

Three stories of ==green glass==. The stair ends one step above the door.

- Patch the stair
- Oil the winch
- Mend the net
`,
    'Coast/West/Brine Orchard.md': `---\nType: Location\n---\n# Brine Orchard\n\nThe pears taste of salt. [[Ada Rill]] planted them over the old tram line.\n`,
    'Art/tide-mark.svg': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 60"><path fill="#246880" d="M0 30Q20 0 40 30T80 30T120 30T160 30V60H0Z"/><circle cx="80" cy="18" r="9" fill="#e08a1e"/></svg>\n',
    'Guilds/Quiet Guild.md': `---
Type: Organization
---
# Quiet Guild

The ferrymen have replaced every bell on the coast with a square of white linen. Except one.

## Ties

- **Mira Fen & Nilo Quill:** childhood friends. She knows he took the clapper and has yet to ask why.
- **Ada Rill & Orrin Pike:** each believes the other can teach the drowned to sleep.
- **Mira Fen’s debt:** one free passage every spring.
`,
    'Log/Tide song.md': '# Tide song\n\nOne for the boat and two for the bay, three for the brother who walked away.\n',
    'Log/Watch ledger.md': `# Watch ledger

Bronze received from the tower, signed N.Q. ^receipt

| Watch | Crossing | Returned |
| --- | ---: | ---: |
| Dawn | 21 | 21 |
| Dusk | 17 | 18 |

## Loose ends

- [ ] Identify the extra passenger
  - Review: Compare the dawn list.
- [x] Count the boats
  - Review: All six present.
- [-] Repaint the west pier
  - Review: Under water now.

~~~text
- [ ] Example line only
~~~
`,
    'Log/Day 180.md': '# Day 180\n\n[[Idra Sole]] lit the bay with [[Second Sunrise]]. For a minute the drowned cast shadows toward the sun.\n',
  };

  /** @param {string} name @param {string} colors @param {string} prose @param {string} [lead] */
  function ability(name, colors, prose, lead) {
    const needs = lead ? `seasoning\nLed by: ${lead}` : colors.includes(',') ? 'fused' : 'solo';
    files[`Abilities/${name}.md`] = `---\nType: Ability\nColors: [${colors}]\nNeeds: ${needs}\n---\n# ${name}\n\n${prose}\n`;
  }
  ability('Wicklight', 'Red', 'Warm a fingertip until the fog glows.');
  ability('Glass Thread', 'Orange', 'Unspool a window into a single strand.');
  ability('Promise Knot', 'Yellow', 'Bind a promise to a loop of cord.');
  ability('Rootcall', 'Green', 'Wake the nearest living root.');
  ability('Undertone', 'Blue', 'Hear what a singer left out.');
  ability('Skipwake', 'Violet', `Step across the wake without getting wet.

## Effects

- Sight: A violet shimmer at the ankles just before the step.
- Sound: A slap like a sail filling.

## Growth

- At first: A boat length, with a long shimmer first.
- Around 50%: Across the harbor mouth.
- At soft cap: Anywhere on the bay they can see.

## Limitations

- Only over water.`);
  ability('Humming Coal', 'Red, Blue', 'Heat rises and falls with a familiar tune.', 'Red');
  ability('Ember Ear', 'Red, Blue', 'Hear the mood of the person who lit a fire.', 'Blue');
  ability('Harbor Chorus', 'Red, Blue', 'Send a tune to every burning lantern. See [[Tide song]].');
  ability('Sleep Garden', 'Green, Violet', 'Pause the orchard until the thaw.');
  ability('Second Sunrise', 'Red, Blue, Violet', 'Let the whole harbor see a dawn from another year.');

  /** @param {string} name @param {string} trade @param {number} age @param {string} colors @param {string} prose @param {string} [climb] @param {string} [skills] */
  function person(name, trade, age, colors, prose, climb = '', skills = '') {
    const years = name === 'Nilo Quill' ? 'Age' : 'Age at beginning';
    files[`Characters/Watch/${name}.md`] = `---
Type: Character
Full name: ${name} of the Narrows
Group: Watch
Trade: ${trade}
${years}: ${age}
Colors: [${colors}]
---
# ${name}

${prose}
` + (climb && '\n## Advancement\n\n' + climb + '\n') + (skills && '\n## Abilities\n\n' + skills + '\n');
  }
  person('Nilo Quill', 'Bell keeper', 33, '', 'Keeps a drawer of cut ropes. Mira Fen knows which one came from the tower.');
  person('Pella Rush', 'Glazier', 24, 'Orange, Yellow', 'Has promised [[Nilo Quill]] a window the drowned cannot see through.');
  person('Teo Mallow', 'Street sweeper', 62, 'Green', 'Found a live seed between two paving stones.', '- Day 174: Drank Green.');
  person('Lis Wren', 'Rigger', 28, 'Yellow, Green', 'Ties an extra knot for every passenger lost.', `- Day 33: Drank Yellow.
- ~Day 142: Yellow around 81%.`, '- Day 89: [[Promise Knot]]. Uses her own hair.');
  person('Orrin Pike', 'Pilot', 46, 'Violet, Orange', 'Claims he crossed the bay in a breath. Ada Rill timed him at two.', `- Day 4: Drank Violet.
- Day 98: Violet at soft cap.`, '- [[Skipwake]]. Always lands facing west.\n  - Day 40: Around 50%. The slap is down to a whisper.');
  person('Mira Fen', 'Lamplighter', 29, 'Red, Blue', 'Heard the missing verse at [[Bell Quay]]. Still saving a seat for her brother.', `- Day 12: Drank Red. In the lamp room.
  - The wick went cold for a week.
- Day 12: Red around 3%.
- Day 54: Red at soft cap.
- Day 60: Drank Blue.
- ~Day 97: Blue around 42%.`, `- Day 30: [[Wicklight|Thumb star]]. A pinprick under her nail.
- ~Day 79: [[Humming Coal]]. Only works with the missing verse.`);
  person('Senn Vale', 'Cantor', 41, 'Blue, Red', 'Can tell when Mira Fen is lying by the heat in her voice.', `- Day 8: Drank Blue.
- Day 50: Blue at soft cap.
- Day 63: Drank Red.
- Day 110: Red at soft cap.
- Day 118: Blue + Red capillaries threading.
- Day 132: Blue + Red capillaries weaving.
- Day 149: Blue + Red capillaries overgrown.`, '- Day 77: [[Ember Ear]]. Listens through an old brass cup.');
  person('Ada Rill', 'Orchard keeper', 57, 'Green, Violet', 'Kept [[Brine Orchard]] alive through a whole summer under water.', `- Day 2: Drank Green.
- Day 28: Green at soft cap.
- Day 45: Drank Violet.
- Day 96: Violet at soft cap.
- Day 103: Green + Violet capillaries wildly overgrown.
- Day 124: Pruned the Green + Violet capillaries.
- Day 140: Built the Green + Violet dual system.`, '- Day 153: [[Sleep Garden]]. Leaves the bees awake.');
  person('Jory Fennel', 'Signal tender', 35, 'Red, Blue, Orange', 'Wants the guild to hear the song before they cut the rope.', `- Day 5: Drank Red.
- Day 32: Red at soft cap.
- Day 38: Drank Blue.
- Day 89: Blue at soft cap.
- Day 99: Red + Blue capillaries ideal.
- Day 123: Built the Red + Blue dual system.
- Day 127: Started the first consolidation.`, `- Day 24: [[Wicklight]]. All ten fingers together.
- Day 125: [[Harbor Chorus]]. Always in a minor key.`);
  person('Vey Moss', 'Surveyor', 51, 'Orange, Yellow, Blue', 'Mapping the drowned hall for the next sitting of the Tide Court.', `- Day 1: Drank Orange.
- Day 25: Orange at soft cap.
- Day 37: Drank Yellow.
- Day 61: Yellow at soft cap.
- Day 75: Built the Orange + Yellow dual system.
- Day 76: Started the first consolidation.
- ~Day 94: Finished the first consolidation.
- Day 109: Drank Blue.
- Day 154: Blue at soft cap.
- Day 166: Built the Orange + Blue dual system.`, '- Day 42: [[Glass Thread]]. Wears it as a ring.');
  person('Idra Sole', 'Harbor master', 69, 'Blue, Violet, Red', 'She saw the first drowning. On [[Day 180]] she intends to show everyone else.', `- Day 0: Drank Blue.
- Day 16: Blue at soft cap.
- Day 19: Drank Violet.
- Day 40: Violet at soft cap.
- Day 46: Built the Blue + Violet dual system.
- Day 48: Started the first consolidation.
- Day 65: Finished the first consolidation.
- Day 67: Drank Red.
- Day 94: Red at soft cap.
- Day 100: Built the Blue + Red dual system.
- Day 118: Built the Violet + Red dual system.
- Day 129: Managing all six systems.
- Day 150: Built the tri-color system.
- Day 151: Started the final consolidation.
- Day 171: Finished the final consolidation.`, `- Day 0: [[Undertone]]. Only at low water.
- Day 180: [[Second Sunrise]]. Shows the water before the flood.`);
  return files;
}

/** Intentional failures. Never merge these into the regular demo or timing data. @returns {Files} */
export function problems() {
  const files = world();
  files['Canon/The Six Wells.md'] = system.replace('## Pairs', '## Pairs\n\n- **Green + Blue:** false start → Reed.');
  files['Faults/Second claim.md'] = '## Shelf\n### Impostor (Red + Green + Blue)\n- Duplicate key.\n';
  files['Faults/Drift.md'] = `---
Type: Character
Colors: [Red, Grey, Red, Blue, Yellow, Violet]
---
## Advancement
- Day 8: Drank Blue.
- Day 9: Drank Red.
1. Day 3: Drank Yellow.
- Day unknown: Prune?

## Abilities
- Day 1: [[Harbor Chorus]]
- Day 2: [[Harbor Chorus]]
- [[Missing Harmony]]
- no link here
`;
  files['Faults/Bad gift.md'] = '---\nType: Ability\nColors: [Red]\nNeeds: seasoning\nLed by: Blue\n---\n';
  files['Faults/Broken.md'] = '---\nColors: [\n---\nBad YAML.\n';
  files['Faults/East/Fog.md'] = '---\naliases: [Haze]\n---\n- Twice\n- Twice\n';
  files['Faults/West/Fog.md'] = '---\naliases: [Haze]\n---\n# Fog\r\n* wrapped\r\ncontinuation\n* %%hidden%%\n';
  files['Faults/Split.md'] = '---\nType: Character\nColors: [Red]\n---\n## Advancement\n+ Day 2: Drank Red.\n## Advancement\n- Day 4: Red around 5%.\n';
  return files;
}
