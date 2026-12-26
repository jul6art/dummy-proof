# @dummy-proof/plugin

What the agent loads for one session, with `--plugin-dir`. It works without the app, and writes nothing in the
settings of the agent or of the person.

- **Hooks** refuse what the stage at work does not allow, and say why. An agent that stops with an empty box is sent
  back to it, three times at most.
- **A server of tools**, `state`, reads the state of the project and has a box proven by the engine. No tool signs,
  waives, or ticks a box without a proof. It speaks on its standard streams, and opens no port.

`npm run plugin` makes the two programs, `dist/hook.mjs` and `dist/server.mjs`, once the packages are compiled.
`launcher/run` starts them with the runtime of the app, or with `node` when there is no app: Node 24 or
later, then.
