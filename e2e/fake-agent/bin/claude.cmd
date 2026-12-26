@echo off
if not defined DUMMY_PROOF_NODE set "DUMMY_PROOF_NODE=node"
"%DUMMY_PROOF_NODE%" "%~dp0..\agent.ts" %*
