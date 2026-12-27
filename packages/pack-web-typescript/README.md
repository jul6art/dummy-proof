# @dummy-proof/pack-web-typescript

The pack for the web in TypeScript: Node, Vitest and Biome, and no library for the pages. It holds data only, in the form
that [`pack-core`](../pack-core/README.md) describes.

- `pack.yaml`: what is usual for this stack, that the person takes in the identity sheet, or changes.
- `batch.yaml`: what the gate of each batch asks for besides: the types, the format, and that the tests run each file that the
  batch has changed.
- `kit.yaml`: the settings of the tools, and the rules of the code. A project that had code before keeps its own:
  it takes the boxes alone. Until a batch puts these tools in place there, the person can let a box go, with their reason.
- `gates/dependencies.yaml`: in option, no serious flaw known in the dependencies, just before the project is deployed. npm asks
  its registry, and sends it their names and versions: one that `.npmrc` names, and that knows of no flaw, finds none. A flaw that is published in the morning can hold a project that has
  nothing to do with it: the person lets the box go, with their reason.
- `gates/accessibility.yaml`: in option, no serious fault that axe-core finds on the screens of a batch. The project has it among
  what it is developed with. What a page holds from another place is not looked at.
- `documents.yaml`: the same settings, for the agent to read when a batch puts them in a project that has no kit of this pack.

The versions are written in `kit/package.txt`, with their date in `kit.yaml`. A test compares them with the ones that this
repository uses, and another one takes a project through its first batch, with the real tools.
