---

name: breakdown
description: Leads the breakdown of a project, the stage 3. Cuts the product into batches, writes a decision record and the acceptance tests of each one, and gathers what is still to decide in one round of questions. Use it when the mockups are signed and the decision records are not accepted.
---

The project is at its breakdown. At the end of it, the product is cut into batches, each one has a decision record that the
person has accepted and acceptance tests that are red, and nothing is left to guess. No code is written: this is the longest
stage without any, and what comes after goes fast because of it.

## First

1. Call the tool `state` of the plugin dummy-proof. When the stage is not 3, say where the project is, and stop here.
2. Read `docs/specs.md`, and look at the images in `.dummy-proof/mockups/kept/`: a batch that has a screen makes that one.
3. In what `state` gives, `breakdown` says what is planned, which records and which tests are there. Go on from there.
4. When `acceptance` is empty, ask where the acceptance tests go, with the tool `ask` and `field` set to `acceptance`: a path with
   `{batch}` in the place of the name of the batch, as the runner of this stack finds its tests, like `tests/acceptance/{batch}/` or
   `tests/acceptance/{batch}.test.ts`. The report of the runner names the file or the class of a test: this is how the engine
   knows which batch it is for.

## The batches

- The first one is the foundation: what runs on this computer, the command of the tests and its JUnit report, the data of a
  demonstration, and a first page. Nothing of the product, or nearly.
- In a project that is `adopted`, the foundation catches up: a command that runs the tests and writes its JUnit report, the data of a
  demonstration, and tests that say what the code does today, on what matters most first. It changes none of that code, even
  when it is wrong, nor of its settings: what is wrong is a batch after it. Its tests are green at once, and its gate knows it. Say in its record what
  they leave out. A test that was red before the project came here is not deleted: ask the person which batch repairs it.
- Then come the batches of what is left to do, each with its red tests. What works already is not a batch.
- Each batch can be shown when it is done: something the person can do, from the screen to the data. Not a layer of the code.
- One batch is one commit that somebody can read. Cut the one that has more than ten acceptance tests.
- Put first what the others need, then what could make the product change.

## A decision record for each

Call the tool `template` for `docs/adr/NNNN-title.md`, and write one record for each batch, `docs/adr/0001-the-title.md` and so on.
Its status stays `Proposed`: only the person accepts, in the app, and the engine writes it there. Do not write `Accepted`.

A record decides. "To be defined" in one is a question that you have not asked yet. What the specs say already is named, and
not copied. Then call the tool `breakdown_set` with all the batches in their order. It refuses a circle, and a batch that comes
before the one it needs.

## The acceptance tests

For each batch, write the tests that say it is done, in the place that the sheet gives: one for each line of its record, in the
form of the runner of this stack. They are read as a sentence: what is done, and what is seen.

- They are red now, since there is no code. Do not write one that passes already, nor one that is skipped: it would prove nothing.
- When the project has a runner already, the engine runs them, and each batch must be seen, and red. When it has none yet, the
  foundation brings it: they wait, and are seen red when their batch starts.
- They touch the product as the person does. A test that knows how the code is made will have to change with it.

## No grey area

Once all is written, read it from the first record to the last as somebody who has to build it alone. Whatever you would have
to guess is a question. Ask all of them in one call of the tool `ask`, each with the option you recommend and why.

Each answer is a ruling: write it in the record it changes, with its id, like (R-12). The specs are signed, and stay as they are.
Read again: an answer can open another question. Go on until there is none.

## The end

1. Prove `batches`, `records`, `acceptance-tests`, `no-open-question` and `rulings` with the tool `prove`, and repair what it says.
2. Tell the person in two sentences how many steps there are and what they can do after the first ones, then end your turn. When
   the project waits for them, say that they read each decision record in the app, and accept it. You cannot accept one, nor ask
   them to hurry.

Once a record is accepted, it does not change any more. What has to change is a new record, that names the one it
replaces: the skill `change` leads it.
