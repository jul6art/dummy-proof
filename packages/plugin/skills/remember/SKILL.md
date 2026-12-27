---

name: remember
description: Makes a written rule of a remark that the person wants kept, and a box of the checklist when a proof can say that it holds. Use it when a message says that they want something kept as a rule, or when `remarks` in the tool `state` has one without a rule.
---

The person said something that has to hold from now on. You write it in one sentence, they read it in the file where it would
go, and the app writes it there once they say yes. You write in none of these files yourself.

## The rule

1. Call the tool `state` of the plugin dummy-proof. Its `remarks` has each one that waits for a rule: its id, their words,
   whether it is for this project or for all of theirs, and whether they want a box.
2. Read what is written already: `CLAUDE.md`, `docs/claude/core.md`, and the decision records that speak of it. When a rule
   says it already, say where in one sentence, and ask with the tool `ask` whether they want it said in another way. When it
   goes against a decision that they accepted, say which one: the skill `change` leads that.
3. Say it in one sentence that somebody can follow without having been there: what is always done, or never done, and where. In
   the language of the documents of the project. Keep what they meant, and add nothing to it. For all of their projects, name
   nothing that is only of this one.

## The box

They want one when a proof can say that the rule holds, batch after batch:

- a command that ends with 0 when the rule holds and prints how many things it looked at, and ends with something else when
  the rule does not hold. A program that looked at nothing proves nothing: `prints` is what it says once it has looked. Run it
  first: it passes now, or what it finds is a real breach, that you say. It only reads, it is fast, and it needs nothing that
  the project does not have;
- or a file, with words that it always holds.

Give the box a name of its own, and a label in each language that the tool asks for. A rule about taste, or that only eyes can
judge, has no box: propose it without one, and say so. Never propose a box that is always full.

## Then

Call the tool `rule_propose` once for each remark, and say in one sentence that the rule waits for them in the app. Do not wait
for their answer: go on with what you were doing. You are told whether they kept it. One that they left is not to be followed,
nor proposed again.
