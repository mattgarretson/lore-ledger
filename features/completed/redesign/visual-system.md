# Visual system

[Implementation brief](../REDESIGN.md) · [Screen behavior](screens.md) · [Writing safety and tests](editing-and-verification.md)

## Character

Treat a page as a continuous working document. The navigation rail, date columns and rules supply structure. The page title and the writer’s sentences give it a human voice. A normal reading view needs no enclosing cards. A grouping should have a reason, such as an active input surface, a decision, an embedded passage or an urgent message. Avoid gradients, fantasy type, parchment textures, glow, illustrations, decorative icons, giant welcome copy, ornamental borders, floating toolbars and KPI tiles.

Use the [character](reference/01-character.png) as the light reference and [day view](reference/02-day.png) as the dark reference. These values are the starting implementation contract. Adjust only for measured contrast, platform rendering and real content.

## Tokens

Define values centrally in `public/style.css`. Map existing variables to these roles. Keep the current saved theme, system fallback, pre-paint selection and native control color scheme. Cover inputs, selects, popovers, scrims, diagrams, status marks, selection and focus under both schemes.

| Role | Light | Dark | Use |
| --- | --- | --- | --- |
| Page | `#FAF9F4` | `#171D1D` | Continuous canvas |
| Secondary | `#EFEFE8` | `#111616` | Sidebar, form well |
| Field | `#FFFFFF` | `#1D2626` | Editors, menus and previews |
| Title | `#182625` | `#F4F1E7` | Headings, current values |
| Text | `#2A3735` | `#DFE5DF` | Body and table values |
| Supporting | `#586661` | `#ABBDB8` | Metadata and axes |
| Rule | `#D3D9D1` | `#384645` | Decorative separators only |
| Control edge | `#788780` | `#798D88` | Field/button boundary on page and field. Strengthen on secondary and tinted backgrounds when needed |
| Accent | `#0E6559` | `#8DD6C4` | Links, active edge, focus, primary fills |
| On accent | `#FFFFFF` | `#102623` | Primary action text |
| Selection | `#DFEDE7` | `#233C39` | Current navigation, row emphasis, day evidence |
| Danger text / surface | `#A33022` / `#FBEAE5` | `#FFA59A` / `#402725` | Refusals, errors, destructive intent |
| Caution text / surface | `#68480C` / `#F9ECCA` | `#FFD88A` / `#382F1C` | Stale data, unconfirmed saves and recovery notices |
| DEMO | `#302517` on `#F1CA66` | Same | Existing synthetic flag only |

Preserve a distinct highlight for Markdown marks and search matches. Keep an underline or equivalent non-color cue for links in prose. Wanted links use a dotted underline plus an accessible description. Hover strengthens the rule or underline without shifting layout. Keep a visible focus indicator even when a button is filled. Use a 2 px outline with 3 px offset, inset where table clipping requires. Use a contrasting inner edge for mixed pair cells. Keep native system focus in forced colors.

World colors come from the vault. No six-entry assumptions, fixed names, fixed initials, fixed ordering or hue-specific CSS. Show color words beside swatches. Abbreviations in a matrix need distinct accessible full names, visible ordinals, a readable key and a collision fallback. Bars carry values or “unknown” along with the soft-cap tick. Keep unacquired, planned, growing, capped, seasoning, fused, ready and ceiling states distinguishable in words. Review verdicts always have a word or keyed mark. No red count for ordinary unfinished writing.

## Type and rhythm

Use local fonts only. Use CSS rem values derived from a 16 px default and respect user scaling. All dimensions below are CSS pixels at default settings. Use numeric line heights or equivalent relative sizing.

| Element | Face | Size / line height | Weight |
| --- | --- | --- | --- |
| Vault wordmark | Georgia, Cambria, serif | 23 / 30 | 400 |
| Page title | Georgia, Cambria, serif | 44 / 52 desktop, 36 / 43 phone | 400, tracking -0.025em |
| Section title | Segoe UI, system-ui, sans-serif | 23 / 30 desktop, 21 / 28 phone | 600 |
| Subhead | Same sans | 17 / 24 | 600 |
| Prose and long editor | Georgia, Cambria, serif | 18 / 29 desktop, 18 / 28 phone | 400 |
| Excerpts and short authored notes | Same serif | 16 / 25 | 400 |
| Navigation, lists, tables | Same sans | 15 / 22 | 400, 600 for names |
| Labels, buttons, metadata | Same sans | 14 / 20 | 400 or 600 |
| Column and group captions | Same sans | 12 / 17 | 600, +0.06em, uppercase sparingly |
| Preview of Markdown, file path | Cascadia Mono, Consolas, monospace | 14 / 21 | 400 |

