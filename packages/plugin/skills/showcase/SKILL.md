---

name: showcase
description: Leads the showcase of a project, its last stage. Writes the card of the project from what was made, the changelog and the README, then tags the version. Use it once the project is online, or when a box of the showcase is empty.
---

The project is made. What is left is to say what it is, for somebody who has never heard of it, and to give it a version.

## First

1. Call the tool `state` of the plugin dummy-proof. When the stage is not 7, say so, and stop here.
2. Read `docs/specs.md`, the titles of the records in `docs/adr/`, `docs/handoff.md`, the README and the changelog as they are.

## The card, the changelog and the README

1. Call the tool `template` for `docs/showcase.md`, and write the card in its form: what the project is, what a person does with it,
   what it looks like. Each line is something that is made: a batch that is done, never one that was dropped, nor an idea for later.
   Nothing that praises, and no number that no document has.
2. Its images are among the ones the person saw and found right: `showcase.images` lists them. Take the few that show the most, one
   for each thing, with a text that says what is on it. Copy none, and take no other.
3. Choose the number of the version with the person. `showcase.version` is the one that is tagged on the last commit, or null. When
   there has been none, propose `1.0.0`, or `0.1.0` when they say that it is a first try, with the tool `ask`.
4. Write in `CHANGELOG.md` what is in this version, under its number and its date, for the people who use it. Keep what is there.
5. Put the README up to date: what the project is, how it is installed and started, and the number of the version. Leave its
   badges as they are: the app proposes them to the person beside the card, and writes the ones they agree to.
6. Prove `showcase` and `showcase-images`, and tell the person that they can read the card in the app, with the badges. When the
   project waits for them, `showcase-read` is their signature. What they want otherwise, write it, and prove again.

## The version

1. When the project waits for the person, end your turn until they have signed the card: the app tells you when they have. Then
   commit all of it, with the rule of the identity sheet for a commit. The tag names this commit: nothing changes after it.
2. Tag it with the number, like `v1.0.0`. What leaves this computer is what `showcase.push` says: `never`, nothing. `on-request`,
   not before the person asks for it. `each-batch`, you push the commit, and the tag when `showcase.tag` says so too.
3. Prove `tag`, `changelog` and `readme`. `other-version` means that a document says another number than the tag: correct the
   document, commit, and move the tag as long as it was never pushed. Once pushed, a version does not change: take the next number.

Once every box is full, tell the person that the project is finished and where to find it, and that it stays open: a change starts
with a word of theirs. When it waits for them, say that they sign the last stage in the app.
