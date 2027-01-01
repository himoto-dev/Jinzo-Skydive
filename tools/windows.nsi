Unicode true
!include "MUI2.nsh"
!include "x64.nsh"

Name "Valen Skydive"
OutFile "Open-Skydive-x64.exe"
InstallDir "$LOCALAPPDATA\Programs\Open Skydive"
RequestExecutionLevel user
ManifestDPIAware true
SetCompressor /SOLID zlib
ShowInstDetails show
ShowUninstDetails show

!define UNKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\OpenSkydive"
!define MUI_ICON "icon.ico"
!define MUI_UNICON "icon.ico"
!define MUI_ABORTWARNING
!define MUI_WELCOMEFINISHPAGE_BITMAP "side.bmp"
!define MUI_UNWELCOMEFINISHPAGE_BITMAP "side.bmp"
!define MUI_WELCOMEPAGE_TITLE "$(WELCOME_TITLE)"
!define MUI_WELCOMEPAGE_TEXT "$(WELCOME_TEXT)"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_RUN "$INSTDIR\Open Skydive.exe"
!define MUI_FINISHPAGE_RUN_NOTCHECKED
!define MUI_FINISHPAGE_TITLE "$(FINISH_TITLE)"
!define MUI_FINISHPAGE_TEXT "$(FINISH_TEXT)"
!define MUI_FINISHPAGE_RUN_TEXT "$(FINISH_RUN)"
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
; The first language is the fallback when Windows uses none of these.
!insertmacro MUI_LANGUAGE "Japanese"
!insertmacro MUI_LANGUAGE "English"
!insertmacro MUI_LANGUAGE "SimpChinese"

; NSIS still asks for MS UI Gothic in Japanese.
SetFont /LANG=${LANG_JAPANESE} "Yu Gothic UI" 9

LangString WELCOME_TITLE ${LANG_JAPANESE} "Valen Skydiveのインストール"
LangString WELCOME_TITLE ${LANG_ENGLISH} "$(MUI_TEXT_WELCOME_INFO_TITLE)"
LangString WELCOME_TITLE ${LANG_SIMPCHINESE} "$(MUI_TEXT_WELCOME_INFO_TITLE)"
LangString WELCOME_TEXT ${LANG_JAPANESE} "今のユーザー用に、Valen Skydiveをインストールします。管理者の許可は要りません。$\r$\n$\r$\nValen Skydiveが動いているときは、先に終了してください。設定はそのまま残ります。$\r$\n$\r$\n「インストール」を押すと始まります。"
LangString WELCOME_TEXT ${LANG_ENGLISH} "$(MUI_TEXT_WELCOME_INFO_TEXT)"
LangString WELCOME_TEXT ${LANG_SIMPCHINESE} "$(MUI_TEXT_WELCOME_INFO_TEXT)"
LangString FINISH_TITLE ${LANG_JAPANESE} "インストールが終わりました"
LangString FINISH_TITLE ${LANG_ENGLISH} "$(MUI_TEXT_FINISH_INFO_TITLE)"
LangString FINISH_TITLE ${LANG_SIMPCHINESE} "$(MUI_TEXT_FINISH_INFO_TITLE)"
LangString FINISH_TEXT ${LANG_JAPANESE} "スタートメニューの「Valen Skydive」から、いつでも起動できます。$\r$\n$\r$\n日本語の音声認識を使うときは、起動したあと「設定」で音声パックを追加してください。"
LangString FINISH_TEXT ${LANG_ENGLISH} "$(MUI_TEXT_FINISH_INFO_TEXT)"
LangString FINISH_TEXT ${LANG_SIMPCHINESE} "$(MUI_TEXT_FINISH_INFO_TEXT)"
LangString FINISH_RUN ${LANG_JAPANESE} "今すぐ起動する"
LangString FINISH_RUN ${LANG_ENGLISH} "$(MUI_TEXT_FINISH_RUN)"
LangString FINISH_RUN ${LANG_SIMPCHINESE} "$(MUI_TEXT_FINISH_RUN)"
LangString NEEDS_X64 ${LANG_JAPANESE} "Valen Skydiveを使うには、64ビット版のWindowsが必要です。"
LangString NEEDS_X64 ${LANG_ENGLISH} "Valen Skydive needs 64-bit Windows."
LangString NEEDS_X64 ${LANG_SIMPCHINESE} "Valen Skydive 需要 64 位 Windows。"
LangString SPEECH_LINK ${LANG_JAPANESE} "音声認識を追加"
LangString SPEECH_LINK ${LANG_ENGLISH} "Install offline speech"
LangString SPEECH_LINK ${LANG_SIMPCHINESE} "安装离线语音"
LangString UNINSTALL_LINK ${LANG_JAPANESE} "アンインストール"
LangString UNINSTALL_LINK ${LANG_ENGLISH} "Uninstall"
LangString UNINSTALL_LINK ${LANG_SIMPCHINESE} "卸载"

