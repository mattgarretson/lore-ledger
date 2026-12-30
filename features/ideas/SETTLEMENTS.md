# Settlement supplies and shortages

**Independent · Large · Optional Markdown format**

Read the [shared implementation notes](README.md#implementation-notes) first.

The gates at Bell Quay close on Day 90. Can the people inside feed everyone until the orchard boat arrives? Give me a checkable answer and a way to try a delayed boat.

## One source of truth per settlement

Use `Type: Settlement` on a place note. Keep existing Location notes unchanged. Each resource has its own unit in its name. No population assumptions, conversions or cross-settlement transfers.

```markdown
---
Type: Settlement
---
# Bell Quay

## Supplies

- Day 90 | Food portions | Stock 30
- Day 90 | Food portions | Use 6
- Day 96 | Food portions | Add 24
- Day 90 | Lamp oil (litres) | Stock 8
- Day 92 | Lamp oil (litres) | Use 1
```

Read top-level bullets directly under one level-two Supplies heading. Ignore code and child notes. Split on exactly two literal pipes, trim whitespace and compare resource names case-insensitively, retaining the first label. Day and quantity are nonnegative decimal safe integers. Stock sets the opening amount exactly once, Add represents a delivery, Use replaces the daily consumption rate from that day onward. Default use is zero. Multiple deliveries add together. Duplicate Stock or same-day Use, an event before Stock or arithmetic overflow stops that resource’s result with a line-specific explanation. Never silently drop an unassignable malformed row. Mark the ledger incomplete and withhold the overall all-clear.

## Daily accounting

At dawn set the opening stock if applicable, apply deliveries and any rate change, then consume once. Closing stock bottoms out at zero. Show unmet units for that day separately. A later arrival cannot feed yesterday’s people. Before the first Stock, show **No count yet**. Distinguish the first evening with zero left from the first day with unmet demand.

Example: the first five days consume 30 portions. Day 94 ends at zero, Day 95 is short six. Day 96 opens with 24 delivered and closes with 18. Moving that delivery to Day 95 removes the gap through Day 96.

## On the page

Add **Supplies on Day …** on a settlement note. Default to the latest ledger day. Show opening amount, deliveries, rate, closing amount and shortfall per resource. Link back to the source heading. Show the first shortage through the selected day, even after a resupply. Show calendar labels if available. Use labeled rows on small screens. Keep plain notes readable when the parser cannot calculate.

Under one delivery offer **Try another arrival day**. Recalculate a single alternative beside the recorded result at the same cutoff. Label it **Trial only**. Reset clears it. Keep it out of history and the URL, and discard with notice if the source ledger changes. Provide no Save control. No new sidebar page or magic dependency.

## Build and verify

Put the section reader in `lib/noteshape.js`. Keep the calculation in a new module, `lib/supplies.js`, separate from parsing. Jump between event days using constant-rate spans. Bound arithmetic and avoid a loop proportional to the day number. Expose this note’s event data or result through a scoped read. Use `public/pages.jsx` for the entry point. Restrict trials to the indexed deliveries for that note.

- [ ] Node verifies Days 94–96, zero rate, rate changes, two deliveries, bad dates, an early trial, a large gap and independent resources. Compare small random examples against a simple daily loop in tests.
- [ ] Chromium covers a delayed delivery, reader mode, changing cutoff, live correction and a vault without calendar or powers. Verify unchanged bytes and history.
- [ ] Add the ledger and arithmetic example to the manual. No automatic inventory deduction from abilities, fights or character presence.
