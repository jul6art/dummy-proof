# @dummy-proof/pack-core

The neutral pack that ships with the product: checklists, templates and roles, for no stack in particular.
It holds data only.

- `pack.yaml`: its name, its version, its languages, and the version of the format of a pack.
- `stages/<n>.yaml`: the boxes of the gate of each stage, from 0 to 7, each with the proof that ticks it.
- `batch.yaml`: the ones of the gate of a batch.
- `kit.yaml`: the files a project starts with, each with its template by language, in `kit/`. `{{name}}` is filled with
  the identity sheet.
- `documents.yaml`: the documents the agent writes after the kickoff, each with its form by language, in `documents/`.
  The gate of a stage can ask for the sections of a form: something is written under each title, in one of its languages.
- `badges.yaml`: the badges of a README, that the app proposes at the last stage.
- `licenses/`: the texts of the licenses, as their authors publish them. Only the year and the name of who holds the
  rights are filled in, where the text leaves them blank.

A file of `kit.yaml` can say `adopted: false`: it is for a project that starts, and one that had code before does not have it.

A box can say `when`: the project it is for, by a value of its identity sheet, or by one of a list.
A box can say `adopted`: its words and its proof in a project that had code before Dummy-Proof.

Another pack can say in `pack.yaml` what is `usual` for its stack: `code`, `testFiles`, `acceptance`, `testCommand`,
`testReport`, `localStack` and `localAddress`. It answers nothing: the person takes it, or says something else.
`knownBy` names the files at the root of a project that say, all of them together, that it is of this stack: for somebody who
works at once in a project that has code, the command of its tests is then on the page already.

A box can ask for `coverage`: tests that are green, and that run a line at least of each file that the batch has changed.
`of` says which files, as patterns, `except` which ones are left out, and `lines` where the tests write what they ran, in
the format of lcov, that the tools of most languages know. Without `command`, it is the one of the identity sheet.

A box can ask for a `score`: a number in a JSON file, that is `atLeast` this one, `atMost` that one, or both. With a `command`, that writes the
file each time: it is then a `.report.json` one, that is removed before each run. This is how a pack measures a project once it
is online: a box of `stages/6.yaml` that comes after the deployment, the command that writes the measures, and a threshold.
The way the command ends says nothing: another program that writes that file while it runs is believed in its place.

A box can ask for `faults`: what a `tool` of the project, a script that runs in a page, finds on the screens of the batch as
the app takes them. The tool is axe-core, or answers as it does. The proof keeps the version that it gives, and the mark of
its file: the project has it, and could have something else under its name. A batch has one tool for all its screens.

A box that asks for a `signature` names the files that the person reads before they sign, in `of`. With `optional`, some of
them may not be there: the page says which ones, and the person signs that there is nothing.

Another pack has the same files, and three more:

- `gates/<name>.yaml`: the gates that a project can take or leave. `boxes` are for each batch, and `stages` for the stages, by
  their numbers. `label` is its name in the settings, and `about` what the person reads before they take it. A box can say
  `before`: the box of that stage, or of the batch, that it comes before. It is there already, or in the same file.
- `lookups.yaml`: the commands that ask whether a workaround is still needed.
- `channels.yaml`: the commands that tell the person something when they are away, with the name of the project and one
  sentence.

It adds boxes to these ones, or asks for more in them. It cannot take one away, nor ask for less. A person agrees to each
command of a pack before it runs.
