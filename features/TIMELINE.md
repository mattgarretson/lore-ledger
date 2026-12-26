# Timeline

> Use the layout, navigation and components from the [completed redesign](completed/REDESIGN.md). Where this spec says On a day doesn’t change, it means the redesigned page.

A page that puts the whole story's dated events in order, so you can see who did what when, what happened around the same time, and where nothing happens for weeks.

## Why, next to On a day

On a day answers "where does everyone stand on Day 120?". It's a snapshot: pick a day, see the cards. Its chart shows each person's step over time, and the redesign adds what happened on the picked day, but you still have to go day by day to find events.

The timeline answers "what happened, in order?". Every milestone and every dated ability across the cast, in one list, with the story's periods as chapters. It's the page for checking pacing and continuity while writing: two people drinking the same week, a fusion that lands before the scene that needs it, a forty-day stretch where nobody moves.

The two link to each other. Nothing on On a day changes apart from one link.

## What goes on it

Only what the wiki already reads. No new note format in the first version (see "Decisions for you").

- **Milestones:** every line under a character's `## Advancement`, with its day (`~` shown as "around"), its words, the colors involved and, where their step went up, a **Step N** tag. These already carry `step` from the character page work.
- **Abilities:** every ability line with a day, as "picked up [[Ability]]", with their own version if written.
- **Periods:** from `wiki/Calendar`, as headings that split the list ("Day 90 · The lean tide"). With no calendar, the list has no headings.
- **Dates:** next to every day when the calendar is set, exactly as other pages show them.
- **Problems:** when a character's page flags something on a day ("Advancement, Day 54: …"), that person's events on that day get a small warning mark here, linking to Needs fixing. They still show in their place. Problems are only tagged by day today, not by line, so the mark covers the day.
- **Undated abilities** go in a short "No day written" group at the very end, so nothing written is missing.

## The page, top to bottom

1. **Header:** "Timeline", a meta line ("214 events · Day 2 to Day 180 · 9 people") and a link to On a day.
2. **Overview strip:** one thin lane per person, the whole span of days across, a small mark for each event in that person's lane, and the periods as faint bands behind. It's a map of the list below:
   - Clicking anywhere in it scrolls the list to the nearest day and highlights it for a moment.
   - Tab reaches it; Left and Right move between event days, Enter jumps the list there. Same rules as the On a day chart (keyboard and pointer both work, no drag needed).
   - Lanes for people hidden by the filter go grey rather than disappearing, so the strip doesn't jump.
3. **Filters**, in one row:
   - **People:** a chip per person, all on to start. Clicking a name with Alt (Option) shows only them.
   - **Kinds:** Drinks, Power levels, Capillaries, Pruning, Fusions and consolidations, Abilities. All on to start. "Power levels" is the noisiest, so it's the one most worth turning off.
   - **Color:** optional, one color at a time: only events involving it.
   - Filters go in the address (`/timeline?people=Mira+Fen,Senn+Vale&hide=level`), replacing the current entry rather than adding history, like the day picker does. A filtered timeline can be bookmarked.
4. **The list:** grouped by period, then by day.
   - Each day is a row headed "Day 54 · May 10, 2032", linking to On a day at that day.
   - Under it, each event: the person's name (a link to their page), color dots, the words, the Step tag. Same-day events from one person stay in the order they wrote them; different people on the same day go in the order the Cast page lists them.
   - Notes indented under a milestone show under it, collapsed to one line with a "more" toggle, so long notes don't swamp the list.
   - **Quiet stretches:** when the gap between two shown days is 30 days or more, a thin divider says "31 quiet days". It respects the filters, so "Mira alone, Drinks only" shows her real gaps.
5. **No day written:** the undated abilities, if any.

When the filters leave nothing: "Nothing matches. Turn a filter back on." with a button that resets them.

## Behavior

- **Live:** an edit in Obsidian or another tab updates the timeline like any page, keeping your scroll position and filters.
- **Read-only.** No editing on this page in the first version. Every event links to its character's page, where edit mode already does the work.
- **Back and Forward** move between pages, not filter changes.
- **Phone:** the strip shrinks to the period bands and event marks without names, the filter row wraps, and the list reads as normal. It's already read-only, so nothing needs hiding.
- Where On a day offers a link here, it opens the timeline scrolled to that day.

## Server side

- A new read in `READS` (`lib/app.js`): `/api/timeline`, built by `timelineView` in `lib/views.js` from `vault.magic`. It returns events already sorted, each with person id, day, approx, kind, colors, words, step (only when it went up), notesHtml, the ability id when there is one, and whether that person has a problem flagged on that day. Plus the periods, the day span and the people in Cast order.
- Each milestone's kind comes from the same parser that reads it (`lib/ladder.js`), not from matching words a second time.
- The shape goes in `lib/types.js`, with a runtime check where the browser reads it (`public/data.js`).
- Filtering happens in the browser, on the one reply. The list is a few hundred events for a real story.

## Performance

The [roadmap](../PLAN.md) calls for measuring the timeline before adding windowing or a worker.
- Add `/timeline` to the browser benchmark and measure the reply size, the strip drawing and the list at `large` and `stress`.
- Only if the stress list is slow to draw or scroll, draw it a period at a time.

## Decisions for you

Each has a default I'd go with if you don't mind either way.

1. **Story events that aren't milestones.** The practice vault has `Log/Day 180.md`, a scene note named for its day. Should notes like that show on the timeline? Two options: notes titled `Day N`, or any note with a `Day` property. **Default: not in the first version.** It's a new note format and deserves its own decision. The list is built so it can slot in later.
2. **Rough power levels.** "Red around 42%" lines are real but frequent. **Default: shown, with the Kinds filter to hide them.** The alternative is hiding them until turned on.
3. **Quiet stretch threshold.** **Default: 30 days.** It could live in `wiki/Settings` if you want to tune it.
4. **Sidebar.** **Default: "Timeline" right after On a day**, shown when anyone has a dated milestone or ability.

## Order of work

Stop after each step so I can look.

1. Server: `timelineView`, the read, the shape, with Node tests (sorting, same-day order, step tags only on step changes, approx days, undated abilities, periods, flagged lines, no magic).
2. The page: header, filters in the address, the grouped list with quiet stretches, the sidebar link. Browser tests for filters, bookmarking and a live outside edit.
3. The overview strip, with keyboard and pointer, and the On a day links both ways.
4. Benchmark at large and stress, and act on it only if needed.
5. README: a Timeline section under "Pages built from your notes". A line in PLAN.md.

## Don't

- Change note formats, milestone wording or the ladder rules.
- Change On a day beyond adding the link.
- Add dependencies or a chart library. The strip is plain SVG like the On a day chart.
