# Magic playground

**Discussion draft · Magic design and character experiments**

Read the [shared implementation notes](ideas/README.md#implementation-notes) first.

Use the playground to work out what a power can do, even when most of the answers are still unwritten. A useful first question is “What would someone who can throw a fireball have to figure out to make a wall of fire?”

## How control fits into advancement

The working assumption is that training develops general control as a color advances. Meditation involves directing the growth and layout of mana veins. Reaching 85% already implies considerable experience doing that. Keep general control within color development. There is no separate control slider, score or formula converting a percentage into a list of mastered techniques.

An ability describes a creative application of a power. Characters with the same colors and development can discover different techniques. One may know how to produce a stream of fire and have no idea how to hold a wall in place. A character’s own ability entry records what they have figured out. A missing entry means **No record**. They may never have tried, or the writer may simply have left it out.

## A proposed design exercise

1. Pick a color or combination and an application to explore. Start with a hypothetical build or an existing character. Allow empty descriptions and show **Undecided** where the writer has yet to establish a rule.
2. Compare nearby applications. For a fireball and a wall of fire, the writer might identify projecting fire as a shared skill. Ask “What keeps the wall in place after the user stops projecting forward?” Possible answers might involve continuous effort, anchoring the effect or something else entirely. These are questions for the author.
3. Compare two development levels. Ask “Could someone at 20% make a tiny version if shown how, or does the technique require something they haven’t developed yet?” Record a threshold only if the author chooses one. Size, duration and precision can be described in words. Do not interpolate new abilities between examples.
4. Show the rules that have actually been checked, any unanswered questions and the character’s recorded experience separately. The current ability checker understands colors, lead and fusion. Passing those checks alone cannot establish whether someone can perform a technique reliably.

Open design questions include whether mana vein layout changes which techniques come easily, how to save application descriptions and whether shared skills should be searchable. Keep any writing of new lore explicit and separate from manipulating a hypothetical build.

## Optional experiment — try a different advancement path

The following earlier proposal covers one way to test the existing ladder. Its no-write rules and delivery checks apply only to this experiment.

Open **Try a different path** from Latest standing or a day card. Carry the full character ID and the day into `/playground?person=…&day=149`. Default a character launch to their latest dated milestone or acquisition, or zero. Show a persistent **Experiment · leaves your notes alone · cleared when you leave** label.

1. **Start here.** Use the end of the chosen day. Keep all milestone lines up to that day in written order and show how many later ones are set aside. Show the recorded standing and the written color plan. Only undrunk slots can change. Let the writer swap, remove or add planned colors within the real limit.
2. **Try a milestone.** Offer the same kinds, colors, terms and line preview as Advancement. A new day must be after the starting day. Several trials may share a day, in insertion order. Add, edit, reorder within a day or remove trial lines. A Try button runs the calculation. A clear error names the offending line and leaves everything editable.
3. **See the difference.** Show the original starting state beside the branch at its latest trial day. Include step, capillaries, ceiling, pair leads, fusions, consolidation and biggest shot. Below, list ability requirements newly met or lost, with the first reason for anything still blocked. Label successful checks **Known requirements met**. Later recorded acquisitions stay outside the experiment. Never grant an ability automatically.
4. **Keep the idea.** Offer selectable Markdown containing only the trial bullets in order, with Copy when available. Make the changed plan visible separately. No apply button. Reset, changing person/day or leaving with trials prompts once before discarding. Reload uses the existing unsaved-work guard where supported. Never persist the branch or put trial text in a URL.

### Engineering boundaries

- Share the Advancement fields and line construction from `public/advancement.jsx` without its draft submission or saving controls. Use one visit-owned Preact state object per experiment. Stack before/after at phone width. Provide buttons for any ordering action. Keep the experiment free of controls that change notes.
- Calculate on the server using a bounded, explicitly non-writing JSON request with the app’s local origin protections. In v1 expose this experiment only on the editing computer, including at phone width. No GET with note contents. Use a dedicated computation handler, outside the write queue and history. Validate ID, day, ordered plan and at most 50 single-line trials. Parse with `readAdvancement` and use `advancementProblems`, `stateOn` and `whyNot`. Reject stray prose, unread lines and unsafe days. No second ladder implementation.
- Freeze the starting state before adding trial lines. Future estimates must never change the displayed baseline. Explain if the recorded snapshot uses interpolation from a now excluded future milestone. On a broken baseline show existing warnings and require a valid starting point. On an invalid trial retain inputs and label the last good result as stale.
- Re-evaluate after a live change, retaining input by ID. If starting milestones or plan changed, show **Starting point changed** and require explicit rebase or reset. Keep trial text available to copy even if the person disappeared. Cancel obsolete reads. Never hold the live refresh lock for the whole visit.

### Delivery checks

- [ ] First test the pure calculation. Start Senn at Day 149. Building Blue + Red on Day 150 is blocked by overgrowth. Pruning on Day 150 and building on Day 151 succeeds. Humming Coal now meets its lead requirement.
- [ ] Test same-day order, locked drink order, changed rules and a bad line. Compare the original model, bytes, version and history before and after trials.
- [ ] Then test in Chromium with rapid recalculation, reset, refused departure, live changes and copy fallback. Verify a reader cannot invoke the computation or see its entry point.
- [ ] Document the disposable scope. Leave persistent branches, new growth formulas and applying a branch to a file for later.
