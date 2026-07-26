' ---------------------------------------------------------------------------
' DBManager - start the dev server with no visible console window.
'
' Used by the logon auto-start scheduled task. Running the .bat directly from
' Task Scheduler leaves a console window on screen for as long as the server
' runs; WScript.Shell.Run with windowStyle 0 suppresses it. Output still goes
' to logs\dbmanager.log, so nothing is lost by hiding the window.
'
' Note on task state: Run() below passes bWaitOnReturn = False, so wscript exits
' immediately and Task Scheduler reports the task as completed (State "Ready")
' while the server keeps running as an orphaned descendant. That is expected and
' verified to work - do not "fix" it by making the task wait.
'
' -Foreground is passed only to avoid a redundant layer: without it the script
' would spawn yet another hidden process and then poll ports for up to 40s to
' print a result nobody is watching.
'
' For a manual start use start-dbmanager.bat instead - it backgrounds itself and
' reports whether the ports actually came up.
'
' ASCII only on purpose: wscript.exe reads .vbs as ANSI unless it is saved as
' UTF-16, so UTF-8 Korean text here would be mangled.
' ---------------------------------------------------------------------------
Option Explicit

Dim fso, sh, baseDir

Set fso = CreateObject("Scripting.FileSystemObject")
Set sh = CreateObject("WScript.Shell")

baseDir = fso.GetParentFolderName(WScript.ScriptFullName)
sh.CurrentDirectory = baseDir

' windowStyle 0 = hidden, bWaitOnReturn False = do not block
sh.Run "cmd /c """ & baseDir & "\start-dbmanager.bat"" -Foreground", 0, False
