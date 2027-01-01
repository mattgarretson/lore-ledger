# Synthetic vault performance

## Large individual notes

On December 14, 2026 with Node 24.17.0 on Windows, I timed `vault.md.parse(text, vault.makeEnv('A'))` on an empty temporary vault configured with Red and Blue. Each cell is the median of five calls after one warm-up in milliseconds. Repeat each unit below to form one note.

| Unit | Repetitions | Before | After |
| --- | ---: | ---: | ---: |
| `abc\n\n^block\n\n` | 1,000 | 18.2 | 13.3 |
| `abc\n\n^block\n\n` | 4,000 | 160.9 | 25.5 |
| `> [!note]\n> a\n\n` | 1,000 | 10.0 | 13.6 |
| `> [!note]\n> a\n\n` | 4,000 | 52.3 | 30.5 |

The block ID rule now searches backwards without copying the whole prefix. The callout rule inserts titles in a single pass. The smaller callout case was slower here. A separate 24,000-combination paragraph exposed an argument limit in the renderer. The test checks all links and the final text.

## Search by name

On December 14, 2026 with Node 24.17.0 on Windows, the previous search scanned all known names once per note. The model now groups names by note once per rebuild. The comparison used an empty temporary vault with synthetic cache entries `People/Sailor N.md`, each containing `# Sailor N\n\nOn the sea.` for N starting at zero. After `vault.build()`, alternate calls to the previous search (4bb1cd3) and the new search on the same model for `Sailor 17`. Results including order and snippets matched exactly. Medians in milliseconds over five calls after two warm-ups exclude file reads and model construction.

| Notes | Before | After |
| ---: | ---: | ---: |
| 1,000 | 22.41 | 1.02 |
| 3,000 | 187.29 | 3.71 |
| 6,000 | 817.02 | 7.01 |

## Pair parsing on long lines

On December 14, 2026 with Node 24.17.0 on Windows, the median of five direct calls after one warm-up on `'First' + ' '.repeat(16000) + 'ending'` fell from 155.6 to 0.018 ms for `readVerdict` and from 156.7 to 0.008 ms for `pairWording`. At 8,000 spaces the old times were 39.4 and 40.1 ms. Both expressions used to search the same whitespace from every starting position. They now locate the opening parenthesis or arrow before trimming. This is a pathological input measurement, not a typical vault speedup.

## Long character histories

Run `npm run benchmark:history` to add one character to a disposable Salt Choir vault. They drink Red on Day 0 and record a level each subsequent day. Each value below is the median of five direct calls after one warm-up on December 14, 2026, using Node 24.17.0 on Windows. Times exclude scanning files, HTTP and rendering in Chromium.

| Level entries | Day before (ms) | Day after (ms) | Build before (ms) | Build after (ms) |
| ---: | ---: | ---: | ---: | ---: |
| 100 | 2.3 | 0.4 | 32.9 | 37.5 |
| 500 | 31.9 | 0.9 | 62.3 | 52.7 |
| 1,000 | 119.6 | 0.7 | 147.0 | 63.0 |
| 2,000 | 499.2 | 2.0 | 453.0 | 92.9 |

Previously each milestone and each chart date triggered another reconstruction of the character's history. The model now annotates milestones in a single pass after sorting. The chart keeps the final step of each day and skips unchanged steps. The selected day still uses all recorded level points for interpolation. The smallest build was slightly slower in this sample. Treat these numbers as measurements of this fixture only.

## Reproduce a run

From the repository root in PowerShell, with development dependencies installed, choose a size and repeat count.

```powershell
npm run benchmark
npm run benchmark -- --size large --runs 3 --warmup 1 --seed 731
New-Item -ItemType Directory -Force benchmark-results | Out-Null
node --expose-gc dev/benchmark.js --size medium --runs 5 --json | Set-Content -Encoding utf8 benchmark-results/medium.json
```

Use `small`, `medium`, `large` or `stress`. Defaults are small, three measured trials, one warm-up and seed 731. Use `--warmup 0 --runs 1` in separate Node processes for first-use samples. JSON goes to stdout and progress to stderr. Keep output in the ignored results folder. To compare, inspect `counts` and `machine` first, then compare the same keys in `milliseconds` (min, median, max) and `samples`. Repeat on an idle machine before acting on small differences. There are no timing gates in the correctness tests.

