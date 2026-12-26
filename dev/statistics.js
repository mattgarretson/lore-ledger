/** @param {number[]} data */
export function summary(data) {
  const sorted = data.toSorted((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const min = sorted[0], max = sorted.at(-1);
  const upper = sorted[mid], lower = sorted.at(-mid - 1);
  if (min === undefined || max === undefined || upper === undefined || lower === undefined) throw Error('No samples');
  return { min, median: (upper + lower) / 2, max };
}

/** @param {{ms:Record<string,number>}[]} samples */
export function timings(samples) {
  const [first] = samples;
  if (!first) throw Error('No timing samples');
  return Object.fromEntries(Object.keys(first.ms).map(key => [key, summary(samples.map(s => {
    const value = s.ms[key];
    if (value === undefined) throw Error('Missing timing for ' + key);
    return value;
  }))]));
}
