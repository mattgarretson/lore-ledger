# Frontend navigation, rendering, editing and components

Read this alongside the per-operation comparison table in [DEVELOPMENT.md](DEVELOPMENT.md#what-each-put-protects). The server owns the decision to write. The browser owns what the author saw, what they want to save and how to recover that input.

## State ownership

| Lifetime | Owner | Examples |
| --- | --- | --- |
| A rendered view | DOM or Preact | Focus, confirm-delete button, dropdown, live preview, picker controls |
| An editing session | A typed `DraftBook<Target, Fields>` per editor in its module | Initial fields, original target, current input, error, uncertainty and pending submission |
| Navigation within this document | Retained book in `review.jsx` | One verdict note per source id and pair key |
| The displayed full source | `editor.jsx` | Original text and byte revision, writable textarea, competing version and live recheck |
| The tab’s current read model | `data.js` | Paired index/world publication and note cache |
| The vault | Server writers | Fresh comparisons, constraints, replacement, published history, Undo |

Drafts are memory-only. Don't put text or comparison data in persistent browser storage, route parameters, log messages or temporary notes. The global set in `drafts.js` exposes lifecycle metadata to guards and recovery. Each editor keeps its own domain type and chooses which entry to mount. A single store of all page state or a Preact context would also have to serve the plain DOM controllers.

The browser checks nested editing targets and link lists before reusing a reply. If the sidebar fails during publication, the tab restores the previous index, world and note lookup together and invalidates cached reads. Retrying can publish the same server version again. A character’s latest state uses `Infinity` in the model and `null` for that day in JSON.

## Opening and finding a draft

Create the record at the start of an edit. Capture original comparison fields from the record displayed to the author. The constructor copies that snapshot and the initial values separately. Update by replacement with `draft.update(value)`. Use strings, ordered arrays or flat JSON records with stable field order. Keep DOM nodes and callbacks out of the values. A serial identifies a particular open instance within the tab. It never goes into Markdown.

**Three different values matter.** The target supplies the old comparison. The fields supply new content. Fresh reads determine where to display it and what other data to show. Never combine old input with a new comparison on remount. Only start a new comparison after deliberate discard, a confirmed save or explicit conflict resolution.

| Editor | Lookup and behavior |
| --- | --- |
| Advancement and Abilities | Separate books, one active form per kind per character. `useEntryPanel` locates an unambiguous row by section and raw text. A shifted line can still work. The old line, section, raw and attachment hash stay together. A missing row gets a separate warning and form. The server checks uniqueness again and compares attachments for moves and deletes. |
| New note | One draft, for the `/new` page. Choosing only a kind starts it over, so that alone never asks before leaving. `settle` works out the type, folder and colors from the fields, both for drawing and again for sending. An ability made for someone is handed to their page through `offerAbility`, which opens an ordinary Abilities draft there once. |
| Inline note bullets | Note id, rendered scope, raw, operation and per-instance serial. Scope incorporates parents and headings. Identical siblings use a body-sensitive scope. The next empty addition follows the saved scope returned by the writer. |
| Magic lists, pair wording and wall decisions | Match the complete list address and original words, the source and pair key with original expected line, or the original wall section and raw text. Keep multiple additions independent. A pair description preserves a concurrent verdict. |
| Pair verdict | The original expected line includes the verdict. Retain across cards and routes. A disappearing source must not transfer its note to another definition with the same key. Discard explicitly or save. Undo verdict sends a fresh guarded request comparing the line returned by the previous PUT. |
| Task review | Keep the task scope, raw checkbox and original review array. Send notes and expected notes together only for a text change. An empty string clears deliberately. Mark-only and Reopen leave current notes intact. |
| Immediate commands | Color toggles and swaps, deletes, pitches, archive Reopen and history Undo and Redo use the shared save lock without creating artificial text drafts. A swap compares the displayed order. A toggle applies a requested membership. |

Render `data-draft` with the instance serial on the control or container. The router calls `restoreInline()` after wiring fresh markup. Preact finds its records during mount. `recoverDrafts()` gives unmatched guarded drafts a read-only copy box and Dismiss. This includes a missing character panel and retained reviews whose source disappeared. A copy box doesn't own a second copy of state. Always escape content or assign `value` / `textContent`.

`open` includes pristine forms. `dirty` compares current and initial fields. `guarded` also covers pending, refused and uncertain submissions, including an untouched suggested addition. A correction clears an ordinary refusal. Keep uncertainty until checked. Cancel calls `discard()` and must respect a false result while pending. Unmount removes listeners and rendering resources only.

## Saving

1. Build a body matching the route in `SaveRequests` in `lib/types.js`. Call `save(url, body, { draft })` in `data.js`. Capture the values synchronously. The request is serialized before waiting. The tab refuses overlaps and queues no writes. Freeze only the submitting structured form. Other drafts remain editable.
2. `putJson` in `shared.js` checks HTTP success, saved status, byte revision (or restored id for Undo), route-specific fields and optional response data. `reached` means a usable answer was received. A false value gives no evidence that the request missed the server. Use `ok` and `kind` for decisions.
3. The completion returned by `draft.begin()` belongs to one instance and input version. It settles before any refresh, even if the initiating view has gone. Success removes that version only. If input advanced, preserve the new work with a warning and require review. A structured addition has no general safe automatic rebase. Source can instead advance its base to the submitted text and returned revision while leaving newer typing untouched.
4. A confirmed save refreshes the read model. The router supplies sidebar, redraw and deferred live-update callbacks through `connect`. `redraw: false` lets the calling view handle presentation. `quiet: true` suppresses the transient full-file Undo offer. `refreshOnFail` is for immediate commands that can safely redisplay fresh data after a refusal. Reserve `onSaved` for synchronous, specialized work at confirmation, such as updating the source revision.
5. Server-side `ACTIONS` validates the request. Structured actions refresh their model first. The writer checks fresh bytes inside the file queue. A no-op needs no backup. Replacement requires prepared recovery, then the destination is rechecked before rename. Rename commits. Publishing history or refreshing may still warn. Recent changes Undo and Redo restore the entire note subject to the latest-entry and byte checks. Both send `/api/undo` with a record’s name, and the reply’s `change` is the record that reverses it.

| Result | UI response |
| --- | --- |
| `saved` | Retire the submitted version. Display any warning. Offer ordinary Undo when an eligible change id is present and the view uses it. |
| `saved-stale` | Still successful. A client follow-up failed. Avoid resubmission, copy remaining work and reload. A server post-commit warning can also accompany `saved`. |
| `refused`, `recovery` | Explain the refusal or backup problem. Keep the fields for correction. |
| `conflict`, `missing` | Keep original and input. A changed or ambiguous structure can produce the same server refusal. Offer copy or explicit discard. Source presents both versions and checks the selected competing revision again. |
| `unconfirmed` | Network, interrupted or malformed reply, or an indeterminate server error. Check disk first. No automatic retry. Structured drafts ask before another submission. |
| `busy`, `unexpected` | The attempted change wasn't sent. Keep input. Check the current operation or local error. |

Display `draft.issue` next to the affected form, or use `draft.failure?.problems` for ladder details. Use toasts for immediate commands and Undo. A warning about something that did save (`important`) has its own box, `#save-warning`, which only its close button or a newer warning clears. Live notices yield to an existing toast. Avoid relying on a toast as the only copy of a form error.

## Example for a future relationship editor

Suppose a relationship is one ordinary, single-line note bullet and the feature changes only its wording. Reuse the existing note writer when the view can supply its real rendered target. A relationship spanning multiple structures would need its own checked writer and request entry.

```js
import { DraftBook } from './drafts.js';
import { save } from './data.js';

/** @typedef {import('../lib/types.js').NoteTarget} Target */
/** @type {DraftBook<Target, string>} */
const relationships = new DraftBook('relationship', text => text);

/** @param {Target} row @param {string} words */
function start(row, words) {
  return relationships.find(row.id, t => t.scope === row.scope && t.raw === row.raw)
    ?? relationships.create(row.id, row, words);
}

/** @param {import('./drafts.js').Draft<Target, string>} draft */
function submit(draft) {
  return save('/api/note-bullet', {
    ...draft.target, action: 'edit', text: draft.value,
  }, { draft });
}
```

Call `start` on Edit. On redraw look up the existing instance without creating one for each row. Bind input to `draft.update`, set the serial attribute, draw the error, and close on successful discard or retirement. `editPair` in `inline-edit.jsx` draws a form into a row the server rendered. For Preact follow `entry-form.jsx` for local rendering and cleanup, keeping its dated-entry request builder specific to those two panels. Add new files at the top level of `public/`, restart the server and run `npm run check`. A file with markup ends in `.jsx`, and other files still import it as `.js`, the address it’s served at. The strict client config includes both kinds.

Test against a disposable wiki. Change unrelated prose and confirm a successful scoped edit. Change the original relationship and force a remount, then check the old request, 409, copyable draft, exact Markdown and unchanged history. Include a lost reply and read-only controls. See `test/drafts.test.js`, `test/client-save.test.js` and `browser/drafts.spec.js`.

## What a page owns

Before Phase 3B a single render token protected the final HTML assignment. Some views set the title, wired listeners, changed history or replaced the main element before the token check. A slow source heading lookup could delay cleanup. Cancelling a form after a live publication didn't schedule the missed redraw. A refused Back pushed an entry over the Forward branch. An older global read could finish without waiting for its replacement. A save asked whichever page was current to redraw.

The current split keeps ES modules. Every page is drawn by Preact. Server-rendered Markdown stays HTML, and the source editor, search, previews, navigation and in-place bullet editors work the DOM directly.

| Lifetime | Owner and boundary |
| --- | --- |
| Document | `index.html` loads `app.js` directly. `start()` connects the checked views. One router, delegated editing actions, sidebar, palette, theme, preview and EventSource. |
| History entry | `navigation.js` owns the address and a document identifier plus entry number. Vertical scroll coordinates stay in memory. |
| Visit | An accepted change of pathname or query calls `enter`. A visit number in `data.js` separates saves on different visits, even to the same URL. Local replacements, heading jumps and redraws keep the visit. |
| Load and mount | One `Scope` per draw. The pending loader and last successful mount may coexist during a refresh. Disposing a scope aborts its signal and runs the registered cleanup stack. |
| Interaction | The current view owns its temporary controls. Draft books outlive the view. The source editor owns its actual textarea, which never moves: a conflict only reveals the second pane and the choices around it. |

### Addresses and history

The route table's `link.group` and `link.order` control only the sidebar display. Sort a copy for display so matching still uses the declared route order. `frame.jsx` draws everything around the page with Entis’s `AppFrame`: the sidebar, the top bar, messages and, below 768 px, the phone’s bottom links and drawer. It moves `#main` inside itself once and never draws it again, so a resize, a fold or a new publication can’t touch the page. Accepted navigation closes the drawer, and so does a window growing past the phone layout, which would otherwise leave the page locked behind a menu that isn’t shown.

Entis’s `AppFrame` sets the phone breakpoint, and `phone` in `frame.jsx` and the stylesheet follow it. The note outline switches independently, with a listener owned by the note's scope.

`palette.jsx` opens Entis’s `Dialog` and `Command`. The drawer can stay underneath. Entis returns focus on close, including before guarded navigation, and the palette puts back what was selected in the box it came from. The input keeps focus while arrows move the active option across groups in server rank order. Invalidate old choices immediately on input, wait for composition to finish and keep the same query for a manual retry.

`preview.jsx` owns the hover and keyboard timers. The app supplies the edit and save checks. Changing links or leaving before a read finishes retires that preview without aborting the shared note request. Only a visible card gets a short delay so the pointer can cross to it. Preserve the original link and section target for clicks, keyboard activation and touch.

### Overview and lookup

`pages.jsx` builds Overview from the published index and world. Search and Overview use `recentlyViewed()` and `recentlyEdited()` in `palette.jsx`. Resolve stored IDs against the live index before taking five. Only a successful note visit updates the history. Use the published excerpts without storing prose or requesting note bodies. Search removes viewed notes from its edited suggestions. Overview keeps the full edit order and moves recent edits to the lead when no visits resolve.

Overview uses one copy of each section at every width. While Entis’s `Panes` has one column, `wireHome` moves the issues link, Latest in the story and recent edits after the lead so Tab follows the visible order. It asks the columns themselves, because Entis goes by the room the page has and not the window. Folder, tag and property pages use the existing browse read and share the same note rows. Keep the note ID for navigation and show the filename separately. Count base tables separately from Markdown notes.

### Reading a note

`viewNote` renders a single prose tree. On ordinary notes, `wireNoteRail` places the same outline and details before the prose below 1280 px and beside the article at larger sizes. Moving the rail leaves list editors, selection and drafts in place. Its media listener ends with the scope. The outline uses the note’s own heading IDs. Embedded headings do not create extra destinations. `position.js` gives a keyboard jump its heading focus and restores rail state across redraws.

Keep the server’s rendered base tables, filters and warnings. Reuse existing scroll wrappers and observe overflow as on Overview. Pin the leading column only when it contains the note links. Use the published ability and date helpers. A warning can indicate a defaulted requirement, so show the written fields on that note.

### Navigation guards

`pages()` supplies the first matching exact path or prefix and sidebar metadata. Decode each path part once, after splitting. `scope.address.parts` includes the page name. The loader's `rest` joins the remaining decoded parts. Browse keeps its key and value separate, even for an escaped slash. `params` is URLSearchParams. Use `noteUrl` for notes, `encPath` for nested paths and `encodeURIComponent` for a single path or query value. A literal plus in a path is fine. In a query write `%2B`. Bad percent escapes in a path give Not found. Bad fragments are ignored. Exact note paths win, with the existing server resolver for case, suffix or short names. Use full ids for duplicate filenames. Canonicalization replaces the entry and preserves its query and fragment.

Use ordinary anchors or `scope.go(href)`. Plain same-origin wiki links, sidebar and palette go through the same guard. Modified clicks, downloads, other targets, attachments and outside links keep native handling. On a context change, block active submission or ask once for all guarded page drafts and dirty source. Only after acceptance and an address change does entry discard page drafts. An accepted discard stands even if the destination fails to load. The user can retry that read. Retained pair notes still guard reload and tab exit. Browsers decide whether to display that prompt.

Push for pages, records, filters, review piles and headings. Same-context fragments scroll in place and open enclosing details. Stored scroll wins on traversal. Selecting another day or changing a Colors panel replaces the current entry. The panel uses `canReplace` first. A named review stays in its address until moving on. Next, verdict and Undo handle their own card replacement. Selection within a random pile, transient confirmations and hover cards are local. Don't put drafts in history state.

A refused traversal between owned entries uses the inverse `history.go` delta and consumes the return event. Nothing unmounts. Unknown same-document entries have no trusted delta. On refusal restore the visible URL in place, with no guarantee of restoring that unknown stack position. Leaving the document relies on the browser's unload behavior. The app doesn't reconstruct its in-memory scroll map or drafts on reload.

### Implementing a page

A page that draws something uses `preactView` from `components.jsx`. The lifecycle underneath is easiest to see in a plain entry like this in `pages()`. This example reuses the task endpoint. A simple static page can just return its existing factory from `load`.

```js
{
  path: '/example',
  load: async scope => {
    const rows = await readTasks(scope.signal);
    return () => {
      setPage('Tasks', [{ label: 'Tasks' }]);
      let dragging = false;
      return {
        html: '<section data-example></section>',
        busy: () => dragging,
        wire(root, scope) {
          const host = $('[data-example]', root);
          host.textContent = String(rows.length);
          host.addEventListener('pointerdown', () => { dragging = true; }, { signal: scope.signal });
          const finish = () => { dragging = false; scope.resume(); };
          window.addEventListener('pointerup', finish, { signal: scope.signal });
          window.addEventListener('pointercancel', finish, { signal: scope.signal });
          const observer = new ResizeObserver(() => {
            if (scope.isCurrent()) host.classList.toggle('small', host.clientWidth < 400);
          });
          scope.dispose(() => observer.disconnect());
          observer.observe(host);
        },
      };
    };
  },
}
```

- Keep the loader free of page effects. Use `scope.signal` for owned reads. Validate data before returning. The router invokes only the winning synchronous factory, including title, breadcrumbs, canonicalization and sidebar effects. A factory returning null means Not found. Missing notes have their own page. Random item and Review pairs return a host and wire a root like the day page.
- Register cleanup immediately. `wire` can also return one cleanup. For Preact use `mountRoot(scope, host)` once before the first render. See `loadDay` and the note panels. Dispose runs in reverse order, including after a partial mount. One throwing function doesn't prevent later cleanups. `leaving` distinguishes departure from redraw. Never delete a draft from an unmount hook.
- For asynchronous work inside a mounted component check `scope.isCurrent()` after awaiting. Also cancel obsolete requests or check a sequence number for repeated operations within one scope. The day picker cancels its own timers and read: one waits for typing to finish, the other spaces out reads. Source registers its shortcut before starting the optional heading lookup. The lookup yields to cursor activity, typing, scroll or focus changes. Search invalidates outstanding results on input, before debounce. A shared preview read must still own a connected anchor.
- `scope.redraw()` schedules work against the current model. A temporary `busy()` must have a matching `scope.resume()` on release, including cancellation. After a complete local card replacement against fresh data call `scope.redrawn()` to reconcile recovery boxes and consume pending work. Sticky state for future panels can live in an in-memory module keyed by a logical id, with explicit reset on departure. Use busy for a bounded interaction. See the [playground example](features/completed/FIRST-PLAN.md#checks-against-later-product-work) for long-lived experiments.

### Reads, publication and live updates

`refreshData()` joins one shared promise. It resolves after the coordinated reads, publication and synchronous sidebar hook, **before** any separately scheduled page work. A numbered invalidation received during a read raises the requested version. An already sufficient response needs no follow-up. A confirmed write joining an older flight forces a following read. Each publication is a complete matching pair, and callers wait through any required next read. A boot change starts a new version space. Mismatched pairs and same-boot regressions get bounded retries. A failed pair leaves the last valid model available and releases the flight. Some intermediate matching publications may be visible during a burst. A continuous stream has no promised final quiet version.

The browser requests `X-Wiki-View: summary` on `/api/world`. It excludes named passages on colors, pairs and triples. Full callers still get the original shape. Detail routes fetch `/api/passages?key=…`. Notes (including missing), tasks, day, passages and browse use `modelRead`. The server stamps synchronous projections at read time with `X-Wiki-Boot` and `X-Wiki-Version`. A read ahead of SSE can trigger a paired refresh. Behind or invalidated reads are retried before use. There is no transaction across all endpoints. Search is a transient suggestion list. History and source independently read disk. Keep asynchronous disk reads outside the synchronous projection contract.

`loadNote` shares promises by requested id between the page, previews and heading lookup. Invalidate the whole cache at refresh start, new publication and explicit source invalidation. Failed and missing reads aren't retained. A late promise cannot reinsert itself or evict a newer one. The note's own byte revision cannot account for embeds, references, aliases, settings, calendar or changes in other characters and abilities.

One EventSource for the whole browser handles hello and changed, including reconnect after missed events. It lives in `live-worker.js`, a shared worker, because a browser allows about six connections to a site and a stream per tab froze the wiki at six tabs. Never open another long-lived request per tab. Without shared workers, only a visible tab holds its own stream. `html[data-live]` means a tab has had its first stamp, which is what `openLive` in the browser tests waits for. Compare boot and version, queue the latest outstanding change through save, and ignore events already covered by publication. Live notifications yield to existing messages. Publication marks a redraw pending. One animation frame checks the current mount, active save, palette, open drafts, review input and page-specific interactions. If blocked, the pending flag stays set. Draft disposal, palette close, focus changes, pointer release, the end of a save and explicit resume wake it. Check again immediately before a live swap. Random item keeps a displayed card stable and rereads on action. Source rechecks its own revision in place. A normal structured save can force a remount even with other open forms. A save whose visit ended can update shared data, but cannot force its old page or start a follow-on addition there.

### Failures and position

A new visit removes obsolete controls immediately and shows Loading. During a same-page read the working DOM remains usable. Capture position immediately before replacement so typing during the wait counts. On failure retain that DOM where possible. A failed mount unwinds partial resources and exposes copy recovery. The separate retry control performs GETs only. Browser GETs have a 30 second timeout on current Chromium. Writes are never cancelled by the router or automatically replayed. Failure after confirmation still means saved, including failure in a cleanup or restoration step. If a page-specific card read fails after a successful task save it reports that separately.

`eventAnchors` in `calendar.js` numbers each character’s milestones and abilities separately within each day, in source order. The day summary and character panels count the same entries, including unresolved dated abilities even though those do not generate events. Heading slugs cannot contain underscores. Inserting or reordering entries within that day and kind can change which one a bookmarked fragment points to.

`position.js` matches unique controls by draft serial and field identity, or by stable control attributes. It restores supported text ranges, direction and textarea scroll, the Colors panel offset and the link or button focused in it, how far a labelled `.table-scroll` was panned, the outline toggle and the nearest preceding note heading's viewport offset. Numeric window scroll is the fallback. The Colors page itself restores matching filter names, the Include color and a List or Grid choice someone made (an unmade choice keeps following the screen width). The Cast roster uses the same controls in the table and the narrow layout. A redraw reopens expanded rows by character ID before restoring focus. A color button is matched by color and character, since its label changes with what it saved. The sidebar skips identical HTML, retains its scroll on publication, and reveals a note on entry. Lost targets, duplicate controls, temporary delete prompts, image reflow, renamed headings and arbitrary nested scroll areas have no exact restoration guarantee. Character panels receive their mounted world as a prop so a local form change cannot silently swap the rows under another edit. The server still owns all comparisons. Identical replacements with the same observable identity remain indistinguishable.

See `test/lifecycle.test.js`, `browser/navigation.spec.js` and [BENCHMARKS.md](BENCHMARKS.md) for regression and performance procedures.

### World pages

`cast.jsx` is one Preact root for the roster, matrix and passages. Passages arrive as server-rendered HTML and go into their own elements. `watchTables` in `shared.js` makes any wide table keyboard-scrollable only while it overflows. `preactView` calls it for every page; a table drawn later, like the pairs grid, calls it itself. On a day is one Preact root: its “What happened” box is derived from the magic model already loaded for that snapshot, indexed once per model, and keeps one height while the slider is dragged. Overview’s Latest in the story reads the same `eventsByDay`. The step table takes steps from the day view and colors from the snapshot’s magic model. Never label one day’s events with another day’s number.

`colors.jsx` has one pair panel that the cards, list and grid all open, matched by `aria-controls`. Below 1240px it covers the page, so its siblings (and any stranded-draft box, which arrives after wiring) are set `inert`, and the panel says when such a box is waiting behind it.

## Entis parts

Every button, field, menu, table, card and message is a real Entis component. Its source is in `public/entis/`. That folder is in `.gitignore`, because the repo is public and the code is Entis’s, so git neither copies nor backs it up. Without it the wiki refuses to start and says why. Don’t draw a lookalike. Put parts together, or add another.

- Import them from one place: `import { Button, Table } from './entis/index.js'`. `lib/client.js` joins everything `public/entis/index.ts` names into `/entis/index.js` and `/entis/index.css`. It starts again when a file in there changes.
- To add one, run Entis’s own `entis add <name> --ts --no-rules`, delete the `entis.js` and `entis.css` it also writes, and name the part in `index.ts`. Only name what a page uses: everything listed is sent to the browser.
- Entis’s parts take `className`. Our own markup takes `class`.
- **Use `onChange`, never `onInput`, on a `TextField` or `Textarea`.** Entis redraws the field between the two, so an `onInput` handler reads the text from before the key. Give a field its current text on every draw, or it goes back to what it was last told.
- A field that has to be filled in has a star inside its label. Tests find one with `field()` in `browser/fixtures.js`.
- Automatic ids are counted for the whole page (`IDS` in `lib/client.js`). Preact counts them afresh for each root, which gave two fields the same label.
- `style.css` holds only layout and how a note’s own content looks. Colors, corners and type come from Entis’s variables.
- Four installed files have small changes of our own. Check them after updating Entis: `ThemeToggle.tsx` (`readSaved` always returns), `NameCard.tsx`, `Sidebar.tsx` (an icon that means something is read out) and `Command.tsx` (marks the words found in a result’s note).

## Component decisions after Phase 3C

Start with the smallest owner that can make the decision. The production boundaries are these.

| Interface | Owner and reason |
| --- | --- |
| Character notes | `pages.jsx` builds prose and headings. Abilities and Advancement have separate empty hosts and separate books. Typing, validation and previews in one panel need no work in the other. Both see the world, calendar and, where needed, the note lookup captured at mount. Latest standing is a third root. The hosts follow the prose in reading order: standing, abilities, milestones. `AbilitiesPanel` draws the list in both reading and edit mode, so its heading has one home. `characterOutline` adds the page’s own headings to the note’s; their ids use an underscore, which a note heading can’t produce. The character rail is one disclosure that moves before or after the prose on narrow pages, without moving the prose. Edit mode is one flag per note in `edit-mode.js`, kept until **Done editing** or a reload, so leaving the page and coming back finds it as it was: the rest of the note page subscribes with `onEditingChange` and the panels with `useEditing`, so toggling redraws without reloading. Adding doesn’t wait for edit mode. The buttons beside the name call `askToAdd`, and the panel that owns the form opens it (`useAskedToAdd`). The milestone form offers only what `possibleOn` in `ladder-rules.js` allows on the typed day, using the check the save uses. A refresh brings new rows, so find the one being changed by its section and text, never by object. **Done editing** discards only untouched milestone and ability drafts and refuses while any other draft for the note is open, listing each (named by `draft-labels.js`) with a jump to its `data-draft` host. Bullet tools are an Entis `Menu` that `inline-edit.jsx` draws after each row’s words. |
| On a day | One root coordinates the picker, slider, table, chart and cards. All refer to one returned day plus the matching magic and calendar. A mount-local interaction object lets the router see a drag or pending change without becoming a second owner of the day. |
| Random item | One root. `pick` selects once per successful task read and counts sources in one pass. The visit's working card stays stable during publication. `TaskCard` changes only after a choice and a stamped list read. Skips and last selection are local to that picker. Reopen survives a redraw, ends on departure and compares the returned raw and scope. |
| Review pairs | One root for pile navigation, progress, verdict and Undo. The current key, pin and Undo survive same-visit remounts and clear on departure. A retained draft belongs to source plus pair key. The details come from `combo.jsx`, made once per card so a redraw leaves their fields and rows to the delegated editors. |
| Colors overview | One root. The view choice and filters are component state, copied to a module record keyed by the visit, because the router removes the old page before the new one is made. `wirePairPanel` renders `PairPanel` into its own empty element for each opening and unmounts it on closing, since the editors change its elements. |
| Color, pair and triple pages | One root, with shared pieces in `world-components.jsx`. Each bullet row is one piece of HTML, because the editors in `inline-edit.jsx` work on the row directly. Don’t re-render these rows in place. |
| Decisions and inline bullets | Keep the actual links, tables and rendered Markdown nodes. A few listeners handle a scoped list operation. |
| Archive, Overview, Open items and lists | One root each, through `preactView` in `components.jsx`. Rendered task and line HTML goes into its own elements. |
| Note pages and missing notes | One root each, through `preactView`. The article is drawn once, so the rail, edit button and bullet editors can work its elements directly. The character panels mount their own roots into its empty hosts. |
| Full source, palette, sidebar and previews | Purpose-specific document or page controllers. Source keeps the actual textarea and its own competing versions. Search and preview each own transient reads. Document listeners install once. |

The old review pages wrote `main.innerHTML`, recreated listeners and independently synchronized disabled buttons, draft serials and error boxes. Character helpers coupled submission lifetime to dated records. Now the shared layer is small.

- `components.jsx` exports `mountRoot`, `useAction` and `ColorChip`. `mountRoot` registers unmount first, then returns a synchronous render function. A failed first mount therefore participates in router unwinding. Use one host per independent replacement boundary. Only render into a host the view owns. Never assign ancestor HTML before unmounting its roots.
- Color comes only from the story. The interface uses the greys of the Entis look in `entis.json`. `Mark` in `components.jsx` is the small round mark for one color or several, and `Colors` the picture at the top of a card. Both draw their stripes with `stripes()`, from the colors the vault’s settings name.
- `useAction()` gives `busy`, `run` and `current`. The ref lock is immediate, including two clicks before a render. The visible busy state spans the caller’s entire action. The hook can return focus to the initiating control on failure. Use `run(async current => { ... })` and check `current()` before any UI continuation. A card can be replaced while its **page** is still current. The hook owns neither the tab write lock nor draft settlement. Use separate hook instances for independent controls.
- `review-controls.jsx` has `ReviewNote`, `UndoBar` and `focusResult`. The parent supplies the original string, lookup, edit callback and optional explicit discard. Native typing writes through synchronously. Serial or message transitions invalidate the field, other keystrokes need no render. A later render reads the draft again. A cleared ref rejects events from an old node. The bar displays the supplied action and leaves its request to the parent.
- `entry-form.jsx` keeps `useEntryPanel`, `useEntryForm` and `EntryFeedback` specific to dated entries. Shared behavior includes matching one slot, local focus, Escape, error association and building the original entry comparison. Ability selection, aliases, availability, milestone grammar and attachment checks stay with their respective editors and writers.

Pass prepared values down and callbacks up. Keep stateful children keyed by logical record, or by editing serial to deliberately start a new interaction. A task can immediately come round again, so each new card uses a fresh key even for the same record. A line index is suitable only within an immutable list that remounts on change. Never use it to recover user work. A local render with unchanged type and key preserves hooks. A fresh root resets every hook, regardless of key. Compute derived values during render. Cache only repeated work with clear dependencies, such as the chosen link preview across note typing. Keep side effects in events or effects. Avoid contexts for a couple of explicit props.

### Worked example 1 · Add a read-only interactive panel

Follow `viewNote` in `pages.jsx`. Include an empty `<div data-roster></div>` in the page template. The complete panel below takes a prepared cast, keeps a local toggle and uses the shared link conventions.

```js
import { useState } from 'preact/hooks';
import { mountRoot } from './components.js';
import { noteUrl } from './shared.js';

/** @param {{people:import('../lib/types.js').CastMember[]}} props */
function Roster({ people }) {
  const [all, expand] = useState(false);
  if (!people.length) return <p>No characters yet.</p>;
  return (
    <section>
      <h2>Characters</h2>
      {people.length > 5 && <button type="button" aria-expanded={all}
        onClick={() => expand(!all)}>{all ? 'Show fewer' : 'Show all'}</button>}
      <ul>{(all ? people : people.slice(0, 5)).map(p => (
        <li key={p.id}><a href={noteUrl(p.id)} data-note={p.id}>{p.title}</a></li>
      ))}</ul>
    </section>
  );
}

/** @param {HTMLElement} root @param {import('./navigation.js').Scope} scope
 * @param {import('../lib/types.js').World} snapshot */
function wireRoster(root, scope, snapshot) {
  const host = root.querySelector('[data-roster]');
  if (!host) throw Error('Missing roster host');
  const show = mountRoot(scope, host);
  show(<Roster people={snapshot.cast.people} />);
}
```

Call `wireRoster(root, scope, world)` synchronously in the winning view's wire function. A plain link participates in history, the leave guard, modified clicks and preview without another click handler. The toggle deliberately resets on page replacement. To retain it across local updates reuse `show` on the same host. To survive full remounts use a logical owner outside the root, with a stated reset point. Never persist private text to accomplish that.

### Worked example 2 · An independently editable panel

For a new single-bullet relationship panel, use the book, `start` and `submit` from the earlier example **only** when the server provides a real rendered scope. Model the panel after `AbilitiesPanel`. Mount independently, pass the displayed target, and initialize state with a lookup of the unique scope and raw within that note. Render Edit only if allowed. On explicit Edit call `start` and key the form by `draft.serial`. Never call create while rendering. For this new panel, leave a missing or ambiguous target's serial unmounted so the router provides copy recovery. Dated forms instead keep the draft visible with a warning when the row disappears but the panel survives. Both approaches keep the original comparison.

The central event handler can live in that form. Here `submit(draft)` is the function above and `done` clears the parent's local selection.

```js
const { busy, run, current } = useAction();
const saveForm = (/** @type {SubmitEvent} */ event) => {
  event.preventDefault();
  return run(async stillHere => {
    if (!draft.open || draft.pending) return;
    await submit(draft);
    if (stillHere() && !draft.open) done();
  });
};
const cancel = () => { if (current() && draft.discard()) done(); };
```

Use a labelled native form with `data-draft`, explicit submit and cancel types, and inert while busy. Update the book immediately on input and request a local render for any preview or feedback change. Associate the alert with the field. Return focus on cancel and defer to position restoration on remount. If Enter is a newline, keep it. An open draft after submit still owns the issue and copyable input, even when an earlier version was committed. Read the save table above before implementing follow-on actions. Never retry from an effect. Test both a missing target and a competing edit after another panel saves.

For a dated entry, follow the actual `AbilityForm` or `MilestoneForm` instead. The hook passes `(edit, fields)` to its submit callback. Recompute validation and the request from **those fields**. A last input followed immediately by native submit may run before the next render. Using a captured render value could save the old text and retire the new version. The regression in `browser/components.spec.js` checks the exact file and both history entries.

### Worked example 3 · Component-owned reads and gestures

Trace `loadDay → readDay → DayPage → LadderChart`. The page loader reads with `scope.signal`, checks the projection and captures the associated model. Only the accepted factory creates the interaction object and mounts. The selected day is an input. The last resolved view is a separate value, which may lag. A layout effect keyed by the day, resolved view, retry attempt and stable owners starts a 120 ms timer. Its cleanup clears that timer and aborts its private controller on a new selection, retry or unmount. Check both that controller and the page after awaiting. A stale failure is as dangerous as a stale success. An operation without cancellation needs an equivalent generation check.

The chart disconnects its ResizeObserver and uses pointer capture with up, cancellation and lost-capture release. The global scheduler rechecks those releases. The effect calls `scope.resume()` on settling or failing. On failure the page identifies the old cards and offers a new read of the selected day. The number field, range, jump buttons and table give keyboard alternatives to dragging. The current day replaces the URL entry. Navigation to another character uses a real anchor. A future timeline should use this split, test Back/Forward and measure chart work separately before moving calculations off-thread.

### Review and interoperability checklist

1. Keep private fields, targets and issues in the tab. Reuse `save` and check both its result and the draft. `redraw:false` makes the caller responsible for what remains visible. After a confirmed verdict and failed publication retire the card and offer a read. After a task choice, re-read the list with `readTasks(scope.signal)`. A failed next read cannot reactivate a completed task.
2. Use `canReplace(host, false)` before a verdict or Undo and `canReplace(host)` before replacing details. Guarded inline edits block replacement. Retained notes can move offscreen. `scope.redrawn()` consumes deferred work only after reconciling the whole local view. It runs recovery against the new DOM. Never call it for a keystroke, spinner or partial panel change.
3. Keep delegated selectors out of Preact actions. Preact handles the verdict, task commands and Undo. Server-rendered task HTML and note Markdown use explicit opaque containers. A review card’s details are made once per keyed card, so busy or field updates leave the existing inline editor intact. Never interpolate raw note text into those HTML sinks. Use JSX text, `esc`, DOM text or field values. Authoritative access and validation stay on the server.
4. Use native controls, labels, enabled states and named alerts. Escape must respect composition and nested editors. Focus new work only on deliberate transitions. Pair heading focus is scheduled once per frame, cancelled on unmount and yielded to a new focus target. Review fields never submit a verdict on Enter. Check empty, refusal, uncertain, saved-with-warning and reader states.
5. All top-level client modules are checked. Keep the flat startup allowlist and restart the server for new files. Share server projections in `lib/types.js`, including note pages, history and structured wall readings. A JSDoc type checks the implementation. JSX checks the props of every component where it’s used, and the attributes and events Preact’s types know. It doesn’t check `data-` attributes or what’s inside `dangerouslySetInnerHTML`. Narrow event targets, validate incoming JSON and run real browser interactions. YAML properties remain open-ended. Neither strict checking nor the browser suite certifies accessibility.
6. Use `npm run test:browser -- components drafts navigation reviews` and `npm run test:all`. See [measurements](BENCHMARKS.md) for the card and typing probes. Check forced layout, extra GETs, retained listeners and the exact snapshot before proposing a new cache or store.

Save feedback: a form shows its own result through `draft.issue`, which says “Not saved” first whenever nothing was written. A control without a form calls `showFailure`. `save()` clears the previous message before sending, so an old “Saved” never covers a newer refusal.
