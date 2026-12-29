---

name: change
description: Changes a decision that was accepted, from the stage 3 on. Writes a new decision record that names the one it replaces, the batches to do again, to add or to drop, and the sections of the specs to write again, then follows it once the person has accepted it. Use it when the person wants something else than what a record says, or when what was decided does not hold.
---

A decision that was accepted does not change: a new one replaces it, and says what this does to the batches. The person accepts
it in the app, and nothing moves before that. So the history of the decisions stays true, and a change costs what it costs.

## Is it one?

- The person wants something that a record, or the specs, say otherwise: it is.
- What was decided cannot be made, or does harm: it is. Say what you saw, and what you would do instead.
- The code does not do what the record says: it is not. That is corrected in the batch at work, or by a finding.
- A word to put right in the handoff, or a new idea for later: it is not.

When you are not sure of what the person wants, ask with the tool `ask`, with what you recommend and why.

## Write it

1. Call the tool `state` of the plugin dummy-proof: `changes` says what is proposed already. Read the records it touches, and
   the sections of `docs/specs.md` that speak of it.
2. Call the tool `template` for `docs/adr/NNNN-change.md`, and write the record under the number that follows the last one. Its
   status stays `Proposed`: only the person accepts.
3. Its first lines say what it does, and the engine does that, no more and no less. Each has names between backticks, or `nothing`:
   - `Supersedes`: the record, by its number. When only one of its decisions changes, the words of this one in brackets, as they
     are written there: the rest stays.
   - `Reopens`: the batches that go through their whole gate again. The batch of a record that is replaced is one of them, or it
     is dropped. A batch that now comes after another one says so: `` `booking` (needs `zones`) ``.
   - `Adds`: new batches. Each one has a record of its own, from the template `docs/adr/NNNN-title.md`, named with its number:
     `` `zones` (ADR-0010, needs `slots`) ``. The person accepts them together.
   - `Drops`: the batches that are not made any more. Their records are replaced by this one.
   - `Specs`: the titles of the sections to write again.
4. Call `state` again. In `changes`, `problems` says what stops it, and `unnamed` the batches that are built on what changes and
   that it does not name. For each of these, open it again, or say in the record why it holds.
5. Tell the person in two sentences what changes and what it costs. When the project waits for them, say that they accept it in the
   app. Then go on with what does not depend on it, or stop. Asked for something else, write the record again. Given up, delete its file.

## When it is refused

A message says so, with the reason. The record keeps it, and does not change any more. The decision before it holds: go on with it.
When the reason asks for something else, propose that in a new record, under the next number. Do not propose the same thing again.

## Once it is accepted

A message says so, with the batches and the sections. When a batch is at work, do this inside it. Otherwise, do it now:

1. Write the sections of `docs/specs.md` that are named, and no other: the gate reads each one. The person signs the specs again,
   in the gate of the stage.
2. Write the acceptance tests of the batches that are opened again or added, from the record. They can change until they are seen
   red: at least one must be, for what is new. Take out the ones of a batch that is dropped, and its code when the record says so.
3. When no batch is at work, commit this alone: the records, the specs and the tests, with a message that says what was decided.
4. Say in one sentence which batches are done again, and stop: the app starts them, or the person does when the project waits for
   them.
