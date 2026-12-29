package main

// Sagi on Linux, made for Linux Mint with XFCE, and fine on other desktops that use X11.
// Every order uses the program the desktop already has. When one is missing, Sagi says which one to install.

import (
	"bufio"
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
	"time"
)

const linux = runtime.GOOS == "linux"

// The words for a Mac, or for Linux.
func onMac(mac, other string) string {
	if runtime.GOOS == "darwin" {
		return mac
	}
	return other
}

func onPath(name string) bool { _, err := exec.LookPath(name); return err == nil }

// The first of these programs that is on this computer.
func firstOf(names ...string) string {
	for _, n := range names {
		if onPath(n) {
			return n
		}
	}
	return ""
}

func run(name string, args ...string) error {
	if os.Getenv("SAGI_NO_OPEN") != "" {
		return nil
	}
	return exec.Command(name, args...).Run()
}

// A browser of the Chromium kind can be an app window of its own, and can read pages without a window.
func chromium() string {
	return firstOf("google-chrome-stable", "google-chrome", "chromium", "chromium-browser", "brave-browser", "microsoft-edge-stable", "microsoft-edge", "vivaldi-stable", "vivaldi")
}

func linuxWindow() {
	if b := chromium(); b != "" {
		// Its own class, so the panel shows Sagi's icon and not the browser's.
		if exec.Command(b, "--app="+origin+"/", "--class=SagiAI", "--user-data-dir="+sub("data"), "--no-first-run", "--no-default-browser-check", "--window-size=1180,820").Start() == nil {
			return
		}
	}
	_ = exec.Command("xdg-open", origin+"/").Start()
}

func linuxNotify(title, text string) {
	if onPath("notify-send") {
		args := []string{"-a", "Sagi AI", "-u", "normal"}
		if icon := sub("sagi.png"); exists(icon) {
			args = append(args, "-i", icon)
		}
		// "--" first: a reminder that starts with "-" is words, not a setting.
		if exec.Command("notify-send", append(args, "--", title, text)...).Run() == nil {
			return
		}
	}
	fmt.Println(title, "-", text)
}

var needs = func(prog, pkg string) error {
	return fmt.Errorf("For this Sagi needs %s. Install it in a terminal with: sudo apt install %s", prog, pkg)
}

// Sound and music. pactl works with PipeWire and PulseAudio, playerctl with every music app that can be controlled.
func linuxControl(kind string, n int) ([]byte, error) {
	var err error
	switch kind {
	case "volume_up", "volume_down", "mute", "set_volume":
		if !onPath("pactl") {
			return nil, needs("pactl", "pulseaudio-utils")
		}
		args := map[string][]string{"volume_up": {"set-sink-volume", "@DEFAULT_SINK@", "+10%"}, "volume_down": {"set-sink-volume", "@DEFAULT_SINK@", "-10%"}, "mute": {"set-sink-mute", "@DEFAULT_SINK@", "toggle"}}[kind]
		if kind == "set_volume" {
			if n < 1 || n > 101 {
				return nil, errors.New("Sagi does not know how to do that.")
			}
			args = []string{"set-sink-volume", "@DEFAULT_SINK@", fmt.Sprintf("%d%%", n-1)}
		}
		if kind == "volume_up" { // never louder than 100
			_ = run("pactl", "set-sink-mute", "@DEFAULT_SINK@", "0")
		}
		err = run("pactl", args...)
		if kind == "volume_up" {
			if out, e := exec.Command("pactl", "get-sink-volume", "@DEFAULT_SINK@").Output(); e == nil && bytes.Contains(out, []byte("%")) {
				var v int
				if i := bytes.IndexByte(out, '%'); i > 3 {
					fmt.Sscanf(strings.TrimSpace(string(out[bytes.LastIndexByte(out[:i], ' ')+1:i])), "%d", &v)
				}
				if v > 100 {
					_ = run("pactl", "set-sink-volume", "@DEFAULT_SINK@", "100%")
				}
			}
		}
	case "play_pause", "next_song", "previous_song":
		if !onPath("playerctl") {
			return nil, needs("playerctl", "playerctl")
		}
		err = run("playerctl", map[string]string{"play_pause": "play-pause", "next_song": "next", "previous_song": "previous"}[kind])
		if err != nil {
			return nil, errors.New("No music is playing in an app that Sagi can control.")
		}
	case "lock":
		if err = lockScreen(); err != nil {
			return nil, err
		}
	default:
		return nil, errors.New("Sagi does not know how to do that.")
	}
	if err != nil {
		return nil, errors.New("Your computer did not do that.")
	}
	return []byte(`{"ok":true}`), nil
}

