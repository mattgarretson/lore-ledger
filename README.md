# Lore Ledger

Part wiki, part worldbuilding manager for an Obsidian vault, and a way to keep it all straight. You can browse it like a wiki, but it also treats your notes as data: it builds pages no single note contains, shows where the world's rules point, and lists what's still undecided. Adding to and managing the world from here is part of the plan, so expect more of that over time.

It works directly on the vault folder, so iCloud sync and Obsidian on your phone carry on exactly as before. It only changes a file when you ask it to: pressing Save in the editor, clicking a color button, or marking an item.

## Start it

Double-click **`Start Wiki.bat`**. The browser opens at <http://localhost:4317>. Closing the black window stops the wiki. Double-clicking again while it's already running just opens the browser.

## Try a practice wiki

**Double-click `Start Demo.bat`** to open the practice wiki in your browser. It requires Node.js 24 or newer and installs the runtime packages on first use. `Start Wiki.bat` still opens your real vault.

You can also run `npm run demo` from PowerShell and open <http://127.0.0.1:4318/> yourself. If PowerShell blocks npm scripts, use `npm.cmd` instead of `npm`. Look for the **Demo** badge before editing. The personal wiki can keep running on 4317. If the demo port is busy, the command stops. Don't use a tab left over from a different server.

Start with **Salt Choir** in Source notes. The flood bell draws the drowned, and the lamplighter thinks she can hear her brother under the pier. Follow the links to Bell Quay, compare Mira and Senn’s opposite drinking orders in Cast, or step back from Day 180 to see what changes before Idra learns Second Sunrise. Try editing a bullet, reviewing a pair or restoring a note in Recent changes.

- Stop with **Ctrl+C**. Changes stay in this project’s `.wiki-demo` folder between visits. The practice wiki hides the buttons that launch Obsidian.
- To start over, stop the demo, run `npm run demo:reset`, then `npm run demo`. This replaces practice notes and clears their Undo history. Reload old tabs.
- To explore deliberate errors, use `npm run demo:problems` instead. This uses a separate `.wiki-faults` folder on the same port. Reset it with `npm run demo:reset -- --problems`.

Keep personal files out of both folders. If a check refuses to open or reset a folder, stop the server, inspect it and move the entire folder aside to keep its contents. The next launch makes a fresh copy. After a forced shutdown, remove a leftover `.wiki-demo.lock` **only after confirming both demos are stopped**.

## Pages built from your notes

- **Colors:** a key to every color (what it does and who has it), all the pairs, and every triple. The pairs show as **Cards**, a **List**, or a **Grid** with each pair once where its two colors meet. A phone starts on the list, and **Include** narrows them to one color. Click a pair in any of them to open its details, beside the page on a wide screen and over it on a narrower one. Pick colors to narrow the triples down.
- **A color's page:** its max and walls, who has it, every pair and triple using it, what it needs from each other color, what other colors' walls hand to it, open questions about it, and where it comes up elsewhere in the vault.
- **A pair or triple's page:** what it does, how it develops, who has it, the limits that point to it, the limits that rule it out, and every passage across the vault that names it.
- **Cast:** everyone side by side, with who has which colors, where they are on the ladder, what they have so far, and a grid of who has what written about whom, including the pairs nobody has written yet, listed under **Not written yet** (closed until you open it). Numbers on the color buttons, or beside the color names when reading from another device, show the order they’re drunk in. On narrow screens each name has their step and current powers underneath. Open **Details** to see age, bonds and planned colors. You can expand several people at once. The relationship grid still scrolls sideways. The Age column uses `Age at beginning` when filled in and labels it accordingly. It falls back to `Age`. Neither changes with the selected day.
- **On a day:** pick a day and see everyone as they stood then. See "Looking at one day" below.
- **An ability's page:** what it needs and everyone who uses it, each with their own version. See "Abilities" below.
- **A character's page:** a card showing where they stand on the ladder, their milestones and abilities, and every relationship passage gathered from any note. See "A character's page" below.
- **Open items:** opens with **Needs fixing**, anything in a character's note that doesn't add up (see "How advancement gets read"), then anything else the magic notes disagree on, always shown open. A warning sign beside Open items in the sidebar means there’s something here. After that, every section starts closed and stays how you left it, in that browser. Next come decisions still to make: combos a wall calls for without picking colors, pairs on hold or not reviewed, main triples nobody has, characters with no colors, relationships with nothing written, and open questions.

Anywhere you write a combo like Red + Purple in a note, it links to that combo's page.

### A character's page

From the top:

- **Their own words:** the note itself, minus its Advancement and Abilities sections, which have their own places below. Anything that doesn’t add up is called out above it. One line under their name says which step they’re on and the most useful thing to know now, such as “Red leads Blue”. A color they haven’t drunk yet is always called a plan.
- **Latest standing:** their step on the ladder (out of 10) with a ten-part bar and what that step means, and a line about any consolidation or “Ready for another color”. Then a bar for each color in drinking order (the soft cap is about 85% of the way along, and planned colors they haven’t drunk show as “not yet”) beside their pairs. A fused triple links to its definition. Below those are the biggest thing they can do, in the same words as On a day, and what a second or third color would make. On a phone, that last list starts closed.
- **Abilities** lists each one with its day (and the date, if the calendar is set), their own version and any notes indented under it. One with no day says “Undated”. You can use the section for planning before listing an ability, even before the first drink.
- **Advancement** lists milestones in day order, with the day and date, a dot for each color involved, and a **Step N** tag where their step went up. Choose a day in Advancement, Abilities or a pair’s fusion record to see everyone as they stood that day. Links and formatting work in milestone text. Notes indented under a milestone show under it. Anything else written in the section, like a paragraph or a subheading, shows after the list.
- **Relationships, Linked from** and **Also mentioned in,** set a little quieter than on other pages.

The right-hand column has their properties (apart from `Colors`, which the standing already shows), **On this page** and the notes they link to. In a narrower window these sit behind **Details and outline**, just after their words. When the story is long, that moves above it, and **Jump to** links take you to their standing, abilities and milestones. The page reads clean: editing buttons only appear after you press **Edit character**. See “Editing a character” below.

### Giving a character colors

`Colors` is the colors a character will end up with, listed in the order they drink them. The first color is the one they master first, and until a pair is fused it's the one that leads.

