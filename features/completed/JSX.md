# Moving to JSX, with a build step

Archived in December 2026. All of it is done. How the build works now is in [DEVELOPMENT.md](../../DEVELOPMENT.md).

**No change to what the wiki looks like or does**

The pages are drawn with Preact and `htm`, which puts markup in template strings: `` html`<b>${name}</b>` ``. This moves them to JSX: `<b>{name}</b>`. Browsers can’t run JSX, so it needs a build step.

**What it’s for:** the type checker can’t see inside template strings. With JSX it checks every prop passed to every component. Editors also highlight, complete and rename inside it. The pages won’t get faster.

## Rehearsal

The whole move was tried on a throwaway copy in December 2026, on Linux with Node 24 and esbuild 0.28.2.

- 17 of the 34 browser scripts use `htm`. All 17 converted.
- All 235 browser tests passed with the build alone, and after each of the six groups below. **A half-moved app works,** so it’s safe to stop after any file.
- The HTML of 230 views (115 each at desktop and phone width) matched the original. The only difference was the order of Recently edited, which also varies between two runs of the original.
- 514 of 516 Node tests passed. The other two check how the source files are laid out, and are covered below.
- The type checker found 34 problems, none of them a visible bug. 30 are one-word fixes. The other four need a small check for a missing value.

The Windows reference screenshots and `.bat` files couldn’t be tried there. Check both on Windows.

## How the build works

**The server builds when it starts and keeps the result in memory.** There’s no command to remember and no `dist` folder.

- **One file in, one file out.** `public/cast.jsx` is served at `/cast.js`. No bundling. Browser tests import `/data.js` and expect the same copy the page is using, and the live-updates worker needs its own address. Bundling would complicate both, and gains little when the server is on the same computer.
- **Why not a `dist` folder:** double-clicking `Start Wiki.bat` after an update could run an old build. The personal wiki, the demo and the tests can also run at once from this folder, and would write over each other.
- **Saving a file and reloading still works.** The server compares the file’s date and size on each request, and builds it again if it changed. The rehearsal built all 17 in about 0.13 s.
- **A typo at startup** stops the server and names the file and line. A typo while it’s running should print the same message in the server window and fail that one script.
- **Tool:** `esbuild`, in `dependencies` and not `devDependencies`, because the launchers install with `--omit=dev`. TypeScript stays as the checker only.

## Rules for every file

1. Rename `name.js` to `name.jsx`. **Leave every import as `./name.js`.** That’s the address it’s served at, and the type checker finds the `.jsx` by itself.
2. Remove `import { html } from 'htm/preact'`. Nothing replaces it.
3. Convert the markup:

| htm | JSX |
| --- | --- |
| `` html`<p>…</p>` `` | `<p>…</p>`, in parentheses if it’s more than one line |
| `${value}` | `{value}` |
| `class=${x}` | `class={x}`. Keep `class` and `for`. Preact doesn’t need `className`. |
| `<${Fold} id=${x}>…<//>` | `<Fold id={x}>…</Fold>` |
| `...${props}` | `{...props}` |
| Several elements side by side | `<>…</>` |
| `${/* a comment */ ''}` | `{/* a comment */}` |

4. Fix what the type checker finds:

| Found | Change to |
| --- | --- |
| `tabindex="-1"`, `rows="2"` | `tabindex={-1}`, `rows={2}` |
| `spellcheck="true"` | `spellcheck={true}` |
| `aria-pressed={String(on)}`, `aria-busy={String(busy)}` | `aria-pressed={on}`, `aria-busy={busy}`. Preact still writes `"false"` for these. |
| `: null` on an attribute | `: undefined` |

5. **Change nothing else in the same step.** No tidying, renaming or new wording, so any difference is a mistake.
6. Leave `dangerouslySetInnerHTML`, `data-` attributes, keys and refs exactly as they are. Editing, draft recovery and scroll position find things by them.
7. Keep spaces that sit on the same line as markup, such as `</b> text`. Both drop spaces around a line break, so don’t move words onto a new line.

After each file, run `npm run check` and the browser tests listed for its group. After each group, run `npm run test:all`.

## Step 1 · Add the build, convert nothing

`htm` keeps working throughout, so this can be finished and used by itself.

| File | Change |
| --- | --- |
| `package.json`, `package-lock.json` | Add `esbuild` to `dependencies`. Keep `htm` for now. |
| `lib/client.js` (new) | Build one `.jsx` file and remember it by date and size. Build them all at startup. Use esbuild’s `jsx: 'automatic'` with `jsxImportSource: 'preact'`, and an inline source map so browser errors point at the real line. |
| `lib/app.js` | Build everything at startup. Serve `/x.js` from `x.jsx` when there is one. Don’t serve `.jsx` files themselves. Stop if both `x.js` and `x.jsx` exist. Add `/vendor/preact-jsx-runtime.js` to `VENDOR`, from `preact/jsx-runtime/dist/jsxRuntime.mjs`. |
| `public/index.html` | Add `preact/jsx-runtime` to the import map. |
| `tsconfig.client.json` | Add `"jsx": "react-jsx"`, `"jsxImportSource": "preact"` and `public/*.jsx`. |
| `Start Wiki.bat`, `Start Demo.bat` | **Check for `node_modules\esbuild` in place of `node_modules`.** They only install when that folder is missing, so an existing copy would never get esbuild and wouldn’t start. |
| `test/review.test.js` | Both script tests list only `.js` files. Make them include `.jsx`, and treat an import of `./x.js` as either. |
| `test/milestones.test.js` | Add the new vendor file to the list it checks. |
| `test/client.test.js` (new) | A `.jsx` file is served as a script, a changed file is built again, a typo names its file, and the `.jsx` address doesn’t give out the source. |