func lockScreen() error {
	for _, c := range [][]string{{"xflock4"}, {"light-locker-command", "-l"}, {"cinnamon-screensaver-command", "-l"}, {"loginctl", "lock-session"}, {"xdg-screensaver", "lock"}} {
		if onPath(c[0]) && run(c[0], c[1:]...) == nil {
			return nil
		}
	}
	return errors.New("Your computer has no screen lock that Sagi can start.")
}

func linuxPower(kind string, n int) ([]byte, error) {
	yes := func(m map[string]any) ([]byte, error) { m["ok"] = true; return json.Marshal(m) }
	switch kind {
	case "brightness_up", "brightness_down", "set_brightness":
		if !onPath("brightnessctl") {
			return nil, needs("brightnessctl", "brightnessctl")
		}
		arg := map[string]string{"brightness_up": "+10%", "brightness_down": "10%-"}[kind]
		if kind == "set_brightness" {
			if n < 1 || n > 101 {
				return nil, errors.New("How bright?")
			}
			arg = fmt.Sprintf("%d%%", max(n-1, 5)) // never fully dark
		}
		if run("brightnessctl", "set", arg) != nil {
			return nil, errors.New("This screen does not let Sagi change the brightness. Use the keys on the keyboard.")
		}
		return yes(map[string]any{})
	case "sleep":
		later(3*time.Second, func() { _ = run("systemctl", "suspend") })
		return yes(map[string]any{})
	case "screen_off":
		later(2*time.Second, func() { _ = run("xset", "dpms", "force", "off") })
		return yes(map[string]any{})
	case "shut_down", "restart":
		stopLock.Lock()
		defer stopLock.Unlock()
		if stopTimer != nil {
			stopTimer.Stop()
		}
		what := map[string]string{"shut_down": "poweroff", "restart": "reboot"}[kind]
		stopTimer = later(time.Minute, func() { _ = run("systemctl", what) })
		return yes(map[string]any{})
	}
	return nil, errNot // the parts that are the same on every system
}

var errNot = errors.New("not here")

// Pages of the settings, with the XFCE programs. "windows" means the settings window itself.
var linuxPages = map[string][]string{
	"windows": {"xfce4-settings-manager"}, "wifi": {"nm-connection-editor"}, "bluetooth": {"blueman-manager"}, "display": {"xfce4-display-settings"},
	"sound": {"pavucontrol"}, "battery": {"xfce4-power-manager-settings"}, "night-light": {"redshift-gtk", "xfce4-display-settings"},
	"update": {"mintupdate"}, "apps": {"xfce4-session-settings"}, "printers": {"system-config-printer"}, "mouse": {"xfce4-mouse-settings"},
	"keyboard": {"xfce4-keyboard-settings"}, "language": {"mintlocale"}, "date": {"xfce4-datetime-settings", "time-admin"},
	"background": {"xfdesktop-settings", "xfce4-desktop-settings"}, "colors": {"xfce4-appearance-settings"}, "notifications": {"xfce4-notifyd-config"},
	"storage": {"baobab", "gnome-disks"}, "focus": {"xfce4-notifyd-config"}, "do-not-disturb": {"xfce4-notifyd-config"}, "vpn": {"nm-connection-editor"},
	"microphone": {"pavucontrol"}, "camera": {"cheese", "guvcview"},
}

