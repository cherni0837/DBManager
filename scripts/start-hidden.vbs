' ---------------------------------------------------------------------------
' DBManager - start the dev server with no visible console window.
'
' Used by the logon auto-start scheduled task. Running the .bat directly from
' Task Scheduler leaves a console window on screen for as long as the server
' runs; WScript.Shell.Run with windowStyle 0 suppresses it. Output still goes
' to logs\dbmanager.log, so nothing is lost by hiding the window.
'
' For a manual start use start-dbmanager.bat instead (messages stay visible).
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
sh.Run "cmd /c """ & baseDir & "\start-dbmanager.bat""", 0, False
