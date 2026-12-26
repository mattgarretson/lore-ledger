# Find every passage

**Independent · Medium · Read only**

Read the [shared implementation notes](README.md#implementation-notes) first.

Search currently chooses one best passage per note. When I’m revising the flood bell, I want to read every mention of the bell in context, including three separate paragraphs in one long note.

## From Search

Keep the quick picker and its arrow keys unchanged. With a nonblank query offer **See all passages** after the results, even when the picker found nothing. This opens `/find?q=bell`. Back returns to the original page. The results page has its own search field and two modes.

- **All words in one passage** is the default. Match every whitespace-separated term, case-insensitive substring, in the same indexed block. A title hit plus an unrelated paragraph cannot satisfy a query.
- **Exact phrase** matches a contiguous phrase, ignoring case and collapsing runs of whitespace. Treat punctuation literally. No regular expressions or special query language.

Offer optional folder, Type and tag filters using the browse semantics, combined by intersection. Include subfolders and child tags. Put applied filters and mode in the address. **Clear filters** keeps the words. A blank query asks for text instead of listing the vault.

## Results

Show the number of matching passages and distinct notes. Group by note title then full path in stable order, with passages in source order. Give each passage a heading link, path and highlighted excerpt. A block containing “bell” three times counts once. **Read whole passage** expands the plain text inline. Link to the note top when there is no heading. Use the matching section anchor otherwise. Never promise single-line navigation.

Page by 40 passages, with More and an accessible count. Repeated note headings across batches merge. Keep loaded depth and reading position on Back where possible. A model change restarts the query from a consistent result set, preserving words and filters. Empty results explain the single-passage constraint and offer the other mode. Stack filters on a narrow screen.

## Build and verify

Use `note.blocks` in `lib/search.js`, including the code blocks currently indexed by the wiki. Search ordinary story Markdown only. Exclude Bases, `wiki/`, generated pages, metadata-only and heading-only matches. Reuse the browse predicates in `lib/views.js`. Add `/api/find` with bounded input and pagination. Return plain excerpt segments, heading slug, note ID and block ordinal. Fetch expanded text only against the matching model version. Highlight with text nodes and mark elements. Do not splice raw note text into HTML. Keep `/api/search` scoring and its 25-result default intact.

- [ ] A test note with three “bell” paragraphs and four hits returns three passages. Two terms in separate paragraphs fail here while quick search still finds the note.
- [ ] Test repeated headings, punctuation, Unicode, HTML-like text, a result beyond the first 40, combined filters and a live update between batches.
- [ ] In Chromium, open from Ctrl K, follow a heading and return. Verify Escape and Enter still work in quick search. Check phone layout and measure a common query on a generated large vault before considering a new index.
- [ ] Add a Search manual example. No saved searches or global replacement.
