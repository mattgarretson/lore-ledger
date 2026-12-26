// Scale one character's history independently of vault size.
import assert from 'node:assert/strict';
import { tempVault } from '../test/helpers.js';
import { dayView } from '../lib/views.js';
import { settings, world } from './world.js';
import { summary } from './statistics.js';

/** @param {() => void} run */
function median(run) {
  run();
  const samples = Array.from({ length: 5 }, () => {
    const start = performance.now();
    run();
    return performance.now() - start;
  });
  return summary(samples).median.toFixed(1);
}

console.log('Level entries | dayView ms | build ms');
for (const count of [100, 500, 1000, 2000]) {
  const files = world();
  const id = 'Characters/Watch/Long History';
  files[id + '.md'] = '---\nType: Character\nColors: [Red]\n---\n# Long History\n\n## Advancement\n- Day 0: Drank Red.\n'
    + Array.from({ length: count }, (_, i) => `- Day ${i + 1}: Red around 4%.`).join('\n');
  const { vault, cleanup } = await tempVault(files, settings);
  try {
    const person = vault.magic?.people.find(p => p.id === id);
    assert.equal(person?.milestones.length, count + 1);
    console.log([count, median(() => dayView(vault, count)), median(() => vault.build())].join(' | '));
  } finally {
    await cleanup();
  }
}