func linuxSettings(name string) ([]byte, error) {
	l, ok := linuxPages[name]
	if !ok {
		return nil, errors.New("I do not know that page of the settings.")
	}
	if p := firstOf(l...); p != "" && exec.Command(p).Start() == nil {
		return []byte(`{"ok":true}`), nil
	}
	if p := firstOf("xfce4-settings-manager"); p != "" && exec.Command(p).Start() == nil {
		return []byte(`{"ok":true,"note":"That page is not on this computer, so the settings opened."}`), nil
	}
	return nil, errors.New("Your computer could not open the settings.")
}

// The apps in the menu: their names and how to start them.
type menuApp struct{ Name, ID, Exec string }

func menuApps() []menuApp {
	var l []menuApp
	seen := map[string]bool{}
	dirs := []string{filepath.Join(home, ".local/share/applications"), "/usr/share/applications", "/usr/local/share/applications", "/var/lib/flatpak/exports/share/applications", filepath.Join(home, ".local/share/flatpak/exports/share/applications"), "/var/lib/snapd/desktop/applications"}
	for _, d := range dirs {
		files, _ := filepath.Glob(filepath.Join(d, "*.desktop"))
		for _, f := range files {
			id := strings.TrimSuffix(filepath.Base(f), ".desktop")
			if seen[id] {
				continue
			}
			b, err := os.ReadFile(f)
			if err != nil || len(b) > 1<<20 {
				continue
			}
			a, in, hidden := menuApp{ID: id}, false, false
			sc := bufio.NewScanner(bytes.NewReader(b))
			for sc.Scan() {
				t := strings.TrimSpace(sc.Text())
				if strings.HasPrefix(t, "[") {
					in = t == "[Desktop Entry]"
					continue
				}
				if !in {
					continue
				}
				switch {
				case strings.HasPrefix(t, "Name=") && a.Name == "":
					a.Name = strings.TrimPrefix(t, "Name=")
				case strings.HasPrefix(t, "Exec="):
					a.Exec = strings.TrimPrefix(t, "Exec=")
				case t == "NoDisplay=true" || t == "Hidden=true":
					hidden = true
				}
			}
			seen[id] = true
			if a.Name != "" && !hidden {
				l = append(l, a)
			}
		}
	}
	return l
}

// "Open Firefox", "open the files app": the best match by name in the menu.
func linuxOpenApp(name string) error {
	n := strings.ToLower(strings.TrimSpace(name))
	aliases := map[string]string{"files": "thunar", "file manager": "thunar", "terminal": "xfce4-terminal", "browser": "firefox", "text editor": "xed", "notepad": "xed", "calculator": "gnome-calculator", "settings": "xfce4-settings-manager", "software": "mintinstall", "store": "mintinstall", "app store": "mintinstall", "music": "rhythmbox", "word": "libreoffice-writer", "excel": "libreoffice-calc", "powerpoint": "libreoffice-impress"}
	if a, ok := aliases[n]; ok && onPath(a) {
		return exec.Command(a).Start()
	}
	best, score := "", 0
	for _, a := range menuApps() {
		m, id := strings.ToLower(a.Name), strings.ToLower(a.ID)
		s := 0
		switch {
		case m == n || id == n || strings.HasSuffix(id, "."+n):
			s = 3
		case strings.HasPrefix(m, n+" ") || strings.HasPrefix(m, n):
			s = 2
		case len(n) > 3 && (strings.Contains(m, n) || strings.Contains(id, n)):
			s = 1
		}
		if s > score {
			best, score = a.ID, s
		}
	}
	if best != "" && onPath("gtk-launch") {
		return exec.Command("gtk-launch", best).Start()
	}
	if p := strings.ReplaceAll(n, " ", "-"); onPath(p) {
		return exec.Command(p).Start()
	}
	return fmt.Errorf("I could not find an app called %s.", name)
}

