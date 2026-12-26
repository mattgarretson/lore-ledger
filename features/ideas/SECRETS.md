# Who knows the secret?

**Requires [Scenes](SCENES.md) · Medium · Optional Markdown format**

Read the [shared implementation notes](README.md#implementation-notes) first.

Mira knows who took the clapper. Does Pella know it when she confronts Nilo? Follow what each person was explicitly told, including two reveals on the same day.

## A secret is an ordinary note

```markdown
---
Type: Secret
---
# The missing clapper

Nilo took the clapper.

## Learns
- [[Mira Fen]] -> [[The empty tower]]
- [[Pella Rush]] -> [[A second confession]]
```

Each row pairs a character with a typed scene. Use the same row format under an optional `## Relies on it` heading for moments when a character acts on the fact. A character in the room does not automatically learn anything. A POV choice, backlink or mention proves nothing. Use the [link rules](README.md#links-in-new-properties) and the existing line reader. Parse top-level list items in the named sections only. Ignore code, quotations and child notes. Explain malformed or repeated sections on that secret.

## Read it from either side

- On a secret note, add **Who knows** with a scene picker defaulting to the last scheduled scene. Show **Before this scene** and **Learns here** with evidence links. Put later entries behind **Later reveals**. A character with no earlier evidence says **No earlier reveal recorded**. Avoid claiming ignorance. Keep repeated reveals in the history.
- On a scene, add **Secrets** only if it is referenced. List new reveals and uses. **Check the order** highlights a use whose earliest reveal is later or absent. Link directly to the two scenes and the secret. Same-scene learning and use says **Check within this scene**. A scene participant mismatch is a separate prompt, since someone could learn offstage.
- Support `?at=<scene id>` on the secret note. Use a labeled list and ordinary links on a phone. A collapsed list is a writing convenience. This feature provides no privacy or spoiler protection to readers of the vault.

## Timing rules

Use the scene day first. For two distinct scenes on one day, only distinct explicit Order values establish precedence. Equal or missing order gives **Order unknown**. Never use the index’s alphabetical fallback as proof. A clearly earlier reveal wins over another uncertain one. Unscheduled scenes stay in a separate list. A broken reference never becomes evidence. If no scene is scheduled, show the records and skip the before/after judgment.

Build a reverse index by scene ID from typed secret notes after the scene model is ready. Use a small projection for the open note. Recompute both directions when a scene moves. Keep check counts local. No new sidebar item, magic dependency, mind-reading from prose, forgetting rules or automatic note changes.

## Acceptance

- [ ] In disposable scenes on Day 90 with orders 1, 2 and 3, test a reveal at 2 and uses at 1, 2 and 3. They read respectively as early, same scene and supported.
- [ ] Remove an order, change a day, add an earlier reveal, break a link and move a scene to Unscheduled. Check the result in both directions without rewriting the secret.
- [ ] Test a character present but never told, a reader with no calendar, Back to a selected scene, and a live outside edit. Document both sections with this example.
