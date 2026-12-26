# Preview a magic wall before saving

**Independent · Medium · Extends an existing editor**

Read the [shared implementation notes](README.md#implementation-notes) first.

I can see where a sentence sends me after it’s saved. I want to spot a misplaced “not” or a pitch that reads like settled canon while I’m still typing.

## In the wall editor

Within the existing add and edit forms for a color’s **Wall** bullets, add **Where this will appear** below the field. Keep it compact, initially expanded, and keep Save and Cancel where they are. Cover the same editor launched from Review pairs. Leave generic prose, Nature, Max and the full source editor alone.

Show one row per reading, in sentence order. Give the destination, the excerpt the destination would show and a label for **Points to**, **Hands to**, **Rules out**, **Undecided** or **Pitch**. Preserve any context the parser includes. For unrecognized text show **Only on Red’s wall** using the actual color. When a sentence has several readings, list them all. A pitch is never a settled rule.

For edits, compare the stored and proposed readings by kind, target and occurrence. Summarize added and dropped destinations separately from wording changes. The panel describes the effect of this bullet only. Other bullets may still justify that pair. Show plain names in the preview so a stray click cannot take the writer out of the form.

## Implementation

- Follow `bulletEditor` in `public/inline-edit.js` and the existing list target to identify the color and bucket. The exact text that would reach the writer drives the preview. Keep the existing draft, initial comparison, refusal and Undo behavior.
- Factor the wall interpretation in `lib/magic.js` into a pure operation shared by build and preview. Use `readWallLine`, `pitchesIn` and the same markup cleanup and splitting as the real page. Avoid sending draft prose in URLs. Use a bounded loopback-only JSON computation with existing origin checks. No model mutation, history or automatic saves.
- Debounce input, cancel prior work, and match a result to the current editor instance, draft value and accepted rules. Empty input clears the preview. A failed or outdated preview says **Preview unavailable**. Never present old predictions as current or prevent an otherwise valid save.
- A small polite status reports changes after typing settles. Keep keyboard focus and selection in the editor. Stack rows at phone width and use text labels in both themes. No panel or computation for readers.

## Acceptance

- [ ] Under Red, `Saving sunlight for winter is a combo.` points to Undecided. Changing the end to `is Red + Blue.` removes that reading and adds Canticle.
- [ ] `Cold fire is not Red + Yellow.` is ruled out. Orange’s `Lighting the glass is Red.` is a hand-off. The glass memory pitch stays a pitch.
- [ ] Test split alternatives, repeated targets, a context-dependent sentence and markup against the projection after an actual save in a disposable vault.
- [ ] Delay a reply past another keystroke and past Cancel. Neither can revive the old result. Verify no file or history change until Save, then one ordinary save and working Undo. Document under What a wall line can say.
