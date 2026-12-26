# Write a relationship from Cast

**Independent · Medium · Writes one existing Markdown note**

Read the [shared implementation notes](README.md#implementation-notes) first.

I’ve decided why Nilo and Senn keep meeting. Let me write their connection once, right where Cast shows the gap, and see it on both character pages.

## Workflow

1. On an unwritten pair in Cast offer **Write a connection** when editing is available. If [relationship leads](RELATIONSHIP-LEADS.md) exists, offer the same action there. Neither feature requires the other.
2. Choose an existing non-character story note with exactly one level-two **Ties** heading. Show full paths. Exclude settings, Bases, notes with broken frontmatter and unsupported section layouts. If there’s no destination, explain how to add the heading in Obsidian or Edit source. Never choose a destination silently.
3. Show the two names, destination and a one-line field. Preview the exact Markdown. Use a recognized unambiguous name for each person in Cast order. In the practice world the writer could add the following to Quiet Guild.

```markdown
- **Nilo Quill & Senn Vale:** They meet at low tide to count the cut ropes.
```

4. Save once. Show the source link and normal Undo feedback. Refresh the matrix, the gap count and both relationship sections. On refusal keep the draft and offer copy recovery. If the pair is no longer a gap, show the new evidence and leave the draft available to copy. Cancel writes nothing. Stack the preview on a narrow screen.

## One safe write

- Reuse `LABEL_BULLET` and the actual name resolution in `lib/cast.js`. Extract the pair-label reader so preview and write can verify that the exact label resolves back to these two distinct IDs. Reject ambiguous terms, formatting that splits a label, unsupported names or blank/multiline text. Never guess the person from display order.
- V1 accepts an empty Ties section or a flat list of same-style dash bullets, with optional surrounding blank lines. Insert after its last item or under the empty heading, before the next heading. Refuse nested content, duplicate sections, code, mixed prose, checkboxes or unclear boundaries. Preserve the rest of the file and its final newline. Do not append to both character files.
- Add a typed draft, a validated `/api/relationship` action and an edit through `rewriteBody` and `vault.editFile`. Capture destination ID, exact original section and boundaries or source revision, both person IDs and label terms at form open. Check the current published pair and labels again and compare the destination against fresh queued bytes. Reject a new matching relationship in the destination. A concurrent write to a different file can still introduce a second source. Keep both passages, with no attempt at cross-file rollback.
- Follow the editor checklist in DEVELOPMENT and FRONTEND for remounts, one pending submission, recovery, post-commit warnings and uncertain outcomes. Never retry automatically.

## Acceptance

- [ ] The example takes Salt Choir from 51 to 50 gaps. Both pages link to the same Quiet Guild bullet. Undo restores the original bytes and 51 gaps.
- [ ] Node tests cover BOM, CRLF, no final newline, a following heading, ambiguous names, a changed destination and malformed sections. Refusals leave history and bytes untouched.
- [ ] Browser-test double submit, two tabs, navigation with a draft, live closure of the gap, saved-with-warning and a reader with no control or write access. Document the supported layout.
