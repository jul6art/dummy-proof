#!/bin/sh
# What a person has on Linux, and a runner does not: a screen, a window manager, and a keyring that is open.
# The app draws, comes to the front and locks its keys with them. Usage: desktop.sh COMMAND [ARGUMENT...]
set -eu
XDG_CURRENT_DESKTOP=GNOME
XDG_RUNTIME_DIR=$(mktemp -d)
export XDG_CURRENT_DESKTOP XDG_RUNTIME_DIR
exec xvfb-run --auto-servernum --server-args='-screen 0 1920x1200x24' dbus-run-session -- sh -c '
  printf runner | gnome-keyring-daemon --unlock --components=secrets > /dev/null
  openbox > /dev/null 2>&1 &
  code=0
  "$@" || code=$?
  kill $!
  exit $code
' desktop "$@"
