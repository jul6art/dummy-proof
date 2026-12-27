# {{name}}

Read [`docs/claude/core.md`](docs/claude/core.md) before anything else: these rules are not up for discussion. Then read
[`docs/handoff.md`](docs/handoff.md), which says where the last session stopped.

## Where things are

| What                                                                  | Where                       |
| --------------------------------------------------------------------- | --------------------------- |
| What the person asked for, in their words. It never changes           | `docs/history.md`           |
| What the project does                                                 | `docs/specs.md`             |
| The decisions, one record for each                                    | `docs/adr/`                 |
| Where the work stands, for the next session                           | `docs/handoff.md`           |
| The identity sheet: languages, license, rules of commit, push and tag | `.dummy-proof/project.yaml` |
| How the code is written, tested and started                           | `docs/claude/typescript.md` |

## Languages

- The code, its comments and its commits: {{codeLanguage}}.
- The documents: {{documentsLanguage}}.
- The person is answered in the language they write in.