`dev/dataset.js` exports `dataset(profile, seed)`, a fresh relative-path map usable anywhere that accepts `world()`, including `tempVault`, `tempWiki` and the Playwright files option. It extends Salt Choir with islands, chapters of the guild, pilots with different advancement dates, local abilities, testimony, journals and cross-linked passages. About one log in 95 is a long chapter. The generator varies names, references, dialogue subjects, dates, length and formatting deterministically. Paths and Markdown are reproducible. File times, temporary directory names, boot IDs and recovery IDs vary.

Each trial creates its own private temporary folder, checks the model, exercises the actual application and removes the folder in a finally block. No config, persistent demo, watcher, browser or HTTP transport is involved. The harness rejects read errors, unexpected parser warnings, failed saves and a failed restoration. Fixture generation, initial file writes, simulated outside edits, correctness assertions and recovery seeding are outside the timings.

### What is measured

- **Fresh** times construction of a new Vault and its first refresh, including an empty application cache. The files have just been written. The OS cache is warm and the Node process, module imports and HTTP listener startup are outside this measurement.
- **Unchanged**, **one** and **five** refresh the same live model. A single changed log and a batch of five logs exercise cache invalidation. A later direct `build()` measures a full rebuild from the in-memory file cache. Sequential operations see different JIT and garbage collection conditions.
- The optional `Vault.onStage` hook marks ends of stages for fresh and one. Walk discovers files. Read covers stats, file reads and invalidation. Properties includes YAML, sorting, paths and settings. Names constructs the mention dictionary and regex. Render includes Markdown parsing, actual mention and link matching, HTML, task details, property links and word counts. Graph includes calendar, bases, backlinks, properties and task indexing. Magic and Cast are the production builders. Each row is a separate median, so stage medians needn't add to total medians.
- **Index** includes construction and JSON encoding. **World** encodes the prebuilt magic and cast response. **Day** builds Day 90 including step histories. Search runs the same query (`lantern`). Resolution looks up 1,000 basenames, cycling through all available names on small vaults.
- **Writes** include the current production writers, real recovery files, replacement and refresh. Structured writes also include the HTTP handler’s preliminary refresh. Source revision lookup is outside the save time. Recent changes first lists the three writes. Undo keeps the text it replaces, restores the full source and removes the entry it used. Undo results recorded here before Redo was added don’t include keeping that copy. The second listing adds 47 real, published snapshots for one note to isolate history metadata cost. It doesn't estimate 50 distinct eligible files.
- **Heap** is Node heap used after the first refresh and explicit GC, including the synthetic source map. JSON also records RSS and the other process memory fields. This is a snapshot, not peak memory.

## Baseline on December 12, 2026

Windows 10.0.26300 x64, Intel Core i5-1035G1, 8 logical CPUs, 8 GiB RAM, Node 24.17.0. Local temporary storage. One warm-up then three trials per size in one process per profile, seed 731. These are engineering measurements on a working laptop. Some browser runs overlapped the original stress batch, and filesystem costs varied. Treat the precise ratios as machine-specific.

| Corpus | Small | Medium | Large | Stress |
| --- | ---: | ---: | ---: | ---: |
| Markdown notes, plus one base and one SVG | 50 | 250 | 1,000 | 5,000 |
| Markdown bytes | 34,299 | 153,488 | 580,238 | 2,887,370 |
| Characters | 12 | 16 | 35 | 135 |
| Ability notes | 12 | 16 | 35 | 135 |
| Relationships / gaps | 5 / 61 | 9 / 111 | 28 / 567 | 128 / 8,917 |
| Milestones | 58 | 70 | 128 | 428 |
| Links | 115 | 897 | 3,788 | 19,543 |
| Mention references | 349 | 2,139 | 8,676 | 43,908 |
| Tasks | 6 | 43 | 178 | 898 |
| Encoded world bytes | 160,745 | 607,223 | 2,243,750 | 11,697,575 |
| Median heap (MiB) | 14.0 | 19.7 | 40.3 | 151.0 |

