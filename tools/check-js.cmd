@echo off
setlocal
set "ROOT=%~dp0.."

pushd "%ROOT%\astro-bdlp" || exit /b 1
call "%ROOT%\tools\npm.cmd" run build || exit /b 1
popd

echo Astro build check passed.