Use tabular figures for data, ages, percentages and dates. Keep long headings, labels and paths wrappable with hanging indentation. Preserve six levels of Markdown headings, emphasis, lists, nested attachments, blockquotes, code, footnotes, task syntax and callout distinctions. Aim for 62–72 typical characters per line of prose. Tune by eye against the synthetic passage. Use 0.9em paragraph gaps, 1.7em before a prose heading, 0.5em after. Avoid adding a full-width black line above every heading.

Spacing scale 4, 8, 12, 16, 20, 24, 32, 40, 48, 56. Use 8–12 within controls, 16–24 for related items and 32–48 between sections. Control radius 5, selection radius 4, square rules, no elevated page wrappers. Reserve a small soft shadow for a true overlay. Transition color or opacity in 100–150 ms. Avoid layout animations and keep reduced motion immediate.

## Main frame and width

- At 1440 use a 232 px left rail, 56 px top bar, roughly 52–56 px workspace insets. For a note, main content is about 770 px, a 40 px gap leads to a vertical rule, then 28 px padding and roughly 250 px of metadata. The prose itself is measure-limited. Let true comparison surfaces expand. Cap a normal note spread near 1120 px, hubs near 1440 px and simple lists near 880 px, centered in the available workspace.
- Keep the current 821 px desktop sidebar and 1181 px desktop detail-rail thresholds as starting points to avoid JS/CSS divergence. Between 821 and 1180 use 216–232 px navigation, 24–32 px insets and inline details. Use available width and shrinkable grid tracks. At 1181–1280 reduce margins and rail width before compressing text. If changing a breakpoint update all matching JS tests and media queries. Check either side of each threshold.
- At 820 and below, use one column, 16–20 px phone insets (12–16 at 320) and a closed drawer. A 390 px screen has about 350 px of content. Keep menu, current title, DEMO when applicable, Search and theme accessible. Collapse ancestors before truncating the current title. Keep the full name in the page heading. Never let the title push actions out. Use safe areas and dynamic viewport units.
- Keep the document as the main reading scroll surface. Sidebar and long dialogs may scroll independently. Ensure sticky regions leave space to read and tab at high zoom, landscape and short heights. Set scroll padding/margins so fragment targets and errors clear the header. Avoid fixed-height prose, clipped notes or an internal scroller per section.

## Interaction vocabulary

- One primary action per active task. Filled teal for the intended commit, outline for alternatives, quiet text for ordinary navigation. Preserve button/link semantics. Show both replacement choices in conflicts with equal emphasis. Danger is named and localized. Avoid accidental Enter on a destructive choice.
- Desktop controls generally 36–40 px tall, compact row controls at least 32 px. Aim for 44 × 44 touch targets including icon buttons and list triggers, with no overlapping hit areas. Editable mobile fields at least 16 px. Labels stay visible after typing. Provide hover, focus, active, selected, disabled, busy, invalid and read-only states. Explain why a guarded action is unavailable.
- Tables use semantic headers, one thin row rule, 44–52 px typical single-line rows, natural growth for longer values and 8–12 px cell padding. No zebra stripes by default. Hover and focus-within share a subtle wash. A hover does not imply whole-row navigation when there are individual controls.
- Keep horizontal scroll **inside** a labeled, keyboard-operable table wrapper. Pin row identity with an opaque background when a matrix pans. Preserve headers on long matrices with a single scrolling context if needed. Prevent sticky corner overlap, including browser focus scrolls. Add a visible scroll cue when more data lies offscreen. No horizontal document scroll.
- Target at least 4.5:1 ordinary text contrast, 3:1 large text and essential control boundaries or graphical marks against their actual neighbors. Verify light, dark, selected, hover and user-supplied color cases. In forced colors retain names, checks, boundaries and current state even without fills. Maintain semantic headings, landmarks, a skip link and natural focus order.
