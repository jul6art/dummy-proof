---

name: where
description: Says where the project is at this instant, from what was just read. Use it when the person asks where we are, what is going on, or what is next.
disallowed-tools: Write Edit NotebookEdit Agent
---

The person asks where the project is. **It is a question, not a go-ahead**: start nothing and change nothing. No edit, no
commit, no push, no proof, no new task. If something should be done, say it under "Next" and leave it there.

## Before you answer

Look again at what can have moved. What you say comes from what you have just read, never from what you remember.

1. Call the tool `where` of the plugin dummy-proof. It has the state, the gate, what waits for the person, the proof that
   runs, the last commit and what is not committed.
2. For each task you left in the background, look at whether it is over, how it ended, and what it counted.

## Your answer

In the language the person writes in, a few lines for each heading, in this order. Leave out a heading that has nothing to
say, except "Waiting on you".

1. **Status**, in one sentence: working (on what, at which stage), waiting (for what, since when), blocked (by what), or
   finished (what is).
2. **Waiting on you**: each decision or action that belongs to the person, as a question answered in one word, with the
   option you recommend. Write "nothing" when there is none. In a project that does not wait for them, what was decided without
   them is not here: say in one line how many there are, and that the app lists them. They answer the questions of the tool `ask` on their page:
   do not ask them again here.
3. **In progress**: what runs, and what happens when it ends.
4. **Done**: what is there to stay (signed, committed, pushed), then what is done and not committed.
5. **Next**: the next steps, in order.
6. **Open points**: what still fails and why, what moved away from the plan, what was put off.

The state, not the story: no list of files, and no log.
