# See what Undo would restore

**Independent · Medium · Local preview of an existing action**

Read the [shared implementation notes](README.md#implementation-notes) first.

Undo restores the entire note. Before I undo a change labeled “Edited: …”, let me check what else that would put back, including an indented review or a property.

## Recent changes

For each currently undoable entry add **Preview Undo** beside the existing button. Open one inline comparison at a time. Its title names the note and the time of the save. Use a single stacked diff in the direction **Current file → After Undo**. Label removed and restored lines with words or symbols as well as color. Include line numbers, three lines of surrounding context and **Show unchanged lines**. Wrap long Markdown without hiding indentation. Show YAML, blank lines and the final newline accurately.

Keep the existing Undo button and the short-lived Undo notice. Preview is optional. No restore from the preview itself, partial reversions, older-version browser or preview of Redo. Close returns focus to the trigger. Readers cannot see previews or fetch their contents.

## A trustworthy comparison

1. Add a loopback-only read, for example the optional GET handler on `/api/undo?change=…` in `lib/actions.js`. Preserve the existing PUT behavior. Use the same local access checks as source reads. Accept only a valid history entry name. Never take a file path, recovery filename or note ID from the client. Keep the response out of caches.
2. In `lib/vault.js` share the eligibility check with `undoChange` inside `withFile`. Verify the note identity, path, latest eligible record, revision and `history.verifiedCopy`. Refuse stale, missing, corrupt or ambiguous history using the same safeguards as Undo. Never call the replacement or history removal paths for a preview. Return only the requested comparison.
3. Use `decodeSource` for text and separately report a changed BOM or line endings, including mixed endings where relevant. For unreadable text show **Can’t preview this file**. Bound work and response size. Above 512 KiB per side or a line comparison budget, give a size summary and say the full preview is unavailable. Never present a truncated change as complete.
4. Add the panel to `viewChanges` in `public/pages.jsx`. Render source as escaped text. Cancel on close and discard late responses. Invalidate the comparison on live updates, a completed save or Undo. If the file has changed show **This preview is out of date**. The actual Undo always rechecks the file and history even if a preview just succeeded.

## Acceptance

- [ ] Test a bullet with children, a YAML reorder, repeated lines, mixed endings, UTF-8 BOM, a missing final newline and literal HTML. The indicated restored side matches the real Undo result.
- [ ] Previewing twice changes neither bytes nor history. Test a stale edit between preview and Undo, repeated identical revisions, corrupt copies, invalid names and an oversized file.
- [ ] Browser-test two tabs, keyboard close, phone-width wrapping and a reader request denied server-side. Preserve a usable Undo when only diff rendering fails.
- [ ] Document under Undoing a change. Use disposable history only.
