# Feature ideas for Lore Ledger

> **Early drafts.** None of the ideas in this folder are fully fleshed out. The examples, design choices and test cases are starting points for discussion. Each idea still needs review before implementation.

The [Timeline](../TIMELINE.md) and [Magic playground](../MAGIC-PLAYGROUND.md) specs live in the main features folder.

## Where I’d start

**Start with [Who could use this ability?](ABILITY-READINESS.md)** It answers a question that comes up while drafting a scene, using information the wiki already has. Idra meets the requirements for Second Sunrise on Day 150 and learns it on Day 180. That thirty-day gap is exactly where a writer can make a continuity mistake.

**For a small first project, try [Relationship leads](RELATIONSHIP-LEADS.md).** Salt Choir has 51 gaps. The existing cast data can explain why Nilo and Senn might be interesting to write together. This needs no new note format or server endpoint.

**For a larger writing project, start with [Scenes](SCENES.md).** Once scenes have an explicit day, the wiki can follow who knows a secret and when a clue pays off. I’d prototype this on a few disposable notes before choosing whether to adopt the format.

## Browse the ideas

Small means one focused interface on existing data. Medium generally adds a projection, workflow or editor. Large involves a new model or several coordinated views. A dash means the feature can ship on its own.

| Feature | Question it answers | Size | Requires |
| --- | --- | --- | --- |
| [Question bank](QUESTION-BANK.md) | Can I work through my own Markdown questions one at a time and keep the answers? | To decide | — |
| [Ability readiness](ABILITY-READINESS.md) | Could Mira learn this today? Has she already? | Medium | — |
| [Compare days](COMPARE-DAYS.md) | What changed between chapters, even when no one gained a step? | Medium | — |
| [Character sketches](SKETCHES.md) | Can a small scene count as something written between two people? | Medium | — |
| [Relationship leads](RELATIONSHIP-LEADS.md) | Who connects two people I haven’t written together? | Small | — |
| [Write a connection](RELATIONSHIP-NOTE.md) | Can I fill a gap once and see it on both sheets? | Medium | — |
| [Wall preview](WALL-PREVIEW.md) | Which pages will this new rule change? | Medium | — |
| [Scenes](SCENES.md) | Who was at the quay that day, and whose scene was it? | Large | — |
| [Scene checks](SCENE-CHECKS.md) | Did moving a scene make a power use too early? | Medium | Scenes + Ability readiness |
| [Secrets](SECRETS.md) | Did Pella know the truth before she acted on it? | Medium | Scenes |
| [Story threads](STORY-THREADS.md) | What did I set up and never pay off? | Medium | Scenes |
| [Settlement supplies](SETTLEMENTS.md) | How long can Bell Quay last if the boat is late? | Large | — |
| [Writing desk](WRITING-DESK.md) | Can I check my references without leaving an edit? | Medium | — |
| [Passage finder](PASSAGE-FINDER.md) | Where is every mention of the bell, even within one note? | Medium | — |
| [Name check](NAME-CHECK.md) | Why did the wiki skip this nickname or open that file? | Medium | — |
| [Undo preview](UNDO-PREVIEW.md) | What would I lose if I restored this note? | Medium | — |

## Implementation notes

- **Protect the vault.** Follow [CLAUDE.md](../../CLAUDE.md). Use Salt Choir for manual exploration and fresh disposable vaults for every automated test. Keep the personal vault, configuration and personal tabs untouched. The stories and proposed example notes here are illustrations. They make no claims about the personal vault.
- **Start with the existing behavior.** Check the [manual](../../README.md), [development guide](../../DEVELOPMENT.md), [frontend guide](../../FRONTEND.md) and [roadmap](../../PLAN.md). Follow the redesigned components, calendar formatting and plain English. Prefer links from the relevant page over new sidebar entries. Keep the no-build setup and strict JSDoc checks.
- **Keep reads consistent.** Add routes in `pages()` in `public/app.js`. Use `READS` in `lib/app.js` for ordinary projections, `lib/types.js` for shared shapes and runtime validation at JSON boundaries. Use `modelRead` for stamped projections. Fresh source and history have independent revision checks. Cancel stale loads, preserve the last clearly labeled good result on failure and test external edits.
- **Keep writing explicit.** Question bank and Write a connection introduce new writes. Wall preview and Undo preview keep their existing save actions. Use the existing edit guards, draft recovery, loopback restrictions, comparison data, queue, history and Undo where relevant. A committed change stays committed even if refresh fails. No automatic retries. A calculation never calls the save path.
- **Design for the actual reader.** Use stable IDs and paths for duplicate titles, normal links for navigation and URL replacement for in-page filters. Support keyboard, visible focus, both themes and a 390 px viewport. Hide editing affordances on the LAN reader. Do not rely on color alone. Missing calendar, magic or story data should leave ordinary reading usable.
- **Verify each implementation.** Use `test/helpers.js` and `browser/fixtures.js` with generated notes from `dev/world.js` or custom fixtures. Add the spec’s cases to Node and Chromium coverage. Run `npm test` and `npm run test:browser`, check skips and document the user-facing behavior. On Windows use `npm.cmd` if necessary. Restart the test server after adding top-level browser modules under `public/`.

## Links in new properties

For Scenes, Secrets, Story threads and Scene checks, use the following proposed convention for structured references. It also applies to the designated link slots in their bullets.

1. Require a whole wikilink such as `"[[Characters/Watch/Mira Fen|Mira]]"`. Quote it in YAML. Parse the destination and display label with `parseLink` from `lib/markdown.js`. The alias is display text. Reject embeds, empty targets, heading and block references for these slots.
2. Prefer an exact full note path. For short or partial paths, require one matching note after the wiki’s normal path normalization. Inspect candidates before taking a fallback. The existing `resolveId` can pick the shortest path on a collision. Leave that ordinary reader behavior alone.
3. Validate the target type, exclude `wiki/` and Bases, and use the full resolved ID as identity. Keep unknown or ambiguous values visible with an explanation and a suggested full path when available. Never create notes, silently change the source, invent links from prose or count a broken link as evidence.
4. Use the existing line and section readers in `lib/noteshape.js`. Case-fold property keys using `getProp`. Leave unrelated notes, generic backlinks, existing note warnings and the Open items counts alone. Examples with `->` use that literal separator between two fully parsed links.

## More ideas to revisit

These eight ideas are outside the feature specs.

- **Scene packet** — Print a scene’s location, cast standing and known abilities on one page for a writing session.
- **Travel time** — Give two places a minimum journey time and flag consecutive appearances that leave too little time to travel.
- **Faction loyalties** — Record dated joins and departures, then show who answered to the same group on a given day.
- **Power coverage** — Find abilities with no users, combinations with no abilities, and capabilities the cast would lose if one person disappeared.
- **Rule change impact** — Before changing an ability’s requirements, show which recorded acquisitions would become inconsistent.
- **Chapter order** — Compare the order the reader sees scenes with the order they happened, especially around flashbacks.
- **Missing-note brief** — Gather every passage that already describes The Seventh Buoy into a brief the writer can copy into Obsidian.
- **Continuity for objects** — Follow who last held the clapper and flag a handoff from someone who never received it.
