# Why didn’t this name link?

**Independent · Medium · Read only**

Read the [shared implementation notes](README.md#implementation-notes) first.

When two notes claim “Haze”, the wiki quietly stops linking it in prose. A short wikilink can still open one of two files called Fog. Show exactly what happened and what I can write to remove doubt.

## The page

Add **Check names** next to the explanation on Notes to write, plus a link from Overview’s Work section that remains available when no notes are missing. `/names` starts with **Shared names** and a filter by name or note path.

1. **Shared names** lists a term claimed by two or more distinct notes after the normal eligibility checks. Show each path and the source of its claim, such as filename, first heading, aliases, configured property, or display text from a link. Explain that automatic mentions are suppressed.
2. **Same filename** lists collisions in the ordinary short-link lookup. Show the actual winner of `[[Fog]]` and the other candidates. Offer selectable full-path examples for each one. Distinguish an exact root match from a fallback. Do not imply every current link is wrong.
3. **Check a name** accepts one exact spelling and explains how the mention builder treats that candidate. Show the active target or the reason it was skipped, such as also appearing in lowercase, being too short, or having no qualifying source. Explain that an explicit alias can override the common-word rule but cannot settle competing aliases. Keep typed lookups transient.

Within a section, identical claims by one ID count once. Show all contributing source kinds on its row. Link to the note and use plain selectable text for suggested links, suppressing unsafe suggestions that would not round-trip. On a phone keep long paths fully readable. The empty state explains how automatic mentions differ from explicit links.

## Implementation

Refactor candidate collection inside `Vault.buildMentions` in `lib/vault.js` so the same decision code can explain itself. Preserve case, deduplication, current length and character checks, explicit alias precedence, `wiki/` exclusions and lowercase-word detection. Keep diagnostics available even when the resulting matcher is null. Use `byName`, `byPath` and `resolveId` to report explicit lookup results. Never change the winner or any rendered reference.

Expose compact collision summaries on demand in a checked read. Do not send the entire vocabulary or every mention in the initial model. Restrict explanations to eligible story notes and describe excluded targets generically where needed. Live edits must refresh the visible result. No automatic relinking, renaming, alias writing or increase to Needs fixing.

## Acceptance

- [ ] Use disposable `problems()` from `dev/world.js`. Both Fog files claim Haze. Haze has no automatic target. Both full paths are offered for Fog, with the existing resolver’s chosen short target labeled.
- [ ] Removing one alias activates the remaining one after refresh. A title and alias on the same note do not create a conflict. Verify lowercase suppression, a forced alias and an all-conflict vault.
- [ ] Extend `test/mentions.test.js` and verify search, ordinary links and relationship results before and after the refactor. Browser-test the empty missing-notes case, live correction and keyboard access. Document under How names link themselves.