The quickest way to set them is the color buttons: under Latest standing on a character's page once you press **Edit character**, or in the Planned colors column on the Cast page, where each is the color’s first letter (R, O, Y, G, B, P). Point at a letter to see the color’s name. Click one to add it and click again to remove it. A new color goes after the ones they already have, and each color they have shows its place: 1, 2 or 3. To change the order, use the ⇄ buttons under the colors on the character's page, which swap the two colors on either side. Either way it saves straight away, updating the `Colors` property in that character's note. Once a color has been drunk, its place is fixed: it can't be removed or moved, because the milestones would stop matching the plan. A swap checks the order you saw before saving. A single color button works from the latest list, so a different color added on your phone can stay. Use the full source editor (**Edit source** on a character's page) for complicated lists with YAML anchors or comments between colors.

Two colors count as their pair and three as their triple, everywhere: the color, pair and triple pages, the character's card, and the Cast table. A character can have up to three, so the other buttons turn off at that point.

You can also write it yourself in the note's properties, in Obsidian on any device:

```yaml
---
Colors: [Red, Blue]
---
```

That's Red first, then Blue. Any capitalisation works. Leave it empty while it's undecided. If there's a typo or a duplicate, the wiki says so at the top of that character's page.

`Colors` is the plan. How far along the ladder they've actually got comes from their milestones.

### How advancement gets read

A character's climb goes under an `Advancement` heading in their own note, one bullet per milestone, each starting with the day. A bullet can start with `-`, `*` or `+`. A numbered line (`1. Day 380: …`) isn't read, and is flagged so you notice. Indented lines under a milestone are your own notes, and move with it when the wiki moves it:

```markdown
## Advancement

- Day 380: Drank Green.
- Day 402: Green at soft cap.
- Day 410: Drank Purple. From the well behind the chapel.
- Day 430: Purple around 20%.
- Day 455: Green + Purple capillaries weaving.
- Day 520: Purple at soft cap.
- Day 540: Built the Green + Purple dual system.
- Day 541: Started the first consolidation.
- ~Day 566: Finished the first consolidation.
```

Put `~` before or after `Day` when it's only roughly then. Anything after what happened is your own note and isn't read, like "From the well behind the chapel." Sub-bullets and other text under the heading are yours too.

What a milestone can say:

| Write | Means |
|---|---|
| `Drank Red.` | Their first drink of a color. Later drinks don’t need writing: say how strong they’re getting with a rough power level instead. |
| `Red at soft cap.` | That color reached its soft cap. |
| `Red around 40%.` | A rough power level, if you want one. |
| `Red + Purple capillaries threading.` | Capillary growth for that pair: threading, weaving, ideal, overgrown or wildly overgrown. |
| `Pruned the Red + Purple capillaries.` | Undid overgrowth, back to ideal. |
| `Built the Red + Purple dual system.` | That pair is fused. |
| `Started the first consolidation.` / `Finished the first consolidation.` | Step 4. |
| `Managing all six systems.` | Step 8 done. |
| `Built the tri-color system.` | Step 9. |
| `Started the final consolidation.` / `Finished the final consolidation.` | Step 10. |

From those, the wiki works out:

- **The step they're on**, named from the numbered list under The Ladder in your magic note. If that list ever isn't ten steps long, the wiki uses its own wording and says so on the Colors page.
- **Each pair they hold:** *seasoning* once both colors are drunk, led by whichever they drank first, then *fused* once the dual system is built. Overgrown capillaries that haven't been pruned put them *at their ceiling*.
- **Each color:** growing, or at the soft cap, with a rough level drawn between whatever you've written: 0% when drunk, about 85% at the soft cap, and any "around N%" between.
- **Whether they're ready for another color:** the aversion lifts at color one's soft cap and after the first consolidation.

Color, pair and triple pages group who has them by how far along they are: planned, seasoning or growing, then fused or at the soft cap. The Cast table shows each character's step and what they have so far.

A character's page shows where they stand in its card and lists their milestones under **Advancement** (see "A character's page" above). On the computer running the wiki, press **New milestone** beside their name, or **+ Add a milestone** under the list, for a form: pick the day and what happened, and add a note if you like.

The form only offers what can happen next. For someone who hasn’t started, that’s their first drink of the first color they plan, and nothing else. It opens on a good guess, and where there’s only one color or pair it could be, that’s filled in. What it offers follows the day you type, so you can also add something earlier. If what’s picked can’t happen on that day, the form says why. Someone with no planned colors has nothing to drink yet, so **New milestone** takes you to picking those first. Anything unusual can still be written with **Edit source**.

A new milestone goes in day order, and the note gets an Advancement heading if it doesn't have one yet. Editing a milestone without changing its day keeps its place, even when several things happen on the same day. A new or moved milestone goes after the others on that day. Indented notes move with it, and **Delete** removes them too. If those notes have changed since you opened the page, the wiki refuses to move or delete them.

Every change made through a form, button or bullet editor on a character's note must follow the same rules. If a change adds a problem, the wiki explains why and leaves your draft in place. These rules cover the following cases.

- using a color before it's drunk;
- drinking color two before color one's soft cap, or color three before the first consolidation is finished;
- drinking a color that isn't in `Colors`, or in a different order than `Colors` lists. Change the plan first, then add the milestone;
- a repeat dose or a fourth color;
- fusing a pair twice, or while its capillaries are still overgrown, or before both colors reach the soft cap;
- pruning capillaries that aren't overgrown;
- a step before what it needs.

Deleting or changing a milestone that later ones depend on, like the "Drank Red" that a later "Red at soft cap" needs, is refused the same way. So is taking a color out of `Colors`, or reordering it, once it's been drunk. Only problems a change would add count. A note that already has one can still be edited, as long as the edit doesn't add another, and moving a milestone that was already wrong to a different day doesn't count as a new problem. Neither does fixing part of a problem, even when that changes the warning or shows what was wrong behind it. If an ability needs Red and Blue, you can add Red and then Blue, and the warning that it still needs fusing won't stop you.

The wiki doesn't hide `%%comments%%`: percent signs show as ordinary text on every page. The forms and bullet editors won't save text with `%%` in it, though, because Obsidian would hide everything after an unmatched pair. Use **Edit source** if you really want them.

You can write freely in Obsidian or in the full **Edit source** page. The wiki flags problems it finds afterward. They show in a box at the top of that character's page, as a warning sign beside Open items in the sidebar, and under **Needs fixing** at the top of Open items. The same box also catches milestone lines it can't read, and typos in `Colors`.

### Abilities

An ability is a note with `Type: Ability`, normally in an `Abilities` folder. Its properties say what it needs:

```yaml
---
Type: Ability
Colors: [Red, Purple]
Needs: seasoning
Led by: Red
---
```

- `Colors`: the colors it uses.
- `Needs`: `solo` (one color), `seasoning` (one color leading, seasoned with a second, before the pair is fused), or `fused` (that pair's dual system, or with three colors, the tri-color system). Leave it out, and one color means solo and two or three mean fused.
- `Led by`: for a seasoning ability, which color leads. Red seasoned with Purple is a different thing from Purple seasoned with Red.
- `Theme`: optional, and any words you like: what it deals with, such as `Theme: Fire`. Abilities with the same theme are listed together. For more than one, put commas between them (`Theme: Fire, Sound`) and it’s listed under each. Capitals don’t matter. To give an ability you already have a theme, add the line with **Edit source** or in Obsidian.

The rest of the note is what the ability does. Problems with these properties show at the top of the ability's own page.

Three optional sections say more about it. Each is a heading with bullets, so it reads the same in Obsidian:

```markdown
## Effects

- Sight: The flame leans toward her first.
- Sound: A soft pop.

## Growth

- At first: One candle, close enough to touch.
- Around 40%: Any candle in the room.
- At soft cap: Every candle in the house.
- Past soft cap: They stay lit in the rain.

## Limitations

- Only wicks that have burned before.
```

- **Effects:** what people notice when it's used. Start each bullet with the kind, like `Sight:`, `Sound:`, `Smell:` or `Feel:`. Any word works.
- **Growth:** what it can do at each level. Each bullet starts with a stage: `At first:`, `Around 40%:` (any level under 100), `At soft cap:` or `Past soft cap:`. Write only the stages you know. A bullet that doesn't start with a stage is flagged on the ability's page.
  - Stages follow each person's own skill with the ability, not their colors. Someone at 40% Red who has only ever thrown sparks starts lighting far candles from scratch. Their skill starts at 0% on the day they pick it up and changes only when a progress note gives a new level (see below).
  - Start a bullet with one of the ability's colors, like `Purple around 20%:`, for something that grows with their level in that color instead, such as what a seasoning does as the seasoning color grows.
- **Limitations:** what it can't do, or what it costs.

The ability's page shows these sections like the rest of the note. On the computer running the wiki, **+ Add a growth stage** opens a small form that writes the bullet in order among the others, and **+ Add an effect** and **+ Add a limitation** start those sections if the note doesn't have them yet. Once a section is there, change its bullets in place like any other list.

A character picks one up with a line under an `Abilities` heading in their own note, starting with a link, with the day before it if you know it:

```markdown
## Abilities

- Day 395: [[Flare]]. Hers comes out blue at the edges.
- ~Day 470: [[Far Candle]]
- [[Something Not Written Yet]]
```

Anything after the link is that character's own version. The link is the connection: one ability note can be used by any number of characters.

How their version comes along goes in dated notes indented under its line. A note can start with their skill with it, `Around 30%.` or `At soft cap.`, like a milestone. Skill starts at 0% on the day they pick it up and stays at the last level written until a later note gives another. The wiki doesn't guess in between, because skill doesn't grow at any set rate: it shows the level with the day it was written, like "about 30% as of Day 90". Skill is its own scale, so it's never compared with their color levels:

```markdown
- Day 12: [[Far Candle]]. Smoky at first.
  - Day 90: Around 30%. Barely any smoke now.
  - Day 300: No smoke at all.
- Day 540: [[Flare]]
  - Day 600: Around 30%. Can hold it for a breath.
```

How they learned it can go in a `Learned:` note under the ability, first among its notes:

```markdown
- Day 395: [[Flare]]. Hers comes out blue at the edges.
  - Learned: Taught by [[Mira Fen]]. First tried Day 390. Three nights of practice first.
```

It starts with how, if you say: `Taught by [[Someone]].` (or just `Taught.`), `Worked it out alone.`, or `Worked it out after hearing of [[Someone]] using it.` (or `of someone`). Then `First tried Day 390.` if they tried before it worked, and anything else about how it went. Their page and the ability's page show it, with how many days it took from the first try. A first try after the day it worked, or before they drank its colors, is flagged.

Indented notes without a day are your own and aren't read. A dated note is flagged if it's from before the day they picked the ability up, or from a day the ladder says they couldn't use it yet (like before they drank its color, which also catches an ability with no day written), and so is a level of 100% or more. The **Add progress** form won't save any of those. Their page and the ability's page also show their level in its colors on the day they learned it, like "Learned at Purple about 40%", from their milestones. How strong each person's version is doesn't go in the ability. It comes from their own color levels on that day, which their milestones already give. Give something its own ability note only when what it does is actually different.

On the computer running the wiki, pressing **Edit character** on a character's page adds what each ability needs to their **Abilities** list, with buttons to change it. Anything else written in the Abilities section shows after the list. **New ability** beside their name, or **+ Add an ability** under the list, opens a form, in edit mode or not: pick the ability, the day if you know it, and their own version if they have one. The list only has abilities in the colors they plan to drink: **Can use now** for the ones their milestones allow, and **Eligible in future**, greyed out with the reason, for the ones that need something they haven't got yet, like a color not drunk or a pair not fused. Abilities they already have aren't offered again. A fused ability shows its pair, like "fused, Canticle (Red/Blue)". Once you pick one, a line under it says when they drank each of its colors and the first day they could use it, and a day before that is pointed out as you type it. The ability form also asks how they learned it: the way (taught by someone, worked out alone, worked out after hearing of someone using it, or some other way), who if it fits, the day they first tried it if that was earlier, and how it went. All of it is optional, and it's written as the `Learned:` note. **Add progress** beside an ability adds a dated note under it, in day order, with their skill with it then, which the form always asks for. Each progress note is listed under its ability with its own **Edit** and **Delete**. Changing its day moves it into day order, with anything indented under it, and deleting it takes that with it too (the wiki asks first). Same-day edits and edits to undated entries keep their original place. A change of day keeps the alias, punctuation and spacing after the link. If the order changes, the line moves together with its indented notes. **Delete** removes both. Undated entries go last when added. If the ability doesn’t have a note yet, **Make a new one** opens the form for one, then brings you back here with it picked.

Each line is checked against that character's plan and climb, on its day, or as far as their milestones go if no day is written. Using a color that isn't in their `Colors`, a color they haven't drunk yet by then, a fused ability before the dual system is built, or a seasoning ability led by the other color before the pair is fused, isn't saved from the form, and the form says why, like the milestone form. Typed in Obsidian, it's flagged like any other mistake: on their page and under Needs fixing. So is a line that doesn't start with a link, a link to a note that isn't an ability, or the same ability listed twice (how someone's version changes over time belongs in dated notes under its one line). Deleting a milestone or removing a color from `Colors` that one of their abilities depends on is refused too. A link to an ability note that doesn't exist yet just shows under Notes to write.

Where abilities show up:
- **The ability's page:** what it needs, and everyone who uses it, with their day, their own version, the Growth stage they've reached, their colors when they learned it and their progress notes.
- **A character's page:** in the card and the Abilities list, with their day, a line on what the ability does (the first paragraph of its note), their own version, their skill with it and what it lets them do now, and in edit mode, what each needs.
- **Color, pair and triple pages:** an Abilities section listing the ones that use them. **New ability** there starts one with those colors filled in, and brings you back when it’s saved. Every color has the section, even with nothing in it yet. Once any of the abilities listed has a theme, they’re grouped under theme headings, with **No theme yet** at the end.
- **On a day:** each card lists the abilities that character had picked up by then and could use, with the Growth stage they'd reached and their latest progress note by then. Progress notes are events of their own, so **Earlier event** and **Later event** stop on them.

### Looking at one day

**On a day** in the sidebar shows everyone as they stood on one day of the story. It opens on the latest day anyone has a milestone or a dated ability linked to an ability note, and the address shows the day (`/day/412`), so you can bookmark one.

- Use the box, slider, **Earlier event** or **Later event** to pick a day. The page waits until you’ve finished typing a day in the box. Press Enter to go straight away. A shared date is one stop. Day 0 counts, and an approximate date uses the day you wrote. Undated abilities and links without an ability note add no stops. Learning an ability can change the card without moving anyone up a step.
- **What happened**, under the controls, says what your notes record for that exact day: milestones in your own words, and dated abilities. Choose a character’s name in an event to jump to the exact entry on their page. The ability name opens its own note. If there’s more than one event, **Show all** lists them. An ability is “learned” when they could use it that day; otherwise it only says they have it recorded, with a **Needs fixing** link if their note has a problem.
- If a day can’t load, the message tells you which day the cards still show. **Try this day again** reads the selected day again.
- **Step history:** one row per character, with the step they were on that day as a bar and in words, the colors they’d drunk by then, and every day their step changed or they drank a color. It follows the slider as you drag it. Press **Name** or **Step** to sort by it.
- **The whole climb:** the same steps as lines, for the five characters who get furthest, over every day your notes record.
- **A card for each character:** the step they were on, a bar for each color they'd drunk by then, each pair's state that day (seasoning, capillaries, at their ceiling, fused), and the colors they've still to drink.
- **Biggest shot:** how big their strongest single burst was that day, in the words of the `Scale` section of your magic note. It uses the bullets there whose label (before the colon) says solo, pair or triple, like `- Fused pair: a row of piers, as far as the bell carries.` A fused triple uses the triple line. A fused pair uses the pair line. A color at its soft cap uses the solo line.

Days without a milestone are filled in the same way as everywhere else: a step lasts until the next milestone, and color levels are drawn between what you've written.

### How your notes get read

The hubs rely on the way your notes are already written, so keep to these and everything updates by itself:

| In your notes | Where it's read from |
| --- | --- |
| `### Red`, then `**Max**`, `**Wall**`, `**Nature**` | Under a heading called `Solo Bounds` |
| `- **Red + Blue:** early → Name, what it is. (Reviewed.)` | Bullets starting with a pair of colors, in the same note |
| `### Name (Red + Green + Blue)` | Under `## Main`, `## Background` or `## Shelf` |
| `- **Mira & Nilo:** ...` | Anywhere in the vault |
| `Type: Character` | A character's properties |

There can only be one magic note: the one with color headings under `Solo Bounds`. If a backup or an iCloud copy has them too, the wiki won't guess which is real. Until one is left, it doesn't show or change the colors' limits, pairs, open questions or any triples written in those notes. It says so on the Colors page and under **Needs fixing** on Open items, and names the notes. In Obsidian, rename the `Solo Bounds` heading in the copy or move the copy out of the vault. A folder whose name starts with a dot works too, since the wiki skips those.

If the magic notes can't be read at all, the rest of the wiki keeps working.

### What a wall line can say

Each sentence under a color's `**Wall**` is read for where it sends you, and one line can do several of these at once:

| What you write, under Red or wherever | What it means | Where it shows up |
| --- | --- | --- |
| `Working in fog is Yellow + Green.` | Names a pair | That pair's "Why it exists" |
| `A long crossing usually needs Orange.` | Points at a pair in words: this color plus Orange | That pair's "Why it exists" |
| `Every echo is Blue.` | Hands it to another color alone | That color's "Handed to" |
| `Not Yellow + Blue.` | Rules a pair or triple out | Its "Ruled out" |
| `A reef that hums at dusk is Green + Blue + Purple.` | Names a triple | That triple's "Why it exists" |
| `Ringing a bell underwater is a combo.` | A combo, none picked yet | "Decisions still to make" on Open items, until you name the colors |
| `(Pitch: mooring a cloud is Orange + Yellow.)` | An idea that isn't settled | "Pitches to accept or reject" on Open items, and "Pitched" on its combo's page |

Each page shows only the part of a line that's about it. `A long crossing needs Orange. Purple shortens any crossing.` puts one sentence on each pair's page, and `Drying nets is Green + Yellow or Green + Orange.` becomes `Drying nets is Green + Yellow.` on one and `Drying nets is Green + Orange.` on the other. A part that wouldn't make sense alone, like `That's Yellow + Green.`, brings along the sentence it depends on, shown faded. The color's own page still shows the whole line as you wrote it, and your note isn't changed by any of this.

**Pitches:** ideas separated by commas in one pitch are accepted or rejected one at a time. Accepting turns the idea into a normal sentence of that line, so `(Pitch: mooring a cloud is Orange + Yellow, ...)` becomes `Mooring a cloud is Orange + Yellow. (Pitch: ...)` and then reads like any other. Rejecting deletes the idea from the note, so the button asks first. Pitched ideas don't count toward "Why it exists" or what a color needs until they're accepted. Only `(Pitch: ...)` on wall lines is read this way.

A color by itself is a hand-off when it finishes the thought after "is", "are", "belongs to" or "goes to", or when you write `solo Blue` or `Blue alone`. Any other mention points at a pair: "needs Orange", "takes Green", "without Red", "a Purple combo", "Red keeps it lit". `Red, Purple or both` and `Red and Purple` also point at the triple. "Not" has to sit right against the color, and `Not Orange` on its own rules out this color plus Orange.

On Open items, each of those combos has color buttons. Its own color is already on; pick one more for a pair or two for a triple, then press the button naming the result. That rewrites just that line in your note, so `Ringing a bell underwater is a combo.` becomes `Ringing a bell underwater is Green + Blue.` You can undo this in **Recent changes**. If several ideas on one line match the decision, use **Edit source** to say exactly which one you mean. Like other editing, this only works on the computer running the wiki.

A line that does none of these is just a limit. On a color's page, each wall line has small tags showing how it was read, so a misread is easy to spot. Lines under `**Max**` and `**Nature**` aren't read this way.

## Getting around and keeping your place

The vault name takes you to **Overview**. **World** brings together Cast, Colors and On a day when available. **Work** groups Open items, Notes to write and Recent changes. The task count beside Open items covers unchecked boxes. A warning sign there means something in your notes needs fixing. Expand **Source notes** to browse folders by filename. **New** in the top bar starts a new note (see "Making a new note" below).

The button at the top of the sidebar folds it down to a narrow strip, for more room to read or edit, and opens it again. The wiki remembers that choice until you reload the tab, and folds the sidebar by itself in a smaller window. On a phone, Overview, Cast, Colors, Abilities and On a day are along the bottom, and the menu button at the top opens everything else over the page. Close it with Escape, the close button or a tap outside. The path to each page is above it. When a path is long, press the **…** in it to see the rest. Opening and closing navigation keeps your drafts in place.

The wiki starts in your device’s light or dark theme. Use **Change theme** in the top bar to switch. Your browser remembers that choice for this wiki. The interface itself is black, white and grey, so any color you see comes from your own magic system. A character’s page opens with the colors they’ve drunk, side by side in order. Colors they’ve only planned are pale. When you use the keyboard, an outline marks the focused control. A dotted underline on a wiki link can mean the note is still waiting to be written.

On an ordinary note, **On this page** follows the section you’re reading. Choose a heading to jump to it. The right column holds properties, tags and links to other notes. In a narrow window, open **Details and outline** above the text to reach them. An embedded passage has a source link at the top. Below the note, **Linked from** and **Also mentioned in** lead back to individual passages.

Ability notes show what the ability needs above its effect. **Who uses it** lists each person’s day and version when available. When the note has warnings, check the written properties before relying on the requirements. For wide tables, scroll sideways inside the table or focus it and use the arrow keys. If the first column contains note links in a base table, those names stay in view.

Use Back and Forward for pages, sections, review piles and the source buttons on Random item. Following a heading on the same page keeps your open forms. If you decline to leave an unfinished edit, the wiki takes you back to that entry and keeps the pages ahead of it available. Opening a clean form alone doesn’t require confirmation.

The day picker and the pair panel on Colors update the current address. You can bookmark it without having to step back through every movement. Hold Ctrl (Command on a Mac) when clicking a pair to open its full page in another tab. A link to a specific pair for review keeps that pair in the address until you move on.

The wiki follows changes from other devices. It can wait until you close the last open form, let go of the day slider or close Search before showing them. Random item keeps the card you’re working on until you act on it. The full editor checks its file separately. When a page updates, the wiki tries to keep your place, including the cursor in another open form.

Use Tab to reach a pair in the Colors grid and Enter to open its panel. Escape closes it and returns to a matching grid link, even when you opened the panel from a bookmark. If you’re editing a bullet, Escape cancels the bullet first.

If a file or folder is temporarily unavailable, the wiki keeps the last copy it could read and shows a warning. New notes in that folder may be missing until the next successful scan. The warning clears automatically when the wiki can read those paths again.

If a page can’t refresh, check that the server window is still open. **Try again** only reads the wiki. It won’t send another save. If a save was confirmed, don’t repeat it. Copy any remaining drafts before reloading the tab.

## Editing

When editing is available, **Edit source** opens the note’s real file, properties included. **Save** (or `Ctrl S`) writes straight to it, so iCloud syncs it like any other change. **Wide view** gives long lines more room. Color, pair and triple pages have an Edit link too, which opens the source note at the right section.

- **If another version arrives while you're editing**, the editor follows it when you have no unsaved changes. Otherwise your draft and the other version show side by side (one above the other on a narrow screen), so you can copy across the parts you want and then choose which to keep. **Save mine over it** checks the other version again. There’s no automatic merge.
- You can keep typing while the full note saves. Any newer typing stays unsaved until you save again. Wait for the current save to finish before closing the editor or submitting another change.
- **Mistakes in the properties** still save, and a warning tells you what's wrong. If the wiki can’t read the properties safely (for example, one points back to itself), it shows the body and leaves the properties for you to fix in Edit.

Editing doesn't rename or delete notes, so do that in Obsidian. It also only works on the computer running the wiki: with `--lan`, a phone can read but not save, because that mode has no password.

The wiki reads the file again just before replacing it. A change that arrives during the last instant between that check and the replacement could still be lost. The wiki can only see edits that have reached this computer. Let iCloud finish syncing before changing the same passage on another device.

Opening a milestone or ability form puts the cursor in its first field. Enter in a text field submits the form. Escape cancels it and returns to the button you used when that entry is still available. A successful save normally puts you at the panel heading. If you’ve moved on to another field during the save, the wiki tries to keep your place there.

### Editing a character

A character's page starts out for reading. You can always add to it: **New milestone** and **New ability** are beside their name, and there’s a button under each list. Press **Edit character** to change what’s there. That shows the color buttons under Latest standing, **Edit** and **Delete** on each milestone and ability, and the bullet buttons in the note's own text. Press **Done editing** to hide them again. If a form is still open with something in it, the page names each one, and pressing a name takes you to it. Edit mode stays on while you save, and it’s still on if you go to another page and come back. Each character has their own. Reloading turns it off.

**Done editing** never throws away typing. An empty milestone or ability form just closes. If any form has something typed in it, or a bullet box is open, edit mode stays on and the page asks you to save or cancel it first.

These buttons only show on the computer running the wiki. On a phone over `--lan`, the page is read-only.

### What the wiki says after a save

A short message appears at the bottom of the page. **Saved** names the file and offers **Undo**, which puts the whole file back. After that it offers **Redo**. **Not saved** gives the reason, and what you typed stays put. **We couldn’t confirm the save** means the wiki doesn’t know either way, so check the note before trying again. A failure stays until you close it or save something else. A warning about something that did save has its own box, which stays until you close it. A slow save shows **Saving…**. If the page changes under an unfinished form, a box at the top keeps your words with a **Copy text** button.

### Unsaved work

You can work on several things at once, such as a milestone, an ability and a bullet. Saving one keeps the other drafts and their messages. If another change makes a draft unsafe to apply, the wiki can refuse it even after the page updates. Copy the text before cancelling and check the latest note. If the editor itself disappears, look for a box at the top of the page where you can copy your work. **Dismiss** discards that draft.

- Drafts stay in this tab’s memory. Other tabs have their own drafts. Reloading, closing the tab or losing the browser can lose your work. Copy anything you need first.
- Opening a form alone doesn’t require a warning. If you leave with unsaved changes and agree to discard them, the page drops those drafts. Pair review notes stay in the tab across pages. See “Reviewing pairs” below.
- The wiki sends one save at a time in each tab. If another save is in progress, wait for it to finish. The second change isn’t queued.
- If the wiki **couldn’t confirm** a save, the change may already be in your file. Check the actual note in Obsidian or another tab, especially before adding something again. The wiki won’t retry by itself. A form may ask you to confirm before sending again.
- **Saved** followed by a refresh warning means the file was saved. Don’t add the same thing again. Use **Try again** if available, or copy your remaining drafts and reload. A failure to prepare a recovery copy stops the save entirely.

## Adding and changing bullets

Lists the wiki builds its pages from can be changed right where they appear. Rest the mouse on a bullet (or tab to it) and press the **⋯** after its words for **Edit** and **Delete**; on a touch screen the **⋯** always shows. Or press **+ Add a bullet** under a list. It works on:

- a color's **At its max**, **Its walls** and **How it behaves**
- a pair's **What it can do**
- a triple's details
- **Open questions**, on Open items
- any list on any note's own page, like a character (press **Edit character** on their page first) or the setting

Enter saves and Escape cancels. After adding, a fresh box normally opens for the next one. Save or cancel any bullet you’re changing in the Colors side panel before closing it or picking a different pair. Deleting asks first. If the wiki can’t tell which bullet you meant or finds an unexpected change, it leaves the file alone. Check the latest note and use **Edit source** for unusual formatting, comments or ambiguous lists. A new wall line is read like any other, so its tags and the pages it points at update straight away. Like other editing, this only works on the computer running the wiki.

On a note's own page, bullets also have **Add below** and **Add sub-bullet**, and deleting a bullet takes the nested content you saw with it. If that content has changed, deletion stops. The shorter lists on color and combo pages leave deletion of a parent with attached notes to **Edit source**. Checkbox lists add new unchecked boxes, and numbered lists carry on the numbering. Starting a brand new list, changing a bullet whose words wrap over several lines in the file, and lists inside a quote or callout still need **Edit source** on the note. So does anything shown from another note through an embed: change those on that note's own page.

## Making a new note

**New** in the top bar makes a note of any kind. There are shortcuts with the kind already picked: **New ability** on every color, pair and triple page, **New character** on Cast, and one beside each kind of note on Overview. A folder’s page makes one in that folder, and a note that’s only been linked to has **Write it now**.

A name is enough for most notes. The rest can wait:
- **What are you adding?** lists characters, abilities and any other type you have more than one note of. **Something else** takes any type you like. A **Plain note** has no type.
- **Colors** are asked for on characters (the ones they plan to drink, in order, up to three) and abilities (at least one). An ability with two colors also asks how they work together: **Fused**, or one leading with some of the other. A new ability made from a character's page starts with their color picked if they plan only one, and fades the colors outside their plan.
- **Effects**, **Growth** and **Limitations** are asked for on abilities, and can all be left empty. Effects start with a Sight and a Sound box, and **+ Another kind** adds more. Growth starts with At first, At soft cap and Past soft cap, and **+ Another stage** adds one at a level. See "Abilities" for how each is written.
- **Themes** are asked for on abilities, and can be left empty. Give one as many as fit, with commas between them: a firework could be `Light, Sound`, and it’s listed under both. There’s a button for each theme those colors already use, and typing suggests the rest.
- **Details** are the properties at least half of your notes of that kind have, like Age or Group. Leave any of them empty and it’s left out.
- **The folder** is wherever most notes of that kind already are, so the form doesn’t ask. The line above **Create** says where the note will go. Press **Change folder** to pick another, or **New folder…** to make one.

The line above the button shows the file it will make. The note opens with its name as a heading if most of your notes of that kind do. What you type is ordinary Markdown, so `[[links]]` work.

Two notes can’t share a name, even in different folders, because a link couldn’t tell them apart. A name also can’t have `\ / : * ? " < > | # ^ [ ]` in it. The wiki never writes over a file that’s already there, including one that arrives from another device while you’re typing. A character can’t start out breaking the rules of the ladder.

**Undo** takes the new note away again, as long as nothing has changed it since. **Redo** brings it back. A folder made for it stays.

## Undoing a change

After most changes, **Undo** appears briefly. **Recent changes** shows the last 100 wiki saves under normal conditions, along with the last five to each note, however old those are. Undo restores the whole note. It checks that the file still matches the newest save for that note and that the recovery copy is available. You can work backward one save at a time. A change that can’t be undone right now says **Can’t be undone now** instead of showing the button. If the newest recovery record is incomplete, older Undo buttons for that note stay unavailable. If only the `.old` copy remains or the record can’t be read at all, the wiki can’t tell which note it belongs to, so it pauses Undo for all earlier changes.

**Redo** brings back what Undo took out. An undone change stays in **Recent changes**, marked **Undone**, with a **Redo** button. If you undo several saves in a row, redo them one at a time, starting with the last one you undid. Redo checks the note the same way Undo does, so it won’t write over a change made somewhere else, or over a note that has taken the name of one you undid. Saving something new to the note ends Redo for what you undid before that, and those entries say **Can’t be redone now**.

The text you undid isn’t lost when Redo ends. Its copy stays with the other recovery files until newer changes push it out (100 across the vault and five to that note), so you can still get it back by hand, as described below.

Before replacing a note, including for Undo or Redo, the wiki keeps the previous file in the hidden `.wiki-history` folder in your vault. If it can’t prepare the copy and its details, the save stops. Keep this folder in the vault itself. The wiki won’t save through a link to another folder. Saving identical text needs no new copy. Obsidian and the wiki leave this folder out of the note list.

If the page says **Saved** with a warning, check the note before doing anything again. A refresh or history listing can fail after the save. For manual recovery, open the `.old` file as text and compare it with the note. The matching `.json` file gives the path and time. An interrupted save can leave `.pending` details instead. Check both versions before copying anything back. Keep a separate backup of the vault, since the recovery files live alongside your notes.

## Reviewing pairs

**Review pairs**, a button at the top of Open items while some pairs still need reviewing, shows one pair at a time, starting with the ones not reviewed yet: what the pair is and does beside what the color walls say about it, including anything pitched or ruled out. If something's off, fix it there: **Edit name and description** changes the pair's name, first fuse and description, **What it can do** takes bullets like any other list, and **Edit whole line** on a wall line opens the full line it came from. Renaming a pair doesn't change other places you've written the old name in a sentence. Add a note if you like (**Go to the verdict** jumps past a long pair to it), then pick:

- **Mark reviewed** or **Put on hold** saves that at the end of the pair's line, then moves to the next one. **Undo verdict** restores the previous verdict and review note only. If the wording, verdict or note has changed since, the wiki stops and asks you to check it.
- **Next pair** keeps an unsaved review note in this tab. **Discard review draft** puts back the text that came with the displayed card. Save or cancel a separate wording or bullet edit before switching cards.
- **Back to not reviewed** clears the verdict, on a pair that already has one.

On a new review card, keyboard focus moves to the pair’s name. In **Edit name and description**, Escape cancels just the wording edit. **Discard review draft** returns you to the note field. Enter in a review box starts a new line. Use a button to make your decision.

Editing a pair’s description checks the wording you started with and keeps a newer verdict. Reviewing the pair checks both the wording and the previous review.

The **On hold** button at the top goes through the held pairs the same way. A pair's page has a **Review** link to jump to that pair, and so do the pairs listed on Open items. It's all stored the way you already write it:

```markdown
- **Red + Green:** feed roots with heat → Sunloam, growth paid for in daylight. (Reviewed.)
- **Red + Yellow:** light on a promise → Votive, a wick fed by a kept oath. (On hold. Your note goes here.)
```

Parentheses in a note are dropped, because they'd break how that line reads back. A verdict starts with the whole word “Reviewed” or the phrase “On hold”. If two verdicts are stacked at the end, use Edit to leave just one. Like other editing, this only works on the computer running the wiki.

## Working through open items

**Give me a random one** on the Open items page shows one unchecked item at a time. Type review notes if you have any, then pick:

- **Mark done** ticks the box and keeps your notes.
- **Don't care** takes it out of the pile and keeps your notes.
- **Another one** leaves it open and moves on. Anything you typed is saved on the item.

**Reopen** appears after done or don't care. It puts the item back on the open list and keeps its latest review notes. The **Finished** page also offers **Reopen**. The buttons above the card limit the pick to one note.

It all lives in your notes, right where the item already is, so it syncs and shows up in Obsidian:

```markdown
- [x] An item you finished
  - Review: What you found out
- [-] An item you don't care about
  - Review: Why not
```

The current task stays in place while you work. When you move on, the wiki reads the list again and takes you to the next review box, or to **Reopen** if you finished the last item. If it says **Saved** but the next card won’t load, **Try again** reads the list without sending your decision twice.

If a review contains `%%` or wraps across lines, use **Edit source** to change that item’s review notes. You can still mark it done, drop it or reopen it.

Changing only the checkbox leaves current review notes alone, including changes from another device. Editing the notes checks the previous text. Clear the box of review text to remove it deliberately. Each paragraph becomes a `Review:` bullet directly under the item. Nested tasks have their own notes. If the item or the notes you’re changing no longer match, you can copy your draft and check the file.

## Everything else

- **Search** opens with the magnifying glass, `Ctrl K` (`Command K` on Mac), or `/` outside a text field or picker. Start with recently viewed or edited notes, or type a name, heading or passage. Accents and the style of apostrophe don’t matter, so `cafe` finds “café” and `doesn't` finds “doesn’t”. Check the folder or file path to tell similar titles apart. Use the arrow keys and Enter, or tap a result to open it at the matching section. Escape or the close button takes you back.
- **Backlinks:** every note shows what links to it, with the surrounding passage. Click a passage to land on that spot.
- **Also mentioned in:** passages that name a note without linking it.
- **Link previews** show a note, section, color, pair or triple when you rest the pointer on its link or Tab to it in the page. Escape hides the preview. Previews stay out of the way while you edit or drag. On a touch screen, tap once to follow the link.
- **Names link themselves:** see below.
- **Live updates** follow changes once iCloud delivers the file. Some pages wait while you’re typing or reviewing an item. Check the latest note if the wiki reports a conflict.
- **Overview** starts with up to five notes you’ve viewed in this browser. If none are available, it starts with recent edits. **Latest in the story** lists the last five things your notes record by day: milestones and dated abilities. Choose the day to see everyone as they stood then, or the name to jump to the entry. If something in your notes doesn’t add up, a box above that says how many issues there are to fix. Open tasks, notes to write and recent changes are in the sidebar.
- **The index** groups notes by type, with working notes and base tables listed separately. A property that links to a note, like `Home: "[[Harbor]]"`, is a link in the table too. The note count excludes tables. Choose a color to read about it, or open **Pairs and triples** for the full grid. On a small screen, scroll a wide table sideways to see the remaining properties.
- **Folders, tags and properties** show matching notes with file paths and excerpts. Folders include their subfolders, and tags include nested tags. `#Harbor` and `#harbor` are one tag. Check the path when two titles are alike.
- **Open items:** every unchecked `- [ ]` in the vault, grouped by note and section.
- **Notes to write:** links pointing at notes that don't exist yet. Links that differ only in capitals, or in how many folders they name, count as one note, unless a short one could mean either of two. An embedded file the wiki found stays off this list. Open one and choose **Write it now** to make it.
- **Properties:** shown beside each note. Click a value used by several notes (like `Group: Watch`) to see them all.

Obsidian features supported (`%%comments%%` aren't: they show as plain text): `[[links]]`, `[[note#heading]]`, `[[note#^block]]`, `![[embeds]]` (notes, sections, images), properties, `#tags`, callouts, task lists, `==highlights==`, footnotes, and `.base` tables (table views with common filters, sorting, grouping, row limits, modified dates and tags; the page says so if it doesn’t understand a filter, or can’t work out a column, like a formula). Raw HTML inside notes shows as plain text. A web address becomes a link when it starts with `http://` or `https://`. Sound and video files aren’t opened.

If you have both `Table.base` and `Table.base.md`, `[[Table.base]]` opens the table and `[[Table.base.md]]` opens the Markdown note. When only the Markdown note exists, the shorter link still works.

## How names link themselves

The wiki learns what to call each note from:

1. its filename and first heading
2. the name you already use when linking to it (`[[Characters/Watch/Mira Fen|Mira]]` teaches it "Mira")
3. its `Full name` property
4. an `aliases` property, if you add one

Those names get a faint dotted underline wherever they appear in plain text, and count toward "Also mentioned in". This doesn't change your files.

A single word that also appears in lowercase somewhere in the vault counts as an ordinary word, not a name, so "Setting" doesn't link every time a sentence starts with it. If a name gets skipped this way, or you want a nickname recognised, add it to the note:

```yaml
---
aliases: [The Lamplighter, Mimi]
---
```

## The wiki folder

Notes in a folder called `wiki` at the top of your vault are settings for the wiki, not part of the story. They aren't counted as mentions, don't show up under Notes to write, and their tasks stay off Open items. To keep them out of Obsidian’s search and graph as well, add `wiki/` under Settings → Files and links → Excluded files.

If one of these notes has something the wiki can’t read, the note’s page says what, and the wiki carries on without that part.

### wiki/Calendar

Says which real date Day 0 is, and optionally names stretches of the story:

```
---
Day 0: 2032-03-17
---

## Periods

- Day 90: Act 1
- Day 240: Act 2
```

The date is written year-month-day. Once it’s there, real dates show next to day numbers: on milestones and abilities, and at the top of the On a day page, which also gives the season and the period that day falls in. A period lasts until the next one starts. Nothing in your milestones changes; they keep their day numbers.

### wiki/Settings

The magic colors and the color of each one’s dot, in their usual order:

```
---
Colors:
  - "Red #d64533"
  - "Blue #2f7fd1"
  - "Purple #8a55c9"
---
```

Keep the quotes: without them, everything after `#` is skipped. `Red d64533`, without the `#`, works without quotes too, as long as it's all six digits. One line with commas (`Colors: Red d64533, Blue 2f7fd1`) works too, and so does one color per line as `Red: "#d64533"`. A name can only have letters, spaces, apostrophes and hyphens. If this note lists no colors it can read, the colors in `config.json` are used.

## Settings

These live in `config.json`, next to this file. It says where your vault is, so it stays on your computer and out of the repo. To set up a new computer, copy `config.example.json`, name the copy `config.json` and put your own vault folder in it. Also copy the folder `public/entis` over from a computer where the wiki already works. It holds the Entis parts every page is drawn with, and isn’t in the repo.

| Setting | What it does |
| --- | --- |
| `vault` | The vault folder. Use forward slashes, like `C:/Users/you/Documents/My Vault` |
| `port` | The address's port number, from 1 to 65535 |
| `aliasProperties` | Properties whose value is another name for the note |
| `colorWords` | Words that get a colored dot, like Red + Purple. A Colors list in `wiki/Settings` takes its place |

## Reading on your phone

Close the wiki if it's running, then in this folder run:

```powershell
& ".\Start Wiki.bat" --lan
```

The window prints a `Phone` address to open on a phone on the same Wi-Fi. Windows may ask whether to allow Node.js through the firewall; allow it on private networks only. There's no password, so anyone on that network can read the wiki while it runs. Only do this on a network you trust. Your computer has to stay on. Editing stays on the computer; to write on your phone, use Obsidian there.

## Development

Install development packages with `npm ci` and install the test browser once with `npx playwright install chromium`. Repeat the browser install after Playwright upgrades or if the browser executable is missing. The double-click launcher installs only runtime packages.

| Command | What it runs |
| --- | --- |
| `npm test` | Both strict type checks and the Node tests, no browser needed |
| `npm run check` / `npm run test:unit` | Only type checks / only Node tests (including HTTP) |
| `npm run test:browser` | Headless Chromium against temporary synthetic wikis |
| `npm run test:browser:headed` | The same tests with the browser visible |
| `npm run test:all` | Checks, Node tests and browser tests |
| `npm run benchmark -- --size medium` | Generate, measure and discard a synthetic vault |
| `npm run benchmark:browser -- --size medium` | Time Chromium browsing, live changes and a save in a disposable practice wiki |

No running server is needed. See [developer procedures](DEVELOPMENT.md) for individual tests and failure traces and [performance measurements](BENCHMARKS.md) for dataset sizes, seeds and results.

The checks use the shapes written down in `lib/types.js`, including what a note, pair or character looks like as it passes from the server to the pages. The check itself builds nothing. The checks cover the server, the development tools and all browser JavaScript in `public/`. The browser benchmark also exercises task skips, pair switching and review typing.

Where things go when you add them:

- **A way of changing a note** needs an entry in `lib/actions.js` and a function in `lib/edits.js` that uses `vault.editFile()`. Follow the editing checklist in `DEVELOPMENT.md` and use a disposable vault for tests.
- **Something a page reads:** one entry in `READS` in `lib/app.js`, usually with its shape in `lib/views.js`.
- **A page** starts with an entry in `pages()` in `public/app.js`. That entry also defines its sidebar link and highlight. See [the frontend guide](FRONTEND.md) for loading, drawing and cleaning up a page. New browser modules go directly in `public/`. Restart the server to pick up new files.
- **Interactive panels** use Preact, with their markup written as JSX in `.jsx` files. See the character panels, On a day, Random item and Review pairs. The wiki serves Preact locally through the import map in `public/index.html`. Browsers can’t read JSX, so the wiki turns those files into JavaScript when it starts, and again when one changes. There’s nothing to run yourself: save the file and reload. If there’s a mistake in one, the wiki’s window says which file and line. Restart a running server after adding or renaming browser modules.
- **Buttons, fields, tables and the rest** come from Entis, a set of ready-made parts whose files are in `public/entis/`. That folder is Entis’s own code, so git leaves it out. The wiki joins them into one script and one stylesheet when it starts. Use those before drawing anything by hand. [The frontend guide](FRONTEND.md) says how to add another.
- **A piece of a magic page:** `public/world-parts.js` holds what several pages draw with. The pages themselves are in `colors.jsx`, `combo.jsx`, `cast.jsx` and `decisions.jsx`.
- **A review status for pairs:** one line in `PAIR_STATUSES` in `lib/noteshape.js`. The review page, Open items and the grid's legend all read from it.
- **A new shape in the notes:** `lib/noteshape.js` is the only place that knows how notes are laid out. Reading and changing both use it, so anything hidden from one is hidden from the other.
- **A new or changed shape of data:** describe it in `lib/types.js` first. Then `npm run check` lists every place that has to change with it.
- **A new editor** can follow [the frontend editing guide](FRONTEND.md). Use a draft for unsaved input and `save()` in `public/data.js` for writes.
