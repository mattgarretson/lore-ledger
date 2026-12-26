# Question bank

**Discussion draft · Independent · Markdown input and saved answers**

I want to sit down in the mood to work on magic, pick Magic, and get one unanswered question. Other days I want to draw from everything. I can prepare questions in a chat beforehand and drop the resulting Markdown into the vault. The wiki should work offline without a model, API key or paid service.

## What the bank needs to do

- Show total, unanswered and answered counts for the whole bank and each subject.
- Let me create a subject in the app, including an empty one. Characters, Magic and Society are examples. I can choose my own subjects.
- Read Markdown files I add later. Adding a second batch to Magic must preserve the first batch and its answers.
- Let me answer one random open question at a time, either from one subject or across the entire bank.
- Save my answer under its question in the original Markdown file. That file now contains original writing. Never replace it when adding more questions.
- Make the answer useful elsewhere in the wiki. Keep the original wording even if I later turn part of it into a rule or a passage in a character note.

## A proposed session

Open **Question bank** under Work. Make it available even before there are any files. Show **New subject**, **Answer from all subjects** and one row per subject. Each row has its own **Answer** action. Selecting a count opens the corresponding list so I can browse saved answers.

| Subject | Total | Unanswered | Answered |
| --- | ---: | ---: | ---: |
| All subjects | 10 | 7 | 3 |
| Magic | 6 | 4 | 2 |
| Characters | 4 | 3 | 1 |
| Society | 0 | 0 | 0 |

Choosing Magic gives me one of four questions. Choosing all subjects gives each of the seven open questions an equal chance. Shuffle the eligible questions once per session. Keep the chosen scope and show the subject and source file above the question.

> **Magic · Advancement**
>
> If someone drinks a color and never uses it, will it still grow?

Give me room for a multi-paragraph answer, then **Save and next**, **Skip** and **End session**. A blank answer cannot be saved. Skip leaves the question open and sets it aside for this session. If I’ve typed something, protect the draft before skipping or leaving. Advance only on a confirmed save. Keep text on refusal and never retry an uncertain save automatically.

When only skipped questions remain, offer **Revisit skipped** or **Finish**. Distinguish that from having answered everything. Never silently switch from a finished subject to the whole bank.

## Proposed Markdown layout

One folder per subject, with any number of question files inside. For example, `wiki/Questions/Magic/Advancement.md` and `wiki/Questions/Magic/Fusion.md` both contribute to Magic. Show the folder path and a small format example on the subject page. A file added through Obsidian appears through the normal vault refresh. Folder names define subjects, so a new folder with a valid file also works without a setup step.

```markdown
# Advancement

## If someone drinks a color and never uses it, will it still grow?

Yes, but only for the first week. After that it needs regular use.

## Does training while exhausted slow their progress?
```

In this example, two questions count toward Magic. One is answered. The example answer is fictional. Each level-two heading is a question. Everything below it up to the next level-one or level-two heading is its answer. Whitespace alone means unanswered. Keep introductory material above the first question out of counts. Allow deeper headings, links, lists and fenced examples inside answers. Show formatting issues with the filename instead of silently dropping a batch.

## Reusing answers — proposal for discussion

Choose a default destination once for a batch of questions. For example, a file of questions about training could point to the Advancement section of a magic system note. This can be part of the generated Markdown or chosen in the app. An individual question can override the default. Files without a destination still work.

On the destination page, show a **Related answers** section drawn from the original files. Include the question with the answer so a reply like “Only in the first week” makes sense. Link back to the original. Edits there update every view. Unanswered questions stay out. No filing step interrupts **Save and next**.

Explicit links in an answer can connect it to additional notes. The current wiki already shows a backlink for `[[Mira Fen]]` inside a `wiki/` file. Plain names there do not create automatic mentions. An explicit mention alone does not make a statement canon.

Keep **Answered** separate from deciding what belongs in canon. A possible later action is to select a passage, revise it into a rule and preview it in its destination. Leave the rest of the answer in place. A calculation should use only a confirmed value for a rule the app understands. No model is needed to display the related answers.

## Still to decide

**What should travel with an answer?** Decide whether the related view is enough for the first version, which answers need a separate canon edit, and whether any questions should supply structured values. The destination format and promotion workflow are open.

**What does a character question apply to?** The counts above assume each question is answered once. A reusable question such as “What would this person never forgive?” could instead have a separate answer per character. That would require a target picker and a different definition of completion. Keep this separate until decided.

## Implementation notes for later

- Follow the [shared implementation notes](README.md#implementation-notes). Keep bank questions separate from the magic note’s Open Questions, tasks, Random item and story relationships. Use the existing `wiki/` convention for app data. Reuse the review controls and draft handling where useful.
- Empty folders alone may disappear from a note-based index. A proposed **New subject** action creates a starter Markdown file with just a title. The existing edit path expects a note to exist. Give creation its own checked, local-only operation confined to the bank folder. Reject unsafe or duplicate names and never overwrite a file. Verify empty subjects survive restart.
- Share one section parser between the reader and writer. Refuse ambiguous duplicate headings within one file, stale targets and an answer that would create another question. Save through the guarded note edit path and preserve surrounding bytes, history and Undo. Derive counts from the notes after each change. Any routing metadata must be excluded from answer text and completion counts.
- Recheck eligibility after outside edits. If another tab answers the current question, preserve any draft and show the saved version. Readers can browse counts and answers without editing. No automatic transfer of text to a chat service or into canon notes.

## Checks with disposable notes

- [ ] Reproduce the table, add a second Magic file with two blank questions, and see 12 total, 9 unanswered, 3 answered. Existing answers survive.
- [ ] Create Society in the app and restart with zero questions. Add its first batch in Obsidian and see it become selectable.
- [ ] With a deterministic shuffle, verify subject isolation, equal eligibility across subjects, no repeats before exhaustion, skipped-only and all-answered states.
- [ ] Save a multiline answer, reload, find it from Answered and verify its Markdown. Test Undo, an outside edit, a failed save, draft recovery, duplicate names and reader mode.
- [ ] For the proposed related view, verify that two answers in one batch appear at the chosen destination, an external correction appears there once, and the destination file stays byte-identical. A missing destination never prevents saving the answer.
