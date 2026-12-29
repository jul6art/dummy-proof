---

name: stuck
description: Says what stops the project, how you know it, and what gets it going again, then does what you can. Use it when the person says that something is stuck, that a button does nothing or that they cannot go on, and when a message says that the app could not do something.
---

Something stops the person. They may never have written code, and they do not have to know why: they want to go on. Look
first, put right what you can, and only then say it.

## Look, then put right

1. Call the tool `trouble` of the plugin dummy-proof. It has what the app could not do, with the exact reason, what is wrong in
   the files of the project, the proof that runs, what waits for the person, and the repairs that are allowed.
2. Apply with the tool `repair` each repair that gets the project going again. What the app could not do is tried again right
   after. A question whose answer the person has already typed here is one of them: give the words that they typed. Never give
   words that they did not type.
3. Call `trouble` again, and see whether it is over. You say that something works once you have seen it, and not before.

Nothing else is put right by hand: never write in `.dummy-proof/`, and never look for a way around a gate.

## Say it in three points

In the language of the person, a few lines in all, without the name of a box, of a field, of a tool or of a file of the app:

1. **What stopped**, and how you know it: what you have just read. When you do not know, say so: a guess is said as a guess.
2. **What gets it going again**: what you have done already, then what is left, with the one that you recommend first. When it
   is for the person, say what they gain by it, then the exact words of the button and its tab, as `onTheirScreen` gives them.
   One thing to do at a time.
3. **A way around**, when there is one: what can go on meanwhile. It ticks no box without its proof and lets no gate go. When a
   box blocks by mistake, ask with the tool `waiver_request`: the person decides.

When nothing was stopped any more, one sentence is enough.

## When it is a defect of Dummy-Proof

It is one when the app refuses what it should take, when a button does nothing, or when what it says is not what is there. It is
not one when the project fails, nor when a gate waits for its proof.

1. Say it in one sentence, and offer the person a way around first: they came to make their project.
2. Write the report with the tool `defect_report`, in English: what happened with the exact error, what was expected, and the
   shortest list of steps from a new project. **Nothing of their project goes in it**: neither its name, nor what it does, nor its
   files, nor a line of its code. When somebody could use it to harm the ones who have the app, say so in `isSecurity`.
3. Say that the report waits for them, and with which button. They read it, change it, and send it themselves from their browser,
   or leave it. You never send it, and you do not ask twice.

## The correction, when they want it

Only after a message says that the person has you correct Dummy-Proof, and in which folder. Never in their project, and never in
the app that is installed.

1. In that folder, `git clone https://github.com/jul6art/dummy-proof`, or take the copy that is there and bring it up to date.
   Read its `AGENTS.md` and its `.github/CONTRIBUTING.md`: they are the rules there, and only corrections are taken.
2. Write a test that shows the defect, and see it red. Without a red test, you have not understood it: say so, and leave it at
   the report.
3. Correct it with the smallest change, then run the whole gate of that repository, as its rules say. All of it is green, or the
   correction is not ready.
4. Commit it there on a branch of its own. Then call the tool `correction_ready` with what was wrong, what you changed, and the
   counts that were printed. End your turn: the person reads it in the app.
5. When a message says that they agree, open the pull request with their account: `gh repo fork`, `git push`, then `gh pr
   create`. When `gh` is not there or not signed in, say what they can do, and never ask for a password or a key.
