# Development reference

The detailed rules behind [CLAUDE.md](CLAUDE.md): commands, practice data, how reading and writing work, what each save protects, and how to test. Read the section for the area you're changing. [FRONTEND.md](FRONTEND.md) covers the browser side in more depth, and [README.md](README.md) is the user's manual and the spec for note formats.

## Safe development first

**The default configured vault is real personal data, synchronized through iCloud. Never use it for test writes, automated browsing, fixtures or benchmarking.** This includes Undo and history. Do not copy its contents. Leave `config.json`, the personal launcher and running personal tabs alone. Use the practice wiki for exploration and a fresh disposable vault per automated case.

### Commands

```powershell
npm ci                                                          # installs dev dependencies too
npx playwright install chromium                                  # once and after upgrades
npm run demo                                                     # open the printed 127.0.0.1:4318 URL, check DEMO
npm run demo:reset                                               # after Ctrl+C, then relaunch
npm run demo:problems                                            # separate intentional failures
npm run demo:reset -- --problems                                  # reset just the failures
npm test                                                        # strict checks, then Node only
npm run test:unit                                               # node --test, includes HTTP
npm run check                                                   # type check only
node --test test/bullets.test.js                                # one file
node --test --test-name-pattern="windows line endings" test/bullets.test.js   # one test by name
node --test test/demo.test.js test/world-fixture.test.js         # demo safety and data contracts
npm run test:browser                                            # isolated Chromium
npm run test:browser -- reliability.spec.js visual.spec.js        # pre-design checks
npm run test:browser -- editor.spec.js -g "two tabs"            # select by file and title
npm run test:browser:headed -- characters --workers=1
npx playwright test bullets --debug                             # step through with Inspector
npm run test:all                                                # checks, Node, then Playwright
npm run benchmark -- --size medium --runs 3 --warmup 1 --seed 731
npm run benchmark:history
npm run benchmark:browser -- --size large --runs 3 --warmup 1 --seed 731
```

- Always give `--test-name-pattern` a file. Across the whole suite it hung for over 2 minutes, where the full `npm test` takes about 10 s. Passing a directory (`test/`) fails outright.

- Personal entry points are `Start Wiki.bat`, `npm start` and `server.js`. The launcher takes `--vault` and `--port` before `WIKI_VAULT` and `WIKI_PORT`, then falls back to `config.json`. It supports `--open` and `--lan` (network readers, no password). Missing CLI values can fall through, and an occupied port may open an existing wiki. Use the separate `demo` preview in `.claude/launch.json` for development.
- There is no bundler, linter or formatter. The one build step runs by itself: `lib/client.js` turns each `.jsx` file in `public/` into JavaScript when the server starts and keeps it in memory, so there’s no `dist` folder to go stale. It compares a file’s date and size on each request and builds it again if it changed, so saving and reloading is enough. A mistake at startup stops the server and names the file and line. One made later is printed in the server’s window and fails that one script. The code is Node ≥24 ES modules, the version the GitHub checks run. The runtime dependencies are `markdown-it` (with its footnote and mark plugins) and `yaml` on the server, `preact` in the browser, and `esbuild` for the build. `esbuild` has to stay in `dependencies`, because the launchers install without the development tools. They look for `node_modules\esbuild` to tell whether a copy needs installing, so a new runtime dependency means changing that line in both `.bat` files.
- TypeScript checks JSDoc with `noEmit` and `strict`. New files in `lib/` or `dev/` automatically join `server.js` in `tsconfig.json`. The client config includes `public/*.js` and `public/*.jsx` automatically. Both configs check indexed access, unused locals and parameters, return paths and switch fallthrough. Describe shared shapes in `lib/types.js` using `import('./types.js').Name` (browser files use `../lib/types.js`). Add writes to `SaveRequests` and check reply fields at the `putJson` boundary in `public/shared.js`. Keep runtime checks at JSON boundaries. No suppressions or relaxed strictness.
- Every production browser module is checked, including the markup in `.jsx` files. The server config also checks `test/helpers.js`, `test/*.audit.test.js`, the mention and recovery tests, `playwright.config.js` and every browser test and fixture. The `/data.js` path maps the browser import in the calendar test to the same module the server serves. Other Node tests run directly. JSON still requires runtime care. JSX checks every prop passed to a component, so `<Panel {...props} />` and `h(Panel, props)` are equally safe. Attributes with a hyphen, like `data-draft`, are only checked when Preact’s types know them.
- `lib/app.js` reads the list of files in `public/` once, at startup. A new or renamed file there needs a server restart, and subfolders of `public/` aren't served. A `.jsx` file is served at the same name ending in `.js`, and its source isn’t served at all. The server won’t start if `x.js` and `x.jsx` both exist.

