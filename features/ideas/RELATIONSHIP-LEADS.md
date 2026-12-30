# Which relationship should I write next?

**Independent · Small · Read only**

Read the [shared implementation notes](README.md#implementation-notes) first.

Salt Choir has 11 people and 51 unwritten pairings. Pick Nilo and the wiki can already suggest Senn through Mira. Show the two passages behind that suggestion so I can decide whether they have a reason to meet.

## Interaction

Open **Find a connection** in Cast’s Relationships area or from the unwritten relationships section of Open items. Use `/connections?person=…` with a single character picker. No selection shows a short explanation and the picker. Remember the chosen full note ID in the address.

1. Show candidates from that person’s existing **Not written yet** pairs. Put those with the most shared contacts first, breaking ties by Cast order. Keep the rest in **No shared contacts**. No relationship at all is a valid starting point.
2. Each row says who connects them, for example **Nilo Quill → Mira Fen → Senn Vale**. Provide a text equivalent, ordinary links and an expandable **Read both sides**. For each contact, show the two existing passages with source note and section. Start with one passage per side and let the reader expand the others. Multiple quotes about Mira still count as a single shared person.
3. Give the writer a question such as “What would Mira tell Nilo about Senn?” Label it **Writing prompt**. Keep the direction of the question independent of who wrote the source passage. Never infer that two people met, are friends or share a secret.
4. Let **Focus on Senn** swap the starting person and push a history entry. Back restores Nilo and the expanded evidence. At phone width stack the two sources with both people named. If all pairs are written, link back to the person’s existing relationships.

## Implementation

Use `world.cast` in `public/data.js` and the shapes returned by `lib/cast.js`. Build an undirected adjacency map keyed by ID once per accepted model. Intersect the selected person’s neighbors with each gap partner’s neighbors. Exclude self, direct ties and duplicates. No new API, note format, graph library, magic dependency or scoring for shared properties.

Add a route in `public/app.js` with Cast highlighted. Reuse `public/cast.jsx` source rendering. Render evidence only for expanded rows. On a live update recompute from the new model. If a visible gap closed, announce that the relationship is now written and link to its sources. If the focus note disappeared, keep the picker and clear the results.

## Acceptance

- [ ] In the demo Nilo and Senn have Mira in common. Nilo and Pella are already connected and never show as a gap. The original Cast grid and Open items count remain intact.
- [ ] Test a diamond of contacts, multiple sources, disconnected people, identical display names and a vault without magic. Count unique common IDs.
- [ ] Browser-test the two source links, keyboard expansion, focus changes, Back and a live edit that closes a gap. The phone reader has the same evidence.
- [ ] Add a Cast manual example. [Writing a relationship](RELATIONSHIP-NOTE.md) is an optional, separate feature.
