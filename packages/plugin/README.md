# @dummy-proof/plugin

What the agent loads for one session, with `--plugin-dir`. It works without the app, and writes nothing in the
settings of the agent or of the person.

- **Hooks** refuse what the stage at work does not allow, and say why. An agent that stops with an empty box is sent
  back to it, three times at most.
- **A server of tools**, `state`, reads the state of the project and has a box proven by the engine. No tool signs,
  waives, or ticks a box without a proof. It speaks on its standard streams, and opens no port.
- **Skills** lead a stage: `kickoff` fills the identity sheet and proposes the first files, `planning` writes the specs and
  has the person decide the stack. What the person signed there stays as they read it, until they decide something else.
  `small` makes one change that the person asks for in a sentence: it proposes it on one page, and writes no code before
  their yes.
- **A command**, `/dummy-proof:where`, has the agent say where the project is. While it answers, it writes, commits and
  starts nothing. A project can have a shorter name for it, `/?`, in a file of its own.
- **A theme**, `Dummy-Proof`, whose colours are numbers of the terminal and nothing else: the app gives them their values,
  in light and in dark, and changes them at once. In another terminal, they are the ones of that terminal.

The hooks read the events of Codex too, with `DUMMY_PROOF_AGENT=codex`: a patch is checked file by file, each role is
played in the session, and the skills are read as files. This follows its documentation, and was not tried with the real
one: the app does not offer it yet.

## What it holds, and what it does not

- Each stage has its list of what is written there. The tool `state` gives the one of now.
- The tools that read stay in the project, and in what the person opened to the agent: a folder or a file, on this machine.
  There, the agent is not asked for a permission again, and the files that keep keys stay closed.
- **It is not a sandbox.** It cannot see what a command of the shell reads or writes. What a command changed is
  compared, after the fact, with what the stage allows: a file out of the list closes the gate, until it is put back
  as it was or the person lets it stay. The permissions of the agent are the ones the person gave it.

## The programs

`npm run plugin` makes the two programs, `dist/hook.mjs` and `dist/server.mjs`, once the packages are compiled.
`launcher/run` starts them with the runtime of the app, or with `node` when there is no app: Node 24 or
later, then. Windows starts no script by itself: there, `npm run plugin` also makes `dist/windows`, the same plugin with
`launcher/on windows.cmd` in its hooks, and that is the folder to give to the agent.