### Practice data and measurement

- `dev/world.js` and `dev/magic.js` produce fresh maps of invented Markdown and assets. Start at Salt Choir. Check `world()` through `tempVault(world(), settings)` and assert real warnings, derived pages and Notes to write. Only The Seventh Buoy is intentionally unwritten. Keep deliberate mistakes in `problems()` and assert them separately. Do not reproduce ladder calculations in fixtures.
- `dev/demo.js` uses Vault, createApp and the real watcher directly. No configuration lookup, path arguments or reuse of occupied ports. `Start Demo.bat` passes `--open` to open a browser after binding the port. The two persistent copies live in ignored project children `.wiki-demo` and `.wiki-faults`. A shared exclusive lock prevents overlapping launches and resets. Stop with Ctrl+C. See README if interrupted.
- Keep reset local to `dev/demo-folder.js`. Validate the path-bound ownership marker, file identities, links, exact generated names and history copies before removing any file. Never follow links, accept arbitrary destinations or recursively remove a persistent folder. Move unexpected trees aside for manual inspection. Tests and benchmarks alone use `temporaryFiles` with cleanup bound to a fresh, private mkdtemp result.
- `dev/dataset.js` extends the same world for small, medium, large and stress runs. `npm run benchmark` measures a fresh model, warm refreshes, full rebuilds, reads, guarded writes and history. Compare medians with matched counts, machine, runtime, seed and repetitions. See [BENCHMARKS.md](BENCHMARKS.md) for the stage definitions, JSON capture and initial before/after figures. No wall-clock thresholds in correctness tests.

## Architecture

### Reading: `Vault` is the whole model

`lib/vault.js` `refresh()` walks the vault and skips dot-folders, so `.obsidian` and `.wiki-history` are never read. It normally re-reads files when mtime, ctime or size changes. A wiki write also invalidates its cache entry. Filesystem metadata is a hint for indexing. Edits always read their target from disk. An unavailable directory keeps its last known subtree. A successful listing can confirm deletions. Read warnings and recovery advance the model version even if no note changed. Each scan stages the file cache and rebuilds the model before publishing either. Keep `build()` synchronous and assign fresh collections during a rebuild so a throw leaves the published model unchanged and the same file changes eligible for retry.

`noteId` in `lib/files.js` supplies the stable identity for the index, change events and history. A Markdown name ending in `.base` keeps its `.md` extension in the ID so a Base with identical bytes cannot receive a stale Markdown save. Older history records are matched by their exact recorded path.

`build()` derives the following data from scratch.
- rendered notes (`lib/markdown.js`, markdown-it plus Obsidian syntax: wikilinks, embeds, callouts, tags, block ids and combo links)
- the link graph: `linkedFrom`, `mentionedIn` and `wanted`
- plain-text name mentions
- tasks
- `magic` (`lib/magic.js`) and `cast` (`lib/cast.js`)

`version` goes up on every rebuild, and `boot` identifies the server process. `onChange` listeners become SSE `changed` events in `lib/app.js`. Those are how open pages redraw live.

