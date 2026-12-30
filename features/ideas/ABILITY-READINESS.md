# Who could use this ability?

**Independent · Medium · Read only**

Read the [shared implementation notes](README.md#implementation-notes) first.

On Day 150 Idra can meet every requirement for Second Sunrise. Her note says she learns it on Day 180. When writing a scene on Day 160, I want to know both facts without changing her character sheet.

## On the ability page

Keep **Who uses it** as the record of the whole story. Add **Check a day** immediately below it. Opening the panel sets `?day=160` to the chosen day, defaulting to the latest On a day stop. Include the date and period, a link to that day and a person filter. Allow any valid day, including days after the last event. Closing removes just this parameter.

Group people in Cast order within each heading. Show a count and put the first useful fact beside each name. Collapse the last group by default.

| Heading | Rule | Example |
| --- | --- | --- |
| Learned by then | A dated entry on or before the day, and the requirements hold | Mira · around Day 79 · Only works with the missing verse |
| Day unknown | An undated entry and requirements met | Orrin · Skipwake · no day written |
| Could learn it | Requirements met, with a later entry or none | Idra · could learn from Day 150 · recorded Day 180 |
| Still missing something | Requirements unmet | Senn · Blue leads until the pair is fused |

These examples use different ability notes. Each check covers one ability. A link beside the person goes to their recorded entry when there is one. Otherwise open their standing. Include an optional **Only people planning these colors** filter, off by default. A filter that hides everyone has a clear reset. On a phone stack the reason under the name. Never offer to assign anyone here.

## How to decide

1. Add a pure server helper taking a magic person, a validated ability, a day and the color names. Call `stateOn` in `lib/ladder.js` and `whyNot` in `lib/abilities.js`. Match recorded entries by ability ID. Use the reason returned by the rule. Separately flag colors absent from the plan. A planned color confers no power.
2. Find the earliest eligible end of day by checking distinct milestone days in ascending order. Include Day 0, preserve same-day order, and label approximate evidence. Never interpolate a date from percentages. If no written day works, omit the date. A later eligible day can be a useful hint in the blocked group.
3. Preserve a separate **Check the notes** group for a duplicate or impossible acquisition. Check a dated acquisition against its own day, even if eligible now. Surface other existing character warnings as context. Invalid ability properties disable this calculation with a link to the source. `whyNot` alone can return null for empty colors, so carry through `readAbility` diagnostics. No magic or no people means no panel.
4. Expose only this ability’s result via `/api/readiness?id=…&day=…` in `lib/app.js`. Keep the calculation reusable for [scene checks](SCENE-CHECKS.md). Mount from the ability branch in `public/pages.jsx`, cancel superseded reads and label retained results with their actual day on failure.

## Acceptance

- [ ] Salt Choir places Mira under blocked on Day 59, eligible on Day 60, then learned around Day 79 for Humming Coal. Senn is blocked by the lead on Day 110.
- [ ] For Skipwake on Day 4, Orrin appears as undated. He still appears on his existing day card. No acquisition day is invented.
- [ ] Test invalid rules, aliases, duplicate names and a same-day drink plus acquisition in Node. Test a bookmarked day, rapid day changes, Back, a phone reader and an external correction in Chromium.
- [ ] Update README under Abilities. Leave the assignment form, ladder, day cards and task counts alone.
