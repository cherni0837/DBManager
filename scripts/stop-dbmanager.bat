@echo off
rem ---------------------------------------------------------------------------
rem DBManager - stop the dev server. Double-clickable from Explorer.
rem
rem ASCII only on purpose (see start-dbmanager.bat for why). All Korean text and
rem the real logic live in stop-dbmanager.ps1.
rem
rem -ExecutionPolicy Bypass applies to this invocation only; it does not change
rem the machine-wide policy.
rem ---------------------------------------------------------------------------
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0stop-dbmanager.ps1"
