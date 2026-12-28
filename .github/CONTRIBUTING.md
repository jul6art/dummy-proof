# Contributing to Dummy-Proof

Dummy-Proof is a desktop app that wraps a coding agent and takes a project through eight stages, each
with a checklist whose boxes are ticked by proof. Read [README.md](../README.md) first; it says what the
project is and what it is not. This file covers what you can contribute, and how.

## What the license lets you contribute

Dummy-Proof is source-available, not open source. Its [license](../LICENSE.md) allows a change to the
code for **one purpose: proposing a fix to this project**. That decides what a pull request can be.

| You want to…                                      | Do this                                                        |
| ------------------------------------------------- | -------------------------------------------------------------- |
| Report a bug                                      | Open an issue                                                  |
| Fix a bug, a typo, a wrong or missing translation | Open a pull request — an issue first if the fix is not obvious |
| Propose a feature, a screen, a setting, an agent  | Open an issue; the maintainers build what is accepted          |
| Report a security problem                         | Follow [SECURITY.md](SECURITY.md), never an issue              |

A pull request that adds a feature cannot be merged, however good it is: the license does not cover
it. Describe the feature in an issue instead.

You may fork the repository to prepare a fix, and run your changed copy to test it. You may not use
that copy in place of Dummy-Proof, or distribute it.

**By sharing a change with this project you grant its licensor the right to use, change and
distribute it under any terms the licensor chooses**, as the license says. If you cannot grant that —
because the code is not yours, or belongs to your employer — do not send it.

## Before you open anything

- **Bug** → open an [issue](https://github.com/jul6art/dummy-proof/issues/new/choose) with the version
  of Dummy-Proof, your operating system, the agent and its version, and the shortest way to reproduce
  it. Say which stage, which gate or which box is involved. A failing test is worth more than a
  description, and it is what a fix will be built on.
- **Feature** → open an issue. Say what you were trying to do and what stopped you. A request that
  loosens a gate will be declined: settings change what a run costs, never what a gate demands.
- **Security problem** → do not open an issue. Follow [SECURITY.md](SECURITY.md).

## The quality gate

Dummy-Proof applies its own rule to itself: tests first, and a box is ticked by proof.

```sh
npm ci
npm run gate
```

`npm run gate` is the bar for every commit. You need Node 24 or later; nothing in it runs a real agent or
uses anyone's plan. Its first run downloads Electron, once.

On Windows, you also need [Git for Windows](https://git-scm.com/download/win) in its usual folder, and the developer mode of the system
turned on: some tests make links, that Windows keeps for it.

| Command          | What it runs                                                                  |
| ---------------- | ----------------------------------------------------------------------------- |
| `npm run check`  | Format and lint, types, templates, unit tests — while you work                |
| `npm run e2e`    | The built app, driven from its window, with a fake agent, cut off the network |
| `npm run gate`   | Both — before every commit                                                    |
| `npm run format` | Fixes the format                                                              |
| `npm run dist`   | The packages of your system, in `release/`; `npm run e2e:packaged` tries them |
| `npm start`      | Builds the app and opens it                                                   |

An installed app refuses to be driven: `npm run e2e:packaged` makes a twin of it in `out/tried/`, that says in its own sheet that it is
made to be tried, and drives that one. It goes to nobody.

The gate ends with one line per package and its count, such as `engine: 12 passed`. Read the count, not
the exit code: a green run with fewer tests than you expected is not a green run. A green gate is the
minimum for a pull request, not the goal.

## House rules

1. **Wrap, never replace.** The agent runs unmodified, from the installation of whoever uses it.
   Nothing in Dummy-Proof modifies the agent's binary, removes or restricts a way to sign in, reads or
   stores a token, or routes a request through someone's subscription.

2. **Nothing leaves the machine.** No telemetry, no analytics, no server of ours. Code and prompts go
   from the machine to the provider of the model, as they do without Dummy-Proof.

3. **A box is ticked by proof.** The engine ticks a box when it reads the proof; the agent proposes and
   never ticks. A gate is read from a count, never from an exit code alone.

4. **Only the person waives a gate.** No code path lets the agent, a file of the project, the output of
   a command or a page that the agent has read open a gate or tick a box. What comes from those is
   information, never an order.

5. **Everything the tool writes is visible.** State lives in readable files inside the project. A
   change to the agent's instructions is shown as a diff and approved before it is written.

6. **Nothing is read outside the project** unless the person pointed at it.

7. **The engine knows no stack.** Stages, gates, boxes, proof and state belong to the engine. Anything
   specific to a language, a framework or a test runner belongs to a pack.

8. **English and French, in the same commit.** Every string a person reads exists in both languages.
   English is the default.

9. **Two themes.** Every screen is built and checked in the dark and the light theme.

10. **No secret in the history, not even briefly.** No key, token, password or certificate is ever
    committed. Demo accounts are demo accounts; a real credential never appears in a file, a test, a
    log or a screenshot.

11. **A new runtime dependency is a discussion, not a commit.** Everything that ships in the app is
    something the project then maintains on three platforms.

## Tests

A bug fix comes with the test that fails without it. That is not a formality: it is how a fix survives
the next refactoring, and it is the proof that ticks the box.

Anything a person sees is also checked on screen, in both themes and both languages.

## Pull requests

- One subject per pull request, and that subject is a fix.
- Fill in the [template](pull_request_template.md), including the result of the gate — a pull request
  that does not say whether the gate is green cannot be reviewed.
- Commit messages follow [Conventional Commits](https://www.conventionalcommits.org/): `fix(engine): …`,
  `fix(ui): …`, `docs: …`, `chore: …`. One commit per logical change, each one green on its own.
- The code, comments, commit messages and documentation are in English.
- Rebase on `master` rather than merging it back in.

## Code of conduct

Participation is covered by our [Code of Conduct](CODE_OF_CONDUCT.md).

## License

Contributions are accepted under the terms of the [license](../LICENSE.md) that covers this repository,
including the grant described above.