- `buildMagic` and `buildCast` each run inside try/catch and fall back to empty. A note written in an unexpected way must never take the wiki down.
- File watching has two parts. `lib/watcher.js` runs `fs.watch` in a forked child process, because Node's recursive watcher on Windows can abort the process in a way that can't be caught. The parent restarts it when it exits. A 10 s poll backs it up, because iCloud doesn't always raise file events. The vault root goes through `realpathSync.native` because 8.3 short paths (`LONGNA~1`) crash the watcher.

### The magic system as data

- **`lib/noteshape.js`** is the single definition of how notes are laid out. Reading code (`magic.js`, `cast.js`, `markdown.js`, `tasks.js`) and writing code (`bullets.js`, `tasks.js`, `edits.js`) both go through it. It defines:
  - `Solo Bounds` and the color headings with their `**Max**`/`**Wall**`/`**Nature**` labels
  - `## Pairs` lines and their `(Reviewed.)` verdicts
  - `Name (A + B + C)` combo headings
  - Open questions
  - `PAIR_STATUSES` and `MOST_COLORS`

  The shared scanner takes code from markdown-it's block parser, so don't detect fences by pattern. `%%` comments are not supported: percent signs are ordinary text everywhere, so nothing is hidden from readers, edits or checks (support was dropped in December 2026 after hidden text kept causing bugs). The forms still refuse to write `%%`, because Obsidian would hide text. Whole-line rewrites require `safeToRewrite`. Markdown list identity and visibility also depend on the markdown-it tokens in `lib/targets.js`. New note shapes should share their parser between the view and edit paths.
- **`lib/magic.js`** joins the magic notes into `{ colors, pairs, triples, tiers, people, undecided, pitches, questions, issues, … }`. The color names and their canonical order come from `config.colorWords`. Characters are notes with `Type: Character`, and their colors come from the `Colors` property.
- **`lib/ladder.js`** reads each character's `## Advancement` milestones, works out where they stand on any day (`stateOn`), and lists what doesn't add up (`checkAdvancement`). The rules themselves are in `public/ladder-rules.js`, because the milestone form uses them too: `climbProblems` finds what’s wrong, `newProblems` is what a change adds, and `possibleOn` is everything that could happen on a day. A new rule goes there once, and `test/ladder-choices.test.js` checks that everything offered would save. Every structured character edit goes through the same checks. The source editor and Obsidian can still write arbitrary text. Warnings appear on the note and under Needs fixing.
- **`lib/abilities.js`** reads `Type: Ability` notes (`Colors`, `Needs`, `Led by`) and says why someone can't use one on a day (`whyNot`). `Theme` only groups them in `AbilityList`, so nothing checks it. Characters list them under `## Abilities` (`findAbilities` in `noteshape.js`); `magic.js` joins the two into `magic.abilities` and each person's `abilities`.
- **`lib/walls.js`** is the grammar for the sentences of a color's `**Wall**` lines. It sorts each sentence into one of these:
  - names a pair or triple
  - points at a pair in words
  - hands off to another color alone
  - rules out a combo
  - an undecided "is a combo"
  - a `(Pitch: …)`

  It also rewrites lines when a combo is decided or a pitch is accepted or rejected. `test/world.test.js` and `test/decide.test.js` pin its behavior.
- **`lib/wikidata.js`** reads the notes in the vault's `wiki/` folder, which are settings, not story: `isWikiData` keeps them out of mentions, wanted notes, tasks, `magic` and `cast`. `wiki/Settings` can list the colors (`readSettings`): the vault keeps `config.json` as `baseConfig`, and each `build()` sets `config` to it with Settings' colors in place of `colorWords`. `wiki/Calendar` gives Day 0 a real date and names periods (`readCalendar`); the result is `vault.calendar`, sent in `/api/index`, and `public/calendar.js` turns days into dates, seasons and periods. Problems in either note become that note's warnings.
- **`lib/cast.js`** builds the relationship web from `**A & B:**` bullets anywhere in the vault, plus name mentions in character notes.

### Writing and recovery

