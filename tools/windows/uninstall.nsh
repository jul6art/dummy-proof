; What is asked when the app is removed from Windows. Its data is the list of the projects and the settings.
; Nothing else is touched: neither a project, nor what the agent keeps.
LangString removeData 1033 "Also remove the data of Dummy-Proof: the list of your projects and your settings? Your projects stay where they are."
LangString removeData 1036 "Retirer aussi les données de Dummy-Proof : la liste de vos projets et vos réglages ? Vos projets restent où ils sont."

!macro customUnInstall
  ${ifNot} ${isUpdated}
    MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2 "$(removeData)" /SD IDNO IDNO keepData
      RMDir /r "$APPDATA\Dummy-Proof"
    keepData:
  ${endIf}
!macroend
