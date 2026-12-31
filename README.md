<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/assets/logo-dark.svg">
    <img src=".github/assets/logo.svg" width="96" height="96" alt="Dummy-Proof logo">
  </picture>
</p>

<h1 align="center">Dummy-Proof</h1>

<p align="center">
  Quality by default for vibe coding — a desktop app that walks your coding agent through stages it cannot skip.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/status-beta-FFC400" alt="Status: beta">
  <a href="https://github.com/jul6art/dummy-proof/releases"><img src="https://img.shields.io/badge/version-0.2.0-FFC400" alt="The version"></a>
  <a href="LICENSE.md"><img src="https://img.shields.io/badge/license-PolyForm%20Strict%20%2B%20permissions-101418" alt="License: PolyForm Strict 1.0.0 with additional permissions"></a>
  <img src="https://img.shields.io/badge/platforms-macOS%20%7C%20Windows%20%7C%20Linux-101418" alt="macOS, Windows and Linux">
</p>

Dummy-Proof wraps a coding agent — Claude Code or Codex — and takes a project from an idea to a release in
eight stages. Each stage has a checklist. A box is ticked by **proof**, never on the agent's word: a test
count, a measured score, a file that exists. A stage is left through its **gate**, and the agent cannot
write outside what the current stage allows. **The project never waits for you**: say as much, or as
little, as you want.

The name is the English idiom: the tool is the thing that withstands anything. It says nothing about
whoever uses it.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/assets/session-dark.png">
    <img src=".github/assets/session.png" alt="A project in development, at its third batch of five: the terminal of the agent in the centre, where the tests of the batch fail first and pass after the code, the quick buttons below, and the eight stages on the right with four of them ticked.">
  </picture>
</p>

<p align="center"><sub>The app itself, on a demonstration project. A stand-in of our tests plays the agent in these pictures.</sub></p>

## Status

**A public beta.** The eight stages, their gates and their proof are there, on macOS, Windows and Linux.

A first project was led with the real Claude Code, from its brief to its signed delivery record, in seven batches.
What stood in its way is corrected in this version.

Each version also goes through more than 2,500 tests and 170 journeys in the window of the app, with a stand-in for
the agent. A shorter run holds the real Claude Code, and the real Codex, to what the app expects of each.

