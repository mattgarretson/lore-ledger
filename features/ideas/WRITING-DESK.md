# Keep references beside the source editor

**Independent · Medium · Local to one tab**

Read the [shared implementation notes](README.md#implementation-notes) first.

While editing Salt Choir, I want to check the height of Bell Quay’s tower, the wording of the receipt and Mira’s motive without leaving the paragraph I’m writing. Hover previews disappear. A small reference panel should stay put.

## Interaction

1. In Edit source, add **References** alongside Wide view. It opens an empty panel with a note search and up to four pinned references. Search uses the existing note results, showing paths for duplicate titles. Filter out generated pages, Bases, the current note and placeholders. Opening a result in the panel doesn’t navigate.
2. Pin a whole note or choose one of its headings. Use heading slugs to distinguish repeated titles. Show the saved passage under the heading through the next heading of equal or higher level. A whole note starts with a short excerpt and **Read more**. Let the writer select and copy visible text normally.
3. Give each pin Expand, Collapse, Remove and **Open in new tab**. Adding the same ID and slug focuses its pin. At four, explain how to free a slot. Closing the panel keeps pins. Do not change the editor width preference or push a history entry.
4. Keep only IDs, slugs and expansion state in tab memory scoped to the current vault identity. Reopen across source visits in the same tab. Hide a self-reference if that note later becomes the editor target. Clear on reload or a vault switch. No storage of draft text, external services or second editable pane.

## Protect the editor

- In `public/editor.js` mount a sibling panel without replacing or reparenting the textarea. Preserve selection range, direction, native undo, scroll, IME composition, revision and dirty state. Closing with Escape returns to the previous selection. When search is open Escape closes search first. Keep Ctrl S routed to its existing owner.
- Wide screens use a separate scrolling column. At narrow widths show a dismissible sheet with visible Close, contained focus and focus restoration. A source conflict takes priority. Suspend the panel and preserve pins while the existing two-version chooser is visible. Never cover save outcomes.
- Use `loadNote` and the preview extraction logic in `public/preview.js` as starting points. Render inert reading content. Strip duplicate IDs, editing targets, forms, task controls and delegated actions. Avoid injecting a second active note tree. Reference links open separately with clear labels, or render as plain text.
- Let a fresh accepted model update an open reference without rebuilding the editor or touching its comparison. Guard late replies after removal. A missing note or heading says what disappeared and offers Remove or Choose again. Prevent ordinary short-name fallback from silently substituting another note. A failed read never blocks typing or saving.

## Acceptance

- [ ] Edit Salt Choir, select a phrase and pin Bell Quay → The tower. Read “Three stories” and return to the same text range. Browser Undo still undoes typing.
- [ ] Change a reference externally, then the edited file. The reference refreshes and the existing conflict workflow still protects both versions. Saving writes only the chosen source.
- [ ] Test a renamed heading, duplicate names, full pin limit, failed load, mobile keyboard dismissal and a pin containing a task. Browsing references makes no writes.
- [ ] Update Editing in the manual. Readers keep normal wiki previews. No new editor access.
