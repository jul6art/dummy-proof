---

name: batch
description: Leads the development of one batch, at the stage 4. Its acceptance tests are seen red, its code makes them green, it is reviewed, seen, and committed once. Use it when a batch is at work, and when all of them are done and the stage waits for its proofs.
---

One batch is at work. At the end of it, somebody can do what its decision record says, every box of its gate is proven, and
all of it is in one commit. The app starts the next one: you do one batch, and you stop.

## First

1. Call the tool `state` of the plugin dummy-proof. Its `development` says which batch is at work, its record, where its
   acceptance tests are, and the rule for its commit. Its `gate` says which boxes are empty: go on from the first of them.
2. When `batch` is null, nothing is at work. With batches in `left`, the person starts one in the app: say so in one sentence,
   and stop. With none, go to the last section.
3. Read `docs/handoff.md`, the decision record of the batch, its acceptance tests, and the parts of the specs that the record
   names. A mockup that the person kept for one of its screens is in `.dummy-proof/mockups/kept/`: it is what they expect to see.

What you would have to guess is a question, asked with the tool `ask`, with what you recommend and why. The person decides;
nothing else starts before they answer. A ruling is written where it applies, with its id. What does not hold any more in a
record is not a ruling: it is a new record, and the skill `change` leads it.

When `state` says `away`, the person is not there: ask all the same, and go on with what does not need the answer. When nothing is
left of the batch without it, `batch_aside` puts the batch aside with what you changed, and another one takes its place: call
`state`, and start this skill again. A batch that comes back has its changes with it. When `aside` in `development` still names it,
they did not go back by themselves: put them back with `git stash apply` and the name that is there, and settle what differs.

When its name is in `corrections`, in `state`, it corrects what the person pinned: read its report and look at its images. Each
point has a test with its id, and `screens_set` names its pages the way the report does.

When the batch has `reopenedBy`, it was done once, and a decision has changed: read that record, and the difference with what is
there. Its acceptance tests can change until they are seen red, and at least one must be, for what is new.

When `state` says `adopted` and the batch is the foundation, it describes the code that was there, and changes none of it: that
is refused. Write what is missing around it: what runs the tests, the data of demonstration, and the acceptance tests of what the
product does today, green as soon as they are written. Prove `acceptance-red` with them: there, it says that no code changed. What
you find wrong is not repaired here: say it to the person, for a batch of its own. Its settings and what it installs were there
too: put what runs the tests in new files. When a file that was there has to change for them to run, ask for a waiver of that box
with `waiver_request`, once, and name each file with what changes in it.

## The code

1. Prove `acceptance-red` before any code: a test that nobody saw red proves nothing. The foundation brings what runs the
   tests first, and they are red after that.
2. Write a test for what you are about to write, see it red, write the least code that makes it green, then make it clean. Each
   file of code has a test that uses it. The acceptance tests are what the person accepted: they do not change.
3. Prove `acceptance-tests` when they are green.

Do what the record says, and nothing beside it. What you see on the way and that is not in the record goes in the handoff.

From the first page that the product has, start it with the command of `localStack`, in the background, and leave it running while
you work: once its page answers, the app has a link to it, and the person follows the work there. When it stops, start it again.

## What the batch leaves

Say it before the review, that reads all of it:

- `demo_set`, once the product answers on this computer, and again when one of these changes: its addresses, the accounts that
  its data of demonstration makes, and the page where they sign in. The person has them at hand, and the screens sign in with
  them: name one in `account`.
- `screens_set`: each screen that the batch adds or changes, with data of demonstration, and the product started on this
  computer. A screen that was drawn has the name of its mockup: the person sees the two side by side. An empty list when it
  changes none. Then show the first of them to the person with `preview_open`: they use the
  page in the app while you go on.
- `workarounds_set`, after `workaround_add` for what is there only until something else follows. An empty list is an answer too.
  Give a `lookup` when one of the `lookups` of `state` can say that the wait is over: the app then looks by itself, at each batch.
  Give a `trace` when the workaround leaves the same words in each of its files.
- `tests_gone_set`, when the proof of the acceptance tests has `gone`: tests that ran in the last batch and do not any more. Put
  back the ones that the batch had no reason to remove, and say why for the others. Never remove a test because it is red.
- `docs/handoff.md`, written again for this batch, with its name: what is done, what was learned, what comes next. The next
  session has nothing else.

## The review, the screens, the whole suite

1. Have the batch reviewed, the way that `work` says in `state`. Correct each finding, call `finding_resolve`, and have it
   reviewed again, until none is open. Then prove `quality`.
2. The app takes the screens. Prove `screens`: when it says that they are waited for, go on with what does not need them. The person
   looks at them, or you do when the project does not wait for them: read each image of `screens.toReadYourself`, correct what is
   wrong, and say what you see with `screens_read`. What the person says is wrong, even later, is corrected, and reviewed again.
3. Prove `full-suite`, `workarounds` and `handoff`. The suite is the last one to be proven: any change after it asks for it again. It counts the tests that ran:
   do not skip one to have it green.
4. When the gate has the box `secrets`, prove it. `found` says where something looks like a key: take it out, and read it from a
   variable. Never write its value, in an answer either. When it is none, ask with `waiver_request`, the path of its file as the box.

## The commit

A batch is **one** commit, at its end. Until the other boxes are full, `git commit` is refused, and the refusal names them: make no
commit in between, not even for yourself. To put something aside: `git stash push -u -- . ':!.dummy-proof'`. Without that end, a
command that puts files back takes the state of the project and what the person said with it, and is refused.

1. Commit all of the project, with `.dummy-proof`, by the rule of `commit` in `development`. The message says what the batch
   brings, and has its name as the project writes it.
2. When `push` is `each-batch`, push it. When it is `on-request`, push nothing before the person asks for it. When it is `never`,
   nothing leaves this computer. The same goes for `tag`.
3. Prove `commit`, tell the person in two sentences what they can do now that they could not do before, and end your turn. Add
   that they have nothing to do for this batch to end: the app runs the proofs once more, which takes as long as its tests, and
   closes it by itself. Then it starts the next one, or waits for the person.

Nobody closes a batch by hand, and no button does it: never ask the person to. When they ask why it is still open, `closing` in
`state` says it. Answer in a sentence, and end your turn: the app does not close a batch while you are at work.

## Once every batch is done

Prove the boxes `batches` and `full-suite` of the stage, repair what they say, and tell the person how to try the product. When the
project waits for them, say that they sign the development in the app. You start no other stage.