### Reusing the mention expression

Every plain text token was calling `matchAll` with the entire vault’s name pattern. At stress size the expression was 135,781 characters long. On this runtime, 10,000 scans of a short sentence with two matches took 1,457 and 1,441 ms using `matchAll`, versus 5 and 3 ms with `exec`. The former creates a separate matcher for each call. A diagnostic rebuild with name matching removed reduced rendering to 608 ms, but also removed its output.

The implemented change keeps all the output. `splitMentions` reuses the global regular expression, resets its cursor at the start of each synchronous scan and exhausts it before returning. Terms are nonempty, escaped literals. Keep that invariant if changing the matcher. A 1,000-note comparison of rendered HTML, references, warnings, magic and cast yielded identical SHA-256 digests before and after. `test/mentions.test.js` exercises boundary, repeat, alias, self and inline cases.

Median milliseconds before → after, same corpus and protocol.

| Operation | 50 | 250 | 1,000 | 5,000 |
| --- | ---: | ---: | ---: | ---: |
| Fresh model | 78 → 76 | 280 → 247 | 1,310 → 826 | 15,265 → 3,950 |
| Refresh one | 69 → 61 | 199 → 169 | 954 → 521 | 12,399 → 1,943 |
| Render within one | 32 → 30 | 104 → 78 | 629 → 271 | 9,324 → 989 |
| Magic within one | 16 → 12 | 53 → 39 | 193 → 113 | 2,505 → 431 |
| Refresh five | 71 → 59 | 181 → 141 | 863 → 410 | 12,318 → 1,742 |
| Cached rebuild | 52 → 37 | 159 → 122 | 715 → 326 | 11,232 → 1,405 |
| Edit bullet | 104 → 82 | 197 → 172 | 806 → 398 | 14,374 → 1,992 |
| Add milestone | 93 → 76 | 182 → 145 | 834 → 412 | 15,675 → 1,779 |
| Save source | 74 → 63 | 168 → 147 | 858 → 393 | 17,256 → 1,519 |
| Undo | 80 → 57 | 157 → 129 | 774 → 370 | 12,665 → 1,559 |

One-change stress samples ranged from 12,175–14,746 ms before and 1,870–2,310 ms after. The fresh read stage also varied from 2,956 to 1,880 ms. The matcher doesn't change file reads. The warm render stage is the clearest evidence for this change.

### First use and warm operations (ms)

The first row is a separate single observation in a new Node process per size with `--warmup 0 --runs 1`. This includes first use of the parsers and a cold Vault cache. As with the warmed trials it excludes process creation, imports and disk cache eviction. All other rows are post-change medians from the original three-trial runs.

| Operation | 50 | 250 | 1,000 | 5,000 |
| --- | ---: | ---: | ---: | ---: |
| First-use model (single sample) | 184.3 | 515.1 | 1,170.0 | 4,465.4 |
| Fresh walk | 6.5 | 6.7 | 12.8 | 34.3 |
| Fresh read | 15.2 | 82.6 | 336.7 | 1,880.5 |
| Fresh render | 28.0 | 83.3 | 272.4 | 1,100.2 |
| Refresh unchanged | 8.0 | 15.3 | 42.3 | 158.1 |
| One / walk | 6.1 | 6.2 | 9.9 | 29.8 |
| One / read | 2.6 | 7.5 | 29.3 | 122.9 |
| One / properties | 6.4 | 15.2 | 42.5 | 148.8 |
| One / names | 1.4 | 5.5 | 21.6 | 100.1 |
| One / graph | 1.9 | 6.7 | 23.3 | 70.9 |
| One / Cast | 1.4 | 2.5 | 11.5 | 54.9 |
| Index incl. JSON | 0.5 | 1.0 | 3.9 | 21.8 |
| World JSON | 1.2 | 3.6 | 10.8 | 51.5 |
| Day | 0.7 | 0.7 | 1.0 | 4.2 |
| Search | 1.3 | 7.3 | 27.1 | 342.0 |
| Resolve 1,000 | 1.9 | 1.8 | 1.9 | 2.2 |
| Recent 3 | 9.8 | 8.3 | 16.4 | 7.7 |
| Recent 50 | 56.4 | 51.7 | 56.1 | 54.1 |