Expect rough edges, keep your work in git, as the app does, and
[tell what goes wrong](https://github.com/jul6art/dummy-proof/issues): it is still time to change it.

## Install it

1. Have [Claude Code](https://code.claude.com/docs/en/overview) or [Codex](https://developers.openai.com/codex/cli/)
   installed and signed in, and git.
2. Take the file of your system, in its last version:
   - macOS, with an [Apple chip](https://github.com/jul6art/dummy-proof/releases/latest/download/Dummy-Proof-mac-arm64.dmg)
     or an [Intel one](https://github.com/jul6art/dummy-proof/releases/latest/download/Dummy-Proof-mac-x64.dmg);
   - [Windows](https://github.com/jul6art/dummy-proof/releases/latest/download/Dummy-Proof-win-x64.exe);
   - Linux, as an [AppImage](https://github.com/jul6art/dummy-proof/releases/latest/download/Dummy-Proof-linux-x86_64.AppImage)
     or a [Debian package](https://github.com/jul6art/dummy-proof/releases/latest/download/Dummy-Proof-linux-amd64.deb).
3. The beta is **not signed**, so macOS and Windows warn you the first time. The
   [notes of the release](https://github.com/jul6art/dummy-proof/releases/latest) say how to open it, and give the
   checksum of each file: compare it before.

The app never checks for a new version by itself. The releases page is where to look.

## The eight stages

| #   | Stage             | What happens                                                                                                                                                               | The gate                                                                             |
| --- | ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| 0   | Kickoff           | The brief is filed as it is. The project profile is filled in once. The license is chosen. The starter kit is generated.                                                   | Brief filed, profile complete, license in the first commit, starter kit in place     |
| 1   | Planning          | For something to sell or to publish, a frank look first: who does it already, and what can end it. The specifications are written in the background. The stack is decided. | Stack decided, specifications written, no open question                              |
| 2   | Brand and mockups | At least three proposals for each logo and each screen, side by side. You tick the ones you keep, or add a logo of yours.                                                  | Choices made, kept visuals exported as PNG                                           |
| 3   | Breakdown         | The project is cut into batches, each with its decision record and its acceptance tests. Every open question is asked.                                                     | Each batch has its tests, no open question, records accepted                         |
| 4   | Development       | Batch by batch, test first. A quality agent reviews each delivery. The whole suite runs again between two batches.                                                         | Acceptance tests green by their count, every box ticked, no open finding, one commit |
| 5   | Delivery          | The delivery record is generated: specifications, decisions, test counts, screenshots, waived gates, workarounds left.                                                     | Record generated                                                                     |
| 6   | Go-live           | For who wants it: one press passes this stage. A checklist: domain, server, environment, deployment, and a check after deployment.                                         | Every box ticked by proof, or the stage passed by you                                |
| 7   | Showcase          | The project card, the release and its tag, the badges of the README.                                                                                                       | Card produced, version tagged                                                        |

**Nobody waits for you.** The agent asks what is worth your word, with the answer that it recommends. When you
say nothing, the project goes on with that answer, and a stage closes once all of it is proven. One list,
“Decided without you”, holds each of these choices: change the ones you want, when you want, and the agent does
again what comes from them. Your signature stays yours: nothing ever signs in your place, and the delivery record
says what you did not sign.

It still stops for what only you can do: a command of the project that you have never read, what leaves your
computer, and letting a box go. And if you would rather agree to each step, one switch has the project wait for
your word.

## What makes it hold

- **The agent skips no stage.** Hooks refuse a write outside the current stage, and refuse to let the
  agent end its turn on “done” while a box is empty. You alone can pass one: the go-live, when nothing goes online.
- **A box is ticked by proof.** The engine ticks it when it reads the proof. The agent proposes; it does
  not tick.
- **A gate is read from the count**, never from an exit code alone: a test run that printed nothing is
  not a green run. From one batch to the next, a suite with fewer tests is refused, and a test that was
  replaced by another is named, with the reason the agent gives.
- **Tests come first.** No production code without a test written and seen failing before it.
- **Only you can waive a gate.** When one blocks wrongly, the agent asks you, like any other question.
  The waiver is recorded — which gate, which box, when, why — and shown in the delivery record.
- **A decision that changes is a new decision record**, never a rewrite of an accepted one. The batches
  it reopens go through their gate again. You accept it, or you
  refuse it and say why: a refusal stays on the board.
- **Workarounds are registered** the moment they are made, each with the upstream condition that will
  make it removable. At each batch and before the project goes online, the app looks whether it has come:
  a version that is out, a ticket that is closed. It runs programs of your computer that only read, and
  you agree to each command first. None is permanent.
- **Rigour is on by default.** You open a project; the tool drives. Settings change what a run costs,
  never what a gate demands.

## What you see

Most of what a terminal scrolls past becomes a screen.

<table>
  <tr>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset=".github/assets/launch-screen-dark.png">
        <img src=".github/assets/launch-screen.png" alt="The launch screen: the question “What are we building today?”, the choice of the agent, and a large field where an idea is written.">
      </picture>
      <sub>You write an idea, or give a brief.</sub>
    </td>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset=".github/assets/mockups-dark.png">
        <img src=".github/assets/mockups.png" alt="Three mockups of a page to choose from, one of them ticked and drawn large.">
      </picture>
      <sub>You choose the mockups before any code.</sub>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset=".github/assets/stages-dark.png">
        <img src=".github/assets/stages.png" alt="The checklist of a batch: nine boxes, five of them ticked, each with its proof, like “tests: 4, red at 11:19, green at 11:19”.">
      </picture>
      <sub>Each box says its proof, or what it waits for.</sub>
    </td>
    <td width="50%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset=".github/assets/screens-dark.png">
        <img src=".github/assets/screens.png" alt="The visual check of a batch: the mockup that was kept, beside the page on a computer and on a phone.">
      </picture>
      <sub>You look at each screen, beside the mockup that you kept.</sub>
    </td>
  </tr>
</table>

In the beta:

- the real agent, in a terminal panel, next to the eight stages and the checklist of the current batch,
  with the proof behind each box. It draws in the colours of the app and folds its long results, or goes
  on line after line if you prefer;
- the board of decision records, and a way to start one batch or a range of them;
- **Where we are**: what the agent is doing, what it is waiting for from you, what is done, what comes
  next — a question, never a go-ahead;
- questions as pages of radio buttons, with the recommended option marked, and quick buttons for what
  you would otherwise type all day: OK, Continue, Commit, Push, Stop;
- a **Stuck?** button: the agent reads what stopped, with its exact reason, puts right what can be, and offers a
  way around, never around a gate. What you did and the app could not record is kept, and done again as soon as it
  can. A sentence where a value goes is no error: the agent reads it. When the defect is in Dummy-Proof itself, it
  writes the report without a word of your project, and you alone send it;
- mockups and logos side by side, to tick, and the logo that you made with another tool, with its variants;
- the screenshots of every batch that touches a screen, in desktop and mobile widths, for you to
  approve, with the mockup that you kept beside them;
- your product inside the app, in the width of a computer and of a phone side by side: click an address in
  the terminal, write one, or have the agent show it. A page of another machine is loaded once you say
  yes to its site, and a list lets you take that back, with what the site left;
- pins on what is wrong, put on the page as you see it or on a screenshot of the batch. The ones of the
  product make one report, and one batch corrects it: each pin gets a test that names it. A pin put by mistake
  is taken out of the report in one click, until it is corrected;
- a **Remember this** button: what you say once becomes a written rule, in the project or in the document of
  your own rules, once you have read it where it goes. With a box of the checklist, when a program can prove it;
- a **View locally** button, as soon as your product shows a page on this computer, with containers or without:
  you follow the work on its pages, as wide as a computer and as a phone, while the agent goes on;
- the addresses of your product on this computer and its demo accounts, while it answers: open one, copy one, or
  sign in with one click. Only addresses of this computer and accounts of nobody are taken;
- the register of workarounds, that says which ones are ready to remove, and the delivery record;
- gauges: the use of your plan, the model and effort, the context, what each stage has cost. After a few
  projects, the settings say what each choice has cost you, by what was measured on your computer;
- the model and the effort, chosen by their names for a project, for each of its stages and for each role handed
  to a sub-agent, without touching your own settings;
- the files: the ones that the batch has changed, line by line and in color, and all the others in their
  folders. They are read there, never written, and one that may hold keys stays hidden until you ask;
- the logs: what a proof prints while it runs, each tool that a sub-agent uses, then all that it said, and the
  programs that the agent left at work;
- the number of things that wait for you, on the icon of the app: in the Dock of macOS, in the task bar of Windows, and
  in the docks of Linux that show one;
- several projects side by side, each with its own agent. A button writes from one to the other: your agent
  proposes the text, you change it, and only you send it. It arrives as information, never as an order. A
  project can have a window of its own, where its agent goes on;
- all your projects in the list at once: point at the folder that holds them, and each git repository of it is added.
  One goes off the list in a click, and its folder and its state stay where they are;
- an away mode: say that you leave, and the agent goes on with the batches that do not need your answer. Your phone
  can tell you that something waits, through a channel that a pack of yours brings. The name of the project and one
  sentence leave your computer, and nothing of what is asked;
- what you sign, waive and answer is signed with a key that your system keeps, and the app runs the proofs of a gate
  by itself before it closes: a program that writes in your place, or writes a green proof, opens nothing. What
  happens once is not run again: a deployment, or the tests seen red before the code. What was not done from your app,
  or was taken out of what you did, is shown to you. The delivery record is signed too: whoever gets it runs
  `node tools/verify.ts <folder> <key>`, and knows whether one letter has changed;
- once the project is online, one click takes its page, on a computer and on a phone, for you to sign what you saw. The
  app opens the address that the button says, and no other;
- a project that already has code can be worked in at once: one page says what was read in it and what would run,
  you sign it, and you say in a sentence what should change. Each change is a small batch: one page that you accept in
  one click, its tests seen red and then green, the whole suite, and one commit. When it grows, it is a batch like any
  other. The first stages are said to be taken as they are, never done;
- it can also be taken on stage by stage: its code stays as it is, the stages are filled from what is there, the app
  takes its screens, and the delivery record says apart what was there before and was never proven;
- a pack for the web in TypeScript, with Node, Vitest and Biome: take it in the identity sheet, and it brings the
  settings of its tools, says where the code and its tests go, and adds three boxes to the gate of each batch. The
  last one says that the tests run every file of code that the batch changed;
- gates in option, that you turn on in the settings of a project. With this pack: no serious flaw known in the
  dependencies before the project goes online, by `npm audit`, that asks the npm registry; and no serious fault of
  accessibility on the screens of a batch, by the axe-core of your project;
- a dark and a light theme, English and French, and a sound per event when you are not looking.

## Roadmap

The beta is the smallest product that has the whole chain: two agents, the eight stages, gates and proof, the
delivery record. What follows is already designed, and what you say of the beta comes first:

- other agents, checked one by one;
- packs for other stacks, and more optional gates;
- signed updates.

Nothing on this list is in the beta. It is here so that you know what it leaves out.

## How it works with your agent

Dummy-Proof launches the Claude Code or the Codex **you installed**, unmodified, in an embedded
terminal. It never touches the sign-in: you log in yourself, with your own plan or key, exactly as you
do without it, and your usage is billed to you as before. It takes Claude Code 2.1.328 or later, or
Codex 0.180.0 or later, and git 2.38 or later. You choose the agent of a project when it starts.

It adds to the agent, for its session alone:

- **hooks**, which refuse a write outside the stage, refuse a stop with empty boxes, and report events
  to the app;
- **skills**, which carry the conduct of each stage;
- an **MCP server** that holds the state — stage, batch, boxes, proof, questions — in readable files
  inside your repository.

When a sub-agent ends, Claude Code names the file of its conversation to these hooks. The app reads that
one, to show you what was done, and no other file of the agent.

With Codex, the same gates hold, and the app says what differs: you read and trust the hooks in it once,
one rule is asked and not held — to read nothing out of the project — and it tells the app its model, but
neither its plan nor its costs. The real one was tried on macOS alone so far. Other agents are checked one by one; without hooks the state is still
readable, and the tool says plainly that a rule is then an instruction, not a gate.

There is no server of ours and no telemetry. Your code and your prompts go from your machine to the
provider of your model, as they do without Dummy-Proof.

## What it is not

- **Not a replacement for your agent.** It wraps it and relies on what the agent already does: plan
  mode, sub-agents, questions, review.
- **Not a way to sign in.** There is no API-key mode and no login screen: the agent keeps the
  connection it already has.
- **Not for going fast.** If the goal is a phone game in two hours, this is the wrong tool. It is for
  whoever has already watched a vibe-coded project collapse at its tenth screen, and for whoever
  delivers to a client and wants to show what was checked.
- **Not open source.** The code is public and readable, under a license that allows use only — see
  below.

## Stack

Electron, TypeScript and Angular; xterm.js and node-pty for the terminal; highlight.js for the colors of
the code; Vitest, and Playwright for the whole application; electron-builder for the three platforms.

## Contributing

The license allows a change for one purpose: proposing a fix. Read the
[contributing guide](.github/CONTRIBUTING.md) before you open anything; it says what that covers.
Security problems go through [private vulnerability reporting](.github/SECURITY.md), never through an
issue. Participation is covered by the [Code of Conduct](.github/CODE_OF_CONDUCT.md).

An AI that was sent here has [a page of its own](AGENTS.md).

## License

Source-available, not open source: the [PolyForm Strict License 1.0.0](LICENSE.md) with three additional
permissions. In short — you may use Dummy-Proof, at work and for your clients included; you may not
sell it, redistribute it or build something else out of it; you may change it only to propose a fix
here; you may not train a machine learning model on it. What you build with it, and the files it writes into your projects, are yours.

Claude and Claude Code are trademarks of Anthropic; Codex is a trademark of OpenAI. Dummy-Proof is an
independent project, not affiliated with, endorsed by or sponsored by either.

&copy; 2027 [Jul6art](https://devinthehood.com/)
