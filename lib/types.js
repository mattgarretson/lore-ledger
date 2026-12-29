// The shapes the wiki passes around, written down once so the type check can hold every file
// to them. Nothing here runs: other files refer to these with `import('./types.js').Name`.
// When a shape changes, change it here first, then `npm run check` lists everywhere it's used.

export {};

/* ---------- settings ---------- */

/**
 * config.json, plus the command-line overrides.
 * @typedef {object} Config
 * @property {string} [vault]
 * @property {number} [port]
 * @property {boolean} [demo]  identify a synthetic wiki and hide external Obsidian actions
 * @property {string[]} [aliasProperties]  properties whose values count as names for a note
 * @property {Record<string, string>} [colorWords]  color name -> hex, in the colors' canonical order
 */

/* ---------- notes ---------- */

/** A note's properties, as parsed from the YAML at its top. @typedef {Record<string, unknown>} Props */

/**
 * @typedef {object} Heading
 * @property {number} line  source line in the complete body
 * @property {number} level
 * @property {string} text
 * @property {string} slug
 */

/**
 * A paragraph, list item or code block, as plain text, with the heading it sits under.
 * @typedef {object} Block
 * @property {string} text
 * @property {string} section
 * @property {string | null} slug
 * @property {number | null} line  line in the note's body where it starts, after the properties
 * @property {number} firstLine  how much of the text was written on that line
 */

/**
 * A link or plain-text mention from one note to another.
 * @typedef {object} Ref
 * @property {string | null} toId  null when the link points at a note that doesn't exist
 * @property {string | null} raw   what the link said, for links to missing notes
 * @property {'link' | 'mention'} kind
 * @property {string} section
 * @property {string | null} slug
 * @property {string} snippet      HTML around the link
 * @property {number | string} blockIndex
 */

/**
 * A checkbox, as the note renders it.
 * @typedef {object} RenderedTask
 * @property {string} scope
 * @property {string[]} notes
 * @property {boolean} notesReadOnly  editing these reviews requires the source editor
 * @property {boolean} checked
 * @property {boolean} dropped
 * @property {number | null} line  line in the note's body, after the properties
 * @property {string} html
 * @property {string} section
 * @property {string | null} slug
 */

/**
 * A checkbox with its line and review notes.
 * @typedef {RenderedTask & { raw: string | null, notesHtml: string[] }} Task
 * @typedef {Task & { id: string, title: string }} TaskItem
 * @typedef {{ id: string, raw: string, scope: string, action: 'done' | 'drop' | 'reopen' | 'note', notes?: string, expectedNotes?: string[] }} TaskUpdate
 */

/**
 * What renderNote() makes of a note's body.
 * @typedef {object} Rendered
 * @property {string | null} title  the note's first heading, if it opens with one
 * @property {Heading[]} headings
 * @property {Ref[]} refs
 * @property {RenderedTask[]} tasks
 * @property {Block[]} blocks
 * @property {string[]} tags
 * @property {string} html
 * @property {string} [prose]  the html without the lines asked to be left out, if any were
 */

/**
 * One note or .base table in the vault, as the scan built it.
 * @typedef {object} Note
 * @property {string} id      path without .md: "Characters/Watch/Mira Fen"
 * @property {string} path    path with its extension, from the vault folder
 * @property {string} name
 * @property {string} folder
 * @property {boolean} isBase
 * @property {Props} props
 * @property {string | null} type  the Type property, or 'Table' for a .base
 * @property {number} mtime
 * @property {string[]} warnings  problems shown on the note's page
 * @property {string[]} tags
 * @property {string[]} aliases
 * @property {string} title
 * @property {string} html
 * @property {string | null} prose  for a character: html without the Advancement and Abilities
 *   sections, which their page shows in its own panels. Null for every other note.
 * @property {Heading[]} headings
 * @property {Ref[]} refs
 * @property {Task[]} tasks
 * @property {Block[]} blocks
 * @property {number} words
 * @property {string} excerpt
 * @property {Set<string>} outgoing  ids this note links to
 */

/* ---------- changing files ---------- */

/**
 * A file as read from disk, ready to change.
 * @typedef {object} SourceFile
 * @property {string} rev        sha256 of the file's bytes
 * @property {string | null} text  null if it isn't plain text the wiki can edit
 * @property {boolean} [bom]
 * @property {boolean} [crlf]
 * @property {Uint8Array} buf  the bytes as read (a Buffer, on the server)
 */