The usual path is `public/data.js` → PUT → `lib/app.js` → `ACTIONS` in `lib/actions.js` → `lib/edits.js` → `Vault.editFile`. The full editor uses the same `save()` with its own conflict UI. Whole-file Undo and Redo use `Vault.undoChange`. Both end in `Vault.replaceKeepingCopy`, with the same per-file queue, recovery copy and replacement checks. A new note goes through `edits.createNote` → `Vault.createNote` → `placeNote`, in the same queue.

- After checking access and request shape, the HTTP handler refreshes the index for structured writes. This updates settings, source identities and ability requirements. Separate files have no shared transaction. Another file can change during a save or remain stale while iCloud has it unavailable.
- `withFile` queues by scanned note path through `oneAtATime` and reads fresh bytes **inside** the queue. An edit callback returns `{ text, ...extra }`, a refusal `{ status, ... }` or `null` for a changed or unsafe target. An identical result is a success with no history entry or replacement.
- `History.add` prepares the old bytes (`.old`) and metadata (`.pending`) in the vault's hidden `.wiki-history`. A preparation failure stops the write. New metadata records SHA-256 hashes before and after. `replaceFile` writes and syncs an exclusive sibling temp file, then reads and hashes the destination immediately before **each** rename attempt, including Windows lock retries. On a failed replacement, remove the temp and pending history as far as the filesystem allows.
- **The rename commits the note.** `History.publish` renames the metadata to `.json` so Recent changes and Undo can see it. A publication failure leaves manual recovery files and returns a saved warning without an Undo id. Pruning keeps the newest 100 changes plus the newest five to each file, and is best effort. Cache refresh or Undo cleanup failure after replacement also yields a warning. Never tell the user to retry a committed edit.
- **A new note is opened with `wx`, never renamed into place,** so it can't land on a file that synced in after the checks. (Hard links would also be atomic, but cloud folders can refuse them.) A failed write removes its own file and any folders it made. It's recorded in history with an empty `.old` and `created: true`. Undoing that record takes the file away with `removeFile`, after the same revision check and with a copy kept. Redoing it goes back through `placeNote`.
- The queue coordinates one running wiki. The final read and rename are separate operations. Obsidian or iCloud can still write in that gap. Process interruption can leave temporary files or a `.pending` and `.old` pair. Compare those with the live note before any manual recovery. There is no crash transaction across files.
- `lib/files.js` rejects invalid UTF-8 for editing and preserves the BOM and uniform LF or CRLF. For mixed endings, it matches unchanged lines and uses the majority style for new lines (LF on a tie). Ambiguous repeats and moved or replaced runs can change individual terminators. The backup always contains the original bytes.

#### What each PUT protects

