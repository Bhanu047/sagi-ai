-- "Install Sagi.app": installs Sagi on a Mac with a click, for people who do not want to type in Terminal.
-- It runs the same setup as the Terminal line and shows what happens. No password needed.
on run
	set setupFile to POSIX path of (path to me) & "Contents/Resources/setup.sh"
	try
		display dialog "Sagi AI will be installed on this Mac." & return & return & "Sagi is free and runs on this Mac. Setup downloads about 8 GB: the app, the AI and the voices. It can take 20 to 60 minutes. You can use the Mac meanwhile." buttons {"Cancel", "Install"} default button "Install" with title "Sagi AI" with icon note
	on error
		return
	end try
	set logFile to do shell script "mktemp -t sagi-setup"
	do shell script "nohup /bin/bash " & quoted form of setupFile & " " & quoted form of logFile & " > /dev/null 2>&1 &"
	set progress total steps to -1
	set progress description to "Installing Sagi AI..."
	set progress additional description to "Starting..."
	set lineNow to ""
	repeat
		delay 1
		set lineNow to do shell script "tail -c 800 " & quoted form of logFile & " | tr '\\r' '\\n' | sed -e 's/\\x1b\\[[0-9;]*[A-Za-z]//g' -e '/^[[:space:]#]*$/d' | tail -1"
		if lineNow starts with "SAGI-EXIT" then exit repeat
		if lineNow is not "" then set progress additional description to lineNow
	end repeat
	if lineNow is "SAGI-EXIT 0" then
		display dialog "Sagi AI is ready." & return & return & "You find her in the Applications folder in your home folder. She opens now." buttons {"OK"} default button "OK" with title "Sagi AI" with icon note
	else
		set why to do shell script "grep -v '^SAGI-EXIT' " & quoted form of logFile & " | tr '\\r' '\\n' | sed '/^[[:space:]#]*$/d' | tail -3"
		display dialog "Setup did not finish:" & return & return & why & return & return & "Open this setup again. It goes on where it stopped." buttons {"OK"} default button "OK" with title "Sagi AI" with icon caution
	end if
end run