/** A file whose text could be read, which is all an edit ever gets. @typedef {SourceFile & { text: string }} ReadableFile */

/** @typedef {Pick<ReadableFile, 'rev' | 'text'>} Revision */
/** @typedef {Revision & { id: string }} SourceUpdate */

/**
 * A note to make. Only an ability has `needs` and `ledBy`, and only those and characters have colors.
 * @typedef {object} NewNote
 * @property {string} name  its file's name, without .md
 * @property {string} folder  '' for the top of the vault. One that isn't there yet is made.
 * @property {string} type  '' for a plain note
 * @property {string[]} colors  for a character, in the order they plan to drink them
 * @property {string} needs
 * @property {string} ledBy
 * @property {{ key: string, value: string | string[] }[]} props  any others, like Trade or Keeper
 * @property {string} text  what it says, in Markdown
 * @property {PartLine[]} [parts]  for an ability: its Effects, Growth and Limitations
 */

/**
 * How far along a Growth line is: "At first", "Around N%", "At soft cap" or "Past soft cap".
 * @typedef {'first' | 'around' | 'soft cap' | 'past'} GrowthStep
 */

/**
 * One line for an ability note's Effects, Growth or Limitations, as a form sends it.
 * @typedef {{ part: 'Effects', kind: string, text: string }
 *   | { part: 'Growth', stage: GrowthStep, percent: number | null, color: string | null, text: string }
 *   | { part: 'Limitations', text: string }} PartLine
 */

/**
 * A change to the dated notes under an ability someone lists. `raw`, `section` and `line` are the
 * ability's line; `progress` is the note being changed or deleted, as the page showed it.
 * @typedef {{ raw: string, block?: string }} ProgressTarget
 * @typedef {{ day: number, approx: boolean, level: number | 'soft cap' | null, note: string }} ProgressFields
 * @typedef {{ id: string, raw: string, section: string, line: number } & (
 *   ({ action: 'add' } & ProgressFields)
 *   | ({ action: 'edit', progress: ProgressTarget } & ProgressFields)
 *   | { action: 'remove', progress: ProgressTarget })} ProgressEdit
 */

/**
 * How someone came to an ability, as the ability form sends it. `who` is a note's id.
 * @typedef {{ way: import('./noteshape.js').LearnedWay, who: string | null, firstTried: number | null, approx: boolean, note: string }} LearnedAsk
 */

/** The identities sent by the editing controls. The server still validates
 * untrusted JSON and compares the original on disk for every request.
 * @typedef {{ id: string } & (
 *   { kind: 'color', color: string, bucket: string } | { kind: 'pair', key: string } |
 *   { kind: 'triple', key: string, section: string } | { kind: 'questions' }
 * )} ListAddress
 * @typedef {{ id: string, raw: string, scope: string, line: number, block?: string }} NoteTarget
 * @typedef {{ id: string, key: string, expected: string }} PairTarget
 * @typedef {Pick<PersonAbility, 'raw' | 'section' | 'line' | 'block'>} EntryTarget
 * @typedef {{ action: 'add' } | ({ action: 'edit' } & EntryTarget)} EntryEdit
 * @typedef {{ action: 'remove' } & EntryTarget} EntryDelete
 * @typedef {{
 *   '/api/source': SourceUpdate,
 *   '/api/task': TaskUpdate,
 *   '/api/note-bullet': NoteTarget & ({ action: 'edit' | 'below' | 'under', text: string } | { action: 'remove' }),
 *   '/api/bullet': { list: ListAddress } & ({ action: 'add', text: string } | { action: 'edit', raw: string, text: string } | { action: 'remove', raw: string }),
 *   '/api/pair': PairTarget & { status: string, note: string },
 *   '/api/pair-fields': PairTarget & { name: string, early: string, gist: string },
 *   '/api/pitch': { id: string, section: string, raw: string, clause: string, accept: boolean },
 *   '/api/combo': { id: string, section: string, raw: string, colors: string[] },
 *   '/api/colors': { id: string, color: string, on: boolean },
 *   '/api/color-order': { id: string, expected: string[], colors: string[] },
 *   '/api/milestone': { id: string } & (EntryDelete | EntryEdit & { day: number, approx: boolean, words: string }),
 *   '/api/ability': { id: string } & (EntryDelete | EntryEdit & { ability: string, day: number | null, approx: boolean, note: string, learned?: LearnedAsk | null, learnedWas?: string }),
 *   '/api/ability-part': { id: string, line: PartLine },
 *   '/api/ability-progress': ProgressEdit,
 *   '/api/new-note': NewNote,
 *   '/api/undo': { change: string }
 * }} SaveRequests
 */