; An upgrade or uninstall may run in another language than the last install.
!macro DeleteShortcuts
  Delete "$SMPROGRAMS\Open Skydive\Open Skydive.lnk"
  Delete "$SMPROGRAMS\Open Skydive\Valen Skydive.lnk"
  Delete "$SMPROGRAMS\Open Skydive\音声認識を追加.lnk"
  Delete "$SMPROGRAMS\Open Skydive\Install offline speech.lnk"
  Delete "$SMPROGRAMS\Open Skydive\安装离线语音.lnk"
  Delete "$SMPROGRAMS\Open Skydive\アンインストール.lnk"
  Delete "$SMPROGRAMS\Open Skydive\Uninstall.lnk"
  Delete "$SMPROGRAMS\Open Skydive\卸载.lnk"
!macroend

VIProductVersion "${VERSION}.0"
VIFileVersion "${VERSION}.0"
VIAddVersionKey /LANG=${LANG_ENGLISH} "ProductName" "Valen Skydive"
VIAddVersionKey /LANG=${LANG_ENGLISH} "ProductVersion" "${VERSION}"
VIAddVersionKey /LANG=${LANG_ENGLISH} "FileDescription" "Valen Skydive Installer"
VIAddVersionKey /LANG=${LANG_ENGLISH} "FileVersion" "${VERSION}"
VIAddVersionKey /LANG=${LANG_ENGLISH} "CompanyName" "Valen Team"
VIAddVersionKey /LANG=${LANG_ENGLISH} "LegalCopyright" "Apache-2.0"

Function .onInit
  ${IfNot} ${RunningX64}
    MessageBox MB_ICONSTOP "$(NEEDS_X64)"
    Abort
  ${EndIf}
FunctionEnd

Section "Open Skydive"
  SetShellVarContext current
  SetRegView 64
  SetOutPath "$INSTDIR"
  File /r "payload\*"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateDirectory "$SMPROGRAMS\Open Skydive"
  !insertmacro DeleteShortcuts
  CreateShortCut "$SMPROGRAMS\Open Skydive\Valen Skydive.lnk" "$INSTDIR\Open Skydive.exe" "" "$INSTDIR\icon.ico"
  CreateShortCut "$SMPROGRAMS\Open Skydive\$(SPEECH_LINK).lnk" "$INSTDIR\install-voice.cmd" "" "$INSTDIR\icon.ico"
  CreateShortCut "$SMPROGRAMS\Open Skydive\$(UNINSTALL_LINK).lnk" "$INSTDIR\Uninstall.exe"
  WriteRegStr HKCU "${UNKEY}" "DisplayName" "Valen Skydive"
  WriteRegStr HKCU "${UNKEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNKEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNKEY}" "DisplayIcon" "$INSTDIR\icon.ico"
  WriteRegStr HKCU "${UNKEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegDWORD HKCU "${UNKEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNKEY}" "NoRepair" 1
SectionEnd

Section "Uninstall"
  SetShellVarContext current
  SetRegView 64
  !insertmacro DeleteShortcuts
  RMDir "$SMPROGRAMS\Open Skydive"
  DeleteRegKey HKCU "${UNKEY}"
  !include "uninstall-files.nsh"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
SectionEnd