**Done when** `npm run test:all` passes, and on Windows both `.bat` files start from a copy whose `node_modules` was installed before this step.

## Step 2 · Convert the pages, one file at a time

Shared pieces go first and the biggest page goes last. “Templates” is how many `` html` `` there are. “Type fixes” is what the rehearsal found.

| # | File | Templates | Type fixes | Watch for |
| ---: | --- | ---: | ---: | --- |
| | **Group A · The smallest one, to prove the build** | | | `reviews`, `review`, `work` |
| 1 | `review-controls` | 5 | 0 | |
| | **Group B · Shared pieces** | | | `components`, `characters`, `colors` |
| 2 | `components` | 15 | 1 | Nearly every page uses it |
| 3 | `world-components` | 43 | 2 | |
| 4 | `entry-form` | 6 | 0 | |
| | **Group C · Character panels** | | | `characters`, `ability-parts`, `drafts` |
| 5 | `advancement` | 38 | 2 | |
| 6 | `ability-parts` | 40 | 2 | |
| 7 | `abilities` | 50 | 5 | Three fixes are in `Needs`, where a color might be missing |
| 8 | `status-card` | 23 | 1 | |
| | **Group D · World pages** | | | `colors`, `cast-day`, `bullets` |
| 9 | `decisions` | 17 | 1 | A status’s `openTitle` might be missing |
| 10 | `combo` | 51 | 3 | The pair wording form is edited by `inline-edit.js` |
| 11 | `colors` | 40 | 3 | |
| 12 | `cast` | 45 | 0 | **Details** is opened by changing its attribute, on purpose. Keep that comment. |
| | **Group E · Pages with their own state** | | | `cast-day`, `reviews`, `review`, `new-note` |
| 13 | `day` | 40 | 0 | The chart, including dragging it |
| 14 | `review` | 13 | 3 | |
| 15 | `triage` | 24 | 2 | |
| 16 | `new-note` | 31 | 6 | |
| | **Group F · The big one** | | | Everything |
| 17 | `pages` | 136 | 3 | Holds the note, Overview and Open items pages. Has the only `...${props}`. |

The last column of each group row names the browser tests to run, such as `npm run test:browser -- colors cast-day bullets`.

## Files that stay as they are

None of these 17 use `htm`, so they stay `.js` and are served as written.

- **No markup:** `calendar`, `data`, `draft-labels`, `drafts`, `edit-mode`, `live-worker`, `navigation`, `position`. Node tests import `data`, `drafts` and `navigation` straight from `public/`, along with `shared` below, which is another reason to leave them.
- **Plain HTML strings or direct page changes:** `app`, `draft-recovery`, `editor`, `inline-edit`, `palette`, `preview`, `shared`, `sidebar`, `world-parts`. Moving these would be a rewrite, with real risk to editing and drafts. Decide on any of them separately, when there’s another reason to change it.

`lib/`, `dev/` and `server.js` have no markup. Only the `lib` changes in step 1 are needed.

## Step 3 · Remove htm

Only once all 17 are done, and `grep -rn "htm/preact" public` finds nothing.

| File | Change |
| --- | --- |
| `package.json`, `package-lock.json` | Remove `htm`. |
| `lib/app.js` | Remove both `htm` lines from `VENDOR`. |
| `public/index.html` | Remove both `htm` lines from the import map. |
| `test/milestones.test.js` | Check for Preact and its JSX runtime, and rename the test. |
| `CLAUDE.md` | The Stack section and the note about restarting for new files. |
| `DEVELOPMENT.md` | “There is no build step”, the type checking notes and the browser modules section. |
| `FRONTEND.md` | The worked examples that use `` html` ``, and file names that are now `.jsx`. |
| `README.md` | “Interactive panels” says there’s no build step, and nearby lines name files that are now `.jsx`. |

Leave the archived specs alone. They describe how things were.

## Finished when

- [x] `npm run test:all` passes with nothing skipped and no type checks turned off.
- [x] The Windows reference screenshots pass **without being updated**.
- [x] The rendered HTML of every page matches the version from before step 1, on the practice wiki, at desktop and phone width.
- [x] Both `.bat` files start from an old copy and from a fresh one.
- [x] `npm run benchmark:browser` shows no real slowdown against a run from before step 1.

## If something goes wrong

Commit after step 1, after each file and after step 3. Every one of those is a working app, so going back is undoing one commit.