/** @typedef {Pick<SourceFile, 'rev' | 'text'> & { id: string, title: string, path: string }} SourceView */

/**
 * What a change answers. `saved` is the only success; lib/actions.js turns every other status
 * into an error reply.
 * @typedef {{line?:number, scope?:string, raw?:string}} EditLocation
 * @typedef {{body:string} & Required<Pick<EditLocation, 'raw'>>} PairRewrite
 * @typedef {{body:string} & Required<Pick<EditLocation, 'raw'|'scope'>>} TaskRewrite
 * @typedef {{status:'saved', warning?:string, warnings?:string[]} & (
 *   ({rev:string, change?:string} & EditLocation) | {id:string, label:string, change?:string} | {id:string, rev:string, change?:string}
 * )} Saved
 * @typedef {{status:'conflict', rev:string, text:string}
 *   | {status:'bad-fields', problem:string}
 *   | {status:'breaks-ladder', problems:string[]}
 *   | {status:'gone'|'changed'|'unreadable'|'backup-failed'|'bad-copy'|'bad-request'|'bad-colors'|
 *      'bad-color'|'full'|'has-comment'|'bad-day'|'bad-milestone'|'not-ability'|'bad-link'|
 *      'two-magic-notes'|'exists'|'bad-level'}} EditFailure
 * @typedef {Saved | EditFailure} EditResult
 */

/**
 * What an edit function given to vault.editFile() returns: the new text, a status to stop
 * there, or null when what it was asked to change isn't there any more.
 * @typedef {({text:string} & EditLocation) | EditFailure | null} EditOutcome
 */

/**
 * The story's calendar, from wiki/Calendar: which real date Day 0 is, and named periods.
 * @typedef {object} Calendar
 * @property {string | null} dayZero  YYYY-MM-DD, or null if it isn't set
 * @property {{ day: number, name: string }[]} periods  in day order
 */

/* ---------- the magic system ---------- */

/**
 * A warning about a character, and what's wrong by identity: its words change as things get
 * partly fixed (which colors are missing, which rule is the first to fail), but its keys don't.
 * @typedef {object} Problem
 * @property {string} text
 * @property {string[]} keys  one for each thing the warning says is wrong, without its day
 */

/**
 * What a check found. `masked` is what was wrong too but went unsaid, behind a warning that
 * comes first: when a fix uncovers one of those, the fix didn't cause it.
 * @typedef {object} Checked
 * @property {Problem[]} found
 * @property {string[]} masked
 */

/**
 * A line of a note shown on a page: as plain text and as HTML.
 * @typedef {object} Item
 * @property {string} text
 * @property {string} html
 */

/** An Item that can be edited, so it keeps the line as written. @typedef {Item & { raw: string }} ListItem */

/**
 * Where a passage came from.
 * @typedef {object} From
 * @property {string} id
 * @property {string} title
 * @property {string} section
 * @property {string | null} slug
 */

/** A passage gathered from somewhere in the vault. @typedef {Item & { from: From }} Passage */

/** @typedef {Passage & {line:{color:string, raw:string}}} WallPassage */
/** @typedef {Passage & {color:string, raw:string}} Decision */
/** @typedef {Decision & {clause:string, keys:string[]}} Pitch */
/** @typedef {{kind:'solo', color:string} | {kind:'undecided'} |
 * {kind:'combo'|'ruledOut', key:string, part:WallPassage, how?:string}} WallReading */

/** A character, by note. @typedef {{ id: string, title: string }} Who */

/**
 * Someone who has, or is planned to have, a color, pair or triple, and how far along they are
 * as far as their milestones go.
 *   color:  planned, growing, soft cap
 *   pair:   planned, seasoning (both drunk, led by `lead`), fused (dual system built)
 *   triple: planned, working (all three drunk), fused (tri-color system built)
 * @typedef {Who & { stage: string, lead?: string, capillaries?: string | null, atCeiling?: boolean }} Holder
 */

