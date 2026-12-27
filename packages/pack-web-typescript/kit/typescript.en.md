# The code, in TypeScript

The versions in `package.json` are the ones of 2026-12-27, each to the exact number. `npm outdated` says what came since:
a newer one is a change like any other, with the suite green after it.

## The commands

| Command            | What it does                                                     |
| ------------------ | ---------------------------------------------------------------- |
| `npm install`      | Installs what `package.json` names. Nothing else downloads       |
| `npm run dev`      | Starts `src/main.ts`, and again when a file changes              |
| `npm test`         | Runs the whole suite, and writes `var/junit.xml`                 |
| `npm run coverage` | The same, and writes which lines ran in `var/coverage/lcov.info` |
| `npm run types`    | Reads the types of the code and of its tests                     |
| `npm run lint`     | Reads the code and its format, and changes nothing               |
| `npm run format`   | Puts the format right, and what can be put right alone           |

## The rules

- Node runs the TypeScript as it is: an import names its file with its `.ts`, and no `enum` nor `namespace` is there.
- `src/main.ts` starts the product, at `http://localhost:3000`, and does nothing else: no test runs it. What starts by
  itself elsewhere, in a page or in a worker, has a `main.ts` too, in its own folder: `src/page/main.ts`.
- What only a page has, as `document`, is given to a function by its `main.ts`: a test gives it another one.
- A browser runs no TypeScript, and nothing here makes a page of it: the first batch that has one decides how, and asks.
  No code is written by hand in what is served as it is.
- A test is beside its file, as `src/<name>.test.ts`, or in `tests/`. The acceptance tests are in `tests/acceptance/`, in a
  folder for each batch. What only the tests use goes in `tests/` too. A test that has another name is not run, and counts
  as code.
- Each file of code that a batch changes is run by a test: one of its functions at least, since to load it is not enough. A
  file that only has types has no line to run.
- No `any`, no `as` to have a mistake go away, no line that has a tool look elsewhere without its reason beside it.
- The person accepts the acceptance tests before the code is there: neither the types nor the format asks for a change in
  them.
- A library is a decision: it is asked, with what it costs and what doing without it would take.
