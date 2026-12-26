# Editing and verification

[Implementation brief](../REDESIGN.md) · [Visual system](visual-system.md) · [Screen behavior](screens.md)

## Writing is the critical path

A user may have three open edits, a competing Obsidian change and a recently committed save. The UI must answer four questions. What file am I changing? Has this particular change been saved? Where is the rest of my draft? What would this button undo?

Keep the state ownership in [FRONTEND.md](../../../FRONTEND.md) and all per-action comparison rules in [DEVELOPMENT.md](../../../DEVELOPMENT.md). Do not change save policy to simplify the interface. Keep existing controls discoverable through labels and roles. Preserve behavioral selectors and delegated event boundaries wherever practical.

### Delivery boundaries

- `app.js`, `navigation.js`, `position.js` own navigation, visit and focus. Keep ordinary hrefs, modifier clicks, browser history, hash changes within a page and restoration after a refused Back. Use the existing scope methods. Dispose listeners, timers, observers, pending reads and Preact mounts through their owners. Avoid global redraws on viewport, drawer or theme changes.
- `data.js` and `shared.js` own validated saves, stamped model publication and feedback. Preserve `boot` and `version` consistency, SSE deferral, busy interactions and old-response guards. Preserve one in-flight write per tab. Do not queue a second submission, cancel an in-flight write, accept an unvalidated reply as success or retry a PUT automatically.
- `drafts.js` holds typed, per-editor DraftBooks. Keep the original displayed target and exact comparison fields across redraws. Keep the serial, value, issue, uncertainty and pending submission. A render is not a new editing session. Dispose UI on unmount, release drafts only under the existing confirmed-save, explicit cancel, discard or accepted navigation rules. Review notes that have a longer lifetime retain it.
- No writing text, other versions, private comparisons or copied recovery text in persisted browser storage, URLs, telemetry or extra files. Existing UI preferences and recent IDs may remain. Keep escaping, comment masking and attachment handling. Never inject untrusted Markdown as DOM markup.

## Whole source

[Conflict reference](reference/03-source-conflict.png) · `editor.js`

Use the real textarea as the writing surface. Keep its DOM identity, spellcheck, selected range, cursor, scroll, undo stack where provided by the browser, heading targeting, tab behavior, IME and Ctrl+S. Keep file title and path, state, Save and Close in a compact header. Use a reading-width editor by default, 18 px serif text, generous line height, comfortable padding and a visible focus edge. Allow a wider layout for long Markdown via a simple width toggle without resetting the field or taking over the save controller. Fit short screens and software keyboards. Never hide the caret behind sticky UI.

- Preserve clean follow of outside edits, dirty-source detection, explicit save, navigation guard, disabled busy actions, invalid-text refusal and post-save property warnings. Keep typing possible during a save. If the user types more, a successful response acknowledges the submitted version only. Newer typing remains unsaved.
- For a competing version, name the conflict above both texts. Show **Your draft** and **Other version** together by default. Keep the current editable `data-text` field mounted and the other textarea read-only, selectable and labeled. Use two equal columns when each can be about 400 px or wider, stacked at smaller widths. Use ordinary document scroll to reach the actions on a short screen. Show both choices after the comparison in keyboard order. State explicitly which text each choice replaces. No implicit merge, primary destructive default or silent winner. Keep revision rechecks, including a second outside change. Do not move focus away from someone typing.
- In narrow mode avoid two tiny unreadable text panes. Keep generous text areas and obvious headings. A jump from the warning to the other version and back is appropriate. A comparison can have different wrapping and scroll positions. Never rewrite text to align versions.

## Structured and inline editors

[Refusal reference](reference/07-phone-refusal.png) · `inline-edit.js`, `entry-form.js`, `abilities.js`, `advancement.js`, `status-card.js`, `pages.js`