## What to investigate next

A metadata scan still visits every note. A dirty refresh reuses unchanged file bytes but rebuilds **every** rendered note and the whole world. A batch of five costs roughly one rebuild. Rendering and magic dominate warm changes. Search also grows with the scanned text. The fixed number of name resolutions stays relatively flat. Recovery listing depends strongly on entry count. The Cast builder enumerates every character pair, even gaps. Day recomputes standing on each distinct milestone day, so long individual histories deserve a separate profile.

The profiles vary several dimensions together. They establish an end-to-end trend without isolating the marginal cost of each extra character, link or paragraph. Before larger changes, measure a dense cast, fewer longer documents and longer careers separately. The browser measurements below isolate transfer and some parsing and DOM costs, including the original 11.7 MB stress world response. A later indexing phase could experiment with reusing parsed blocks and dependency-aware invalidation. Verify against a full rebuild after alias, embed, settings, relationship and link-target changes. Keep fresh reads, comparison checks and recovery independent of any such cache.

## Chromium workflows, Phase 3B

```powershell
npm run benchmark:browser
npm run benchmark:browser -- --size large --seed 731 --warmup 1 --runs 3
npm run benchmark:browser -- --size stress --seed 731 --warmup 0 --runs 1
node dev/browser-benchmark.js --size medium --runs 3 --json | Set-Content -Encoding utf8 benchmark-results/browser-medium.json
```

Same sizes, defaults and seed convention as the server benchmark. Install Chromium as described in README. The only target is a fresh `tempWiki` per sample on ephemeral loopback. The harness creates a new browser context, closes contexts and server in finally blocks, then closes Chromium. No configuration, demo, watcher, supplied URL or persistent browser profile. JSON includes machine, first sample counts, raw sample counts and timings alongside min, median and max. Progress goes to stderr.

### Interpreting the clocks

As of December 14, character timings wait for the status card and advancement section in reading mode. The benchmark reaches each review tool through Open items. `openForPick` and `openForReview` measure those two extra visits separately. A small smoke run made nine task reads, including the two new visits. The historical measurements below used editing controls and the old sidebar links, so rerun both versions with matching navigation for a new comparison.

- The browser starts once per command. Fixture generation, initial server indexing, Chromium launch and context creation precede the browser clock. Overview starts at document navigation. Follow-up actions use real app links and controls via DOM click, avoiding mouse travel, hover prefetch and Playwright actionability delays. Each completion waits for workflow-specific DOM (including the character status card, changed text or day cards) then two animation frames. This includes automation and frame scheduling. It approximates readiness and doesn't time actual pixel presentation, accessibility or human interaction.
- Order is Overview, Mira, Colors, Mira again, Cast, Open items, Bell Quay, an outside change, a structured bullet save, On a day, then Earlier event. The outside clock starts after appending a new heading, before the server refresh. Rebuild is that same refresh measured with the Node clock. Save includes the PUT, comparison, backup, replacement, rebuild, reads and a visibly changed row. The harness checks history and browser exceptions. Neither clock includes waiting for a filesystem watcher.
- Resource Timing gives first-load encoded body sizes and durations, including waiting for the server and receiving data. Startup bytes sum completed subresources, excluding the navigation document, response headers and open event stream. The separate parse diagnostic reads another world **after** counting workflow requests and times JSON.parse of its existing string. It excludes fetch and text decoding and isn't a direct measurement of Response.json. The baseline server returned the full world, the new browser requests the summary.
- Since the interface moved to Entis, Preact draws the sidebar, so only main’s innerHTML setter is timed. The save clock starts at Save, with the form already open. Startup includes Entis’s script and stylesheet, about 450 KB. Results below are from before that.
- Main and sidebar timings sum the innerHTML setter in the measured context only. This covers synchronous parsing and node replacement. It excludes creating the strings, subsequent Preact work, the loading text, most layout and paint. Node counts are descendants of main. Counts exclude the parse diagnostic. The difference between network duration and readiness includes multiple overlapping costs. Do not attribute the remainder solely to rendering.

