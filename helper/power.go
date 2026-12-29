package main

// Brightness, sleep, shutting down, screenshots, pages of the settings, and typing into another app on a Mac.

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"runtime"
	"strconv"
	"strings"
	"sync"
	"time"
)

var (
	stopTimer *time.Timer
	stopLock  sync.Mutex
	macPages  = map[string]string{
		"wifi": "com.apple.wifi-settings-extension", "bluetooth": "com.apple.BluetoothSettings", "display": "com.apple.Displays-Settings.extension", "sound": "com.apple.Sound-Settings.extension",
		"focus": "com.apple.Focus-Settings.extension", "do-not-disturb": "com.apple.Focus-Settings.extension", "battery": "com.apple.Battery-Settings.extension", "night-light": "com.apple.Displays-Settings.extension",
		"update": "com.apple.Software-Update-Settings.extension", "apps": "com.apple.LoginItems-Settings.extension", "printers": "com.apple.Print-Scan-Settings.extension", "microphone": "com.apple.preference.security?Privacy_Microphone",
		"camera": "com.apple.preference.security?Privacy_Camera", "mouse": "com.apple.Mouse-Settings.extension", "keyboard": "com.apple.Keyboard-Settings.extension", "language": "com.apple.Localization-Settings.extension",
		"date": "com.apple.Date-Time-Settings.extension", "background": "com.apple.Wallpaper-Settings.extension", "colors": "com.apple.Appearance-Settings.extension", "storage": "com.apple.settings.Storage",
		"notifications": "com.apple.Notifications-Settings.extension", "vpn": "com.apple.NetworkExtensionSettingsUI.NESettingsUIExtension",
	}
	shells = regexp.MustCompile(`(?i)terminal|iterm|console|konsole|\bwarp\b|kitty|alacritty|ghostty|wezterm|\bu?xterm\b|rxvt|tilix|terminator|\bfoot\b|tilda|guake|yakuake|sakura|terminology|st-256color|tmux|1password|bitwarden|keepass|keychain`)
)

const askAccess = "Your Mac did not allow it. Turn on Sagi in System Settings, Privacy & Security, Accessibility, and ask again."

func script(s string, args ...string) (string, error) {
	b, err := exec.Command("osascript", append([]string{"-e", s}, args...)...).CombinedOutput()
	return strings.TrimSpace(string(b)), err
}

func later(d time.Duration, f func()) *time.Timer { return time.AfterFunc(d, f) }

func power(kind string, n int) ([]byte, error) {
	yes := func(m map[string]any) ([]byte, error) { m["ok"] = true; return json.Marshal(m) }
	if linux {
		if b, err := linuxPower(kind, n); err != errNot {
			return b, err
		}
	} else if runtime.GOOS != "darwin" {
		return control(kind, n)
	}
	switch kind {
	case "brightness_up", "brightness_down":
		code := "144"
		if kind == "brightness_down" {
			code = "145"
		}
		if _, err := script("tell application \"System Events\"\nrepeat 3 times\nkey code " + code + "\nend repeat\nend tell"); err != nil {
			return nil, errors.New(askAccess)
		}
		return yes(map[string]any{})
	case "set_brightness":
		// A Mac has 16 steps and no exact number. First all the way down, then up.
		if n < 1 {
			return nil, errors.New("How bright?")
		}
		up := (n - 1) * 16 / 100
		s := "tell application \"System Events\"\nrepeat 16 times\nkey code 145\nend repeat\n"
		for i := 0; i < up; i++ {
			s += "key code 144\n"
		}
		if _, err := script(s + "end tell"); err != nil {
			return nil, errors.New(askAccess)
		}
		return yes(map[string]any{"level": n - 1})
	case "sleep":
		later(3*time.Second, func() { _ = exec.Command("pmset", "sleepnow").Run() })
		return yes(map[string]any{})
	case "screen_off":
		later(2*time.Second, func() { _ = exec.Command("pmset", "displaysleepnow").Run() })
		return yes(map[string]any{})
	case "shut_down", "restart":
		word := map[string]string{"shut_down": "shut down", "restart": "restart"}[kind]
		stopLock.Lock()
		defer stopLock.Unlock()
		if stopTimer != nil {
			stopTimer.Stop()
		}
		stopTimer = later(time.Minute, func() { _, _ = script("tell application \"System Events\" to " + word) })
		return yes(map[string]any{})
	case "cancel_shut_down":
		stopLock.Lock()
		defer stopLock.Unlock()
		if stopTimer == nil || !stopTimer.Stop() {
			return nil, errors.New("Nothing was waiting to shut down.")
		}
		stopTimer = nil
		return yes(map[string]any{})
	case "screenshot":
		b, err := screenshot()
		if err != nil {
			return nil, err
		}
		home, _ := os.UserHomeDir()
		d := filepath.Join(home, "Pictures", "Screenshots")
		if err = os.MkdirAll(d, 0o755); err != nil {
			return nil, err
		}
		f := filepath.Join(d, "Sagi "+time.Now().Format("2006-01-02 15-04-05")+".png")
		if err = os.WriteFile(f, b, 0o644); err != nil {
			return nil, err
		}
		return yes(map[string]any{"path": f})
	}
	return control(kind, n)
}

