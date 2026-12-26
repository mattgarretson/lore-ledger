# Check a scene against the cast

**Requires [Scenes](SCENES.md) and [Ability readiness](ABILITY-READINESS.md) · Medium · Read only**

Read the [shared implementation notes](README.md#implementation-notes) first.

A scene can move twenty days earlier while its characters’ notes stay put. I want to see which actions in that scene need another look, with the exact line that explains why.

## Mark an action deliberately

In a typed scene, use an optional level-two heading and top-level bullets. The arrow is the literal ASCII pair `->`. Text after the second link is an optional description, displayed as plain text.

```markdown
## Powers used

- [[Idra Sole]] -> [[Second Sunrise]] Lights the bay.
- [[Mira Fen|Mira]] -> [[Humming Coal]]
```

Honor the ordinary list markers, aliases and [link rules](README.md#links-in-new-properties). Only parse this section through the next heading of level two or higher. Ignore nested comments, code, blockquotes and deeper subsections. Flag duplicate sections or a malformed top-level row locally. Repeated uses are separate acts. Ordinary mentions of an ability carry no claim that someone performed it.

## The check

On the scene, under the cast strip, show **Powers used** with a count and a result per action. Keep the actual Markdown readable and editable. Show the derived result once, with links to both notes and the day. Calculate at end of day. Never infer within-day timing from scene order.

| Evidence | What to say |
| --- | --- |
| Missing day, unresolved actor or ability, broken rules or conflicting entries | Can’t check · explain which input is missing |
| Requirements fail that day | Show the actual blocking reason, with the first eligible day when known |
| Eligible but learned later | Recorded later · give the written day |
| Eligible with no entry | Could learn it · no entry on their sheet |
| Eligible with undated entry | Learning day unknown |
| Eligible and learned by then | Recorded by this day · link to the acquisition |

Retain approximation marks. A use before an approximate acquisition is a question, even when it’s one day early. Add **Outside the scene cast** independently when a resolved person is absent. Never add them automatically. Show **No powers listed** only when the writer supplied an empty section.

## Across scenes

On the scene index add **Needs a look**. It lists scenes with any unresolved check, blocker, later learning, missing or undated entry, malformed row or absent actor. Link to the row’s scene section. Separate actions from scenes in totals. These are writing questions, outside Needs fixing and the refusal logic. A time-travel scene may be intentional.

Extend the scene projection using `lib/noteshape.js` and the readiness helper. Cache results within a rebuild by person, ability and day. Never request the whole cast per bullet. Re-evaluate when scene, person or ability changes. Without magic keep the source visible and say checks are unavailable.

## Acceptance

- [ ] Move the example through Days 149, 160 and 180. Idra first lacks the tri-color system, then meets requirements but learns later, then passes. Her character file remains byte-identical.
- [ ] Test Day 0, same-day acquisition, a quoted use, a missing link, aliases, an approximate acquisition day, an undated ability and a non-cast actor. One scene with three questions counts as one scene.
- [ ] Browser-test live changes to the ability definition, reader access and returning from the evidence link. Add a manual example. Leave natural-language checking, edits and automatic rescheduling out.
