; VNESR_PC installer customization (electron-builder "nsis.include"; it is included at the very top
; of the generated installer script, before electron-builder's own templates).
;
; The only thing it does: add a Welcome page, so the installer looks like a regular setup wizard.
; electron-builder's assisted installer (oneClick: false + allowToChangeInstallationDirectory) has no
; welcome page by default - it opens straight on the "Choose Install Location" page.
;
; Everything else is plain configuration, no script needed:
;   default location  C:\Program Files\VNESR_PC      (nsis.perMachine: true)
;   choose location   "Choose Install Location" page (nsis.allowToChangeInstallationDirectory: true)
;   local docs        <install dir>\docs              (extraFiles: OrigionalGameCards/docs -> docs)
;
; This file is deliberately pure ASCII: NSIS reads include files with whatever charset -INPUTCHARSET
; gives it, and non-ASCII comments here would be a needless risk.
!macro customWelcomePage
  ; skip the page when running an update (--updated), same as the template does for its license / directory pages
  !insertmacro skipPageIfUpdated
  !insertmacro MUI_PAGE_WELCOME
!macroend