### Comparison on December 12, 2026

Windows 10.0.26300 x64, Core i5-1035G1, 8 logical CPUs, 8 GiB, Node 24.17.0, Playwright headless Chromium 160.0.8195.19, 1366 × 768, loopback, seed 731. Same script and sequence before application changes and after, with the diagnostic request using the corresponding world representation. Large uses one warm-up and three measured samples per version. The table gives median milliseconds with observed ranges in parentheses. Range endpoints are rounded to whole milliseconds except for the parse diagnostic. Stress uses **one trial per version without warm-up**, for scale only.

| Operation | Large before | Large after | Stress before → after |
| --- | ---: | ---: | ---: |
| Overview | 359.5 (322–397) | 316.0 (275–321) | 747.6 → 562.8 |
| Index resource | 8.2 (7–8) | 7.8 (8–10) | 37.2 → 36.8 |
| World resource | 41.4 (37–42) | 10.9 (10–14) | 174.6 → 54.1 |
| World parse diagnostic | 5.3 (5.2–5.9) | 0.8 (0.7–0.8) | 52.2 → 4.4 |
| Mira first | 152.9 (147–177) | 144.5 (139–161) | 218.8 → 158.5 |
| Mira cached | 45.3 (41–47) | 46.2 (30–46) | 57.0 → 46.9 |
| Colors | 53.6 (49–95) | 48.2 (47–48) | 54.0 → 81.8 |
| Cast | 98.8 (98–115) | 97.6 (97–98) | 597.7 → 597.7 |
| Open items | 47.9 (47–48) | 48.5 (48–49) | 146.8 → 130.1 |
| Outside change | 481.1 (464–497) | 429.1 (380–430) | 2411.8 → 1896.5 |
| Server rebuild within outside change | 371.2 (313–390) | 345.5 (300–354) | 1900.7 → 1702.3 |
| Save | 545.3 (529–610) | 461.5 (411–478) | 2626.0 → 2095.1 |
| Timeline | 78.5 (78–79) | 62.1 (61–63) | 176.4 → 111.0 |
| Previous day | 187.4 (178–207) | 174.6 (174–189) | 222.7 → 198.0 |
| Main HTML setters | 32.9 (31–35) | 19.9 (20–22) | 170.0 → 105.4 |
| Sidebar HTML setters | 13.3 (13–19) | 9.1 (8–9) | 87.5 → 48.8 |

Large startup subresources fell from 2,997,966 to 996,263 bytes in the first measured samples. World fell from 2,243,750 to 220,433 bytes. Stress startup fell from 14,288,560 to 4,339,750 bytes, including world from 11,697,575 to 1,727,096. Index remained roughly 457 KB and 2.29 MB respectively. Smoke runs also covered small (50 notes, 83,897 summary bytes) and medium (250 notes, 102,149 summary bytes, JSON output).

### Findings and limits

Named passages were repeated across colors and combinations. Only their full pages display them. The summary opts out of those arrays, and those pages pay one additional version-checked GET for their own list. The ordinary full world API is unchanged. The server benchmark above still measures that full representation. A test reconstructs every list from the detail endpoint and compares the complete result.

The measured workflow needed three index/world pairs each way (startup, outside change and save). The save event didn't need a fourth. Four note requests covered both visits to Mira, Bell Quay and its two updates. The timeline now reads twice instead of three times. The initial latest-day answer supplies both the date and the cards. Changing days still includes a deliberate 120 ms debounce. Sidebar assignments dropped from three to two by skipping identical HTML. Main assignments remained at ten. Replacing the whole router with a virtual DOM or retaining every page would add complexity with little evidence of benefit here.