/**
 * A color's wall line, with what the wiki read in it.
 * @typedef {ListItem & { reads?: WallReading[], pitches?: {keys:string[]}[] }} WallLine
 */

/**
 * @typedef {object} Color
 * @property {string} name
 * @property {string} key   lower case, for addresses
 * @property {string} hex
 * @property {string} label   its one-word domain from The Six Colors
 * @property {string} detail
 * @property {ListItem[]} nature
 * @property {ListItem[]} max
 * @property {WallLine[]} wall
 * @property {From | null} source
 * @property {Holder[]} holders
 * @property {Passage[]} questions
 * @property {Passage[]} elsewhere
 * @property {Passage[]} handedTo  what other colors' walls hand to this one alone
 * @property {{ color: string, key: string, needs: Passage[], neededBy: Passage[] }[]} [partners]
 * @property {string[]} [triples]  keys of the triples that use it
 */

/**
 * What a pair or triple gathers from other notes.
 * @typedef {object} Gathered
 * @property {Holder[]} holders
 * @property {WallPassage[]} fromWalls
 * @property {WallPassage[]} ruledOut
 * @property {Pitch[]} pitched
 * @property {Passage[]} elsewhere
 * @property {Passage[]} questions
 */

/**
 * @typedef {Gathered & {
 *   expected: string,
 *   raw: { early: string, gist: string },
 *   key: string,
 *   colors: [string, string],
 *   name: string,
 *   early: Item | null,
 *   gist: Item | null,
 *   status: string,
 *   statusNote: ListItem | null,
 *   details: ListItem[],
 *   source: From,
 * }} Pair
 */

/**
 * @typedef {Gathered & {
 *   key: string,
 *   colors: string[],
 *   name: string,
 *   tier: string,
 *   summary: Item | null,
 *   fields: (ListItem & { label: string | null })[],
 *   verdict: Item | null,
 *   source: From,
 * }} Triple
 */

/* ---------- advancement ---------- */

/**
 * One line under a character's Advancement heading: when, and what happened.
 * @typedef {import('./noteshape.js').MilestoneEvent & {
 *   day: number,
 *   approx: boolean,
 *   note: string,
 *   raw: string,
 *   line: number,
 *   block?: string,
 *   section: string,
 * }} Milestone
 *   approx  written with "~": around that day
 *   note    whatever follows what happened, the writer's own words
 *   raw     the line as written, and `line` its number in the note's body
 */

/**
 * A milestone on a character, with the ladder step they're on once it has happened. Milestones on
 * the same day count in the order written. `html` renders the words after the day without
 * comments. `notesHtml` is what's written indented under it.
 * @typedef {Milestone & { step: number, html: string, notesHtml: string }} PersonMilestone
 */

/**
 * A color someone has drunk, on a given day.
 * @typedef {object} ColorProgress
 * @property {string} name
 * @property {number | null} drankOn
 * @property {boolean} softCap
 * @property {number | null} level  rough percentage of its maximum, or null if nothing says
 * @property {boolean} exact  true if a milestone gives the level on that very day
 */

/**
 * A pair whose colors someone has both drunk, on a given day.
 * @typedef {object} PairProgress
 * @property {string} key
 * @property {string[]} colors  in the order drunk
 * @property {'seasoning' | 'fused'} stage
 * @property {string} lead  the color drunk first, which leads until the pair is fused
 * @property {string | null} capillaries  a CAPILLARY_LEVELS key, if any milestone says
 * @property {boolean} atCeiling  overgrown and not pruned
 */

/**
 * Where a character stands on the ladder on one day.
 * @typedef {object} LadderState
 * @property {number | null} day  Infinity for "as far as written" on the server, null in JSON
 * @property {number} step  0 before their first color, then 1 to 10: the step they're on
 * @property {boolean} complete  past the final consolidation
 * @property {string[]} drunk  in drinking order
 * @property {ColorProgress[]} colors
 * @property {PairProgress[]} pairs
 * @property {{ key: string, stage: 'working' | 'fused' } | null} triple
 * @property {'first' | 'final' | null} consolidating
 * @property {boolean} sixSystems
 * @property {boolean} ready  their aversion has lifted: they could drink another color
 * @property {boolean} atCeiling  some pair's capillaries hold them back
 */

