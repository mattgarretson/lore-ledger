# Setups and payoffs

**Requires [Scenes](SCENES.md) · Medium · Optional Markdown format**

Read the [shared implementation notes](README.md#implementation-notes) first.

I’ve planted a missing bronze clapper, a strip of cloth and a skiff that came back dry. Which clue did I leave hanging? Show the trail across scenes and how long the reader has gone without seeing each thread in story time.

## Record a beat where it happens

A thread is a Markdown note with `Type: Thread`. Its body explains the question or promise. A scene contributes beats using a single optional section.

```markdown
## Threads

- Setup [[The missing clapper]] The bell rope is cut.
- Echo [[The dry skiff]] Mira checks the hull.
- Payoff [[The missing clapper]] Nilo opens the drawer.
```

Accept Setup, Echo and Payoff case-insensitively, a single link and optional plain description. Use the [link rules](README.md#links-in-new-properties). Read only top-level bullets directly under this heading. Ignore code, nested lists and quotes. Explain malformed rows, missing targets and repeated sections locally. Multiple beats in a scene follow written order.

## What the writer sees

Show **Story threads** from Scenes and a strip on each Thread note. In `/threads` the default view is **Open** with tabs for **Paid off**, **Needs ordering** and **All**. Each row shows the question, opening scene, last touch and next scheduled payoff if one exists after the selected cutoff. Hide the future link behind **Look ahead**. Expand a row to follow the ordered scene links and the writer’s words.

**Through Day** defaults to the latest scheduled scene day. Include that whole day. Show days since the latest relevant beat and sort open threads by longest wait, ties by title then ID. Example: a setup on Day 12 echoed on Day 54 has waited 36 days at Day 90. A payoff on Day 180 closes it only once the cutoff reaches 180. Never invent elapsed days from scene counts or label a long gap an error. Store cutoff and tab in the address.

## Rules and implementation

- A setup opens a thread. Another setup while open adds evidence. An echo keeps it open. A payoff closes it. A later setup reopens it. Echo or payoff without an open setup is an ordering question. A thread with no beats is **Unused** in All. A future-only thread is **Upcoming**.
- On the same day, distinct scenes touching the same thread need explicit different Order values to establish sequence. Preserve written order within one scene. If the order is ambiguous through the cutoff, show the evidence under Needs ordering and suppress the verdict. Keep unscheduled beats visible in a distinct group, excluded from totals and elapsed days. When none are scheduled, explain that instead of selecting a fictional day.
- Build a reverse index from the scene model and `lib/noteshape.js`. Compute the cutoff against one compact read with IDs, beats, scene order and dates. Render an accessible list, stacked on phones. Calendar periods are labels only. Recompute on external edits. No new issue badge, inference from prose, editing or chapter-order assumptions.

## Acceptance

- [ ] Node tests cover the 36-day wait, closure, reopening, two beats in one scene, ambiguous order, dangling links and an unused thread.
- [ ] Browser tests cover a shared cutoff URL, future details initially closed, a scene moved from Day 180 to Day 89, and an unscheduled-only reader view.
- [ ] Document the three verbs and the distinction between story time and reading order.