// Windows of other programs: X11, the way Linux Mint XFCE works.
func windows() ([][2]string, error) {
	if !onPath("wmctrl") {
		return nil, needs("wmctrl", "wmctrl")
	}
	b, err := exec.Command("wmctrl", "-lx").Output()
	if err != nil {
		return nil, errors.New("Your desktop did not show its windows.")
	}
	var l [][2]string
	for _, line := range strings.Split(string(b), "\n") {
		f := strings.Fields(line)
		if len(f) >= 5 && f[1] != "-1" { // -1: the desktop and the panels
			l = append(l, [2]string{f[0], strings.Join(f[4:], " ") + " " + f[2]})
		}
	}
	return l, nil
}

func linuxFront(name string) (string, error) {
	name = strings.TrimSpace(name)
	if name != "" {
		if shells.MatchString(name) {
			return name, nil
		}
		l, err := windows()
		if err != nil {
			return "", err
		}
		for _, w := range l {
			if strings.Contains(strings.ToLower(w[1]), strings.ToLower(name)) && !strings.Contains(w[1], "SagiAI") {
				_ = run("wmctrl", "-ia", w[0])
				time.Sleep(400 * time.Millisecond)
				break
			}
		}
	} else if onPath("xdotool") {
		_ = run("xdotool", "key", "alt+Tab") // back to the program used before Sagi
		time.Sleep(500 * time.Millisecond)
	}
	if !onPath("xdotool") {
		return "", needs("xdotool", "xdotool")
	}
	b, err := exec.Command("xdotool", "getactivewindow", "getwindowname").Output()
	if err != nil {
		return "", errors.New("Sagi could not see which program is in front.")
	}
	t := strings.TrimSpace(string(b))
	if shells.MatchString(activeProgram()) {
		return "the terminal " + t, nil // the title may not say so; its program does
	}
	return t, nil
}

// The class and the program of the window in front, like "xterm.XTerm xterm". A title can be anything.
func activeProgram() string {
	id, err := exec.Command("xdotool", "getactivewindow").Output()
	if err != nil {
		return ""
	}
	return programOf(strings.TrimSpace(string(id)))
}

// The class and the program of one window (its number as xdotool gives it).
func programOf(id string) string {
	n, _ := strconv.ParseInt(id, 10, 64)
	out := ""
	if b, err := exec.Command("wmctrl", "-lx").Output(); err == nil {
		for _, line := range strings.Split(string(b), "\n") {
			f := strings.Fields(line)
			if len(f) >= 3 {
				if v, err := strconv.ParseInt(strings.TrimPrefix(f[0], "0x"), 16, 64); err == nil && v == n {
					out = f[2]
				}
			}
		}
	}
	if b, err := exec.Command("xprop", "-id", id, "WM_CLASS").Output(); err == nil {
		out += " " + string(b)
	}
	if p, err := exec.Command("xdotool", "getwindowpid", id).Output(); err == nil {
		if c, err := os.ReadFile("/proc/" + strings.TrimSpace(string(p)) + "/comm"); err == nil {
			out += " " + strings.TrimSpace(string(c))
		}
	}
	return out
}

