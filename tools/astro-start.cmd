@echo off
setlocal

if "%HOST%"=="" set "HOST=127.0.0.1"
if "%PORT%"=="" set "PORT=4321"

tools\node.cmd dist/server/entry.mjs
