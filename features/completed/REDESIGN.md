# Lore Ledger | Full redesign brief for Claude Code

> **Completed in December 2026.** This archive preserves the original brief, design references and verification checklist.

Implement the redesign in the existing repository, one approved checkpoint at a time. Start with the references and baseline. For each implementation checkpoint, change the working application, run the tests, inspect the results in Chromium and correct problems within that checkpoint. **Stop for the owner's explicit approval before starting the next checkpoint.** Keep the work local. Leave commits, pushes and deployment to the owner unless separately requested.

## The product decision

Build an expert tool for one author maintaining a complicated fictional world. The organizing principle is **continuity**. The author should be able to answer “Could she do this yet?”, follow the answer back to the sentence that established it, correct that sentence, and get back to writing without losing context.

Use the **Continuity Desk** approach to navigation, density and comparison with the **Annotated Edition** approach to prose. The result has one identity across both themes. Use warm ivory, charcoal ink, deep teal, precise tables, short section labels, serif titles and comfortable writing. Let the configurable magic colors carry the visual personality. A small ordered set of colored strokes beside the vault name is enough branding. This supersedes the exploratory designs. Do not build a theme selector for those concepts.

A returning author should see where they left off. A character is a person first, with a legible record of their powers. A day is meaningful even when a step chart stays flat. The difference between a planned color, a recorded event and a current capability must always be explicit. A phone reader should be able to answer the same questions. Writing availability comes exclusively from the server.

## Read before changing files

1. Read [CLAUDE.md](../../CLAUDE.md), [DEVELOPMENT.md](../../DEVELOPMENT.md) and [FRONTEND.md](../../FRONTEND.md). Use [README.md](../../README.md) as the current behavior and note-format contract. Inspect the relevant implementation and tests before editing each area.
2. Read all three companion documents. [Visual system](redesign/visual-system.md) defines the design. [Screens](redesign/screens.md) defines every route. [Editing and verification](redesign/editing-and-verification.md) defines interaction and acceptance requirements.
3. Open the eight PNGs linked below. These are original design targets using synthetic Salt Choir content. They are **not** current screenshots, executable mockups, fixture files or golden test baselines. Match proportions, information order, typography, controls and density. The written spec and real data determine behavior and completeness. The images show selected viewport states. Keep fields, context, actions and sections outside the crop or absent in a sample. Never hardcode displayed names, numbers, dates, colors, excerpts, ordering, or DEMO. Never use the PNGs as UI assets.

| Target | What to reproduce |
| --- | --- |
| [Character · 1440](redesign/reference/01-character.png) | Default desktop shell, one reading column, compact evidence, property rail |
| [On a day · 1440](redesign/reference/02-day.png) | Dark theme, day controls, event explanation, chart density |
| [Source conflict · 1440](redesign/reference/03-source-conflict.png) | Compare live draft and disk text before acting |
| [Overview · 1440](redesign/reference/04-overview.png) | Recently viewed work, index and right-hand utility column |
| [Phone reader · 390](redesign/reference/05-phone-reader.png) | Read-only note, facts and first paragraph, mobile rhythm |
| [Phone Colors · 390](redesign/reference/06-phone-pairs.png) | Compact color index, named pair list filtered to Red |
| [Phone-sized editor · 390](redesign/reference/07-phone-refusal.png) | Writable loopback at narrow width, preserved input after refusal |
| [Cast · 1440](redesign/reference/08-cast.png) | Aligned plan, current state and relationships. Mira’s row shows hover or keyboard focus within |

## Fixed scope and safety

