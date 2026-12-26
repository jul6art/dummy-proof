# @dummy-proof/app

The desktop app. `electron/` holds the main process, `ui/` the interface. The interface has no access to
the system: its window is sandboxed, without Node.