| API suffix | Identity and scope |
| --- | --- |
| `source` | Scanned id, full byte revision. A stale save returns the other text and revision. Explicit overwrite checks that revision again. Text already equal to the requested version is a no-op. |
| `note-bullet` | Raw line plus `scope` from the rendered heading stack and ancestor items. The line number is a hint. The writer returns the saved scope for the next addition. A duplicate in the same context uses the original body and position. Delete also compares `block` over the exact item range. Ambiguous unindented continuation text is left for Edit. |
| `task` | Original checkbox, its context and any wrapped wording. Omit `notes` to change only the mark. Sending `notes` (including an empty string) requires matching `expectedNotes` for the direct review children. A review with `%%` in it or one that wraps makes the item’s review notes read-only in the picker and the structured writer. Reopen changes only the mark. |
| `bullet` | Scanned source id and list identity, including the triple's section. Require one matching wording in the list for an existing item. Insert after the complete Markdown item, including unindented continuations and indented attachments. Reparse additions and edits to verify the saved line is a Markdown item in the intended list. Leave parent deletion with attachments for Edit. |
| `combo` and `pitch` | Current system id, color's Wall list and original whole bullet. Require one decidable sentence or one exact pitch clause. |
| `pair-fields` | Source id, pair key and expected line excluding the verdict. Keep a newer verdict and untouched details. |
| `pair` | Source id, key and complete expected pair line, including the prior review. Undo verdict is a new guarded PUT against the saved line. Pair lookup follows the reader's first definition. Indistinguishable definitions require source editing. |
| `colors` and `color-order` | A toggle applies a desired membership to the fresh plan. A reorder also compares the ordered known colors from the page. Only the YAML value is replaced, preserving unrelated text. Unrecognized entries stay and follow known colors after reordering. |
| `milestone` and `ability` | Fresh character type, unique section and raw entry. Clients send `section` and `line`. The selected ability link must resolve to that ability. Same-day edits (including two undated entries) stay in place. A new day keeps the original wording and moves the entry only if its position changes. Insertion respects Markdown paragraph continuations. Deleting or moving checks the same indented range used to carry attachments, including intervening blank lines. |
| `ability-part` | Fresh `Type: Ability`. Adds one line to Effects, Growth or Limitations, making the section if it's missing, after the nearest existing part in that order. Growth lines go in stage order. Two headings with the part's name are refused. The new line must read back as a top-level item of that section, and a Growth line as the stage asked for. |
| `ability-progress` | Fresh character type, the ability's raw line and section (one match), and for edit or remove the progress line's raw text and `block` over what's indented under it. Same-day edits stay in place; a new day moves the line with its attachments into day order under the same ability. The result must read back as a direct child of that ability. `refuseIfBroken` covers notes before the pickup day or before the ladder allows the ability. |
| `ability` (Learned) | The optional `learned` field writes, rewrites or removes the `Learned:` child of the ability line, compared with `learnedWas` as the page saw it. Omitted, the line is left alone. Removing one with its own attachments is refused. |
| `new-note` | A name and folder that are safe on Windows and in a link, outside `wiki/`, and not the name of any other note. Properties must read back exactly. An ability needs no problems of its own, and a character runs `refuseIfBroken` from nothing. |
| `undo` | Latest published change for the scanned id and path, matching current bytes and a readable copy. Verify the copy’s hash when available (legacy copies lack one). A present but invalid hash always blocks Undo. The next history number accounts for earlier launches, even if the clock moved backwards. Recent changes and Undo use the same history scan. An unpublished record blocks older entries for that path. An unreadable record or an orphaned `.old` copy blocks all older entries because the affected path is unknown. An undo first saves the text it replaces as a record of its own, marked `undid` with the name the change was first saved under. Undoing that record is Redo, and marks the new one `redid`. Newer undo records don’t block an older change. Only the newest undo record can be redone, and only if no change first saved after it is on record. A record with both marks or an invalid one counts as unreadable. Recheck the destination at rename and retire the used entry after success. Undo and Redo restore the whole file. |

For dated entries, the indentation range and Markdown list range must also agree before a move or deletion. In particular, a one-space indent can still be a sibling. A body change cannot expose new frontmatter. The editor and scanner treat lone carriage returns as line breaks, including in mixed files.

#### Checklist for adding an editing operation

1. Add the client request to `SaveRequests` and its server action to `ACTIONS`. The `needs` predicates narrow the JSON fields available to that handler. Add new results to the `EditResult` union in `lib/types.js`. Validate ids, types, allowed values and conditional requirements. Only `saved` maps to 2xx. Distinguish invalid input, missing files, conflicts, unreadable content and recovery failure.
2. Identify what the user saw. Send the original comparison data with the draft. Verify it on the fresh file, including every line moved, replaced or deleted. Prefer a scoped check that lets unrelated prose change. Refuse ambiguous targets and verify the proposed result reads back in the intended section.
3. Use `rewriteBody` for body edits. Work on LF text and preserve all untouched Markdown. For properties, use targeted YAML ranges and verify the new property and unchanged body. Avoid whole-document serialization.
4. All structured changes to a character must run `refuseIfBroken`, including generic bullets and tasks. Compare the before/after multiset of problem keys from advancement, unread milestones and abilities, never their sentences or days. A new check needs a key for each thing it says is wrong. If one warning hides another, add the hidden one's key to `masked`. Those count as already wrong before a change but are never refused themselves, so uncovering one doesn't block a fix. Keep the full source editor free to write and report warnings.
5. Use `editFile` for recovery, replacement, refresh and error propagation. The client must require a confirmed save before dropping a draft. Keep its original comparison data across redraws. If a target disappears, keep the text available to copy. An unconfirmed save may have reached disk. Check before resubmitting an addition.
6. Reproduce both a stale target and an unrelated successful edit in a disposable vault. Assert actual bytes, history, Undo, derived data and failure behavior. Include read-only restrictions, malformed Markdown and duplicate targets when relevant. Update README and run `npm test`.