func linuxType(text, name, key string) ([]byte, error) {
	keys := map[string]string{"enter": "Return", "tab": "Tab", "escape": "Escape", "backspace": "BackSpace", "save": "ctrl+s", "copy": "ctrl+c", "paste": "ctrl+v", "undo": "ctrl+z", "select_all": "ctrl+a"}
	if _, ok := keys[key]; key != "" && !ok {
		return nil, errors.New("Sagi cannot press that key.")
	}
	if len(text) > 5000 {
		return nil, errors.New("That is too long to type.")
	}
	f, err := linuxFront(name)
	if err != nil {
		return nil, err
	}
	if shells.MatchString(f) || strings.Contains(strings.ToLower(f), "terminal") {
		return nil, errors.New("For your safety, Sagi does not type into " + f + ".")
	}
	if text != "" {
		if !onPath("xclip") {
			return nil, needs("xclip", "xclip")
		}
		// Letters of every language arrive correctly only through the clipboard. What was in it comes back afterwards.
		old, _ := exec.Command("xclip", "-selection", "clipboard", "-o").Output()
		put := func(b []byte) error {
			c := exec.Command("xclip", "-selection", "clipboard", "-i")
			c.Stdin = bytes.NewReader(b)
			return c.Run()
		}
		if put([]byte(text)) != nil {
			return nil, errors.New("Your computer did not take the text.")
		}
		time.Sleep(200 * time.Millisecond)
		err = run("xdotool", "key", "--clearmodifiers", "ctrl+v")
		time.Sleep(1200 * time.Millisecond)
		_ = put(old)
		if err != nil {
			return nil, errors.New("Sagi could not type there.")
		}
	}
	if key != "" && run("xdotool", "key", "--clearmodifiers", keys[key]) != nil {
		return nil, errors.New("Sagi could not press the key.")
	}
	return json.Marshal(map[string]any{"ok": true, "title": f})
}

// Close or hide another program. Closing is like clicking its X: a program with unsaved work asks first.
func linuxWindowDo(name, kind string) ([]byte, error) {
	if !windowKind(kind) {
		return nil, errors.New("Sagi cannot do that with a window.")
	}
	if kind == "screen" {
		return nil, errors.New("Moving a window to the other screen works on Windows for now. Drag it there with the mouse.")
	}
	if name = strings.TrimSpace(name); name == "" || !plainName.MatchString(name) {
		return nil, errors.New("Which program?")
	}
	l, err := windows()
	if err != nil {
		return nil, err
	}
	for _, w := range l {
		t := w[1]
		if !strings.Contains(strings.ToLower(t), strings.ToLower(name)) {
			continue
		}
		if strings.Contains(t, "SagiAI") || strings.Contains(strings.ToLower(t), "xfce4-panel") || strings.Contains(strings.ToLower(t), "xfdesktop") || (kind == "close" && (shells.MatchString(t) || strings.Contains(strings.ToLower(t), "terminal"))) {
			return nil, errors.New("For your safety, Sagi does not close that.")
		}
		if kind != "close" && kind != "minimize" {
			return linuxPlace(w[0], strings.TrimSpace(t), kind)
		}
		if kind == "close" {
			err = run("wmctrl", "-ic", w[0])
		} else if onPath("xdotool") {
			err = run("xdotool", "windowminimize", w[0])
		} else {
			err = needs("xdotool", "xdotool")
		}
		if err != nil {
			return nil, errors.New(name + " did not answer.")
		}
		return json.Marshal(map[string]any{"ok": true, "title": strings.TrimSpace(t)})
	}
	return nil, errors.New(name + " is not open.")
}

func linuxScreenshot() ([]byte, error) {
	d, err := os.MkdirTemp("", "sagi-screen-")
	if err != nil {
		return nil, err
	}
	defer os.RemoveAll(d)
	f := filepath.Join(d, "screen.png")
	for _, c := range [][]string{{"xfce4-screenshooter", "-f", "-s", f}, {"gnome-screenshot", "-f", f}, {"scrot", "-o", f}, {"import", "-window", "root", f}} {
		if onPath(c[0]) && exec.Command(c[0], c[1:]...).Run() == nil {
			for i := 0; i < 20 && !exists(f); i++ {
				time.Sleep(100 * time.Millisecond)
			}
			if b, err := os.ReadFile(f); err == nil && len(b) > 100 {
				return b, nil
			}
		}
	}
	return nil, needs("a screenshot program", "xfce4-screenshooter")
}

// The Trash of the desktop, so a file can be brought back from it.
func linuxTrash(p string) error {
	if onPath("gio") && exec.Command("gio", "trash", "--", p).Run() == nil && !exists(p) {
		return nil
	}
	return errors.New("I could not move it to the Trash.")
}

