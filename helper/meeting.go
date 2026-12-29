package main

import (
	"encoding/json"
	"errors"
	"strings"
)

// The keys of a video call: Teams, Zoom, or Google Meet in a browser. A key is pressed only when such a program is really in front,
// because the same keys do other things elsewhere. "front" only tells whether a call program is in front.
const findCall = `tell application "System Events"
set f to name of first process whose frontmost is true
set w to ""
try
set w to name of front window of process f
end try
return f & linefeed & w
end tell`

func callApp(process, title string) string {
	switch process {
	case "Microsoft Teams", "MSTeams", "Microsoft Teams (work or school)":
		return "Teams"
	case "zoom.us":
		if strings.Contains(title, "Meeting") || strings.Contains(title, "Webinar") {
			return "Zoom"
		}
	case "Google Chrome", "Safari", "Brave Browser", "Microsoft Edge", "Firefox", "Arc":
		if title == "Meet" || strings.HasPrefix(title, "Meet ") || strings.HasPrefix(title, "Meet:") {
			return "Meet"
		}
	}
	return ""
}

func frontCall() (string, error) {
	o, err := script(findCall)
	if err != nil {
		return "", errors.New(askAccess)
	}
	p, t, _ := strings.Cut(strings.TrimSpace(o), "\n")
	return callApp(p, strings.TrimSpace(t)), nil
}

var callKeys = map[string]map[string]string{
	"Teams": {"mic": `keystroke "m" using {command down, shift down}`, "camera": `keystroke "o" using {command down, shift down}`, "hand": `keystroke "k" using {command down, shift down}`, "share": `keystroke "e" using {command down, shift down}`, "leave": `keystroke "h" using {command down, shift down}`},
	"Zoom":  {"mic": `keystroke "a" using {command down, shift down}`, "camera": `keystroke "v" using {command down, shift down}`, "hand": `keystroke "y" using option down`, "share": `keystroke "s" using {command down, shift down}`, "leave": `keystroke "w" using command down`},
	"Meet":  {"mic": `keystroke "d" using command down`, "camera": `keystroke "e" using command down`, "hand": `keystroke "h" using {control down, command down}`},
}

func meeting(kind string) ([]byte, error) {
	app, err := frontCall()
	if kind == "front" {
		if err != nil {
			app = ""
		}
		return json.Marshal(map[string]any{"app": app})
	}
	if err != nil {
		return nil, err
	}
	if app == "" {
		return nil, errors.New("Please bring the meeting to the front first. I press keys only in Teams, Zoom or Google Meet.")
	}
	k, ok := callKeys[app][kind]
	if !ok {
		return nil, errors.New(app + " has no key for that. Please click it in the meeting.")
	}
	if _, err = script("tell application \"System Events\" to " + k); err != nil {
		return nil, errors.New(askAccess)
	}
	return json.Marshal(map[string]any{"ok": true, "app": app})
}
