# Character sketches

**Independent · Medium · Small Markdown format, uses the existing New note save**

Read the [shared implementation notes](README.md#implementation-notes) first.

Most of the story I write is small. Two people argue on a pier, and by the end I know how they talk to each other. None of it has to fit the plot. Today a scene like that lands under **Linked from** or **Also mentioned in**, and Cast still says the pair has nothing written. Writing it should count.

## What’s decided

- **A sketch with exactly two people counts as something written between them.** It appears under Relationships on both pages, and the pair leaves **Not written yet**.
- **It always says Sketch.** A scene written to try something out may not be true in the world, so it must never look like a settled statement about them.
- **A sketch with three or more people closes no gaps.** Six people at dinner would otherwise close 15 pairs, including people who never speak. It still shows on everyone’s page.

## How a sketch is written

```markdown
---
Type: Sketch
Cast: ["[[Nilo Quill]]", "[[Senn Vale]]"]
---
# Cut ropes at low tide

Nilo counted the ropes twice. Senn Vale let him.
```

- `Type: Sketch` opts in. Capitals don’t matter. Leave every other note alone, including untyped ones in a Sketches folder.
- `Cast` is one quoted link or a list of them, following [Links in new properties](README.md#links-in-new-properties). Each must lead to a `Type: Character` note. List someone twice and they count once.
- There is no day, place, POV or order. `Cast` has the same name and shape as in [Scenes](SCENES.md), so a sketch that becomes part of the story can change its Type and keep its people.
- Only `Cast` decides who is in it. Never add someone because the text names them.

| Written under Cast | Where it shows | Closes a gap |
| --- | --- | --- |
| Nobody | Its own page | No |
| One person | **Sketches** on their page. Good for working out how someone thinks. | No |
| Two people | **Relationships** on both pages and on Cast, labeled Sketch | Yes |
| Three or more | **Sketches** on each person’s page, naming the others | No |

Two more rules keep the count honest.

- **A broken link still counts as a person.** Two good links and one typo is a sketch of three, so it closes nothing until the typo is fixed. The good links still show it on those pages.
- **An empty sketch closes nothing.** With only properties and a title, it shows as “Nothing written yet” in **Sketches** for each person. It moves to Relationships once it has some text.

## What I see

1. **On a sketch’s page,** a line above the text says “With Nilo Quill and Senn Vale”, as links. Beside a name that couldn’t be used, say why. This stays on the page and out of Needs fixing.
2. **On a character’s page,** a two-person sketch joins the other passages about that pair, after the settled ones. It has a **Sketch** label in words, its title as a link and its opening lines. One-person and group sketches go in a **Sketches** section straight after Relationships, by title. Leave the section out when there are none, and add it to On this page when there are some.
3. **On Cast,** the grid counts a sketch as one passage. A pair with only sketches has its own look and says so to a screen reader, such as “Nilo and Senn: 1 passage, sketches only”. The difference can’t rest on color alone. Change the text under the grid to explain it.
4. **Starting one** takes one press, wherever editing is available:
   - **New sketch** on a character’s page, with them picked.
   - **Write a sketch** beside each pair in **Not written yet**, with both picked.
   - **Sketch** in the New form’s list of kinds, even before the first one exists.

In the New form, choosing Sketch shows **Who’s in it**, a list of characters to pick from. Under it, one line says what the choice will do, such as “This will count as something written between Nilo and Senn” or “With three people, this won’t take any pairs off Not written yet”. Nobody is required. The folder starts as the form already works it out, which is `Sketches` for the first one.

## Implementation

- **Reading.** Define the layout once in `lib/noteshape.js`. Build sketches in `lib/cast.js`, where relationships and gaps already come from. An entry for a two-person sketch goes through the same `add` as other passages, so gaps, Bonds and the grid follow. Mark it on `RelationshipEntry` in `lib/types.js`, and keep one-person and group sketches in their own list on `Cast`. Check both in `public/data.js`.
- **What’s shown.** `note.excerpt` already holds the opening lines. It’s plain text and passages are inserted as HTML, so escape it. A note with no `note.blocks` is empty. `note.words` won’t do, because it counts the title.
- **Links.** `resolveId` picks the shortest path when two notes share a name. Check the candidates first and treat an unclear name as broken, as the shared rules say.
- **Writing.** No new save route. `/api/new-note` already accepts `Cast` as a list in `props`, and writes the example above exactly. Use the short name when it leads to one note, and `[[full/path|Name]]` otherwise. Give `Cast` its own box, as Theme has for abilities, so `usualDetails` doesn’t ask for it twice. Picked people are part of the existing draft.
- **Existing behavior.** `**A & B:**` bullets and sentences in a character’s own note are read as before, including a bullet inside a sketch. A sketch stays under Linked from too, because it does link there. Nothing here needs the magic notes or a calendar.
- **Later features.** [Relationship leads](RELATIONSHIP-LEADS.md) reads the same relationships, so a sketch can connect two people there. Keep the Sketch label on its evidence.

## Acceptance

- [ ] In a disposable Salt Choir, adding the example takes the gaps from 51 to 50 and the relationships from 4 to 5. Both pages show it, labeled Sketch. Undo puts both numbers back.
- [ ] Adding Mira to its Cast brings Nilo and Senn back to Not written yet, and moves the sketch to Sketches on all three pages.
- [ ] A pair with a bullet and a sketch shows both, the bullet first. Removing the bullet leaves the pair marked as sketches only.
- [ ] Node covers one person, nobody, the same person twice, a broken link, a link to a note that isn’t a character, two notes with one name, an empty sketch, `<b>` in the opening lines, and a vault with no magic.
- [ ] Chromium starts a sketch from a gap, saves it and finds the gap closed. It also covers the line under **Who’s in it** at one, two and three people, a draft with people picked, an outside edit to Cast, the keyboard, and a phone reader with no New buttons.
- [ ] README gets a Sketches section and updated Cast and New note text.

## Not in this version

Adding or removing people from the page of a sketch that already exists (use Edit source), turning a sketch into settled canon, a page listing every sketch beyond the existing browse page for its type, and anything with days.
