Option Explicit
Dim shell, files, url, dashboard, node, i, checkOnly, setupOnly
Set shell = CreateObject("WScript.Shell")
Set files = CreateObject("Scripting.FileSystemObject")
url = "http://127.0.0.1:8787"
dashboard = files.BuildPath(files.GetParentFolderName(WScript.ScriptFullName), "execution_dashboard")
checkOnly = WScript.Arguments.Named.Exists("check")
setupOnly = WScript.Arguments.Named.Exists("install")
If setupOnly Then
  Dim shortcut
  Set shortcut = shell.CreateShortcut(files.BuildPath(shell.SpecialFolders("Desktop"), "Stock Lab.lnk"))
  shortcut.TargetPath = shell.ExpandEnvironmentStrings("%SystemRoot%\System32\wscript.exe")
  shortcut.Arguments = """" & WScript.ScriptFullName & """"
  shortcut.WorkingDirectory = files.GetParentFolderName(WScript.ScriptFullName)
  shortcut.Description = "Open the local Stock Lab dashboard"
  shortcut.Save
  WScript.Quit 0
End If

If Not IsStockLabReady() Then
  If Not files.FileExists(files.BuildPath(dashboard, "server.js")) Then Fail "Keep the launcher in the Stock Lab folder beside execution_dashboard."
  shell.CurrentDirectory = dashboard
  shell.Environment("PROCESS")("PORT") = "8787"
  shell.Environment("PROCESS")("HOST") = "127.0.0.1"
  node = shell.ExpandEnvironmentStrings("%ProgramFiles%\nodejs\node.exe")
  If Not files.FileExists(node) Then node = "node.exe"
  On Error Resume Next
  shell.Run """" & node & """ server.js", 0, False
  If Err.Number <> 0 Then Fail "Could not start Node.js. Install Node.js 24 or ensure node.exe is on PATH."
  On Error GoTo 0
  For i = 1 To 30
    WScript.Sleep 250
    If IsStockLabReady() Then Exit For
  Next
  If i > 30 Then Fail "Stock Lab did not respond on port 8787. The port may already be in use by another app."
End If
If Not checkOnly Then
  On Error Resume Next
  shell.Run url, 1, False
  If Err.Number <> 0 Then Fail "Stock Lab is running. Open " & url & " in your browser."
  On Error GoTo 0
End If
WScript.Quit 0

Function IsStockLabReady()
  Dim request
  IsStockLabReady = False
  On Error Resume Next
  Set request = CreateObject("WinHttp.WinHttpRequest.5.1")
  request.SetProxy 1
  request.SetTimeouts 250, 250, 250, 250
  request.Open "GET", url & "/api/health", False
  request.Send
  If Err.Number = 0 Then
    If request.Status = 200 Then IsStockLabReady = InStr(1, request.ResponseText, """researchSnapshot""", vbTextCompare) > 0
  End If
  On Error GoTo 0
End Function

Sub Fail(message)
  If Not checkOnly Then MsgBox message, vbExclamation, "Stock Lab"
  WScript.Quit 1
End Sub
