; Aggiunte all'installatore di electron-builder.

!macro customInstallMode
  ; Sempre solo per l'utente: nessuna domanda e nessun permesso di amministratore.
  StrCpy $isForceCurrentInstall "1"
!macroend

!macro customWelcomePage
  !define MUI_WELCOMEPAGE_TEXT "KomaHwa segue, legge e archivia manga e manhwa su questo PC.$\r$\n$\r$\nSi installa solo per il tuo utente. Al primo avvio scegli dove tenere i capitoli.$\r$\n$\r$\nPer rimuoverlo: Impostazioni di Windows, App installate, KomaHwa, Disinstalla."
  !insertmacro MUI_PAGE_WELCOME
!macroend

; Aggiornando o disinstallando, l'app aperta finisce ciò che sta scrivendo e si chiude da sola.
!macro customCheckAppRunning
  ${if} ${FileExists} "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
    DetailPrint "Chiudo KomaHwa..."
    nsExec::Exec '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" --esci'
    Pop $0
    nsExec::Exec '"$SYSDIR\taskkill.exe" /F /IM "${APP_EXECUTABLE_FILENAME}"'
    Pop $0
    Sleep 500
  ${endIf}
!macroend

!macro customUnInstall
  ${ifNot} ${isUpdated}
    ; electron-builder toglie il tipo di file ma lascia l'estensione che lo indica.
    DeleteRegKey HKCU "Software\Classes\.khfonti"
    RMDir /r "$LOCALAPPDATA\komahwa-updater"
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "KomaHwa"
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run" "KomaHwa"
    ${if} ${FileExists} "$APPDATA\KomaHwa\*.*"
      MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2 "Vuoi eliminare anche la libreria e le impostazioni?$\r$\n$\r$\nScegli No se pensi di reinstallare KomaHwa: ritroverai serie, voti e punto di lettura.$\r$\n$\r$\nI capitoli nella cartella dell'archivio restano in ogni caso." /SD IDNO IDNO tieni
      RMDir /r "$APPDATA\KomaHwa"
      tieni:
    ${endIf}
  ${endIf}
!macroend

!macro customInstall
  ; Con le virgolette: il percorso può contenere spazi, per esempio nel nome dell'utente.
  WriteRegStr HKCU "Software\Classes\KomaHwa.Fonti\shell\open\command" "" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" "%1"'
!macroend

!macro customUnWelcomePage
  !define MUI_WELCOMEPAGE_TEXT "Verranno tolti il programma, i collegamenti e l'avvio con Windows. Se KomaHwa è aperto si chiuderà da solo.$\r$\n$\r$\nI capitoli nella cartella dell'archivio non vengono toccati."
  !insertmacro MUI_UNPAGE_WELCOME
!macroend
