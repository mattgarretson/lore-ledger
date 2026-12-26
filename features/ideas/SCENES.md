# Scene index and scene cards

**Independent · Large · Optional Markdown format**

Read the [shared implementation notes](README.md#implementation-notes) first.

The practice world has a scene named Day 180. Today the day page can tell me that Idra learned Second Sunrise, while the actual image of the drowned casting shadows lives in a different note. Put the scene, place, people and day within one click of each other.

## Authoring contract

Opt in with `Type: Scene` on an ordinary Markdown note. This is a proposed choice for the open question in [Timeline](../TIMELINE.md). Leave untyped notes such as the existing `Log/Day 180.md` alone. Test with a disposable copy that adds these properties.

```yaml
---
Type: Scene
Day: 180
Order: 2
POV: "[[Idra Sole]]"
Cast: ["[[Idra Sole]]", "[[Mira Fen|Mira]]"]
Place: "[[Bell Quay]]"
---
```

Only Type is required. Day and Order accept safe nonnegative integers or decimal digit strings. Day zero is real. A missing day goes in **Unscheduled**. An invalid day goes there with an explanation. Order breaks ties within a day, with missing values last, then title and full ID. Identical order numbers are allowed. No date inference from prose or filenames.

Cast is a single quoted wikilink or list of them. POV is one character link and implies membership even if omitted from Cast. Deduplicate by ID. Place is one Location or Settlement link. For all three use the [link rules](README.md#links-in-new-properties). Keep a scene visible with unresolved fields and explain each beside the field. No automatic inference from mentions, flashbacks or dreams.

## Reading

1. Show **Scenes** under World only when there are typed scenes. `/scenes` groups by day with calendar date and period where available. Each row gives title, POV, place, cast and the ordinary note summary. End with Unscheduled. Combine a person filter, **POV only** when a person is selected, and a place filter by intersection. Preserve filters in the URL and offer Clear. Use stable ordering on refresh.
2. On a scene note show a compact strip above the prose with day, location and cast links. Previous and Next follow the full scheduled order and say so. Unscheduled notes link to the index instead. Preserve normal source editing and backlinks. Keep the data legible as stacked text on a phone.
3. Link from a character or place to its filtered scenes when present. Add **Scenes on this day** to an existing day view, even when there are no power events that day. Leave the chart and Earlier/Later event stops unchanged. A scene always links to its day group. Offer On a day only when available.
4. Do not require or build Timeline in this task. Once it exists, an optional follow-up can add a Scenes kind with its own ordering and filters. This spec leaves its first release unchanged.

## Implementation and acceptance

Add layout rules in `lib/noteshape.js` and a derived scene model built after links and cast in `lib/vault.js`. Exclude Bases and wiki data. Provide compact summaries through `/api/scenes` and scoped IDs on relevant note/day views. Keep full bodies out of the app-wide model. Reuse `public/calendar.js`. No new editor, move operation, file creation or red badge.

- [ ] Node covers Day 0, duplicate names, order ties, absent calendar and magic, a missing POV and a malformed property. A generic Day property on an unrelated note does nothing.
- [ ] Chromium opens the example from Day 180, follows Bell Quay, filters for Mira as POV and sees an empty result with Clear. After changing the day externally, old and new group membership update without a reload.
- [ ] Verify Back and a narrow reader. Add a copyable note example to the manual. Keep the default demo intact unless updating its affected assertions deliberately.
