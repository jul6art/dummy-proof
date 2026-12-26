# @dummy-proof/app

The desktop app. `electron/` holds the main process and the preload script, `ui/` the interface. The
interface is sandboxed: it reaches the system through the few functions of the preload script, typed in
`electron/api.ts`, and the main process checks every message it receives.

Every text comes from `ui/text/`, in English and in French; every colour from `ui/styles/tokens.css`, for
both themes. To see the base components on one page, set the variable `DUMMY_PROOF_SCREEN` to `components`
before `npm start`.
