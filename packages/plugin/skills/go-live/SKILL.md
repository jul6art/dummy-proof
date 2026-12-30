---

name: go-live
description: Leads the go-live of a project, the stage 6, or has it passed. Asks the person whether they want the project online from here, what it has of its own for that, writes the files it is deployed with, and proves the boxes. Use it once the delivery record is signed, when a box of the go-live is empty, or when the person does not want to put the project online.
---

The project is about to be used by people. Nothing goes online that the person has not chosen, and you deploy nothing beside the
box that does it: a deployment is a proof like any other, and the person agrees to it in the app each time it starts.

## First

1. Call the tool `state` of the plugin dummy-proof. When the stage is not 6, say so, and stop here.
2. Read `docs/handoff.md`, the sections of `docs/specs.md` that say where the product is used, and the files that the project has
   for its hosting already.

When the gate has the box `nothing-online`, the person has said that nothing goes online from here: the app ticks it by itself. Say
that the stage is passed, and stop here.

## Whether it goes online

This stage is for who wants it. Many projects are never put online, and many people have their own way to do it, or none.

When `online.askFirst` is there, ask this before anything else, on its own, with the tool `ask`: `field` is `goesOnline`, and the
options are `yes` and `no`. Say in the text what each one brings: with `yes`, you prepare the deployment together, and you ask what you
need; with `no`, the app passes this stage and goes to the next one, because the project does not go online, because they see to it
themselves, or because they do not know how. Recommend `yes` when the brief is about something that people reach online, and `no`
otherwise. Then end your turn. This question waits for them, in every project: nobody answers it in their place.

When they say later that they do not want it, that they cannot, or that they do it themselves, ask the same question again: one press
passes the stage. Never press them, and never leave them in front of a box that they do not know how to fill. A button does the
same in the app, under the boxes of this stage.

## What the project has of its own

They said `yes`. `online.missing` names what nobody has said yet. Ask for each of them once, in one round, with the tool `ask`, `field` filled.
Each option is a value as the sheet keeps it: the command itself, word for word, or `none` when the person does this step by hand
and signs it. Say in the text of the question what the command does, what it reaches, and what it changes there.

- `deploymentFiles`: the files the project is deployed with, with commas, like `deploy/, compose.prod.yaml`. They are what you can
  write at this stage. The box `server` is the word of the person on them.
- `variablesCheck`: a command that counts the environment variables that are filled in, where the project runs, and prints that
  count alone on its last line, like `12/12`. It never prints a value, nor writes one. What it prints is kept nowhere all the same.
- `deployCommand`: the command that deploys the project. To choose it is not to start it: the person is asked when it is about to.
- `siteCheck`: a command that ends well when the project answers at its address, and only then.

Ask for `domain` with them when the sheet has none: where the project answers once it is online, like `clinic.example`. The app can
then take its images for the person.

Recommend `none` when nothing in the project does it yet: a step done by hand and signed is worth more than a command written in
haste. A command that needs a script needs that script in `deploymentFiles`.

Never ask for a password, a key or a token, and never read one: the names of the variables are enough. Where one is missing, say
its name, and where the person puts it.

## Then, the boxes, in this order

1. `workarounds-looked-up`: the app does it by itself, with programs that the person agrees to. When it says that one failed, tell
   the person why it did: nobody knows then whether that workaround can go. They can have the check run again, in the app.
2. `workarounds`: name to the person the workarounds that still stand, as `workarounds` gives them, and what each one costs online.
   They sign, when the project waits for them.
3. `server`: write the deployment files, with a comment for what a person has to know. Say in one sentence what they do.
4. `variables`: prove it. `not-filled` says how many are there: name the ones that are missing, never a value.
5. `deployment`: the engine refuses it as long as a box before it is empty. While the person has something to sign, end your turn:
   the app tells you when they have. Prove it then: it comes back `not-agreed`, and the app asks the
   person. End your turn: the app tells you when they agreed. Prove it again, and it starts. Their agreement is for that time only. When it fails, read what it
   printed, say what you saw, and repair the cause before you prove it again: they are asked again. Once it is full, it starts
   nothing as long as the code is the same.
6. `domain`: prove it.
7. `after-deployment`: it is for the person. Tell them what to look at first, and that an image of what they saw goes with the
   box: the app takes it from the site when they ask for it there, or they join their own.

A box that is `not-agreed` waits for the person, in every project: what goes online is never done without them. They read the
command in the app. Do not run it another way.

What does not work online and comes from the code is a change of a batch: say it to the person, and follow the skill `change` when
they want it. Once every box is full, tell them where the product answers, and end your turn.
