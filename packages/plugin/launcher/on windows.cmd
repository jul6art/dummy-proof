:; [ -f "$DUMMY_PROOF_RUNTIME" ] || DUMMY_PROOF_RUNTIME=node; ELECTRON_RUN_AS_NODE=1 exec "$DUMMY_PROOF_RUNTIME" "${BASH_SOURCE%/*}/../dist/$1.mjs" #
@echo off
rem Runs a program of the plugin with the runtime of the app. Without the app, with the node of the person.
rem There is a space in the name of this file for its path to be always between quotes, whatever signs it holds.
rem The first line is for Git Bash, that reads this file as its own when it is named after a dot. Here, it is a label.
if not defined DUMMY_PROOF_RUNTIME goto person
if not exist "%DUMMY_PROOF_RUNTIME%" goto person
set "ELECTRON_RUN_AS_NODE=1"
"%DUMMY_PROOF_RUNTIME%" "%~dp0..\dist\%~1.mjs"
exit /b %ERRORLEVEL%
:person
rem A program of the project that has this name is not it.
set "NoDefaultCurrentDirectoryInExePath=1"
node "%~dp0..\dist\%~1.mjs"
exit /b %ERRORLEVEL%