### Security model (don't loosen)

- Every request's `Host` must be localhost, 127.0.0.1 or [::1], which blocks DNS rebinding. `--lan` is the only exception.
- Every response sends `X-Frame-Options: DENY`, so another website can’t show the wiki in a hidden frame and trick someone into clicking its buttons.
- Writes need all three of these:
  - `canEdit`: a loopback socket *and* a local host name
  - an `Origin` matching the request host and port when supplied (non-browser clients may omit it)
  - a JSON content type
- `/file/...` serves only attachments the scan found, with `nosniff` and a sandboxing CSP. Raw HTML inside notes renders as text.

### Client (`public/`)

Read [FRONTEND.md](FRONTEND.md) for the full lifecycle and examples. Anything that draws a page uses Preact and JSX, in a `.jsx` file. The rest are plain `.js`, served as written. Import either kind by the `.js` address it’s served at. The fixed vendor map and import map in `index.html` are the only library entry points. Server-rendered Markdown stays HTML. Everything drawn around it uses the Entis parts in `public/entis/` (see “Entis parts” in FRONTEND.md). `inline-edit.jsx` draws its menus and forms into rows the server rendered, and `editor.jsx` keeps the full source in one textarea for the life of the page.

1. Add a route to `pages()` in `public/app.js`. Use `path` or `prefix`, optional sidebar metadata and `load(scope, rest)`. Read decoded parameters from `scope.address`. Build links with `noteUrl`, `encPath` and encoded query values. Prefer ordinary anchors or `scope.go(href)`. Use `scope.replace` only for a canonical address or an in-place change you already handled safely. Never write browser history from a view.
2. Load without DOM effects. Use `modelRead(url, scope.signal)` for stamped model projections, `loadNote(id)` for shared notes and `api` for independent reads. Validate replies. Return a synchronous factory which sets the title and returns `{html, wire, busy?, cleanup?}` or null. See `day.jsx` and the note route. After any private await, check `scope.isCurrent()`. Guard repeated operations within a mount separately.
3. In `wire(root, scope)` register resources as you acquire them. Use `{signal: scope.signal}` for listeners and `scope.dispose(fn)` for timers, observers and other resources. Give each Preact root an empty host. Call `const show = mountRoot(scope, host)` once, then `show(h(Panel, props))`. This registers unmount before rendering. Keep delegated markup outside the root or in an opaque subtree like the pair details. Cleanup detaches UI. Only accepted departures discard page drafts. Use `canReplace` before replacing a panel or card locally.
4. `refreshData()` coordinates matching index/world publication. Saves use it automatically. Live changes and redraw requests wait during editing, saves and gestures. For an extra temporary interaction return `busy` and call `scope.resume()` when done. Use `scope.redraw()` for a deferred redraw or `scope.redrawn()` after fully updating your own card. Keep form data in DraftBooks. Check Back/Forward, obsolete reads, failed mounts and focus with `npm run test:browser -- navigation`. Compare matched browser benchmark profiles, never timing gates.
5. Pass the mounted snapshot, typed callbacks and a logical record key. A local rerender preserves hooks. A changed key resets them. Use `useAction` from `components.jsx` for exclusive local work and check its `current()` after awaiting. For changing read parameters cancel both the old timer and the read as in `day.jsx`. Check ownership again before applying the result. Never abort a PUT on departure.
6. Label inputs, use real links and buttons with explicit types, and associate errors with the relevant field or form. Keep multiline Enter and composition intact. Move focus on deliberate open, close or replacement. Yield to another active field. Test keyboard, failed saves and remounts in `browser/components.spec.js`.

