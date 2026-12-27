# @dummy-proof/pack-web-typescript

The pack for the web in TypeScript: Node, Vitest and Biome, and no library for the pages. It holds data only, in the form
that [`pack-core`](../pack-core/README.md) describes.

- `pack.yaml`: what is usual for this stack, that the person takes in the identity sheet, or changes.
- `batch.yaml`: what the gate of each batch asks for besides: the types, the format, and that the tests run each file that the
  batch has changed.
- `kit.yaml`: the settings of the tools, and the rules of the code. A project that had code before keeps its own:
  it takes the boxes alone. Until a batch puts these tools in place there, the person can let a box go, with their reason.
- `documents.yaml`: the same settings, for the agent to read when a batch puts them in a project that has no kit of this pack.

The versions are written in `kit/package.txt`, with their date in `kit.yaml`. A test compares them with the ones that this
repository uses, and another one takes a project through its first batch, with the real tools.