- **Edit character** reveals structured controls. **Done editing** hides controls under existing rules and never implies a save. Leave mode on after saving a form. If blocked, replace the vague singular message with a count and actionable links or buttons for each blocking draft. Use the active draft metadata for that note and matching `data-draft` hosts. Identify by section and, where available, day or visible label. Distinguish two additions of the same kind. Do not expose raw identifiers. Jump without changing pages or replacing a form. Use the copy recovery UI if the host disappeared. Preserve untouched milestone/ability closing and existing bullet rules.
- Make planned order and “Changes save immediately” visible beside plan buttons. Include the name, ordinal and pressed state. Keep Cast quick edits, protected choices, swaps and current validation behavior. Explain a locked color with visible or associated text. Never silently remove a constraint or change the order to make an edit succeed.
- Use a single inline well under the edited entry. Always show labels, original context, day, approximate flag, variable inputs, optional commentary, exact generated line and Save or Add plus Cancel. Display the correct target file when known. Preserve defaults, conventions, alias/punctuation, attachments, date order, validation, deletion consequences and current explicit confirmations. A preview is not a guarantee of acceptance. The mock refusal illustrates placement. Use real returned reasons without parsing human-readable errors into business rules.
- Keep bullet rows clean when reading. Make tools reachable on hover, focus-within, keyboard and touch. For coarse pointers expose a visible action trigger or wrapping controls. Avoid a hover strip floating over adjacent paragraphs. Keep Edit, Add below, Add sub-bullet, Delete and Add a bullet wherever currently allowed. Keep task vs plain list behavior, nested child confirmation, continued additions, full-source fallbacks, comments and embedded-source limitations. Preserve the original scoped comparison data after redraws.
- Keep existing Enter/Escape semantics per editor. A bullet saves on Enter, Escape cancels the innermost edit first. Review text and source accept newlines. Preserve composition, field focus on opening, relevant heading or trigger on success/close and the user’s newer focus elsewhere. Never use a document-wide Enter shortcut for confirmation.

## Feedback contract

The form owns its result. Give save progress and feedback a named target close to the control. Keep a global status/Undo surface for actions whose initiating control has disappeared, with a safe placement that does not obscure fields, alerts, controls or mobile keyboards. Prefer a reserved status area or in-flow placement. Retire stale success messaging when a new outcome supersedes it. Preserve valid Undo access and the history fallback. Never let an earlier “Saved” obscure a later refusal.

| Actual state | User-facing treatment |
| --- | --- |
| Clean / modified | “No changes” or “Unsaved changes”. Retained review note explicitly says “Draft in this tab”. No autosave implication. |
| Submitting / busy | Scope “Saving…” to the submitted change. Disable duplicate action. If a second write is blocked, explain that it has not been sent. |
| Confirmed saved | Name the change or source. Acknowledge only the submitted draft version. Show available Undo with its real scope. Do not invent an Undo for a no-op. |
| Saved with warning / saved-stale | Lead with “Saved”. Keep the specific recovery or refresh warning. Do not offer an unavailable Undo. A refresh retry reads only. |
| Refused / recovery preparation failed | Start with “Not saved” and the real reason. Keep all input and original target. Associate specific errors where structured data permits, otherwise label the whole form. |
| Changed or missing target | Keep draft and copy access. Show where to check current content. Preserve the existing copy-and-dismiss recovery if placement fails. No silent retargeting. |
| Unconfirmed | “We couldn’t confirm the save. Check the note before trying again.” Input stays available. Preserve uncertainty and any existing explicit confirmation before resubmission. Never report certain failure or trigger an automatic retry. |
| Offline or stale read | Identify what is still being displayed. Show read retry at the affected surface. Separate committed decisions from a failed next-card read. |

Use polite status for routine updates and alerts for actionable failures. Associate errors with their inputs or form. Avoid duplicate announcements, repeated keystroke announcements and focus theft. Always retain the ability to select and copy long messages and drafts.

### Similar controls with different consequences

| Action | Required explanation and behavior |
| --- | --- |
| Task “Another one” | When review notes change, say they will be saved to the item before moving on. Without a change keep the existing skip behavior. No new write merely for a visual transition. |
| Pair “Next pair” | The unsaved note stays in this tab for this source and key. Preserve the explicit discard action. Separate wording and bullet edits must be resolved before switching. |
| Mark reviewed / Put on hold / Back to not reviewed | Preserve notes, verdict validation, pinned card, progress and original comparison. “Undo verdict” restores only the guarded previous verdict and associated review note. |
| Mark done / Don’t care / Reopen | Preserve exact checkbox semantics, review text and restrictions. Reopen changes task state while keeping notes. Keep the finished archive and temporary Reopen behavior distinct. |
| Undo from a save or Recent changes | Explain that it restores an entire note with no redo. Keep the latest eligible change and byte/backup checks. Do not suggest a verdict-only undo or a field-level rollback. |

## Test and inspection plan

Run the existing commands from the project root. On Windows use `npm.cmd` if PowerShell blocks the script. Use the installed project Playwright. Keep the production client and server in the loop. Never route tests to a running personal instance. Use the fixture’s random base URL, `openLive` for competing changes, `wiki.outside` for deterministic external edits, and `reader: true` for the reader origin.

### Minimum behavioral proof

Extend the nearest existing specs with user-visible assertions. Check the real content and focus, and where a write is involved verify actual bytes, published history and affected derived state. Refusals leave bytes and history untouched. Keep all current regression scenarios. Where the intended design changes copy or layout, update selectors with equal or stronger coverage. For example, a source conflict now exposes the other version directly. Replace the former expansion click with assertions for visible selectable text and correct action order.