func settings(name string) ([]byte, error) {
	if linux {
		return linuxSettings(name)
	}
	if runtime.GOOS != "darwin" {
		return nil, errors.New("This works on Windows and Mac.")
	}
	u := "x-apple.systempreferences:"
	if name != "windows" {
		p, ok := macPages[name]
		if !ok {
			return nil, errors.New("I do not know that page of the settings.")
		}
		u += p
	}
	if launch(u) != nil {
		return nil, errors.New("Your Mac could not open the settings.")
	}
	return []byte(`{"ok":true}`), nil
}

// The app with that name, or else the one that was used before Sagi. It comes to the front.
func front(name string) (string, error) {
	if linux {
		return linuxFront(name)
	}
	if runtime.GOOS != "darwin" {
		return "", errors.New("This works on Windows and Mac.")
	}
	name = strings.TrimSpace(name)
	if name != "" {
		if shells.MatchString(name) {
			return name, nil
		}
		// "open" says at once when there is no such app. AppleScript would show a window and wait.
		if err := exec.Command("open", "-a", name).Run(); err != nil {
			return "", errors.New("I could not find an app called " + name + ". Open it first.")
		}
	} else if _, err := script("tell application \"System Events\"\nif exists process \"Sagi\" then set visible of process \"Sagi\" to false\nif exists process \"Sagi AI\" then set visible of process \"Sagi AI\" to false\nend tell"); err != nil {
		return "", errors.New(askAccess)
	}
	time.Sleep(500 * time.Millisecond)
	f, err := script("tell application \"System Events\" to get name of first process whose frontmost is true")
	if err != nil {
		return "", errors.New(askAccess)
	}
	return f, nil
}

func target(name string) ([]byte, error) {
	f, err := front(name)
	if err != nil {
		return nil, err
	}
	return json.Marshal(map[string]any{"title": f})
}

func typeText(text, name, key string) ([]byte, error) {
	if linux {
		return linuxType(text, name, key)
	}
	keys := map[string]string{"enter": "key code 36", "tab": "key code 48", "escape": "key code 53", "backspace": "key code 51", "save": `keystroke "s" using command down`, "copy": `keystroke "c" using command down`,
		"paste": `keystroke "v" using command down`, "undo": `keystroke "z" using command down`, "select_all": `keystroke "a" using command down`}
	if _, ok := keys[key]; key != "" && !ok {
		return nil, errors.New("Sagi cannot press that key.")
	}
	if len(text) > 5000 {
		return nil, errors.New("That is too long to type.")
	}
	f, err := front(name)
	if err != nil {
		return nil, err
	}
	if shells.MatchString(f) {
		return nil, errors.New("For your safety, Sagi does not type into " + f + ".")
	}
	if text != "" {
		// Letters of every language arrive correctly only through the clipboard. What was in it comes back afterwards.
		old, _ := exec.Command("pbpaste").Output()
		put := func(b []byte) error {
			c := exec.Command("pbcopy")
			c.Env = append(os.Environ(), "LC_CTYPE=UTF-8")
			c.Stdin = bytes.NewReader(b)
			return c.Run()
		}
		if put([]byte(text)) != nil {
			return nil, errors.New("Your Mac did not take the text.")
		}
		time.Sleep(200 * time.Millisecond)
		_, err = script(`tell application "System Events" to keystroke "v" using command down`)
		time.Sleep(1200 * time.Millisecond) // a busy Mac needs a moment before the old clipboard may come back
		_ = put(old)
		if err != nil {
			return nil, errors.New(askAccess)
		}
	}
	if key != "" {
		if _, err = script("tell application \"System Events\" to " + keys[key]); err != nil {
			return nil, errors.New(askAccess)
		}
	}
	return json.Marshal(map[string]any{"ok": true, "title": f})
}

