# CLAUDE.md

A local Node web app that serves an Obsidian worldbuilding vault (synced through iCloud, path in `config.json`) as a wiki. It reads notes as data (the six-color magic system, the advancement ladder, abilities, the cast) to build pages no single note contains, and edits the real `.md` files in place.

Detail lives in other docs. Read the relevant one before changing an area:
- [DEVELOPMENT.md](DEVELOPMENT.md): full commands, practice data, the read and write paths, what each save protects, the checklists for new edits and editors, testing.
- [FRONTEND.md](FRONTEND.md): browser lifecycle, drafts, saving, components, with worked examples.
- [README.md](README.md): the user's manual and the spec for every note format the parser reads.
- [PLAN.md](PLAN.md) (roadmap), [CHARACTER-PAGE.md](features/completed/CHARACTER-PAGE.md) (archived character page spec), [REDESIGN.md](features/completed/REDESIGN.md) (archived redesign brief), [TIMELINE.md](features/TIMELINE.md) (feature spec), [BENCHMARKS.md](BENCHMARKS.md).

## Safety first

**The configured vault is real personal data synced through iCloud. Never use it for test writes, automated browsing, fixtures or benchmarks**, including Undo and history. Don't copy its contents. Leave `config.json` and running personal tabs alone, and don't launch the personal entry points (`Start Wiki.bat`, `npm start`, `node server.js`).

Use the practice wiki (`npm run demo`, the `demo` entry in `.claude/launch.json`, port 4318) for looking around, and a fresh disposable vault for every automated test.

## Commands

```powershell
npm test                                   # type check, then all Node tests (~15 s)
npm run check                              # type check only
node --test test/bullets.test.js           # one file
node --test --test-name-pattern="name" test/bullets.test.js   # one test: always give a file
npm run test:browser                       # Playwright, isolated Chromium
npm run test:browser -- editor.spec.js -g "two tabs"
npm run test:all                           # everything
npm run demo                               # practice wiki; demo:reset after Ctrl+C to start over
```

- `--test-name-pattern` without a file hangs for minutes. Passing a directory fails.
- `lib/app.js` lists `public/` once at startup: **restart the server after adding or renaming a file there**. Subfolders of `public/` aren't served, apart from the joined Entis files. Changing a file only needs a reload.

## Stack

- Node ≥24 ES modules. No bundler, linter or formatter. The one build step is `lib/client.js`: the server turns each `public/*.jsx` into JavaScript with `esbuild` when it starts, keeps it in memory, and builds a changed file again on the next request. It also joins `public/entis/index.ts` into `/entis/index.js` and `/entis/index.css`. Server: `markdown-it` (+ footnote, mark) and `yaml`. Browser: `preact` with JSX, served from fixed `/vendor/` paths via the import map in `index.html`.
- A browser file with markup ends in `.jsx` and is served, and imported, as `.js`: `import { Fold } from './components.js'`. Use `class` and `for`, not `className`.
- **Everything on screen is a real Entis component** from `public/entis/`, imported from `./entis/index.js`. Never hand-draw a lookalike. Use `onChange`, never `onInput`, on its text fields, and `className` on its parts. See “Entis parts” in FRONTEND.md.
- TypeScript checks JSDoc only (`noEmit`, `strict`) for server and every browser module. Shared shapes go in `lib/types.js`. No suppressions or relaxed strictness. Runtime checks at JSON boundaries.

## Architecture map

- `lib/vault.js`: the whole model. `refresh()` re-reads changed files (skipping dot-folders), then `build()` re-derives everything: rendered notes, links, mentions, tasks, `magic`, `cast`. Each rebuild bumps `version` and becomes an SSE `changed` event. `buildMagic`/`buildCast` fall back to empty on error: a strange note must never take the wiki down.
- `lib/noteshape.js`: the single definition of note layouts, shared by readers and writers. New note shapes go here.
- `lib/magic.js` (colors, pairs, triples, people), `lib/ladder.js` (advancement milestones, `stateOn`, `checkAdvancement`; its rules are in `public/ladder-rules.js`, shared with the milestone form), `lib/abilities.js`, `lib/walls.js` (wall-line grammar), `lib/cast.js` (relationships), `lib/wikidata.js` (`wiki/Settings`, `wiki/Calendar`; these notes are settings, not story).
- `lib/watcher.js`: `fs.watch` runs in a forked child (it can crash the process on Windows), backed by a 10 s poll for iCloud.
- Writes: `public/data.js` `save()` → PUT → `lib/app.js` → `ACTIONS` in `lib/actions.js` → `lib/edits.js` → `Vault.editFile`. History and Undo live in the vault's `.wiki-history`.
- Client: `public/app.js` `pages()` is the route table, and `public/frame.jsx` draws the sidebar, top bar and messages around the page. See FRONTEND.md.

## Rules for writing to notes

These protect the user's real files. Details and the per-action table are in DEVELOPMENT.md.

- Every change to a note goes through `vault.editFile`, which reads fresh bytes inside a per-file queue, keeps a recovery copy first, and rechecks the file before the rename. A new note goes through `vault.createNote`, which never writes over a file that's there.
- Send what the user saw with the change, and refuse if the fresh file no longer matches it. Refuse ambiguous targets rather than guessing.
- Body edits use `rewriteBody` and leave untouched Markdown, BOM and line endings exactly as they were. Property edits change only their YAML value.
- Every structured change to a character runs `refuseIfBroken` (no new ladder or ability problems). The full source editor stays free to write anything.
- **The rename commits the note.** After that, failures are warnings. Never tell the user to retry a committed edit, and never retry a save automatically.

## Security (don't loosen)

- Every request's `Host` must be localhost, 127.0.0.1 or [::1] (blocks DNS rebinding), except with `--lan`.
- Writes need a loopback socket with a local host name, a matching `Origin` when sent, and a JSON content type.
- `/file/...` serves only attachments the scan found. Raw HTML in notes renders as text.

## Where things go

- **A new way to change a note:** an entry in `ACTIONS` plus a function in `lib/edits.js` using `vault.editFile()`. Follow the checklist in DEVELOPMENT.md.
- **Something a page reads:** an entry in `READS` in `lib/app.js`, shape usually in `lib/views.js`.
- **A page:** an entry in `pages()` in `public/app.js`.
- **A pair review status:** a line in `PAIR_STATUSES` (`lib/noteshape.js`).
- **A saving button:** with its editor, through `save()` in `public/data.js`.

## Tests

- Node: `node:test` + `node:assert/strict`. `test/helpers.js` has `tempVault(files, config)` and `tempWiki(files, config)`. Pass `{ colorWords: … }` for magic tests. Register cleanup with `t.after` immediately. Check the skip count is zero.
- Browser: `browser/*.spec.js`, importing `test`/`expect` from `./fixtures.js`, which owns a disposable server per test. Override notes with `test.use({ files })`. Never hardcode a port.
- Practice data comes from `dev/world.js` (Salt Choir); deliberate mistakes live separately in `problems()`.
- For an editing feature, assert real bytes, history and Undo, and that a refusal leaves both untouched.

## Conventions

- User-facing text (UI, API `error` messages, README) is plain, non-technical English addressed to the user. UI strings use typographic apostrophes (’). Comments explain *why* in the same plain register.
- When user-visible behavior or a note format changes, update the matching README section: it's the user's manual.
