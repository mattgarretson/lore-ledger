# Plan: the advancement ladder, timelines and abilities

> **Archived in December 2026.** This is the finished plan for the ladder, abilities, editing, frontend and redesign work. What’s next is in [PLAN.md](../../PLAN.md).

This records the December 2026 domain plan. Its phases 0–6 are implemented. The later engineering Phase 1 tightened editing and recovery across those features. See `DEVELOPMENT.md` for the current save contract and `README.md` for note formats.

Engineering Phase 2 added the Salt Choir practice wiki, isolated Playwright workflows, strict checks for the editor, triage and development tools, and [synthetic performance baselines](../../BENCHMARKS.md). Use these for the next engineering phases on frontend architecture and design foundations. The separate character redesign is done (see below).

## Engineering roadmap (separate from domain phases 0–6)

- **1 · Editing integrity, complete.** `%%` comments are no longer supported: percent signs are plain text, which closed the last open problem (hidden text leaking or blinding checks). Built: fresh queued reads, scoped optimistic comparisons, validation, targeted Markdown and property edits, required recovery, guarded Undo and Redo, and conflict handling. Keep these guarantees independent of rendering and indexing.
- **2 · Development infrastructure, complete.** Salt Choir, a separate problem dataset, guarded demo/reset, disposable test servers, Playwright with multiple tabs and external writes, strict check-only JSDoc, deterministic benchmarks and the measured mention matcher change. Keep the personal vault and both persistent demos out of automated tests.
- **3 · Frontend architecture.** Split this into three independently usable steps. Editors need an owner outside the DOM before changing when pages disappear. The lifecycle then needs real use by new components before settling their shared conventions.
  - **3A · Editing, implemented.** [The editing guide](../../FRONTEND.md) records typed per-editor drafts, a common lifecycle registry, comparison snapshots, copy recovery and one serialized save path. Source retains its version chooser. Task and verdict Undo stay domain-specific. No persistent draft store or permanent Markdown ids. Existing forms remain Preact or plain DOM. The writer now returns note item scope for continued additions and avoids consuming an earlier article when deciding a combo.
  - **3B · Navigation, rendering and application lifecycle, implemented.** [The frontend guide](../../FRONTEND.md) describes the checked page table, owned history entries and inverse traversal on refusal, visit-scoped saves, cancellable loaders, synchronous mounting and incremental cleanup registration. The tab publishes matching index/world pairs through one shared refresh, checks model projections against boot and version, and invalidates whole-note caches across rebuilds. SSE uses the same path. Deferred redraws resume after forms or gestures end. Source keeps its textarea, and structured remounts recover drafts, control selection and scroll where identity is clear. No client framework or production build was added. Verification on December 12, 2026 covered 346 Node and 60 Chromium tests, zero skipped, and both strict configurations.
  - **3C · Components and continued Preact adoption, implemented.** The two one-at-a-time review workflows now share Preact controls, draft feedback and action ownership. Dated character editors share submission and focus behavior. The day chart and controls share one mount and cancellable reads. Other pages can keep templates and delegated editing. Direct imports replace the bootstrap adapter. Both strict checks, 347 Node tests and 75 Chromium tests passed with no skips. See [component examples](../../FRONTEND.md#component-decisions-after-phase-3c) and [measurements](../../BENCHMARKS.md).
  - **3D · Reliability and type safety, implemented.** Refresh publishes a complete rebuild and preserves the last good data during temporary read failures. The regression suites cover malformed Bases, hidden excerpts, filtered navigation, character sections, mobile focus, old preferences and active drafts. Both strict configurations check indexed access, including the server and development tools. Save handlers use their validated fields and explicit outcomes. [Visual tests](../../browser/visual.spec.js) preserve the pre-design Windows Chromium reference images. Older test files remain outside the type check.
- **4 · Design foundations, complete.** The [archived redesign brief](REDESIGN.md) covers typography, spacing, color, hierarchy, responsive layout, interaction conventions and accessibility.
  - Keep the pre-design checks in [DEVELOPMENT.md](../../DEVELOPMENT.md). All Chromium specs now join strict checking. Some older Node tests still run without it. Preserve draft identity, native field selection, focus on remount, scroll restoration and the distinction between a refused save and a saved change whose refresh failed.
  - Markdown templates, delegated controls and Preact share DOM attributes for targeting and recovery. Review those consumers together when changing wrappers. Compare [measured workloads](../../BENCHMARKS.md) before changing full-vault rebuilds or page redraws.

- **Character page rework, done in December 2026.** Steps 1–5 and 7 of the [archived spec](CHARACTER-PAGE.md) are complete. The page separates prose from Advancement and Abilities, adds a status card and milestone step tags, and uses a page-wide edit mode. References are quieter, the rail omits `Colors`, and the sidebar omits Random item and Review pairs. The [redesign](REDESIGN.md) covered the phone layout.

- **Timeline.** [The spec](../TIMELINE.md) covers dated milestones and abilities grouped by period, with filters and an overview strip.

The subsequent relationship, settlement, magic playground and writing/planning features remain separate. The earlier proposal's generic bullet validation gap was fixed in Phase 1. Moving Salt Choir templates to Markdown fixtures, longer-lived drafts and server indexing changes are independent decisions.

### Phase 3 assessment

The split let us change how views are replaced without losing edits, then exercise that contract on two different review workflows. The useful boundary is the lifetime of the work. Use local component state for a toggle, visit state for review progression and a typed draft for a write. An editor needs its own target and request, a book and a call to `save`. It needn't implement global refresh, navigation or recovery. Retain the small hooks and the page scope. A global store, general form schema, separate component router and conversion of static templates would duplicate existing responsibilities.

For example, a character URL selects a page loader. A stamped note read and matching published model reach the winning factory. The router mounts two roots with captured props. Editing an ability keeps the original entry and container comparison in its book. An outside edit can publish new data while the scheduler defers replacement. A save in the other panel can still remount both. Restore the first by identity, or expose copy recovery if it no longer matches. Submitting the first sends the original comparison to the fresh queued writer. A conflict keeps the input. A confirmed write retires the submitted version, refreshes the model and redraws the current visit. Even a failed redraw cannot change the commit outcome. A lost reply requires checking disk. Accepted departure disposes the roots and page resources, with discard governed separately by draft policy.

The difficult cases are still explicit. A successful verdict advances locally, so its caller has to handle stale publication, protect inline editors, refresh the whole card, update the address and reconcile deferred work. Busy signals need a release. A live module binding can change underneath a mounted view. Capture projections for local rendering and take a fresh snapshot only at a deliberate boundary. Use the browser tests for these ordering rules. The single-tab scheduler, module-level review selection and document delegation assume one active page. Reconsider those before supporting simultaneous workspaces. HTM and opaque HTML still need runtime tests despite strict checking of every client module.

### Checks against later product work

- **Character page.** Prepare the status card, summary and external projections together. Give coordinated view/edit modes a common owner and independent editors separate slots and books. Key history expansion by character and section for a visit. Recalculate the summary on publication without changing any open comparison. Keep the existing character proposal separate.
- **Magic playground.** Keep selections, inputs and chart state together. For unrelated refreshes, restore a visit-owned experiment by logical key and recompute derived output against the newly accepted rules. Clear it on departure if disposable. Decide explicitly whether losing an experiment requires a guard. Use a draft and a checked writer for explicit saving. If remounting a real visualization proves costly, add an opt-in update for matched props on a surviving host. There is no general in-place publication hook today. Don't hold a busy flag for the duration of an experiment.
- **Timeline.** Follow On a day for URL replacement, keyboard and pointer alternatives, effect cancellation and release on gesture end. Use normal links for characters and test traversal and external updates mid-drag. Measure projection size, chart drawing and long lists separately before choosing windowing or a worker.

### Remaining investigations and Phase 4

The [redesign](REDESIGN.md) covered the [character phone layout](CHARACTER-PAGE.md#phone-narrow-widths). Check at 390px wide that Details expands to the full list, the card columns still stack and read-only visitors see no editing controls.

The [browser benchmark](../../BENCHMARKS.md) uses disposable profiles and measures real page readiness, saving and live updates. Requesting named passages only on full color/combination pages took the large world payload from 2.24 MB to 0.22 MB, with one extra read on those detail routes. The full server API remains available. Recheck those extra reads, the 120 ms day debounce, cold panel setup and long sessions before more caching. The stress Cast matrix plus gap list still draws over 51,000 elements. Test keyboard navigation, deep links and find-in-page before any lazy rendering experiment. Server-wide rebuilding remains a separate performance project.

Same-document history outside wiki ownership, restoration after late image layout, isolated browser heap growth, assistive technology and cross-browser behavior need more investigation. The wiki still assumes one trusted local app and ordinary Markdown. Persistent drafts, permanent note identifiers, worker/offline architecture and dependency-aware indexing require separate decisions.

For future design changes, inspect the current CSS and take comparable screenshots on disposable data, across themes, desktop and narrow widths, typical and long content. Check navigation, reading measure, dense tables, diagrams, panel overflow, control spacing and visual hierarchy. Establish reusable type, color, spacing, focus and interaction conventions on real pages. Test keyboard order, contrast, zoom, reduced motion and touch targets. Include empty, loading, pending, read-only, refused, uncertain and saved-with-warning states, copy recovery and visible focus after replacement. Preserve links, form semantics, scroll anchors, DOM ownership, selection and save classifications. Rerun the full suite and matched browser profiles after layout changes.

## Why

A character’s planned `Colors` used to be treated as current powers. For example, Mira’s `[Red, Blue]` could imply a working Canticle before anyone drank a color. Milestones now distinguish the plan, seasoning and fusion.

## Decisions made

- **`Colors` means planned colors, in the order they'll be drunk.** `Colors: [Green, Purple]` is Green first. The wiki stops re-sorting the list.
- **Time is numbered days.** `Day 412`, with `~Day 412` for "around then". Real calendar dates can be mapped on later (phase 6).
- **Milestones live in each character's note**, under `## Advancement`.
- **Before fusion, the first color leads.** Both-at-once use works from the moment color two is drunk, but it's the first color's abilities seasoned with the second. After the dual system is built, order stops mattering.
- **Capillaries are tracked by level, not number:** Threading, Weaving, Ideal, Overgrown, Wildly overgrown.
- **Undoing overgrowth is its own milestone**, called *capillary pruning*. Advancing past overgrown means pruning first, and that's what hurts. Overgrown drinkers who don't prune are at their ceiling, not hurt.
- **Rough power percentages are optional.** Milestones are the point; a percentage is just one more kind of milestone.
- **Abilities are notes** in an `Abilities/` folder, linked from characters.
- **A `wiki/` folder in the vault** holds markdown notes that are app bookkeeping, not writing. Canon stays in the canon notes.
- **Frontend gets Preact + htm**, tried on the new pages first. The server stays plain Node.

## How a character note looks

```markdown
---
Type: Character
Colors: [Green, Purple]
---

# Someone

## Advancement

- Day 380: Drank Green.
- Day 402: Green at soft cap.
- Day 410: Drank Purple.
- Day 430: Purple around 20%.
- Day 455: Green + Purple capillaries weaving.
- Day 520: Purple at soft cap.
- Day 540: Built the Green + Purple dual system.
- Day 541: Started the first consolidation.
- ~Day 566: Finished the first consolidation.

## Abilities

- Day 395: [[Thornwall]]. Hers grows from the roots up instead of out of the ground.
- Day 470: [[Long Reach Healing]], led by Green.
```

Anything after a milestone's first sentence is free text and is kept but not read. Lines the wiki can't read are left alone and listed as warnings on the note.

### What a milestone can say

| Written | Means |
|---|---|
| `Drank Red.` | Took a color. |
| `Red at soft cap.` | That color reached its soft cap (about 85%). |
| `Red around 40%.` | A rough power level, for the day page's estimate. |
| `Red + Purple capillaries threading.` (or weaving, ideal, overgrown, wildly overgrown) | Capillary level for that pair. |
| `Pruned the Red + Purple capillaries.` | Undid overgrowth; back to ideal. |
| `Built the Red + Purple dual system.` | That pair is fused. |
| `Started the first consolidation.` / `Finished the first consolidation.` | Step 4. |
| `Managing all six systems.` | Step 8 done. |
| `Built the tri-color system.` | Step 9. |
| `Started the final consolidation.` / `Finished the final consolidation.` | Step 10. |

### What the wiki works out for any day

- **Ladder step:** which of the ten steps they're on, or "not a drinker yet", or "at the top" after the final consolidation. The step names come from the numbered list under `## The Ladder` in Magic System; the app knows what each step means, and warns if that list stops having ten items.
- **Each color:** held or not, rough level (a line drawn between known points: 0% when drunk, 85% at soft cap, any "around N%" in between; shown as an estimate), at soft cap or not.
- **Each pair they hold:** *seasoning, led by X* (both drunk, not fused) or *fused* (dual system built), plus its capillary level. Pairs with color three start seasoning when color three is drunk.
- **The triple:** working toward it from step 8, held from step 9.
- **Ceiling:** an overgrown pair that hasn't been pruned shows "at their ceiling".

### Refused in the wiki, flagged from Obsidian

A structured wiki edit is refused if it introduces a new advancement or ability problem. This includes ordinary bullets on character pages. An existing problem can remain while the writer fixes something else. The full Markdown editor and Obsidian allow freeform writing. Problems appear on the note and under Needs fixing on Open items.

- Drinking color two before color one's soft cap, or color three before the first consolidation.
- Drinking a color not in `Colors`, or in a different order than `Colors`.
- Drinking a color twice, or a fourth.
- Building a dual system while its capillaries are overgrown and unpruned.
- Milestones out of day order. The form inserts chronologically and preserves same-day order when editing in place.
- Using a fused ability before that pair's dual system is built (phase 5; same rule).

## Phases

### 0. Type checking (done)

- TypeScript as a dev-only tool, in check-only mode: nothing gets built and the code runs exactly as written. `npm run check` runs it, and `npm test` runs it first.
- The shapes the server hands to the pages (colors, pairs, triples, people, the cast, the index) are described once, as JSDoc comments in `lib/types.js`.
- Strict check-only JavaScript covers the server and shared library. Engineering Phase 3C completed coverage of all top-level client modules, including the retained templates.
- Fixing what the check finds must not change behavior; the tests guard that.

### 1. Colors in drinking order (done)

- `lib/magic.js` `readHolders`: keep the written order of `Colors` (pair and triple keys stay canonical, so Green + Purple and Purple + Green are one pair).
- Color buttons append a new color and swap neighbors. A swap checks the previous ordered plan before applying the new order.
- README: say what `Colors` means now.

### 2. Milestones and the ladder (done)

- `lib/noteshape.js`: `LADDER` (the ten steps' meanings), `CAPILLARY_LEVELS` (like `PAIR_STATUSES`), the milestone line grammar, and finding the `## Advancement` section. Reading and writing both go through it.
- New `lib/ladder.js`: reads a character's milestones and answers "what's their state on day N".
- `lib/magic.js`: people carry their milestones and state. Pair and triple holders split into *fused* and *seasoning*, each with who leads. `powersFor` says whether they're ready for another color yet.
- Pages without a chosen day show state as of each character's last milestone ("as far as written"), plus who it's planned for.
- Pair page wording: "When you first fuse them" becomes "Seasoning (capillaries)"; the named part becomes "Fused (dual system)".
- Cast table: "Adds up to" shows a pair only once fused, otherwise "Green, seasoned with Purple".
- Tests: `test/ladder.test.js` for the grammar, the state on a day, and every warning.
- README: a "How advancement gets read" section with the milestone table.

### 3. Advancement panel and editing (done)

- Character page: an Advancement panel with the current step, each color's level, each pair's state and capillaries, and the milestone list.
- An "Add milestone" form with pickers for kind, color and pair, so milestones are always written in a form the wiki reads. Edit and remove like other bullets.
- `ACTIONS` entry `/api/milestone` in `lib/actions.js` and a function in `lib/edits.js` that goes through `vault.editFile()`. It creates the `## Advancement` heading if the note has none.
- The Advancement panel uses Preact + htm.

### 4. The "on a day" page (done)

- `/day/412`: pick a day (box plus slider) and see everyone side by side: ladder step, colors with estimated levels, pairs seasoning or fused, capillary levels, ceilings, and their rough scale from the Scale section (a whole pier, a row of piers, every boat in the bay).
- A chart of everyone's ladder step over time, with a draggable marker for the chosen day. It sits above the cards rather than below, so it doesn't move under the pointer while the cards change height.
- Earlier event and Later event use unique milestone and dated ability days. The latest of either opens by default. Learning an ability adds a stop without creating a ladder step.
- Built as: `/api/day?day=N` (`dayView` in `lib/views.js`), `readScale` in `lib/noteshape.js` (`magic.scale`), and `public/day.js` in Preact.

### 5. Abilities (done)

- An ability is a note with `Type: Ability`, normally in `Abilities/`. Properties:
  - `Colors`: the colors it uses.
  - `Needs`: `solo`, `seasoning` or `fused`.
  - `Led by`: for a seasoning ability, which color leads, since Red-led seasoned with Purple is a different thing from Purple-led seasoned with Red.
- A character lists abilities under `## Abilities` as links, with the day they picked it up and anything about their own version on the same line. The link is the connection; the line holds what's personal.
- **How strong someone's version is comes from the person, not the ability.** Red + 10% Purple and Red + 50% Purple are the same ability note; the difference is the character's Purple level on that day, which the wiki already knows from milestones. So an ability note says *what* it does, and the day page says *how well* each person does it. An ability only deserves its own note when what it does is actually different.
- Pages: an ability's page lists everyone who uses it with their line and the day; a character's page lists their abilities; color and pair pages list abilities that use them. Links to abilities that don't exist yet show under Notes to write, as now.
- Check against the ladder: a fused ability before that dual system, or a seasoning ability before both colors are drunk, gets a warning. Refused from the wiki's ability form, flagged when typed in Obsidian. A seasoning ability led by the other color, before fusion, is flagged too.
- Built as: `lib/abilities.js` (what an ability needs, and `whyNot`), `findAbilities` in `lib/noteshape.js`, and `magic.abilities` plus each person's `abilities`.
- Added after: an Abilities panel on the character page (`public/abilities.js`) with add, edit and remove, through `/api/ability` (`editAbility` in `lib/edits.js`, `changeAbilities` in `lib/bullets.js`). Refusals use the same check as milestones, which now covers abilities too, so removing a milestone or color an ability depends on is refused as well.
- A pair's "What it can do" bullets can link to ability notes.

### 6. The `wiki/` folder and the calendar (done)

- Notes in `wiki/` are data: properties at the top, read with the existing YAML code. They're left out of mentions, Notes to write and Open items. In Obsidian, add `wiki/` under Settings → Files and links → Excluded files to keep them out of search and the graph.
- `wiki/Calendar.md`: which real date Day 0 is, and optional story periods ("Act 1 starts Day 90"). Once it exists, every page shows real dates and seasons next to day numbers; no milestone changes.
- `wiki/Settings.md`: the colors and their hex codes, in place of `config.json`'s `colorWords`, so the vault describes itself. The vault path has to stay in `config.json`.
- Built as: `lib/wikidata.js` (`isWikiData`, `readSettings`, `readCalendar`), `vault.calendar` sent with `/api/index`, `vault.baseConfig` kept from `config.json` with `vault.config` rebuilt from Settings on each rebuild, and `public/calendar.js` for dates, seasons and periods. Dates show on milestones, abilities and the On a day page.

## Preact + htm

- The browser imports Preact and htm from the server’s fixed `/vendor/` mappings into `node_modules`. No build is required.
- The router unmounts panels on full redraws. Forms keep both draft values and the original comparison data outside the component until save or cancellation.
- Anything that draws a page uses Preact. Every existing page has moved, and new pages use it too.
- Not everything has to move. Markdown the server has already rendered stays HTML, and the source editor, search, previews and navigation keep their own controllers where Preact wouldn’t make them simpler.

## Settled since

- Undoing overgrowth is **capillary pruning**. The milestone stays `Pruned the Red + Purple capillaries.`
- Color three's soft cap is a milestone like the others, and it ends step 5.

## Still to settle

- The note says capillaries grow once color two is at soft cap; seasoning works before that. The wiki won't enforce when capillaries can first appear.
- "Biggest shot" uses the solo line of Scale ("maxed solo color") for anyone at a soft cap, which is about 85%, not maxed. A level between soft cap and max isn't tracked, so there's nothing finer to show yet.
