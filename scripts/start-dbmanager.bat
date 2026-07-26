@echo off
rem ---------------------------------------------------------------------------
rem DBManager - start the dev server (API :4000 + Vite :5173).
rem
rem Runs in the BACKGROUND by default and returns the prompt once the ports are
rem up; closing the terminal does not stop the server. Use stop-dbmanager.bat
rem to stop it.
rem
rem   start-dbmanager.bat              background (default)
rem   start-dbmanager.bat -Foreground  attach to this window, Ctrl+C to stop
rem
rem ASCII only on purpose. cmd.exe tracks byte offsets while reading a batch
rem file, so multi-byte (UTF-8) text in comments can desynchronise the parser.
rem All Korean text and the real logic live in start-dbmanager.ps1.
rem
rem -ExecutionPolicy Bypass applies to this invocation only; it does not change
rem the machine-wide policy.
rem ---------------------------------------------------------------------------
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0start-dbmanager.ps1" %*