Treat exact times cautiously. Even the unchanged server rebuild varied, another post-change large run gave a 284 ms Overview median, and the single stress Colors sample got slower. OS caches, JIT, GC, frame scheduling and background work vary. Browser memory retention, isolated Preact cost, time in style/layout and paint, and the extra detail-page round trip need targeted traces before further tuning. Cast still renders a quadratic relationship matrix and all gaps (51,240 main descendants at stress). Investigate that and the 22,944-element Overview separately. Profile lazy list rendering with keyboard, find-in-page and deep-link tests before considering virtualization. Server rebuild dominates end-to-end saves. Avoid selective note invalidation without a dependency model for links, settings, embeds and cross-note projections.

## Phase 3C · Review cards and lifecycle checks

Measured December 12, 2026. Use the same commands on both versions. For the baseline use the original application at `97eccd1` with the updated browser benchmark so the probes are identical. No changes to the dataset or production instrumentation are needed.

```powershell
npm run benchmark:browser
npm run benchmark:browser -- --size large --seed 731 --warmup 1 --runs 3
npm run benchmark
```

Windows 10.0.26300 x64, i5-1035G1, eight logical CPUs, 8 GiB, Node 24.17.0, headless Chromium 160.0.8195.19 through Playwright, 1366 × 768. Each trial gets a new disposable loopback wiki and browser context. Both profiles use seed 731, one warmup and three measured samples. Small has 50 Markdown files and large 1,000. The seed fixes the fixture. Random item still selects randomly. The initial small measurement was near the end of baseline testing and may have had competing load.

The original workflow, request counters and parse diagnostic run first. The following measurements then exercise Random item and Review pairs.

- In the December 12 measurements, `pick` and `review` include a sidebar click, waiting for the textarea and two animation frames. This includes routing, data and mounting. `fiveSkips` includes automation round trips, five button clicks, fresh task GETs and waiting for each new draft serial.
- `thirtyPairs` dispatches 30 Next clicks in one browser evaluation, yielding a microtask and checking the changed name after each. `hundredInputs` appends a character and dispatches input 100 times, yielding a microtask per event. The same textarea must remain connected with all the text. History must still contain exactly the one earlier bullet change.
- These bursts include synchronous UI work and the microtask yields. They exclude real key dispatch, human pacing, scheduled focus in a later frame and final paint. Use the keyboard tests to check the resulting focus. Use a separate trace for frame latency.

Times are milliseconds. Values are medians, with selected min–max ranges. Repeat is a second complete run on the final code. Timing differences across these short runs are observations, never test thresholds.

| Step | Small before | Small after | Repeat | Large before | Large after | Repeat |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `overview` | 243.8 (217.1–300.4) | 282.1 (241.2–319.3) | 229.9 | 311.6 (305.3–321.1) | 331.5 (288.6–661.9) | 394.5 |
| `character` | 162.0 | 145.4 | 143.3 | 161.5 | 146.0 | 195.6 |
| `cachedCharacter` | 40.2 | 44.1 | 43.9 | 40.6 | 42.4 | 43.2 |
| `colors` | 54.4 | 52.7 | 52.3 | 54.7 | 53.8 | 52.8 |
| `cast` | 37.0 | 37.3 | 36.5 | 98.3 | 113.0 | 98.4 |
| `open` | 40.6 | 42.4 | 42.1 | 48.1 | 48.2 | 48.4 |
| `external` | 112.3 | 113.3 | 112.9 | 413.1 | 463.1 | 512.1 |
| `rebuild` | 42.0 | 45.2 | 38.7 | 338.8 | 355.4 | 437.3 |
| `save` | 143.8 | 129.4 | 129.1 | 462.2 | 493.9 | 561.5 |
| `timeline` | 63.5 | 47.5 | 53.2 | 75.8 | 62.8 | 63.1 |
| `previousDay` | 172.9 | 172.5 | 185.1 | 173.5 | 187.0 | 173.0 |
| `pick` | 39.7 (39.1–40.2) | 39.1 (38.8–54.8) | 40.9 | 55.4 (52.1–55.7) | 54.1 (50.2–54.2) | 54.9 |
| `fiveSkips` | 88.0 (79.1–99.8) | 81.1 (80.8–101.1) | 99.8 | 119.7 (107.3–122.7) | 115.0 (106.9–120.3) | 125.9 |
| `review` | 28.6 (28.0–34.8) | 50.2 (28.1–50.4) | 31.9 | 39.9 (27.9–40.3) | 28.1 (26.4–32.8) | 33.1 |
| `thirtyPairs` | 9.7 (8.2–10.5) | 14.4 (13.5–23.4) | 14.5 | 8.4 (8.2–9.4) | 11.8 (11.2–12.5) | 14.8 |
| `hundredInputs` | 0.7 (0.6–0.8) | 1.0 (0.9–1.7) | 0.9 | 0.8 (0.7–0.9) | 0.8 (0.8–0.9) | 0.9 |