var plainName = regexp.MustCompile(`^[\p{L}\p{N} .&+-]{1,60}$`)

// Close or hide another program. It closes like Command-Q: a program with unsaved work asks first.
func window(name, kind string) ([]byte, error) {
	if linux {
		return linuxWindowDo(name, kind)
	}
	if !windowKind(kind) {
		return nil, errors.New("Sagi cannot do that with a window.")
	}
	if kind == "screen" {
		return nil, errors.New("Moving a window to the other screen works on Windows for now. Drag it there with the mouse.")
	}
	if name = strings.TrimSpace(name); name == "" || !plainName.MatchString(name) {
		return nil, errors.New("Which program?")
	}
	l, err := script(`tell application "System Events" to get name of every process whose background only is false`)
	if err != nil {
		return nil, errors.New(askAccess)
	}
	app := ""
	for _, x := range strings.Split(strings.TrimSpace(l), ", ") {
		if strings.Contains(strings.ToLower(x), strings.ToLower(name)) && plainName.MatchString(x) {
			app = x
			break
		}
	}
	if app == "" {
		return nil, errors.New(name + " is not open.")
	}
	if strings.HasPrefix(app, "Sagi") {
		return nil, errors.New("That is Sagi herself.")
	}
	if kind != "close" && kind != "minimize" {
		return macPlace(app, kind)
	}
	if shells.MatchString(app) || app == "Finder" {
		return nil, errors.New("For your safety, Sagi does not close " + app + ".")
	}
	order := `tell application "` + app + `" to quit`
	if kind == "minimize" {
		order = `tell application "System Events" to set visible of process "` + app + `" to false`
	}
	if _, err = script(order); err != nil {
		return nil, errors.New(app + " did not answer.")
	}
	return json.Marshal(map[string]any{"ok": true, "title": app})
}

// The kinds of window change Sagi knows.
func windowKind(k string) bool {
	switch k {
	case "close", "minimize", "maximize", "restore", "left", "right", "front", "screen":
		return true
	}
	return false
}

// On a Mac: the whole screen, the left or right half, or to the front. Read back afterwards.
func macPlace(app, kind string) ([]byte, error) {
	if kind == "front" || kind == "restore" {
		if _, err := script(`tell application "System Events" to set visible of process "` + app + `" to true`); err != nil {
			return nil, errors.New(askAccess)
		}
		if _, err := script(`tell application "` + app + `" to activate`); err != nil {
			return nil, errors.New(app + " did not answer.")
		}
		return json.Marshal(map[string]any{"ok": true, "title": app, "where": ""})
	}
	b, err := script(`tell application "Finder" to get bounds of window of desktop`)
	f := regexp.MustCompile(`-?\d+`).FindAllString(b, 4)
	if err != nil || len(f) != 4 {
		return nil, errors.New("The size of the screen could not be read.")
	}
	w, _ := strconv.Atoi(f[2])
	h, _ := strconv.Atoi(f[3])
	x, y, ww := 0, 25, w // below the menu bar
	if kind != "maximize" {
		ww = w / 2
		if kind == "right" {
			x = w / 2
		}
	}
	order := fmt.Sprintf(`tell application "System Events" to tell process "%s"
set position of front window to {%d, %d}
set size of front window to {%d, %d}
get position of front window
end tell`, app, x, y, ww, h-y)
	got, err := script(order)
	if err != nil {
		return nil, errors.New(askAccess)
	}
	if p := regexp.MustCompile(`-?\d+`).FindAllString(got, 2); len(p) == 2 {
		if px, _ := strconv.Atoi(p[0]); px < x-20 || px > x+20 {
			return nil, errors.New(app + " did not let Sagi move it.")
		}
	}
	return json.Marshal(map[string]any{"ok": true, "title": app, "where": ""})
}