- **Other modules:**
  - `frame.jsx`: the sidebar, top bar, phone menu and messages
  - `inline-edit.jsx`: the edit-in-place buttons
  - `world-parts.js`: shared pieces of the magic pages (`colors.jsx`, `combo.jsx`, `cast.jsx`, `decisions.jsx`, `review.jsx`)
  - `editor.jsx`: the full-note editor, with conflict handling
  - `triage.jsx`: the random open-item flow and archive
  - `review-controls.jsx` supplies `ReviewNote` and `UndoBar` to triage and pair review

### Adding an editor

Read [FRONTEND.md](FRONTEND.md) for the lifecycle, failure cases and a relationship example.

1. Put temporary UI state in the view. For input that needs to survive remounts, declare a typed module-local `DraftBook<Target, Fields>` from `public/drafts.js`. Call `create(noteId, original, fields)` once per new editor. Use the instance serial for independent additions. Use `find` only with a unique logical target or a deliberate single slot per note. Keep private drafts in memory.
2. Capture original comparisons from the displayed record when editing begins. Call `draft.update(nextFields)` on input. On remount use the same draft, including `target`, `value` and `failure`. Current server data decides placement and available choices. Build the request synchronously from the original target and current `draft.value`. In a dated form use the `(edit, fields)` passed to `submit`. A render closure can be one input behind. Never replace an old comparison just because the view refreshed.
3. Render `data-draft` with the serial. See `entry-form.jsx` and `abilities.jsx` for Preact and `editPair` / `restoreInline` in `inline-edit.jsx` for forms inside a note. Missing or ambiguous targets need copy recovery. Cancel calls `discard()`. Unmount only detaches UI. Page drafts join the guards automatically. A panel replacing its own HTML should check `canReplace` first.
4. Extend `SaveRequests`, `ACTIONS`, the guarded writer and reply checks together. Submit through `save(url, body, { draft })`. Keep busy controls scoped. Show `draft.issue` or domain problems on the form. Only confirmed writes retire the submitted version. Keep conflicts and unknown saves copyable. Never retry automatically. Treat `saved-stale` as committed. Source conflict choices, task Reopen and verdict Undo remain specialized.
5. Add strict JSDoc, restart for new public files, and test lifecycle and HTTP outcomes with Node. Exercise actual forms, forced redraw, competing edits and lost replies in disposable Playwright fixtures. Run `npm run test:all` and check skip counts.

## Where things go

- **A new way to change a note:** an entry in `ACTIONS` (`lib/actions.js`) and a function in `lib/edits.js` that goes through `vault.editFile()`.
- **Something a new note should ask for:** `settle` and the form in `public/new-note.jsx`, then the check in `createNote` (`lib/edits.js`).
- **Something a page reads:** an entry in `READS` in `lib/app.js`, usually with its shape in `lib/views.js`.
- **A page:** an entry in `pages()` in `public/app.js`.
- **A pair review status:** a line in `PAIR_STATUSES` (`lib/noteshape.js`). The review page, Open items and the grid legend all read it.
- **A saving button** belongs with its editor and sends through `save()` in `public/data.js`.

## Tests

The tests use `node:test` with `node:assert/strict`. `test/helpers.js` provides two helpers:
- `tempVault(files, config)` writes `{ 'Folder/Note.md': text }` into a temp dir and returns a refreshed `Vault`.
- `tempWiki(files, config, { host })` also starts the HTTP server on a random port and returns `base`, `put(route, body)` and `stop()`.

Tests that need the magic system pass `{ colorWords: … }` in `config`. Never point a test at the real vault. `test/integrity.test.js` checks stale snapshots over HTTP. `test/recovery.test.js` interrupts filesystem operations deterministically. `test/client-save.test.js` tests save responses, paired reads and Cast rendering with mocked fetch, without a browser.