### What changed

The first migrated version took **57.3 ms** (56.2–63.1) on small and **55.6 ms** (54.4–63.5) on large for 30 pairs. To isolate the cause, a disposable Chromium page on the base Salt Choir fixture ran three rounds of 30 clicks with microtask yields. Compare CDP `Performance.getMetrics` layout counts before and after each burst. In that page alone, repeat with a temporary no-op for `HTMLElement.prototype.focus`, then for `window.scrollTo`, then both, restoring the originals after each case. No such overrides run in the benchmark or wiki.

Synchronous heading focus produced 30 layouts each round (37.8–59.6 ms). Suppressing scroll alone still produced 30. Suppressing focus produced one (8.0–14.0 ms). Scheduling focus once for the last visible card, cancelling on disposal and yielding to a new focus target produced one layout (10.1–20.0 ms) in the normal diagnostic. The remaining extra time over the original burst buys keyed component replacement, draft feedback and keyboard handling. It's a few milliseconds across 30 transitions. Avoid retaining inactive card trees for this.

The review field writes directly to the draft, invalidating on identity or feedback changes. The pair details are prepared once per card. Task source counts use a single pass. Ability link previews retain their result across unrelated edits. The timings don't separate the contribution of each change. The final small Review visit varied substantially on repeat. No consistent change in that direction appeared on large.

Startup subresource bytes in the first samples grew from 425,858 to 439,921 small and 996,277 to 1,010,414 large. Large world was unchanged at 220,433 bytes. Large Overview and Cast still yielded 4,684 and 4,490 descendants. The original workflow still made three index/world pairs, four note and two day reads, ten main and two sidebar HTML assignments. The extended workflow used seven task reads both ways, including Open items, the initial pick and five skips. Setter counts do not measure Preact reconciliation.

### Follow-up on large workflow variance

Both final large runs showed higher save and external-update medians. The second also spent 437 ms rebuilding the server model during the external change, up from 339 ms. The intermediate migration had measured 306 ms Overview, 414 ms external, 343 ms rebuild and 446 ms save. To check for drift, a separate in-memory diagnostic used the final large trial and server code for both clients. In Playwright, fulfill only the root document and top-level JS requests from UTF-8 strings for A (original public files) or B (final public files) via `page.route`. Keep vendor, CSS and API requests on loopback. Warm A and B once each, then measure AB, BA, AB, BA with a fresh wiki and context per trial. Routing itself changes timings and caching. Compare only within this diagnostic.

Four-sample medians in ms, A → B, were approximately 310 → 276 Overview, 145 → 146 character, 404 → 413 external (333 → 334 server rebuild), 464 → 454 save, 52 → 54 pick, 34 → 32 review and 10 → 12 for the 30 switches. Save ranges overlapped (447–545 and 428–580). These runs reproduce the switching overhead. They don't establish a consistent client slowdown on startup or saving. A longer alternating run with per-stage server tracing would better quantify smaller effects.

The default server smoke run on small gave median fresh load 71.08 ms, one-file refresh 54.54, bullet 76.32, milestone 69.97, source 56.82 and Undo 50.23. This confirms the harness still works. It doesn't isolate changes to projection code.

Continue investigating large rebuilds, dense Cast and Overview pages, full detail reads, the 120 ms day debounce, and retained heap after many visits. The component tests catch duplicate submissions and obsolete continuations, but can't rule out memory leaks. Check real paint and keyboard latency with traces before changing the scheduler. Avoid extra caches, virtualization and general memoization without new evidence and tests for stale data, accessibility and navigation.