/**
 * A character, as the magic system sees them.
 * @typedef {object} Person
 * @property {string} id
 * @property {string} title
 * @property {string[]} colors  planned, in drinking order (their Colors property)
 * @property {PersonMilestone[]} milestones  in the order written
 * @property {LadderState} now  as far as their milestones go
 * @property {AbilityChoice[]} choices  abilities using only colors in their plan, for the form that adds one
 * @property {string[]} problems  what's wrong in their note: Colors, unread milestone lines, the climb, and abilities
 * @property {(PersonAbility & { notesHtml: string })[]} abilities  as listed under Abilities in their note, with what's written indented under each
 * @property {{ advancement: string, abilities: string }} extra  html of anything else written in those two sections, which their page shows after its lists
 */

/**
 * An ability as a character lists it: "- Day 395: [[Thornwall]]. Hers grows from the roots up."
 * @typedef {object} PersonAbility
 * @property {string | null} id  the ability note, or null if the link isn't to one
 * @property {string} name  as linked
 * @property {string} target  link destination without its alias
 * @property {number | null} day  when they picked it up, if written
 * @property {boolean} approx
 * @property {string} html  their own version: the rest of the line
 * @property {string} note  the same, as written
 * @property {string} [block]
 * @property {string} section
 * @property {string} link  including any alias
 * @property {number} line  where it is in the note's body, for the ability form
 * @property {string} raw   the line as written, so a change made elsewhere isn't overwritten
 * @property {AbilityProgress[]} progress  the dated notes indented under it
 * @property {number | null} level  their own skill with it, as last written in their notes: how practiced they are
 * @property {number | null} since  the day that level was written, or the day they picked it up for 0%
 * @property {GrowthNow[]} growth  the Growth stage they've reached, as far as written
 * @property {LearnedAt[]} learnedAt  their level in its colors on the day they picked it up
 * @property {LearnedHow | null} learnedHow  the "Learned:" note under it: how they came to it
 * @property {number} [learnedLine]  where that note is in the body, or -1
 */

/**
 * How someone came to an ability, from the "Learned:" note under it.
 * @typedef {object} LearnedHow
 * @property {import('./noteshape.js').LearnedWay} way
 * @property {{ id: string | null, name: string, link: string, target: string } | null} who  id is null for a note not written yet;
 *   link is what's inside the [[ ]], target the same without any display name
 * @property {number | null} firstTried
 * @property {boolean} approx
 * @property {string} note  the rest, as written
 * @property {string} html  the rest
 * @property {string} raw  the line as written
 * @property {string} notesHtml  what's indented under it, as html
 */

/**
 * Their level in one of an ability's colors when they learned it. Null if not drunk by then.
 * @typedef {{ color: string, level: number | null }} LearnedAt
 */

/**
 * An ability someone could pick up: `blocked` says why they can't yet, as far as their milestones
 * go, and `from` is the first day they could have, if they can.
 * @typedef {{ id: string, blocked: string | null, from: number | null }} AbilityChoice
 */

/**
 * A dated note on how someone's version of an ability has come along: "  - Day 90: Around 30%. Quieter now."
 * @typedef {object} AbilityProgress
 * @property {number} day
 * @property {boolean} approx
 * @property {number | null} level  their level with the ability, if written at its start
 * @property {string} html  the rest of it
 * @property {string} note  the rest of it, as written, for the form that changes it
 * @property {boolean} softCap  its level was written as "At soft cap"
 * @property {number} line
 * @property {string} raw
 * @property {string} [block]  what's indented under it, so a change can't drop what the page didn't show
 * @property {string} notesHtml  what's indented under it, as html
 */

/**
 * The Growth stage someone has reached with an ability, for one color it follows.
 * @typedef {object} GrowthNow
 * @property {string | null} color  the color these stages follow, or null for their own level with the ability
 * @property {number | null} level  that level
 * @property {{ label: string, html: string } | null} stage  null if they haven't reached any written stage
 */

/**
 * One Growth line on an ability note, ready to show.
 * @typedef {import('./noteshape.js').GrowthStage & { html: string }} AbilityStage
 */

