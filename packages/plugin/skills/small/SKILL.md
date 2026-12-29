---

name: small
description: Makes one change that the person asks for in a sentence, in a project whose code is there, as a small batch - a sheet of one page that they accept in one click, its tests seen red then green, the whole suite, and one commit. Use it from the stage 4 on when no batch is at work and the person wants something changed, corrected or added, when a message says what they want changed, and when a small batch is at work.
---

The person says in a sentence what to change. You propose it on one page, they say yes in one click, and you make it. Code is
written in no other way here, and it stays quick: one change, its tests, one commit.

## Is it a small batch?

- One change, that a few files are enough for: it is.
- More than that, or several changes at once: propose the first one that is worth something by itself, and say what comes after.
- It goes against a decision that was accepted, or against the specs: it is not. Call `small_batch` with `against`: the question
  is asked, and nothing starts. When the answer is to change the decision, the skill `change` leads it.
- The person only asks something: answer, and propose nothing.

## Propose it

1. Read the code that it touches, and the instructions that the project has for you. When `state` says `adopted` with `isAsIs`,
   there are no specs and no decision records: the code and the sheets of `docs/changes/` say what the product does.
2. Call `small_batch` of the plugin dummy-proof: what changes and what does not, in the everyday words of the person, and from one
   to five acceptance tests, each one a sentence that says what somebody does and what they see. `screens` is true when what
   people see changes. Do not ask what the code can tell you: propose what you would do, and say it.
3. Say in one sentence what you propose, then end your turn. The person reads the page in the app and starts it, or the app
   does when the project does not wait for them. A message tells you. They can also say how they want it instead, in a sentence:
   propose it again with that.

Before they say yes, no code can be written.

## Make it

1. Call `state`: `gate` has the boxes, `small` what was accepted, and `development` where the acceptance tests go. The sheet in
   `docs/changes/` is what the person accepted: it does not change.
2. When the project has nothing that runs its tests, bring it first: what comes with its language when there is one, for
   installing something makes a whole batch of this one. Nobody asks for tests of the code that was there before. When
   `testCommand` or `testReport` is null in `development`, ask for it with `ask`, its name in `field`, and what you recommend.
3. Write the acceptance tests, one for each sentence of the sheet at least, and prove `acceptance-red` before any code. Then write
   the least code that makes them green, with a test for each file of code that you change, and prove `acceptance-tests`.
4. When a screen changes, say it with `screens_set`, and prove `screens`: the person sees it, or you read the images yourself
   when `toReadYourself` has them.
5. Prove `full-suite`, then `secrets` when the gate has it. Commit once, all of it with `.dummy-proof`, by the rule of `commit`;
   the message has the name of the batch. Push only when `push` says so. Prove `commit`.
6. Tell the person in two sentences what they can do now, and end your turn: the app runs the proofs once more, then closes the
   batch by itself. Nobody closes it by hand. Never propose the next change by yourself.

Nobody else reads a small batch, unless the person asks for it: the box `quality` is then there, and you have it reviewed the way
that `work` says.

## When it grows

The engine measures it at each proof. Past the size that `past` says, or once a file that says what the project installs has
changed, it is a batch like any other: the review, the workarounds and the handoff are asked for too, and taking lines out
again changes nothing. The skill `batch` says how each one is done. Say it to the person in one sentence, with the number.
