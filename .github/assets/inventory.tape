Output .github/assets/inventory.gif
Set Shell "bash"
Set FontSize 25
Set Width 990
Set Height 342
Set Padding 32
Set Framerate 18
Set Theme "GitHub Dark"
Set TypingSpeed 65ms
Hide
Type "export PS1='> '; unset PROMPT_COMMAND; clear"
Enter
Sleep 500ms
Show
Type "node backend/public/cli/apigate.mjs --version"
Enter
Sleep 950ms
Type "pnpm --silent demo"
Enter
Sleep 12s
