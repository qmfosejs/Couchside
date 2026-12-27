Unicode true
!include MUI2.nsh
Name "Couchside 1.26.1"
OutFile "dist\Couchside-Setup.exe"
InstallDir "$LOCALAPPDATA\Programs\Couchside"
RequestExecutionLevel user
SetCompressor /SOLID lzma
ManifestDPIAware true
!define MUI_ICON "icon.ico"
!define MUI_UNICON "icon.ico"
!define KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\Couchside"
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_RUN "$INSTDIR\Couchside.exe"
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE English
!macro CloseApp
  ; No /T: when Couchside itself starts an update, this installer is its child and must survive
  nsExec::Exec 'taskkill /IM Couchside.exe /F'
  Pop $0
  Sleep 1800
!macroend
Section
  !insertmacro CloseApp
  RMDir /r "$INSTDIR\resources"
  SetOutPath "$INSTDIR"
  File /r "dist\win-unpacked\*.*"
  WriteUninstaller "$INSTDIR\Uninstall Couchside.exe"
  CreateShortcut "$DESKTOP\Couchside.lnk" "$INSTDIR\Couchside.exe"
  CreateShortcut "$SMPROGRAMS\Couchside.lnk" "$INSTDIR\Couchside.exe"
  WriteRegStr HKCU "${KEY}" "DisplayName" "Couchside"
  WriteRegStr HKCU "${KEY}" "DisplayVersion" "1.26.1"
  WriteRegStr HKCU "${KEY}" "DisplayIcon" "$INSTDIR\Couchside.exe"
  WriteRegStr HKCU "${KEY}" "UninstallString" '"$INSTDIR\Uninstall Couchside.exe"'
  WriteRegDWORD HKCU "${KEY}" "NoModify" 1
  WriteRegDWORD HKCU "${KEY}" "NoRepair" 1
  ; An update runs without windows, then opens Couchside again
  IfSilent 0 +2
    Exec '"$INSTDIR\Couchside.exe"'
SectionEnd
Section "Uninstall"
  !insertmacro CloseApp
  Delete "$DESKTOP\Couchside.lnk"
  Delete "$SMPROGRAMS\Couchside.lnk"
  RMDir /r "$INSTDIR\resources"
  RMDir /r "$INSTDIR\locales"
  Delete "$INSTDIR\*.dll"
  Delete "$INSTDIR\*.pak"
  Delete "$INSTDIR\*.bin"
  Delete "$INSTDIR\*.dat"
  Delete "$INSTDIR\*.json"
  Delete "$INSTDIR\LICENSE*"
  Delete "$INSTDIR\Couchside.exe"
  Delete "$INSTDIR\Uninstall Couchside.exe"
  RMDir "$INSTDIR"
  DeleteRegKey HKCU "${KEY}"
  DeleteRegKey HKCU "Software\Classes\couchside"
SectionEnd