| Area | Exercise |
| --- | --- |
| `reading.spec.js`, `navigation.spec.js` | First visit and recently viewed order. Toggle rail with an open draft. Expand nested folders. Follow “the old pier” from Salt Choir to Bell Quay’s Low tide, return, search and dismiss. Confirm same-page anchor, Back refusal, Forward, scroll, document focus and live update behavior. |
| `characters.spec.js`, `drafts.spec.js`, `components.spec.js` | Pella’s Orange/Yellow plan, add Green and swap, refuse Yellow first on Day 40, keep commentary, choose Orange and save. Check error remains readable immediately after a success. Open Mira’s Wicklight and Day 12 drafts simultaneously. Done editing identifies both. Jump to each, save one and verify the other draft, serial, caret and value survive. |
| `bullets.spec.js`, `editor.spec.js` | Keyboard and coarse-pointer tools, nested additions, ambiguous/stale target, confirmed deletion, repeated submits, Ctrl+S and newer typing, clean/dirty outside updates, both source conflict choices and a further competing change. Keep full-file Undo checks. |
| Colors / Cast | Compare Mira and Senn. Confirm Pella’s planned colors differ from her current state. Pan narrow tables without losing names. Exercise list filter, mirrored grid, modified click, bookmarked panel, Escape to correct visible trigger, active bullet guard, changed filters and live redraw. Include duplicate initials and long names. |
| On a day | Step between 174 and 180. Idra’s step remains 10 and the acquisition appears only on 180. Reload directly. Test Day 0, a quiet day, shared and approximate events, unresolved/undated cases, drag stability, slow requests and failed-day retry. Keep chart table and full character data. |
| `reviews.spec.js`, `reliability.spec.js` | Compare both Next behaviors with changed notes. Check verdict Undo, task Reopen, read-only reviews, failed next-card read, stale target, recovery unavailable, unconfirmed reply and saved-with-refresh-failure. Resizing cannot submit or destroy a draft. |

### Commands and visual acceptance

1. Run `npm run check`. During implementation run affected specs, e.g. `npm run test:browser -- reading.spec.js navigation.spec.js`. Use `npm test` for strict checks and the Node suite. Inspect failures and retained traces before the next Playwright run cleans its folder.
2. Use a fresh Salt Choir world for each test. Include a separate `problems()` world, missing/unreadable target, long synthetic writing, empty note, empty/no-magic vault and an unwritten link. Inspect all major routes in light and dark Chromium. Check 1440×960, 1366×844, approximately 1024, tablet, touch 390×844 and 320×720. Exercise actual read-only access and a narrow writable context separately. Check 200% zoom, keyboard only, touch without hover, reduced motion and forced colors. Inspect focus order, accessible names, contrast, selection and live announcements. Be explicit if hardware or a screen reader is unavailable.
3. Keep the existing seven Windows comparisons in `browser/visual.spec.js` and the cross-platform overflow assertions. Add deterministic coverage for a true phone reader, panned tables, list and selected pair panel, day event, source comparison, multi-draft navigation and refusal after quick success. Pin time-sensitive input and data in fixtures. Do not mask UI, lower thresholds, remove coverage, skip failures or copy the design references into test baselines.
4. Run `npm run test:browser -- visual.spec.js`. Inspect actual, expected and diff images. Distinguish intended layout changes from clipping, reflow, focus loss or missing content. On Windows only, after inspecting expected changes, run `npm run test:browser -- visual.spec.js --update-snapshots` for the reviewed suite. Inspect each changed PNG, then rerun without the update flag. If Windows is unavailable leave its baselines untouched and report the exact remaining check.
5. Finish with `npm run test:all`. Inspect counts, skips, console errors and the final Git diff. Update [README.md](../../../README.md) for visible behavior and [FRONTEND.md](../../../FRONTEND.md) for changed view ownership or lifecycle conventions. Keep generated scratch files, traces and temporary vaults out of the change set. Provide output paths to final synthetic screenshots with the completion report.

### Final visual review

- At 390 px Mira’s first sentence is visible without scrolling in the normal fixture. Critical alerts take priority. A name or value can wrap without crossing a control. Mobile tables preserve identity. No document-level horizontal overflow at 320.
- At desktop widths, a writer can read a paragraph, inspect adjacent evidence and return without closing panels unnecessarily. Matrix and table pages comfortably use the wider workspace. A long note and a long editor remain readable after the first screen.
- Every icon or abbreviated control has a discoverable purpose. No required action depends on hover, hue or a pixel-precise click. There is an intentional visual difference between navigation, a filter, an immediate write and a draft.
- Every save state can be understood without relying on a transient toast. Unsaved text remains copyable, and no hidden editor is the only way to resolve a blocked action.
