# Compare two days

**Independent · Medium · Read only**

Read the [shared implementation notes](README.md#implementation-notes) first.

The step chart can stay perfectly flat while a character learns a new power. I want a recap between two chapters that I can check against the original lines.

## From On a day

Add **Compare days** beside the day controls. It opens `/compare?from=174&to=180` using the previous distinct event day and the selected day. Use zero if there is no earlier stop. Include a modest link back to either snapshot. This works before [Timeline](../TIMELINE.md) ships.

Show two labeled day inputs with dates and periods where available. Accept whole safe days including zero. If the start exceeds the end, keep the previous result labeled and offer **Swap days**. Equal endpoints are allowed. Keep edits in the current history entry. A person picker narrows the view by full ID.

### What I see

**Day 174 → Day 180 · 1 person changed**

> **Idra Sole** · Step 10 throughout
>
> Learned Second Sunrise · Day 180
>
> Shows the water before the flood.

- Default to changed people in Cast order. Give each one a short before → after list covering drinks, soft caps, pair stages and leads, capillaries and ceilings, consolidations, readiness, six systems, triple, step, completion and usable abilities. Only compare leads during seasoning. Preserve explicit zeroes.
- Under each person, **What happened** expands the actual milestones and dated ability entries in the interval, with links to the existing anchors. Include people with events whose final values match their starting values. This catches a consolidation started and finished inside the range.
- A separate **Include estimated level changes** switch starts off. An explicitly recorded level still appears in What happened. With the switch on, show changed endpoint percentages, distinguishing written values from estimates. Ignore the snapshot’s day and exactness flags when deciding whether a level changed.
- Show **Nothing changed between these days** for an empty interval, with a hint if estimates are hidden. On narrow screens use stacked labeled values. No duplicate charts.

## Build and verify

Create a single `/api/compare-days?from=…&to=…` projection using `dayView` in `lib/views.js` twice on one model. Compare by character and ability IDs, color name and canonical combo key. Use the open-left interval `from < event day <= to`. Keep the underlying events distinct from state changes. A newly usable undated ability says **Available · learning day unknown**. A recorded but blocked entry stays labeled **Recorded** as in `public/day.jsx`. Share its event formatting and anchor conventions. Carry problem links and approximation marks. Avoid a read for each intervening day.

- [ ] Node verifies 174 → 180 above, Ada’s pruning over 103 → 124, and Day 12 → 12 with no events. Day 11 → 12 includes both Mira lines in order.
- [ ] Teo’s Green level is 0% on both Day 174 and Day 180. Only the `exact` flag changes from true to false. He stays out of this recap even with estimates enabled. Comparing whole serialized snapshots would incorrectly include him.
- [ ] A synthetic quiet interval with only interpolated growth stays empty until the switch is enabled. Very large safe day gaps use the same number of snapshots.
- [ ] Browser tests cover bookmarked filters, reversed dates, a stale response, a reader on a narrow screen and a live edit that removes the only difference.
- [ ] Document how boundaries and estimates work under Looking at one day. No vault writes or Timeline dependency.
