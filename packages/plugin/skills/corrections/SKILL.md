---

name: corrections
description: Plans what the person pinned on images of the product, in a report of docs/corrections, as one batch with an acceptance test for each point. Use it when a message says that a report is there, or when `corrections` in the tool `state` has one that is not planned.
---

The person looked at the product and pinned what is wrong. Their report is one batch, with the same gate as the others: each
point has a test that was seen red, and the person sees its screen again at the end. The report is theirs: it does not change.

## Read it

1. Call the tool `state` of the plugin dummy-proof. Its `corrections` has each report that is not done: its path, the name of
   its batch, and its points, with the page, the width and the place of each one.
2. Look at each image, at the place of the pin, then at the code that draws it. Say to yourself what the person expects there.
3. Read the decision records and the sections of the specs that speak of these pages.

## Is each point a correction?

- The code does not do what was decided, or something is ugly, cut, slow or not translated: it is one.
- What the person wants goes against a record that was accepted, or against the specs: it is not. Change nothing for it, and ask
  with `point_ask`: say which record, and what it says. Under `leave`, put the option that makes a change of decision of it:
  once the person picks that one, the point is out of the batch, and the skill `change` leads it.
- You do not understand it, or two answers are possible: ask with the tool `ask`, with what you recommend and why.

A point that you find useless is not yours to drop: only the person takes one out, with their answer, or by themselves in the
app as long as the batch is not done. `isOut` says it in `state`. It needs neither a test nor a screen any more. What you
corrected for it already can stay, when it breaks nothing. When none is left, there is no batch: plan nothing, and delete the
record that you had proposed for it if the person has not accepted it.

## Plan it

1. Call the tool `template` for `docs/adr/NNNN-change.md`, and write the record under the number that follows the last one.
   `Adds` has the batch, by the name that `state` gives, like `` `corrections-2026-01-31` (needs `booking`) ``: it needs the batches
   whose code it corrects. The four other lines say `nothing`.
2. Its acceptance tests are a list with one line for each point, that begins with its id: `P-1`, what is seen, and what will be.
3. Call `state` again: `problems` in `changes` says what stops the record. Then tell the person in two sentences what the batch
   corrects, and, when the project waits for them, that they accept its record in the app.

## Once it is accepted

1. Write one acceptance test for each point, at the place of the tests of the batch, with the id of the point in its name:
   `P-1: the button stays above the footer`. The gate looks for each id, and for a red test. A point about how a page looks has a
   test too: the size, the place, the contrast or the words of what the person pinned.
2. The person starts the batch in the app, and the skill `batch` leads it. Its `screens_set` names each page of the report the
   way the report does: the person sees the same screens again, corrected.