Register `t.after(cleanup)` or `t.after(w.stop)` immediately. Use slash-separated relative paths only. Check the skip count. If a Windows sandbox or filesystem blocks creation of temporary junctions (directory symlinks on Unix) or hard links, rerun `node --test test/demo.test.js test/recovery.test.js` where links are permitted before considering reset and redirected saves verified.

### Generated editing regressions

Run `node --test test/markdown.audit.test.js` for 2,500 deterministic Markdown cases (seed 1511506142) and an HTTP round trip for every registered write. The byte oracle uses literal substitutions in synthetic notes. When adding an action extend the route matrix. For a generated failure keep the seed and case number and add a small, readable regression for the underlying defect. The server type check includes `test/*.audit.test.js`.

### Chromium regressions

Keep Playwright files under `browser/*.spec.js`, outside Node discovery. Import `test` and `expect` from `./fixtures.js`. Its per-test fixture owns the temporary files, ephemeral loopback server, SSE connections and teardown, even after failures. Use `page.goto('/n/' + id)` with the fixture baseURL. Never hardcode a port. Override the map with `test.use({ files: { 'Pilot.md': '...' } })`. With `reader: true` Chromium resolves reader.test to loopback while the server uses the ordinary LAN host rules. Both socket binding and the production write checks stay in place.

- Prefer labels, roles and visible text. Scope repeated controls to their panel. Hover bullet rows before clicking tools. Wait for rendered data after a response, since the save and redraw are separate.
- Use `openLive(page, route)` to await SSE, then `context.newPage()` for a second independent tab. Use `wiki.outside(id, old => newText)` to change real bytes and refresh the real model. Pass false as the third argument for an edit the watcher hasn't delivered. These deterministic tests don't need a watcher process or sleep.
- For each new editor, test a successful edit and derived view, preserve a draft across an unrelated save, reject a changed original (including attachments) after redraw, and check duplicate submissions, cancellation, offline and read-only behavior. Use `put(page, suffix, action, expectedStatus)`, `wiki.read(id)`, `wiki.history()` and API reads. A toast alone proves little. Confirm both bytes and history remain untouched on refusal. Test a committed write followed by a failed read separately from a failed write.
- `browser/visual.spec.js` checks viewport overflow on all platforms. Windows Chromium also compares seven screenshots of the practice vault at 1366, 390 and 320 pixels. The baselines use the Barlow fonts in `public/` (their license is `public/barlow-license.txt`), a fixed vault name, light and dark themes, and a device scale factor of one. Review the actual and diff images before accepting a design change. On Windows, run `npm run test:browser -- visual.spec.js --update-snapshots` to replace just those baselines, inspect the PNG changes, then rerun without the update flag.
- GitHub runs the Node tests on one machine and half the browser tests on each of two more (`.github/workflows/test.yml`). They’re slower than yours. `page.goto` returns before the notes load, so wait for something on the page before clicking Search or reading its data. `evaluateAll` and `count` never wait, so put them in `expect.poll` or after a check that does. To wait on a promise, use `expect.poll`: `waitForFunction` takes any promise as a yes. A test that makes a read fail and then presses **Try again** needs `noLive`, because a late live update can fix the page first.
- Failures retain screenshots, error context and traces under ignored `test-results/`. Inspect before rerunning, since Playwright cleans its output folder. Use `npx playwright show-trace "test-results/.../trace.zip"` locally. A trace lists the steps, requests and console messages. For pictures of the page at each step, run that test again with `--trace on`. Retry in one worker or use `--debug`. The recovery failure case deliberately blocks history creation and can log an expected EEXIST on the server.

## Conventions

- User-facing text is plain, non-technical English addressed to the user. That covers UI strings, the API's `error` messages and the README. UI strings use typographic apostrophes (’). Comments explain *why* in the same plain register.
- When user-visible behavior or a note format changes, update the matching README section, since the user reads it as their manual.