/**
 * Someone who lists an ability, as the ability's page shows them.
 * @typedef {object} AbilityUse
 * @property {string} id
 * @property {string} title
 * @property {number | null} day
 * @property {boolean} approx
 * @property {string} html
 * @property {AbilityProgress[]} progress
 * @property {number | null} level
 * @property {number | null} since
 * @property {GrowthNow[]} growth
 * @property {LearnedAt[]} learnedAt
 * @property {LearnedHow | null} learnedHow
 */

/**
 * A note with Type: Ability.
 * @typedef {object} Ability
 * @property {string} id
 * @property {string} title
 * @property {string[]} colors  in the usual color order
 * @property {'solo' | 'seasoning' | 'fused'} needs
 * @property {string | null} ledBy  for seasoning: the color that leads
 * @property {string} key  the color's name in lower case, or the pair's or triple's key
 * @property {string[]} themes  what it deals with, like fire, for grouping
 * @property {AbilityStage[]} growth  its Growth stages, in the order written
 * @property {string} summary  what it does, in short: the first paragraph of its note, as html
 * @property {AbilityUse[]} users
 */

/**
 * One of the review statuses a pair can have. See PAIR_STATUSES in lib/noteshape.js.
 * @typedef {object} PairStatus
 * @property {string} key
 * @property {string | null} written
 * @property {string} label
 * @property {string} mark
 * @property {string} action
 * @property {string} done
 * @property {boolean} [primary]
 * @property {string} [pile]
 * @property {boolean} [first]
 * @property {string} [openTitle]
 * @property {boolean} [showNote]
 * @property {boolean} [clearsNote]
 * @property {string} [empty]
 * @property {string} [tint]
 */

/**
 * Everything the magic notes add up to.
 * @typedef {object} Magic
 * @property {string[]} names
 * @property {Record<string, string>} hexes
 * @property {Color[]} colors
 * @property {Pair[]} pairs
 * @property {Triple[]} triples
 * @property {string[]} tiers
 * @property {Record<string, string>} tierNotes
 * @property {Person[]} people
 * @property {string[]} issues
 * @property {Decision[]} undecided
 * @property {Pitch[]} pitches
 * @property {ListItem[] | null} questions
 * @property {{ id: string, title: string } | null} system  null if there's none, or more than one
 * @property {{ id: string, title: string }[]} rivals  when there's more than one magic note, each of them
 * @property {PairStatus[]} statuses
 * @property {number} mostColors
 * @property {{ steps: string[], capillaryLevels: import('./noteshape.js').CapillaryLevel[], softCap: number }} ladder
 *   steps: the ten step names, from the magic note where it lists them
 * @property {import('./noteshape.js').Scale} scale  how big things get at each tier, from the Scale section
 * @property {Ability[]} abilities  every note with Type: Ability, by title
 */

/**
 * What a character's colors add up to, planned and so far.
 * @typedef {{ key: string, name: string, colors: string[] }} ComboBrief
 * @typedef {object} Powers
 * @property {string[]} colors  planned, in drinking order
 * @property {(ComboBrief & { stage: string, lead?: string })[]} pairs  every planned pair, with how far along it is
 * @property {(ComboBrief & { stage: string })[]} triples
 * @property {(ComboBrief & { add: string })[]} next
 * @property {LadderState} now
 * @property {string} stepName  the step they're on, as the magic note names it
 * @property {'solo' | 'pair' | 'triple' | null} tier  the biggest thing they can do that the Scale section describes
 */

/**
 * One character on the day page.
 * @typedef {object} DayPerson
 * @property {string} id
 * @property {string} title
 * @property {string[]} colors  planned, in drinking order
 * @property {LadderState} state  where they stand on that day
 * @property {string} stepName
 * @property {'solo' | 'pair' | 'triple' | null} tier  the biggest thing they can do that the Scale section describes
 * @property {{ day: number, step: number }[]} steps  each day their ladder step changed, for the chart
 * @property {{ id: string, title: string, level: number | null, since: number | null, growth: GrowthNow[], latest: string }[]} abilities  the ones they'd picked up by then and could use,
 *   with the Growth stage they'd reached and their latest dated note on it by then (html, or empty)
 */

/**
 * What the day page is sent.
 * @typedef {object} DayView
 * @property {number} day
 * @property {number[]} days  milestones, dated ability acquisitions and dated notes under them, in order
 * @property {DayPerson[]} people  everyone with a Colors property
 * @property {string[]} stepNames  the ten steps, as the magic note names them
 * @property {import('./noteshape.js').Scale} scale
 * @property {Record<string, string>} hexes
 */

