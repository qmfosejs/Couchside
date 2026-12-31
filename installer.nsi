Unicode true
!include MUI2.nsh
!include LogicLib.nsh
!include WinMessages.nsh
Var Update
Var Note
Name "Couchside Dev 1.58.10"
OutFile "dist\Couchside-Dev-Setup.exe"
InstallDir "$LOCALAPPDATA\Programs\Couchside Dev"
RequestExecutionLevel user
SetCompressor /SOLID lzma
ManifestDPIAware true
!define MUI_ICON "icon.ico"
!define MUI_UNICON "icon.ico"
!define KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\Couchside Dev"
; An update from inside Couchside shows this one small page with its progress, so nobody opens Couchside before it is ready
!define MUI_PAGE_HEADER_TEXT "$(^Name)"
!define MUI_PAGE_HEADER_SUBTEXT "$Note"
!define MUI_PAGE_CUSTOMFUNCTION_SHOW ToFront
!insertmacro MUI_PAGE_INSTFILES
!define MUI_PAGE_CUSTOMFUNCTION_PRE NotForUpdates
!define MUI_FINISHPAGE_RUN "$INSTDIR\Couchside Dev.exe"
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE English
Function .onInit
  StrCpy $Note "This takes about 20 seconds."
  ${If} ${Silent}
    StrCpy $Update 1
    StrCpy $Note "This takes about 20 seconds. Couchside opens again by itself."
    SetSilent normal
    SetAutoClose true
  ${EndIf}
FunctionEnd
Function ToFront
  BringToFront
FunctionEnd
Function NotForUpdates
  ${If} $Update == 1
    Abort
  ${EndIf}
FunctionEnd
; Opens Couchside the way a click on its icon does, then looks if it is really there
Function OpenCouchside
  StrCpy $1 0
  ${Do}
    ${If} $1 == 0
    ${OrIf} $1 == 16
      Exec '"$WINDIR\explorer.exe" "$INSTDIR\Couchside Dev.exe"'
    ${ElseIf} $1 == 32
      Exec '"$INSTDIR\Couchside Dev.exe"'
    ${EndIf}
    Sleep 500
    nsExec::ExecToStack 'cmd.exe /d /c tasklist /FI "IMAGENAME eq Couchside Dev.exe" /NH | find /I "Couchside Dev.exe"'
    Pop $0
    Pop $2
    ${If} $0 == 0
      ${ExitDo}
    ${EndIf}
    IntOp $1 $1 + 1
  ${LoopUntil} $1 > 48
FunctionEnd
!macro CloseApp
  ; No /T: when Couchside itself starts an update, this installer is its child and must survive
  nsExec::Exec 'taskkill /IM "Couchside Dev.exe" /F'
  Pop $0
  Sleep 1800
!macroend
Section
  !insertmacro CloseApp
  RMDir /r "$INSTDIR\resources"
  SetOutPath "$INSTDIR"
  File /r "dist\win-unpacked\*.*"
  WriteUninstaller "$INSTDIR\Uninstall Couchside Dev.exe"
  ; Windows remembers icons by file name. A name it has not seen makes it show the current one; when the logo changes again, change the number
  File /oname=couchside-icon-2.ico icon.ico
  CreateShortcut "$DESKTOP\Couchside Dev.lnk" "$INSTDIR\Couchside Dev.exe" "" "$INSTDIR\couchside-icon-2.ico" 0
  CreateShortcut "$SMPROGRAMS\Couchside Dev.lnk" "$INSTDIR\Couchside Dev.exe" "" "$INSTDIR\couchside-icon-2.ico" 0
  WriteRegStr HKCU "${KEY}" "DisplayName" "Couchside Dev"
  WriteRegStr HKCU "${KEY}" "DisplayVersion" "1.58.10"
  WriteRegStr HKCU "${KEY}" "DisplayIcon" "$INSTDIR\Couchside Dev.exe"
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0x1000, p 0, p 0)' ; ask Windows to draw its icons again
  WriteRegStr HKCU "${KEY}" "UninstallString" '"$INSTDIR\Uninstall Couchside Dev.exe"'
  WriteRegDWORD HKCU "${KEY}" "NoModify" 1
  WriteRegDWORD HKCU "${KEY}" "NoRepair" 1
  ${If} $Update == 1
    ; Someone may have opened it while files were still being copied. That copy is half old and half new, so it starts over
    nsExec::Exec 'taskkill /IM "Couchside Dev.exe" /F'
    Pop $0
    Sleep 700
    Call OpenCouchside
  ${EndIf}
SectionEnd
Section "Uninstall"
  !insertmacro CloseApp
  Delete "$DESKTOP\Couchside Dev.lnk"
  Delete "$SMPROGRAMS\Couchside Dev.lnk"
  RMDir /r "$INSTDIR\resources"
  RMDir /r "$INSTDIR\locales"
  Delete "$INSTDIR\*.dll"
  Delete "$INSTDIR\*.pak"
  Delete "$INSTDIR\*.bin"
  Delete "$INSTDIR\*.dat"
  Delete "$INSTDIR\*.json"
  Delete "$INSTDIR\*.ico"
  Delete "$INSTDIR\LICENSE*"
  Delete "$INSTDIR\Couchside Dev.exe"
  Delete "$INSTDIR\Uninstall Couchside Dev.exe"
  RMDir "$INSTDIR"
  DeleteRegKey HKCU "${KEY}"
  DeleteRegKey HKCU "Software\Classes\couchside"
SectionEnd
