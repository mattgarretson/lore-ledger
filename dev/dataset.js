import { world } from './world.js';

export const profiles = { small: 50, medium: 250, large: 1000, stress: 5000 };

/** A reproducible archipelago of related ports, guilds, pilots and log books.
 * @param {keyof typeof profiles} profile @param {number} [seed] */
export function dataset(profile, seed = 731) {
  const files = world();
  const extra = profiles[profile] - Object.keys(files).filter(p => p.endsWith('.md')).length;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
  /** @param {string[]} values */
  const pick = values => values[Math.floor(random() * values.length)];
  const winds = ['North', 'Sunken', 'Fallow', 'Little', 'Outer', 'Last', 'Twin', 'Glass', 'Nine', 'Silent', 'Broken'];
  const shores = ['Skerry', 'Isles', 'Cape', 'Reach', 'Lagoon', 'Marsh', 'Cove', 'Estuary', 'Reef', 'Bank', 'Locks', 'Haven'];
  const count = Math.max(1, Math.floor(extra / 40));
  const ports = Array.from({ length: count }, (_, i) => winds[i % winds.length] + ' ' + shores[Math.floor(i / winds.length)]);
  const pilots = ports.map((_, i) => ['Fia', 'Anais', 'Olen', 'Tali', 'Kori', 'Ren', 'Tomas'][i % 7] + ' ' + winds[i % 11] + shores[i % 12]);
  for (const [i, port] of ports.entries()) {
    const pilot = pilots[i];
    const neighbor = ports[i + 1] ?? 'Bell Quay';
    const guide = pilots[i - 1] ?? 'Mira Fen';
    const art = port + ' Lantern';
    const day = Math.floor(random() * 65);
    files[`Coast/Islands/${port}.md`] = `---\nType: Location\n---\n# ${port}\n\nThe last stop before [[${neighbor}]]. Home of the [[${port} Guild]]. #islands\n`;
    files[`Guilds/Chapters/${port} Guild.md`] = `---\nType: Organization\n---\n# ${port} Guild\n\n- **${guide} & ${pilot}:** traded ${pick(['bells', 'grain', 'songs', 'boats'])} before the flood.\n`;
    files[`Abilities/Local/${art}.md`] = `---\nType: Ability\nColors: [Red]\n---\n# ${art}\n\nA local variation on [[Wicklight]] for the ${pick(['kelp beds', 'fog', 'sea caves', 'ice'])} at [[${port}]].\n`;
    files[`Characters/Pilots/${pilot}.md`] = `---
Type: Character
Group: Pilot
Age at beginning: ${18 + Math.floor(random() * 50)}
Colors: [Red, Blue]
---
# ${pilot}

${guide} still owes a passage to [[${port}]]. Their guild uses Red + Blue.

## Advancement

- Day ${day}: Drank Red.
- Day ${day + 41}: Red at soft cap.
${i % 2 ? `- Day ${day + 57}: Drank Blue.\n- Day ${day + 72}: Blue around 31%.\n` : ''}
## Abilities

- Day ${day + 13}: [[${art}]]
- [[Wicklight]]
`;
  }

  const weather = ['fog', 'spring tides', 'sleet', 'the first thaw', 'a dry wind', 'flood water'];
  const signs = ['empty coracles', 'singing gulls', 'lanterns', 'lost bells', 'frozen nets', 'marks in the silt'];
  const acts = ['counted', 'followed', 'sketched', 'heard about', 'lost sight of'];
  const books = ['Crossings', 'Depositions', 'Songs', 'Stores', 'Dreams'];
  const records = Array.from({ length: extra - 4 * count }, (_, i) => `${pick(books)} at ${pick(ports)} ${i + 1}`);
  for (const [i, title] of records.entries()) {
    const pilot = pick(pilots);
    const year = Math.floor(i / 365) + 1;
    const chapter = i % 95 === 0;
    const size = chapter ? 125 : 1 + Math.floor(random() ** 2 * 9);
    let text = i % 3 ? '' : `---\nType: Journal\nWatch: ${pick(['Dawn', 'Dusk', 'Midnight'])}\n---\n`;
    text += `# ${title}\n\nFrom [[${pick(ports)}]] to [[${pick(ports)}]]. See [[${pick(records)}]].\n`;
    for (let j = 0; j < size; j++) {
      if (chapter && j % 10 === 0) text += `\n## Day ${i + j}\n`;
      text += `\nIn ${pick(weather)}, ${j % 3 ? pilot : pick(pilots)} ${pick(acts)} ${1 + Math.floor(random() * 20)} ${pick(signs)} near ${pick(ports)}. `;
      text += pick(['The tide never turned.', 'Was it Red + Blue again?', 'No one wanted to sleep.', `Compare [[${pick(records)}]].`, '']) + '\n';
    }
    if (i % 5 === 0) text += `\n- [ ] Ask [[${pilot}]] about ${pick(signs)}\n  - Review: Check the logs from year ${year}.\n`;
    files[`Journeys/Year ${year}/${title.split(' ')[0]}/${title}.md`] = text;
  }
  return files;
}