// Start at login: the desktop's autostart folder.
func autostartFile() string { return filepath.Join(home, ".config", "autostart", "sagi-ai.desktop") }

func linuxStartup(on bool) error {
	if !on {
		if err := os.Remove(autostartFile()); err != nil && !os.IsNotExist(err) {
			return err
		}
		return nil
	}
	if err := os.MkdirAll(filepath.Dir(autostartFile()), 0o755); err != nil {
		return err
	}
	q := strings.NewReplacer(`\`, `\\`, `"`, `\"`, "`", "\\`", "$", `\$`).Replace(sub("sagi-helper"))
	return os.WriteFile(autostartFile(), []byte("[Desktop Entry]\nType=Application\nName=Sagi AI\nComment=Keeps Sagi's reminders working\nExec=\""+q+"\" -background\nIcon="+sub("sagi.png")+"\nX-GNOME-Autostart-enabled=true\nNoDisplay=false\n"), 0o644)
}

// Email passwords go into the desktop's keyring, which is locked with the login password.
func linuxSavePassword(email, pass string) error {
	if !onPath("secret-tool") {
		return needs("secret-tool", "libsecret-tools")
	}
	c := exec.Command("secret-tool", "store", "--label="+keyName+" "+email, "service", "sagi-ai", "account", email)
	c.Stdin = strings.NewReader(pass) // not in the list of running programs
	if c.Run() != nil {
		return errors.New("The keyring of this computer did not save the password. Is it unlocked?")
	}
	if got, err := linuxPassword(email); err != nil || got != pass {
		return errors.New("The keyring of this computer did not save the password.")
	}
	return nil
}
func linuxPassword(email string) (string, error) {
	b, err := exec.Command("secret-tool", "lookup", "service", "sagi-ai", "account", email).Output()
	if err != nil || len(b) == 0 {
		return "", fmt.Errorf("The saved password for %s could not be opened. Remove the account and add it again.", email)
	}
	return strings.TrimRight(string(b), "\r\n"), nil
}
func linuxForget(email string) {
	_ = exec.Command("secret-tool", "clear", "service", "sagi-ai", "account", email).Run()
}

// Big, back to normal, the left or right half of the screen, or to the front. Read back from the desktop afterwards.
func linuxPlace(id, title, kind string) ([]byte, error) {
	max := "maximized_vert,maximized_horz"
	var err error
	switch kind {
	case "maximize":
		err = run("wmctrl", "-ir", id, "-b", "add,"+max)
	case "restore":
		if err = run("wmctrl", "-ir", id, "-b", "remove,"+max); err == nil {
			err = run("wmctrl", "-ia", id)
		}
	case "front":
		err = run("wmctrl", "-ia", id)
	case "left", "right":
		x, y, w, h := 0, 0, 0, 0
		if b, e := exec.Command("xprop", "-root", "_NET_WORKAREA").Output(); e == nil {
			if f := regexp.MustCompile(`\d+`).FindAllString(strings.SplitN(string(b), "=", 2)[len(strings.SplitN(string(b), "=", 2))-1], 4); len(f) == 4 {
				x, _ = strconv.Atoi(f[0])
				y, _ = strconv.Atoi(f[1])
				w, _ = strconv.Atoi(f[2])
				h, _ = strconv.Atoi(f[3])
			}
		}
		if w == 0 || h == 0 {
			return nil, errors.New("The size of the screen could not be read.")
		}
		if kind == "right" {
			x += w / 2
		}
		if err = run("wmctrl", "-ir", id, "-b", "remove,"+max); err == nil {
			err = run("wmctrl", "-ir", id, "-e", fmt.Sprintf("0,%d,%d,%d,%d", x, y, w/2, h))
		}
	}
	if err != nil {
		return nil, errors.New(title + " did not let Sagi move it.")
	}
	return json.Marshal(map[string]any{"ok": true, "title": title, "where": ""})
}
