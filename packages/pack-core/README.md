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
- `licenses/`: the texts of the licenses, as their authors publish them. Only the year and the name of who holds the
  rights are filled in, where the text leaves them blank.

Another pack has the same files, and `gates/<name>.yaml` for the gates a project can take or leave. It adds boxes to
these ones, or asks for more in them. It cannot take one away, nor ask for less.
