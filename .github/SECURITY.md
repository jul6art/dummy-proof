# Security Policy

## Supported versions

No version of Dummy-Proof has been released yet. Once the first release ships, security fixes go to
the latest release only.

| Version                   | Supported |
| ------------------------- | --------- |
| latest release            | ✅        |
| any older release or fork | ❌        |

Upgrade to the latest release before reporting, in case the problem is already gone.

## What is in scope

Dummy-Proof runs a coding agent inside a desktop app, on a developer's machine, next to their code. Its
guarantees are what keep that agent inside the stage it is in, and keep everything else on the machine.
What matters most:

- **The sign-in of the agent** — Dummy-Proof reading, storing, logging or transmitting a token, a key
  or a session of the agent, or standing between the person and the agent's own login. The only file of the
  agent that is read is the conversation of a sub-agent, that Claude Code names to the plugin when that one
  ends. Reading any other is in scope. What looks like a key in it is left out of what the app keeps, as far as
  its form tells: a key of a form that the app does not know stays there, in a file that git ignores.
- **Data leaving the machine** — any network call made by the app itself that carries code, prompts,
  file names or usage: telemetry, analytics, a crash report.
- **A gate opened without the person** — a box ticked without its proof, a write accepted outside the
  current stage, or a gate waived by anything but the person's own answer.
- **Content turned into an order** — a file of the project, a card or a mockup that it holds, or the
  output of a command being treated as an instruction to the engine instead of as data.
- **The secrets gate bypassed** — a commit carrying a key, a password or a token accepted while that
  gate is on. A file of more than 16 MB is out of scope: it may not be read.
- **Commands built from project data** — a value read from a file of the project reaching a shell
  without being passed as an argument, or a proof command running outside the project it belongs to.
- **A name that has Windows sign you in somewhere** — a path to another computer, said by the agent or written in a project,
  that the app or its plugin looks at before you have said anything. What git does by itself with a repository that names one
  is not stopped, nor is a link that leads to one, whoever has put it in the project: Windows follows them for any program.
- **A folder that runs something when it is opened** — a program that a repository or an archive brings, by the settings of its
  git, a hook or a file of the engine, and that the app starts before the person has agreed to a command.
- **Files written outside the project** — a state file, a screenshot, a report or a delivery record
  landing anywhere but inside the project or the app's own data directory.
- **The embedded terminal and the pages of a project** — terminal output, a mockup, a card or a delivery
  record acting on the app, its privileged APIs, the clipboard, the system or another project. One thing is
  meant: just after you let go of the mouse on an agent that draws all over the terminal, the agent can have a text
  copied, for it to copy what you selected. At any other moment the terminal refuses, and it never says what was
  copied before.
- **A credential on screen** — a panel, a delivery record or a screenshot that shows a key, a password or
  a token.

Out of scope: vulnerabilities in Claude Code, Codex, Electron or any other third-party software —
report those to the project that owns the code. Also out of scope: what an agent does inside the
permissions you gave it. Dummy-Proof constrains the stages of a project; it is not a sandbox.

## How far what you sign is yours

The app signs what you sign, waive or answer, with a key that the system keeps for it. A line that a program writes in your
place, an older journal put back, or the last lines cut off one, is shown to you, and the gate stays closed until you
answer. A proof that the app signed once is another matter: put back, it is believed as long as the files that it is about
are the ones that it names. In the same way, what you signed holds again when the files are again the ones that you signed,
or when there is no file again where you signed that there was none. This is there for a cheat to be seen.

What you agree to is signed the same way: the commands of a project, a deployment, the folders you open, the sites you let
the preview load, the document of your own rules, the command of your status line, and the one that tells your phone. What
another program writes there starts nothing, and you are asked again. A deployment that you agreed to starts only with the
code that was there when you said yes, and the app takes your word back when it sees that it started: this is what makes it
start once. A program that puts the files of the engine back at that very moment hides it from the app, and the same code
can be put online again without a question. An older copy of one of these files is not seen when it is put back while the
app is closed, or read before the app has put its own back.

None of this stops a program that is after the key itself, and runs as you:

- **macOS** — the keychain knows a program by its signature. The app also runs its own plugin, as Node.js would: a script
  that is started that way, with a native library of its own, has the same signature and reads the key without a question. As
  long as the packages are not signed with a certificate, a library can be put in the app from its environment too.
- **Windows** — the key is locked for the other people of the computer, and not for the other programs of yours.
- **Linux** — it is as safe as your keyring, and a library can be put in the app from its environment. Without a keyring, the
  key lasts as long as the app is open: you agree to each command again the next time.
- **Everywhere** — a program that you let use the accessibility tools of the system can press the buttons. One that keeps an
  older copy of a project and of the folder of the app, and puts both back while the app is closed, is not seen.

An installed app does not open when it is told to be driven by another program (`--remote-debugging-port` and the like), and
opens only once for a folder of data. Told to use another one (`--user-data-dir`), it opens beside, in a window that you see,
with what that folder holds. A way around the signature that asks for less than the above is in scope.

## Reporting a vulnerability

**Do not open a public issue for a security problem.**

Use [GitHub's private vulnerability reporting](https://github.com/jul6art/dummy-proof/security/advisories/new)
(the **Security** tab → _Report a vulnerability_). It opens a draft advisory only you and the
maintainers can read, and it is the channel this project prefers — no email address needs to be
published for it to work.

Please include:

- the version of Dummy-Proof, your operating system and its version,
- the agent and its version,
- the stage, the gate or the box involved, if any,
- the shortest reproduction you have — ideally a failing test against this repository, since that is
  what a fix will be built on,
- what an attacker gains: what is read, written or run, from where, and what they need to get there.

Mask any secret before you send anything.

## What to expect

- An acknowledgement within **7 days**.
- An assessment — accepted, out of scope, or needing more detail — within **14 days**.
- For an accepted report: a fix released on the latest version, a
  [security advisory](https://github.com/jul6art/dummy-proof/security/advisories) describing the impact
  and the version to upgrade to, and credit in it unless you ask otherwise.

Please give the maintainers a reasonable window to ship a release before disclosing publicly. This
project runs no bug-bounty programme and offers no payment.
