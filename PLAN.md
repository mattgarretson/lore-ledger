# Plan

What’s next for Lore Ledger, in order. Finished work is in [features/completed](features/completed/), including [the first plan](features/completed/FIRST-PLAN.md), which covers the ladder, abilities, editing and the redesign. Ideas that aren’t on this list are in [features/ideas](features/ideas/README.md).

## What this is for

- **It’s for one person.** The ladder’s ten steps and the three-color limit can stay in the code. There’s no need to make the rules configurable.
- **It’s mostly for worldbuilding and character building.** Stories are usually small scenes that work out who someone is and how they get on with others. Plot tools can wait.

## Next, in order

### 1. Quick fixes

- [ ] **Catch more contradictions on the ladder.** A color’s level never goes down. Flag these in `advancementProblems` (`lib/ladder.js`), which today lets them all through:
  - a level lower than one already reached, such as 60% and then 10%
  - a level under the soft cap (about 85%) after reaching it
  - a level over 85% with no soft cap written by then
  - the same milestone twice: a color’s soft cap, starting or finishing a consolidation, managing all six systems, or building the tri-color system

  The same level twice is fine. Give one mistake one warning. Forms will refuse these too, because they use the same check, and notes that already have one will show up under Needs fixing. Check that the practice wiki and the generated benchmark notes don’t break the new rules. Update “How advancement gets read” in the README.
- [ ] **Fix the color letters in the README.** “Giving a character colors” says `R, O, Y, G, B, V`. The last one is P now.
- [ ] **Remove the license.** Delete `LICENSE` and the License section at the end of the README. Check whether the GitHub repo is public. Copies people already have keep the MIT terms.

### 2. Move the pages to JSX

[Plan](features/JSX.md), rehearsed on a throwaway copy. It adds a build step that runs when the server starts, then converts 17 files one at a time. It goes before the features below because they change the same files.

### 3. Drafts that survive a reload or crash

Today a reload warns first, then loses whatever wasn’t saved. A crash doesn’t warn at all. Start with the two places with the most typing: New note and the full source editor.

- [ ] Write a short spec first. [FRONTEND.md](FRONTEND.md) currently says never to keep draft text in browser storage, so that rule has to change on purpose. The cost is that unsaved writing would sit in this browser on this computer until it’s saved or discarded.
- [ ] Offer a recovered draft back. Never save it to a note automatically.
- [ ] Keep what the note looked like when the draft began, so a note changed since then still gets the usual conflict check.
- [ ] Decide how long an abandoned draft is kept, and what happens with two tabs open.

### 4. Character sketches

[Spec](features/ideas/SKETCHES.md), ready to build. A small scene says who’s in it and shows on their pages. One with exactly two people counts as something written between them.

### 5. Relationship leads, then Write a connection

- [ ] [Relationship leads](features/ideas/RELATIONSHIP-LEADS.md) suggests who to write together next, and shows who connects them.
- [ ] [Write a connection](features/ideas/RELATIONSHIP-NOTE.md) fills a gap in one line from Cast. See how much sketches already cover before building it.

### 6. Question bank

[Draft](features/ideas/QUESTION-BANK.md). One unanswered question at a time, with the answer saved in the vault.

- **Decided:** a character question is answered once per character, so “What would this person never forgive?” has a separate answer for Mira and for Senn.
- [ ] Update the draft for that before building. It changes how answers are stored, what the counts mean and how a session picks a question. It also needs a way to compare everyone’s answers to one question.

### 7. Wall preview

[Draft](features/ideas/WALL-PREVIEW.md). See how the wiki will read a magic rule while still typing it.

## Later

- **[Timeline](features/TIMELINE.md).** Its spec is the most finished, and it only needs what the notes already say.
- **[Who could use this ability?](features/ideas/ABILITY-READINESS.md)**
- **Once there’s a plot to draft:** [Scenes](features/ideas/SCENES.md), then [Secrets](features/ideas/SECRETS.md), [Story threads](features/ideas/STORY-THREADS.md) and [Scene checks](features/ideas/SCENE-CHECKS.md), which all need it.
- **On hold:** [Settlement supplies](features/ideas/SETTLEMENTS.md) and the [Magic playground](features/MAGIC-PLAYGROUND.md).

## Problems without a plan yet

- **Renaming a note.** It has to be done in Obsidian. Afterward the wiki can’t undo its earlier edits to that note, and any links that weren’t updated show under Notes to write.
- **One stray recovery file pauses Undo everywhere.** If only an `.old` file is left in `.wiki-history`, the wiki can’t tell which note it belongs to, so every earlier change loses its Undo button. That’s the safe choice, but the page could name the file and help deal with it.
- **Search doesn’t forgive typos.** “Mria” finds nothing.
- **Every edit rebuilds the whole wiki.** In December 2026 on a Linux test machine that took roughly 0.4 s with 1,000 notes and 1.8 s with 5,000. Leave it until it feels slow, and [measure](BENCHMARKS.md) before and after.
- **Very large casts.** The Cast grid and gap list drew over 51,000 elements in the stress test. This only matters with far more characters than a normal story has.
- **Not checked much yet:** screen readers, browsers other than Chromium, and memory use in a tab left open for a long time.

## Story rules still to settle

- **When capillaries can first appear.** The magic note says they grow once color two is at its soft cap, but seasoning works before that. The wiki doesn’t enforce either.
- **Biggest shot at the soft cap.** It uses the “maxed solo color” line from Scale, though a soft cap is about 85%. Nothing between the two is tracked.
- **Whether skill with an ability can go down.** Color levels can’t. Skill is a separate scale, and this hasn’t been decided.

## Keeping this file short

When something is finished, take it off this list and move its spec to `features/completed`. Put how it works in the README, and how it’s built in DEVELOPMENT.md or FRONTEND.md.