/* ---------- the cast ---------- */

/**
 * @typedef {object} Theme
 * @property {string} label
 * @property {string} html
 * @property {From} from
 */

/**
 * @typedef {object} CastMember
 * @property {string} id
 * @property {string} title
 * @property {Props} props
 * @property {Theme[]} themes
 */

/** @typedef {{ html: string, from: From }} RelationshipEntry */

/**
 * @typedef {object} Relationship
 * @property {Who} a
 * @property {Who} b
 * @property {RelationshipEntry[]} entries
 */

/**
 * @typedef {object} Cast
 * @property {CastMember[]} people
 * @property {Relationship[]} relationships
 * @property {{ a: Who, b: Who }[]} gaps
 */

/* ---------- what the pages are sent ---------- */

/** One value of a property as a page shows it. `link` is set when the whole value is a [[link]].
 * @typedef {{ text: string, link: { href: string, id: string, wanted: boolean } | null }} PropertyItem */

/**
 * A note in lists: everything but its text.
 * @typedef {object} NoteSummary
 * @property {string} id
 * @property {string} title
 * @property {string} name
 * @property {string} folder
 * @property {string | null} type
 * @property {boolean} isBase
 * @property {Props} props
 * @property {Record<string, PropertyItem[]>} [shown]  the properties with a [[link]] or more properties in them, if any
 * @property {string[]} tags
 * @property {number} mtime
 * @property {number} words
 * @property {string} excerpt
 * @property {number} openTasks
 * @property {number} linkedFromCount
 * @property {number} mentionedInCount
 */

/**
 * A folder in the sidebar's tree.
 * @typedef {object} FolderNode
 * @property {string} name
 * @property {string} path
 * @property {FolderNode[]} folders
 * @property {string[]} notes  ids
 * @property {number} [count]  notes in it and every folder under it
 */

/**
 * /api/index: the whole vault, listed.
 * @typedef {object} IndexView
 * @property {number} version
 * @property {string} boot
 * @property {string} vaultName
 * @property {boolean} demo
 * @property {Record<string, string>} colorWords
 * @property {Calendar} calendar  from wiki/Calendar, if there is one
 * @property {FolderNode} tree
 * @property {NoteSummary[]} notes
 * @property {number} openTaskCount
 * @property {{ tag: string, count: number }[]} tags
 * @property {{ name: string, sources: Who[] }[]} wanted
 * @property {{ path: string, message: string }[]} readErrors
 * @property {boolean} canEdit  only true on the computer running the wiki
 */

/**
 * @typedef {{boot: string, version: number}} Snapshot
 * @typedef {Omit<Magic, 'colors'|'pairs'|'triples'> & {
 *   colors: Omit<Color,'elsewhere'>[], pairs: Omit<Pair,'elsewhere'>[], triples: Omit<Triple,'elsewhere'>[]
 * }} MagicSummary
 * /api/world, as the pages keep it. Detail pages load named passages separately.
 * @typedef {object} World
 * @property {string} boot
 * @property {number} version
 * @property {MagicSummary | null} magic
 * @property {Cast} cast
 * @property {boolean} canEdit
 */

/** @typedef {Who & {type:string|null, items:Pick<Ref,'section'|'slug'|'snippet'>[]}} RefGroup */
/** @typedef {{name:string, sources:RefGroup[], obsidianUrl:string}} Missing */
/** @typedef {NoteSummary & Pick<Note,'html'|'prose'|'headings'|'warnings'|'tasks'> & {
 * linkedFrom:RefGroup[], mentionedIn:RefGroup[], outgoing:(Who & {type:string|null})[],
 * propsView:{key:string, items:(PropertyItem & {browse:boolean})[]}[],
 * powers:Powers|null, ability:Ability|null, isCharacter:boolean,
 * relationships:{with:Who, entries:RelationshipEntry[]}[], themes:Theme[], obsidianUrl:string
 * }} NotePage */
/** An `undone` change is the record of an Undo, so `canUndo` on it means it can be redone.
 * @typedef {Who & {change:string, label:string, at:number, undone:boolean, canUndo:boolean}} RecentChange */