- **Never read, copy, open, test or write the configured personal vault.** Do not read or change `config.json`, start the personal server, visit existing tabs, or use `Start Wiki.bat`, `npm start` or `node server.js`. Leave existing demo directories, locks and servers alone. Use fresh, disposable `browser/fixtures.js` or `test/helpers.js` servers on ephemeral loopback ports, with `world()`, `settings` and `demo: true` from the practice conventions. Use `problems()` separately. Confirm DEMO before manual editing. Use the reader fixture for LAN behavior. Teardown even on failure.
- Preserve existing features, Markdown and YAML, parser and ladder semantics, routes, anchors, bookmarks, contextual links, permissions, client validators, recovery and file integrity. Do not introduce writes, autosave, sync, draft persistence, a rich-text editor, a separate app, a new framework, a build step, remote assets, analytics or external services. No general engineering audit. No new Timeline page, which comes after the redesign. See the existing [roadmap](../../PLAN.md) for context only.
- Work in the current browser modules. Keep templates for lists and Markdown, Preact + htm for existing controlled regions and the actual source textarea under its DOM controller. Reuse CSS tokens and semantic helpers. Keep direct serving, strict checked JSDoc and no new dependencies. If adding public files, use top-level `public/` files and restart only your own disposable server. The server indexes public files on startup. Check type coverage.
- Use existing published data. The requested day summary can use the matching magic snapshot. No new API, duplicate parsing or per-row note fetches are needed. Keep the server write path and security checks intact. If a design detail conflicts with a safety contract, preserve safety and solve the design another way. Report any actual conflict.
- Keep user changes and unrelated work intact. Inspect the working tree first. Work incrementally. Keep each phase runnable. If interrupted, leave a short local handoff with completed steps, outstanding issues, exact commands and results, and next step. Do not use project notes as scratch space.

## Approval checkpoints

Each row is a stopping point. Approval covers only the next row. A request for adjustments stays within the current row. After a restart, check the latest handoff and the owner's messages before resuming.

- Before editing, check the working tree and preserve the last reviewed state. Keep a local recovery copy of the files this checkpoint will touch, including any uncommitted work. Record new files separately. Keep recovery material outside the test runner's output and out of Git. Never reset the whole tree.
- Work in small runnable steps. If the remaining time is tight, finish and verify the current step, then stop. Leave a local handoff with the exact stopping point, changed files, commands, results, known issues and next step.
- At each stop, report what changed, the checks and skips, any remaining risks and what comes next. Include before and after images for visible changes. Wait for explicit approval even when all checks pass.

| Checkpoint | Deliverable | Check before review |
| --- | --- | --- |
| 0 | Establish the baseline with disposable fixtures. Inspect existing Windows screenshots and capture the main routes at 1440 and 390. Record any pre-existing failures. | Distinguish existing failures from design changes. Keep evidence outside Playwright’s auto-cleaned results directory. |
| 1A | Shared colors, typography, spacing, controls and focus in both themes | Contrast, saved theme, keyboard focus, zoom and 320 px fit |
| 1B | Page frame, navigation rail and phone drawer | Resize with a draft open, focus return, history and source tree |
| 1C | Search and link previews | Keyboard entry and dismissal, touch, heading targets and stale results |
| 2A | Overview and indexes | First visit, recent order, filters and empty lists |
| 2B | Ordinary and special notes, outline and property rail | Long note, aliases, headings, embeds and read-only access |
| 2C | Character reading and latest standing | First paragraph on phones, abilities, ordered evidence and anchors |
| 2D | Source editor and conflict comparison | Two tabs, newer typing, focus and both conflict choices |
| 3A | Character edit mode and draft navigation | Concurrent drafts, jump targets, caret and save isolation |
| 3B | Inline and bullet editing | Touch, keyboard, stale targets, nested items and deletion |
| 3C | Save feedback and recovery | Refusal, unconfirmed save, committed warning and copy recovery |
| 4A | Cast and relationships | Color order, permissions, pinned names and narrow tables |
| 4B | Colors grid, list and pair panel | Filters, bookmarks, draft guards and focus return |
| 4C | Color, pair and triple details | Source passages, verdicts, holders and editing actions |
| 4D | On a day | Ability-only event, Day 0, dragging, slow and failed reads |
| 5A | Open items, decisions and pair review | Faults, filters, verdict drafts and Undo verdict |
| 5B | Random item and Finished | Task notes, skip, Reopen and failed next item |
| 5C | Notes to write and Recent changes | Missing targets, whole-note Undo, warnings and empty states |
| 6 | Finish responsive and accessibility review, tests, Windows visual comparisons and documentation. | Full acceptance checklist in the verification document |

Tests for an affected area accompany the change. A screenshot difference is a prompt for visual inspection. Do not replace baselines until the result is intentional and the interaction checks pass.

## Definition of done

The actual app has one coherent design on every route. Both themes, reader access, editable narrow windows, keyboard and pointer paths have been exercised. All writing protections and derived views still work. Existing regression coverage is retained, new behavior has tests, and all runnable checks pass. Update the manual and the frontend guide to describe changes. Deliver a concise report with modified areas, test totals and skips, any unverified platform, and paths to actual before/after screenshots for review. If genuinely blocked, distinguish the remaining work from completed work. No claim of completion based solely on CSS, a preview, or passing snapshots.
