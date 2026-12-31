# Character page rework

Archived in December 2026. Steps 1–5 and 7 are complete. The remaining phone work moved to [Phase 4 of the roadmap](FIRST-PLAN.md#remaining-investigations-and-phase-4).

Rework the character note page so it shows where someone stands first, and editing controls only appear when asked for. This file describes everything in the original mockup.

The decisions are made. Build what's here. If something can't work as written, say so and ask instead of redesigning it.

## Before you start

- Read [CLAUDE.md](../../CLAUDE.md), [DEVELOPMENT.md](../../DEVELOPMENT.md) and [PLAN.md](../../PLAN.md).
- Never use the real vault or a copy of it: saves rewrite real notes and sync to the phone. Look at the page in the practice wiki (`npm run demo`). Put the test data at the bottom of this file into a disposable test vault (`tempVault`, or `files` in a Playwright test).
- `npm test` passes at the end of every step.
- Stop after each step in "Order of work" so I can look at it in the browser.

## What's wrong with the page now

For a `Type: Character` note (`viewNote` in `public/pages.js`, `characterPanels` in `public/cast.js`), top to bottom:

1. The header, with six color toggle buttons (`colorButtons`) whenever editing is possible.
2. The note's prose, including its own `## Advancement` and `## Abilities` sections as plain bullets, each with "+ Add a bullet" (`wireNoteBullets`).
3. A Powers block: Planned, So far, Fusions on the way, Where the next color leads.
4. The Abilities panel (`public/abilities.js`), then the Advancement panel (`public/advancement.js`).
5. Relationships, Linked from, Also mentioned in.

Problems:
- Where they stand on the ladder is buried under the prose. On a phone it's more than two screens down.
- The same facts show up two or three times: the plain Advancement bullets, Powers ("So far: Canticle"), and the panel ("Canticle, fused").
- Editing buttons are on everything all the time, so a page you're reading looks like a form.

## The new page, top to bottom

1. **Header:** eyebrow, name, meta line (words, edited, links here, Open in Obsidian). An **Edit** button sits at the right of the name, only when `index.canEdit` is true. The color toggles leave the header.
2. **Warning box:** unchanged, when the note has problems.
3. **Status card:** characters only, when there's magic data. One raised card holding:
   - The step chip ("Step 5 of 10") and that step's meaning from the ladder ("Drink color three and grow its system"). Someone who hasn't drunk gets the "Not yet" chip and "Not a drinker yet", plus their planned colors (or today's "No colors planned yet" line).
   - A ten-segment ladder bar: finished steps filled dark, the current step in the accent color, the rest empty. Under it, one status line: in a consolidation, or when the first consolidation finished, and "Ready for another color" when `now.ready` is true. Same rules as today; don't add any.
   - Two columns:
     - **Colors, in drinking order:** a level bar for each color with a tick at the soft cap. Reuse the bars from `Standing` in `advancement.js`.
     - **Pair and abilities:** each pair with its stage ("fused" plus "dual system Day N", or "seasoning, led by X" with its capillary level). Each ability as a link, with its day and the note from that line. Then "Biggest shot:" in the same wording the On a day page uses (`magic.scale`).
   - In edit mode only: a "Planned colors" row with the six color buttons and the order swap, doing what `colorButtons` does now.
   - The last line, from `p.next`: "A second color would make: …" or "A third color would make: …", each with a colored dot and a link. Hide it when they have three colors.
4. **Prose:** the note's text without its Advancement and Abilities sections. Everything else renders as it does now.
5. **Advancement:** one milestone list, built from the current Advancement panel. Each row has:
   - the day (with `~`, and the date when the calendar is set)
   - a dot for each color involved
   - the milestone's words
   - a "Step N" tag on the milestones where their step went up

   Edit and Delete on each row, and "+ Add a milestone", only show in edit mode. The form, its refusal messages and its drafts stay as they are.

   In edit mode, the abilities list with its Edit, Delete and "+ Add an ability" goes under the milestones with its own small heading. Outside edit mode, abilities only show in the card.

   Nothing written in these two sections disappears from the page (decided after step 1):
   - Notes written indented under a milestone show under its row (`notesHtml` on each milestone).
   - Notes indented under an ability show under that ability wherever it's listed: the abilities list in edit mode, the card outside it (`notesHtml` on each ability).
   - Anything else in the Advancement section (paragraphs, subheadings, lines that don't read as milestones) shows after the milestone list. Anything else in the Abilities section shows after the abilities list, or at the end of the card's abilities column outside edit mode (`extra.advancement` and `extra.abilities` on the person).
6. **Relationships, Linked from, Also mentioned in:** quieter, with a smaller heading and a lighter line. Use a new class; don't restyle `.refs-head` on other pages.
7. **Right rail:** as now on desktop, minus the Colors property, since the card shows it. "On this page" still lists Advancement, pointing at the new list.

## Edit mode

- There's one Edit button on each character page. Pressing it shows every editing control on that page; "Done editing" hides them again. It starts off every time a page loads.
- It covers the color buttons, the milestone and ability Edit, Delete and Add buttons, and the "+ Add a bullet" buttons in that page's prose. Other pages keep their controls as they are for now.
- If a milestone or ability form has unsaved input, "Done editing" leaves the form open and says why (the panels' drafts in `public/drafts.js` report this as `guarded`). It never throws the input away.
- Keep the flag somewhere both the plain-HTML page and the Preact panels can read, like a tiny module with a value and a subscribe. Toggling it must not reload the page.
- Edit mode never shows when `index.canEdit` is false, like on the phone over `--lan`.

## Server side

- Build a character's prose without its Advancement and Abilities sections. Find them with what `lib/noteshape.js` already has (`findAdvancement`, `isAdvancementHeading`, `isAbilitiesHeading`), so those sections are still defined in one place. Only for character notes.
- Give each milestone the step they're on after it, so the client can tag where the step went up. Work it out in `lib/magic.js` with `stateOn`, and add it to the shape in `lib/types.js`.
- Done in step 1: `prose` on the note page (null unless the character's panels can show those sections), `step` and `notesHtml` on each milestone, `notesHtml` on each ability and `extra` on each person.

## Phone (narrow widths)

- The card's two columns stack.
- The properties rail becomes one collapsed row under the card, "Details: Watch · Lamplighter · 29", that opens to the full list.
- No edit controls, since the phone is read-only.
- Touch targets are at least 44px.

## Sidebar

- Drop Random item and Review pairs, since they're already buttons on Open items. That leaves Overview, Colors, Cast, On a day, Open items and Recent changes.

## Order of work

Stop after each step so I can look.

1. Server: drop the two sections from character prose and add each milestone's step, with tests.
2. The status card, read-only.
3. The single Advancement list with step tags, and the abilities moved.
4. Edit mode.
5. The quieter lower sections, the rail changes and the sidebar.
6. Phone layout, checked at 390px wide.
7. README: update the sections on the character page and editing. Add a line to PLAN.md saying this was done.

## Don't

- Change note formats, the milestone wording the wiki reads, or the ladder rules.
- Change other pages, apart from the sidebar.
- Add dependencies.

## Test data (disposable test vault only)

Under `## Advancement` in a test note `Characters/Watch/Mira Fen.md` (`Colors: [Red, Blue]`):

```
- Day 370: Drank Red.
- Day 380: Red at soft cap.
- Day 385: Drank Blue.
- Day 386: Red + Blue capillaries weaving.
- Day 400: Blue at soft cap.
- Day 402: Red + Blue capillaries overgrown.
- Day 404: Pruned the Red + Blue capillaries.
- Day 405: Built the Red + Blue dual system.
- Day 406: Started the first consolidation.
- ~Day 420: Finished the first consolidation.
- Day 432: Red around 90%.
```

A note at `Abilities/Static Sight.md` with `Type: Ability`, `Colors: [Red, Blue]` and `Needs: fused`, listed on Mira under `## Abilities` as:

```
- Day 410: [[Abilities/Static Sight|Static Sight]]. Test note.
```

What Mira's card should show:
- Step 5 of 10.
- Red past its soft-cap tick at about 90%, Blue right at the tick.
- Canticle, fused, dual system Day 405.
- Static Sight from Day 410.
- Biggest shot: a fused pair.
- "A third color would make" Score, Litany, Beaconwood and Low Water.

Step tags go on Day 370 (1), 385 (2), 400 (3), 405 (4) and ~420 (5).

Also add a character with no milestones and one with no colors planned, and check both.
