# @dummy-proof/pack-core

The neutral pack that ships with the product: checklists, templates and roles, for no stack in particular.
It holds data only.

- `pack.yaml`: its name, its version, its languages, and the version of the format of a pack.
- `stages/<n>.yaml`: the boxes of the gate of each stage, from 0 to 7, each with the proof that ticks it.
- `batch.yaml`: the ones of the gate of a batch.

Another pack has the same files, and `gates/<name>.yaml` for the gates a project can take or leave. It adds boxes to
these ones, or asks for more in them. It cannot take one away, nor ask for less.
