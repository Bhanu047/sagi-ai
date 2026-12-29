package main

// More control of the Mac or Linux computer: any key or shortcut, the mouse, closing many programs at once,
// Wi-Fi, Bluetooth, dark mode, the wallpaper, and the volume of one program. Windows has the same in act/Control.cs.
// The page asks the owner first for anything risky. These limits stay here too:
// Sagi never presses keys or clicks in a terminal or a password manager, and never closes them.

import (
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
)

var errSystem = errors.New("This works on Windows, Mac and Linux.")

// A shortcut, like "ctrl+shift+t" or "down". Gives the modifiers and the key.
type combo struct {
	mods []string // ctrl shift alt win
	key  string
}

var namedKeys = map[string]bool{"enter": true, "tab": true, "escape": true, "space": true, "backspace": true, "delete": true, "insert": true, "home": true, "end": true,
	"page_up": true, "page_down": true, "up": true, "down": true, "left": true, "right": true, "print_screen": true, "menu": true}
var fKey = regexp.MustCompile(`^f([1-9]|1[0-9]|2[0-4])$`)

func parseCombo(s string) (combo, error) {
	var c combo
	p := strings.Split(strings.ToLower(strings.TrimSpace(s)), "+")
	for i, k := range p {
		k = strings.TrimSpace(k)
		if i < len(p)-1 {
			switch k {
			case "ctrl", "shift", "alt", "win":
				for _, m := range c.mods {
					if m == k {
						return c, errors.New("Sagi cannot press that key.")
					}
				}
				c.mods = append(c.mods, k)
				continue
			}
			return c, errors.New("Sagi cannot press that key.")
		}
		if namedKeys[k] || fKey.MatchString(k) || len(k) == 1 && (k[0] >= 'a' && k[0] <= 'z' || k[0] >= '0' && k[0] <= '9') || len(p) == 1 && (k == "ctrl" || k == "shift" || k == "alt" || k == "win") {
			c.key = k
		} else {
			return c, errors.New("Sagi cannot press that key.")
		}
	}
	if c.key == "" {
		return c, errors.New("Which key?")
	}
	has := func(m string) bool {
		for _, x := range c.mods {
			if x == m {
				return true
			}
		}
		return false
	}
	if has("ctrl") && has("alt") && c.key == "delete" {
		return c, errors.New("Only you can press Ctrl + Alt + Delete.")
	}
	return c, nil
}

func (c combo) xdotool() string {
	x := map[string]string{"enter": "Return", "tab": "Tab", "escape": "Escape", "space": "space", "backspace": "BackSpace", "delete": "Delete", "insert": "Insert", "home": "Home", "end": "End",
		"page_up": "Prior", "page_down": "Next", "up": "Up", "down": "Down", "left": "Left", "right": "Right", "print_screen": "Print", "menu": "Menu", "ctrl": "ctrl", "shift": "shift", "alt": "alt", "win": "super"}
	var l []string
	for _, m := range c.mods {
		l = append(l, x[m])
	}
	k := c.key
	if v, ok := x[k]; ok {
		k = v
	} else if fKey.MatchString(k) {
		k = strings.ToUpper(k)
	}
	return strings.Join(append(l, k), "+")
}

// AppleScript for System Events. On a Mac "win" means the Command key.
func (c combo) apple() string {
	codes := map[string]int{"enter": 36, "tab": 48, "escape": 53, "space": 49, "backspace": 51, "delete": 117, "home": 115, "end": 119, "page_up": 116, "page_down": 121,
		"up": 126, "down": 125, "left": 123, "right": 124, "f1": 122, "f2": 120, "f3": 99, "f4": 118, "f5": 96, "f6": 97, "f7": 98, "f8": 100, "f9": 101, "f10": 109, "f11": 103, "f12": 111,
		"f13": 105, "f14": 107, "f15": 113, "f16": 106, "f17": 64, "f18": 79, "f19": 80, "f20": 90, "ctrl": 59, "shift": 56, "alt": 58, "win": 55}
	name := map[string]string{"ctrl": "control down", "shift": "shift down", "alt": "option down", "win": "command down"}
	var m []string
	for _, x := range c.mods {
		m = append(m, name[x])
	}
	using := ""
	if len(m) > 0 {
		using = " using {" + strings.Join(m, ", ") + "}"
	}
	if n, ok := codes[c.key]; ok {
		return "key code " + strconv.Itoa(n) + using
	}
	return `keystroke "` + c.key + `"` + using
}

func pressKeys(s, name string, times int) ([]byte, error) {
	c, err := parseCombo(s)
	if err != nil {
		return nil, err
	}
	times = max(1, min(30, times))
	if !linux && runtime.GOOS != "darwin" {
		return nil, errSystem
	}
	f, err := front(name)
	if err != nil {
		return nil, err
	}
	if shells.MatchString(f) {
		return nil, errors.New("For your safety, Sagi does not press keys in " + f + ".")
	}
	if !linux && len(c.key) > 1 && !strings.HasPrefix(c.apple(), "key code") {
		return nil, errors.New("A Mac has no " + strings.ReplaceAll(c.key, "_", " ") + " key.")
	}
	if linux {
		if err := run("xdotool", "key", "--clearmodifiers", "--repeat", strconv.Itoa(times), "--delay", "40", c.xdotool()); err != nil {
			return nil, errors.New("Sagi could not press the key.")
		}
	} else if _, err := script("tell application \"System Events\"\nrepeat " + strconv.Itoa(times) + " times\n" + c.apple() + "\ndelay 0.04\nend repeat\nend tell"); err != nil {
		return nil, errors.New(askAccess)
	}
	return json.Marshal(map[string]any{"ok": true, "title": f})
}

// ---- the mouse, where it is now
const macMouse = `ObjC.import('CoreGraphics');
function run(a){var k=a[0],n=+a[1],p=$.CGEventGetLocation($.CGEventCreate(null));
function post(t,b,c){var e=$.CGEventCreateMouseEvent(null,t,p,b);if(c)$.CGEventSetIntegerValueField(e,1,c);$.CGEventPost(0,e);}
if(k=='click'){post(1,0,1);post(2,0,1);}
else if(k=='double'){post(1,0,1);post(2,0,1);delay(0.05);post(1,0,2);post(2,0,2);}
else if(k=='right'){post(3,1,1);post(4,1,1);}
else if(k=='middle'){post(25,2,1);post(26,2,1);}
else{var dy=k=='scroll_up'?6:k=='scroll_down'?-6:0,dx=k=='scroll_left'?6:k=='scroll_right'?-6:0;for(var i=0;i<n;i++){$.CGEventPost(0,$.CGEventCreateScrollWheelEvent(null,1,2,dy,dx));delay(0.03);}}
return 'ok';}`

var mouseKinds = map[string]string{"click": "1", "double": "--repeat 2 --delay 80 1", "right": "3", "middle": "2", "scroll_up": "4", "scroll_down": "5", "scroll_left": "6", "scroll_right": "7"}

func mouse(kind string, n int) ([]byte, error) {
	b, ok := mouseKinds[kind]
	if !ok {
		return nil, errors.New("Sagi cannot do that with the mouse.")
	}
	n = max(1, min(20, n))
	if linux {
		if !onPath("xdotool") {
			return nil, needs("xdotool", "xdotool")
		}
		if os.Getenv("WAYLAND_DISPLAY") != "" && os.Getenv("DISPLAY") == "" {
			return nil, errors.New("Your desktop (Wayland) does not let any app move the mouse. Log in with an Xorg session to use this.")
		}
		if id := windowAtMouse(); id != "" && shells.MatchString(programOf(id)) {
			return nil, errors.New("For your safety, Sagi does not click in a terminal.")
		}
		args := []string{"click"}
		if strings.HasPrefix(kind, "scroll") {
			args = append(args, "--repeat", strconv.Itoa(n*3), "--delay", "20", b)
		} else {
			args = append(args, strings.Fields(b)...)
		}
		if err := run("xdotool", args...); err != nil {
			return nil, errors.New("Sagi could not use the mouse.")
		}
		return []byte(`{"ok":true}`), nil
	}
	if runtime.GOOS != "darwin" {
		return nil, errSystem
	}
	if f, err := script(`tell application "System Events" to get name of first process whose frontmost is true`); err == nil && shells.MatchString(f) {
		return nil, errors.New("For your safety, Sagi does not click in " + f + ".")
	}
	if os.Getenv("SAGI_NO_OPEN") != "" {
		return []byte(`{"ok":true}`), nil
	}
	if out, err := exec.Command("osascript", "-l", "JavaScript", "-e", macMouse, kind, strconv.Itoa(n)).CombinedOutput(); err != nil || !strings.Contains(string(out), "ok") {
		if strings.HasPrefix(kind, "scroll_") && (kind == "scroll_up" || kind == "scroll_down") { // older Macs: the page keys instead
			k := map[string]string{"scroll_up": "116", "scroll_down": "121"}[kind]
			if _, err := script("tell application \"System Events\" to key code " + k); err == nil {
				return []byte(`{"ok":true}`), nil
			}
		}
		return nil, errors.New("Your Mac did not allow it. Turn on Sagi in System Settings, Privacy & Security, Accessibility, and ask again.")
	}
	return []byte(`{"ok":true}`), nil
}

// The program window under the mouse: the top one in the desktop's stacking order that holds the pointer.
// (The window xdotool reports can be the frame that the window manager draws around it.)
func windowAtMouse() string {
	t, err := exec.Command("xdotool", "getmouselocation", "--shell").Output()
	if err != nil {
		return ""
	}
	var x, y int
	if m := regexp.MustCompile(`X=(\d+)\s+Y=(\d+)`).FindSubmatch(t); m != nil {
		x, _ = strconv.Atoi(string(m[1]))
		y, _ = strconv.Atoi(string(m[2]))
	}
	st, err := exec.Command("xprop", "-root", "_NET_CLIENT_LIST_STACKING").Output()
	if err != nil {
		return ""
	}
	ids := regexp.MustCompile(`0x[0-9a-f]+`).FindAllString(string(st), -1)
	geo := map[int64][4]int{}
	if b, err := exec.Command("wmctrl", "-lG").Output(); err == nil {
		for _, line := range strings.Split(string(b), "\n") {
			f := strings.Fields(line)
			if len(f) >= 6 {
				v, _ := strconv.ParseInt(strings.TrimPrefix(f[0], "0x"), 16, 64)
				var g [4]int
				for i := range g {
					g[i], _ = strconv.Atoi(f[2+i])
				}
				geo[v] = g
			}
		}
	}
	for i := len(ids) - 1; i >= 0; i-- {
		v, _ := strconv.ParseInt(strings.TrimPrefix(ids[i], "0x"), 16, 64)
		g, ok := geo[v]
		if !ok || x < g[0] || y < g[1] || x >= g[0]+g[2] || y >= g[1]+g[3] {
			continue
		}
		if s, err := exec.Command("xprop", "-id", ids[i], "_NET_WM_STATE").Output(); err == nil && strings.Contains(string(s), "HIDDEN") {
			continue
		}
		return strconv.FormatInt(v, 10)
	}
	return ""
}

// ---- close many programs at once: first the list for the owner, then only what was on that list
type openWin struct {
	ID   string `json:"id"`
	Name string `json:"name"`
	App  string `json:"app"`
}

var notClosed = regexp.MustCompile(`(?i)^(?:finder|sagi|sagi ai|sagiai|osascript|dock|systemuiserver|xfdesktop|xfce4-panel|nemo-desktop|desktop_window|plank|conky|cairo-dock|gnome-shell|cinnamon|budgie-panel|mate-panel|wrapper-2\.0)$`)

func keeps(keep string) []string {
	var k []string
	for _, w := range regexp.MustCompile(`\s*(?:,|;|\band\b)\s*`).Split(strings.ToLower(keep), -1) {
		if w = strings.TrimSpace(w); w != "" {
			k = append(k, w)
		}
	}
	return k
}

func kept(k []string, names ...string) bool {
	for _, w := range k {
		for _, n := range names {
			n = strings.ToLower(n)
			if strings.Contains(n, w) || strings.Contains(strings.ReplaceAll(n, " ", ""), strings.ReplaceAll(w, " ", "")) {
				return true
			}
		}
	}
	return false
}

func openWindows(keep string) ([]openWin, error) {
	k, l := keeps(keep), []openWin{}
	if linux {
		if !onPath("wmctrl") {
			return nil, needs("wmctrl", "wmctrl")
		}
		b, err := exec.Command("wmctrl", "-lp").Output() // the class can hold spaces, so it is read on its own
		if err != nil {
			return nil, errors.New("Your desktop did not show its windows.")
		}
		self := os.Getpid()
		for _, line := range strings.Split(string(b), "\n") {
			f := strings.Fields(line)
			if len(f) < 4 || f[1] == "-1" {
				continue
			}
			pid, _ := strconv.Atoi(f[2])
			title, class := strings.Join(f[4:], " "), ""
			if b, err := exec.Command("xprop", "-id", f[0], "WM_CLASS").Output(); err == nil {
				if m := regexp.MustCompile(`"([^"]*)"\s*$`).FindStringSubmatch(strings.TrimSpace(string(b))); m != nil {
					class = m[1]
				}
			}
			app := strings.ToLower(class)
			if pid > 0 {
				if c, err := os.ReadFile(fmt.Sprintf("/proc/%d/comm", pid)); err == nil {
					app = strings.TrimSpace(string(c))
				}
			}
			if pid == self || strings.Contains(class, "SagiAI") || notClosed.MatchString(app) || title == "Desktop" || shells.MatchString(app) || shells.MatchString(class) || shells.MatchString(title) || kept(k, title, class, app) {
				continue
			}
			l = append(l, openWin{ID: f[0], Name: title, App: app})
		}
		return l, nil
	}
	if runtime.GOOS != "darwin" {
		return nil, errSystem
	}
	out, err := script(`tell application "System Events" to get name of every process whose background only is false`)
	if err != nil {
		return nil, errors.New(askAccess)
	}
	for _, a := range strings.Split(out, ", ") {
		if a = strings.TrimSpace(a); a == "" || notClosed.MatchString(a) || shells.MatchString(a) || kept(k, a) {
			continue
		}
		l = append(l, openWin{ID: a, Name: a, App: a})
	}
	return l, nil
}

func closeAll(keep, ids string) ([]byte, error) {
	now, err := openWindows(keep)
	if err != nil {
		return nil, err
	}
	if ids == "" {
		return json.Marshal(map[string]any{"items": now})
	}
	ok, n := map[string]bool{}, 0
	for _, id := range strings.Split(ids, ",") {
		ok[id] = true
	}
	for _, w := range now {
		if !ok[w.ID] {
			continue
		}
		if linux {
			err = run("wmctrl", "-i", "-c", w.ID) // like clicking its X: unsaved work asks first
		} else if os.Getenv("SAGI_NO_OPEN") == "" {
			_, err = script("on run argv\nignoring application responses\ntell application (item 1 of argv) to quit\nend ignoring\nend run", w.ID)
		}
		if err == nil {
			n++
		}
	}
	return json.Marshal(map[string]any{"ok": true, "closed": n})
}

// ---- Wi-Fi, Bluetooth, dark mode and the wallpaper
var pictureKinds = map[string]bool{"jpg": true, "jpeg": true, "png": true, "heic": true, "webp": true, "bmp": true, "gif": true, "tiff": true}

func toggle(kind, path string) ([]byte, error) {
	on := strings.HasSuffix(kind, "_on")
	word := map[bool]string{true: "on", false: "off"}[on]
	ok := []byte(`{"ok":true}`)
	if os.Getenv("SAGI_NO_OPEN") != "" && kind != "wallpaper" {
		return ok, nil
	}
	switch {
	case !linux && runtime.GOOS != "darwin":
		return nil, errSystem
	case kind == "wifi_on" || kind == "wifi_off":
		if linux {
			if !onPath("nmcli") {
				return nil, needs("nmcli", "network-manager")
			}
			_ = run("nmcli", "radio", "wifi", word)
			if b, err := exec.Command("nmcli", "radio", "wifi").Output(); err != nil || !strings.HasPrefix(strings.TrimSpace(string(b)), map[bool]string{true: "enabled", false: "disabled"}[on]) {
				return nil, errors.New("Your computer did not switch Wi-Fi.")
			}
			return ok, nil
		}
		dev := ""
		if b, err := exec.Command("networksetup", "-listallhardwareports").Output(); err == nil {
			if m := regexp.MustCompile(`Hardware Port: (?:Wi-Fi|AirPort)\s*\nDevice: (\S+)`).FindSubmatch(b); m != nil {
				dev = string(m[1])
			}
		}
		if dev == "" {
			return nil, errors.New("This Mac has no Wi-Fi.")
		}
		_ = exec.Command("networksetup", "-setairportpower", dev, word).Run()
		if b, err := exec.Command("networksetup", "-getairportpower", dev).Output(); err != nil || !strings.HasSuffix(strings.TrimSpace(string(b)), map[bool]string{true: "On", false: "Off"}[on]) {
			return nil, errors.New("Your Mac did not switch Wi-Fi.")
		}
		return ok, nil
	case kind == "bluetooth_on" || kind == "bluetooth_off":
		if linux {
			powered := func() bool {
				b, _ := exec.Command("bluetoothctl", "show").Output()
				return strings.Contains(string(b), "Powered: "+map[bool]string{true: "yes", false: "no"}[on])
			}
			if onPath("bluetoothctl") && exec.Command("bluetoothctl", "power", word).Run() == nil && powered() {
				return ok, nil
			}
			if onPath("rfkill") && exec.Command("rfkill", map[bool]string{true: "unblock", false: "block"}[on], "bluetooth").Run() == nil {
				if b, _ := exec.Command("rfkill", "list", "bluetooth").Output(); strings.Contains(string(b), "Soft blocked: "+map[bool]string{true: "no", false: "yes"}[on]) {
					return ok, nil
				}
			}
			return nil, errors.New("Your computer did not switch Bluetooth. Is there Bluetooth on this computer?")
		}
		if onPath("blueutil") && exec.Command("blueutil", "--power", map[bool]string{true: "1", false: "0"}[on]).Run() == nil {
			return ok, nil
		}
		_, _ = settings("bluetooth")
		return nil, errors.New("Your Mac lets only you switch Bluetooth, so I opened the Bluetooth settings. Press the switch there.")
	case kind == "dark_on" || kind == "dark_off":
		if !linux {
			v := map[bool]string{true: "true", false: "false"}[on]
			if got, err := script("tell application \"System Events\" to tell appearance preferences\nset dark mode to " + v + "\nget dark mode\nend tell"); err != nil || got != v {
				return nil, errors.New("Your Mac did not allow it. Say yes when your Mac asks if Sagi may control System Events.")
			}
			return ok, nil
		}
		return linuxDark(on)
	case kind == "wallpaper":
		f, err := resolve(path)
		if err != nil {
			return nil, err
		}
		if st, err := os.Stat(f); err != nil || st.IsDir() {
			return nil, errors.New("That picture is not there.")
		}
		if !pictureKinds[ext(f)] {
			return nil, errors.New("That is not a picture.")
		}
		if os.Getenv("SAGI_NO_OPEN") != "" {
			return json.Marshal(map[string]any{"ok": true, "path": f})
		}
		if linux {
			err = linuxWallpaper(f)
		} else if _, e := script("on run argv\ntell application \"System Events\" to tell every desktop to set picture to (POSIX file (item 1 of argv))\nend run", f); e != nil {
			err = errors.New("Your Mac did not change the wallpaper. Say yes when your Mac asks if Sagi may control System Events.")
		}
		if err != nil {
			return nil, err
		}
		return json.Marshal(map[string]any{"ok": true, "path": f})
	}
	return nil, errors.New("Sagi cannot switch that.")
}

// Set a value and read it back, so Sagi never says it changed something that did not change.
func gset(schema, key, val string) error {
	if run("gsettings", "set", schema, key, val) != nil {
		return errors.New("not set")
	}
	b, err := exec.Command("gsettings", "get", schema, key).Output()
	if err != nil || strings.Trim(strings.TrimSpace(string(b)), "'") != val {
		return errors.New("not set")
	}
	return nil
}

func xset(channel, prop, val string) error {
	if run("xfconf-query", "-c", channel, "-p", prop, "-s", val) != nil {
		return errors.New("not set")
	}
	b, err := exec.Command("xfconf-query", "-c", channel, "-p", prop).Output()
	if err != nil || strings.TrimSpace(string(b)) != val {
		return errors.New("not set")
	}
	return nil
}

func desktop() string { return strings.ToLower(os.Getenv("XDG_CURRENT_DESKTOP")) }

func linuxDark(on bool) ([]byte, error) {
	ok := []byte(`{"ok":true}`)
	if strings.Contains(desktop(), "xfce") && onPath("xfconf-query") {
		b, err := exec.Command("xfconf-query", "-c", "xsettings", "-p", "/Net/ThemeName").Output()
		if err != nil {
			return nil, errors.New("Your desktop did not show its theme.")
		}
		now := strings.TrimSpace(string(b))
		base := regexp.MustCompile(`(?i)-dark(er)?$`).ReplaceAllString(now, "")
		var want []string
		if on {
			want = []string{base + "-Dark", base + "-dark", base + "-Darker", "Adwaita-dark", "Mint-Y-Dark"}
		} else {
			want = []string{base, "Adwaita", "Mint-Y"}
		}
		for _, t := range want {
			if t == now {
				return ok, nil
			}
			for _, d := range []string{"/usr/share/themes", filepath.Join(home, ".themes"), filepath.Join(home, ".local/share/themes")} {
				if st, err := os.Stat(filepath.Join(d, t)); err == nil && st.IsDir() {
					if xset("xsettings", "/Net/ThemeName", t) != nil {
						return nil, errors.New("Your desktop did not change its theme.")
					}
					return ok, nil
				}
			}
		}
		return nil, errors.New("This desktop has no " + map[bool]string{true: "dark", false: "light"}[on] + " theme for " + now + ". Pick one in Settings, Appearance.")
	}
	if !onPath("gsettings") {
		return nil, errors.New("Sagi does not know how to change the theme of this desktop.")
	}
	scheme := map[bool]string{true: "prefer-dark", false: "default"}[on]
	err := gset("org.gnome.desktop.interface", "color-scheme", scheme)
	if strings.Contains(desktop(), "cinnamon") { // Cinnamon looks at the theme names
		if b, e := exec.Command("gsettings", "get", "org.cinnamon.desktop.interface", "gtk-theme").Output(); e == nil {
			now := strings.Trim(strings.TrimSpace(string(b)), "'")
			base := regexp.MustCompile(`(?i)-dark(er)?$`).ReplaceAllString(now, "")
			t := base
			if on {
				t = base + "-Dark"
			}
			if st, e := os.Stat(filepath.Join("/usr/share/themes", t)); e == nil && st.IsDir() {
				err = gset("org.cinnamon.desktop.interface", "gtk-theme", t)
				_ = gset("org.cinnamon.theme", "name", t)
			}
		}
	}
	if err != nil {
		return nil, errors.New("Your desktop did not change its theme.")
	}
	return ok, nil
}

func linuxWallpaper(f string) error {
	if strings.Contains(desktop(), "xfce") && onPath("xfconf-query") {
		b, err := exec.Command("xfconf-query", "-c", "xfce4-desktop", "-l").Output()
		if err != nil {
			return errors.New("Your desktop did not show its wallpaper.")
		}
		n := 0
		for _, p := range strings.Split(string(b), "\n") {
			if strings.HasSuffix(p, "/last-image") && xset("xfce4-desktop", p, f) == nil {
				n++
			}
		}
		if n == 0 {
			return errors.New("Your desktop did not change the wallpaper.")
		}
		return nil
	}
	if !onPath("gsettings") {
		return errors.New("Sagi does not know how to change the wallpaper of this desktop.")
	}
	uri := "file://" + f
	schema := "org.gnome.desktop.background"
	if strings.Contains(desktop(), "cinnamon") {
		schema = "org.cinnamon.desktop.background"
	} else if strings.Contains(desktop(), "mate") {
		if gset("org.mate.background", "picture-filename", f) != nil {
			return errors.New("Your desktop did not change the wallpaper.")
		}
		return nil
	}
	err := gset(schema, "picture-uri", uri)
	_ = gset(schema, "picture-uri-dark", uri)
	if err != nil {
		return errors.New("Your desktop did not change the wallpaper.")
	}
	return nil
}

// ---- the volume of one program
func appVolume(name, kind string, n int) ([]byte, error) {
	want := strings.ToLower(strings.ReplaceAll(strings.TrimSpace(name), " ", ""))
	if want == "" {
		return nil, errors.New("Which program?")
	}
	if kind != "set" && kind != "up" && kind != "down" && kind != "mute" && kind != "unmute" {
		return nil, errors.New("Sagi cannot do that with the volume.")
	}
	if !linux {
		if runtime.GOOS != "darwin" {
			return nil, errSystem
		}
		app := map[string]string{"spotify": "Spotify", "music": "Music", "applemusic": "Music", "itunes": "Music"}[want]
		if app == "" {
			return nil, errors.New("A Mac has one volume for all apps. Only Spotify and Music have their own, so I can change those, or the volume of the whole Mac.")
		}
		s := map[string]string{"set": fmt.Sprintf("set sound volume to %d", max(0, min(100, n))), "up": "set sound volume to (sound volume + 15)", "down": "set sound volume to (sound volume - 15)", "mute": "set sound volume to 0", "unmute": "set sound volume to 50"}[kind]
		if _, err := script("if application \"" + app + "\" is running then\ntell application \"" + app + "\" to " + s + "\nelse\nerror \"closed\"\nend if"); err != nil {
			return nil, errors.New(app + " is not open.")
		}
		return []byte(`{"ok":true}`), nil
	}
	if !onPath("pactl") {
		return nil, needs("pactl", "pulseaudio-utils")
	}
	b, err := exec.Command("pactl", "list", "sink-inputs").Output()
	if err != nil {
		return nil, errors.New("Your computer did not show which programs play sound.")
	}
	var seen []string
	hit := 0
	for _, blk := range strings.Split(string(b), "Sink Input #")[1:] {
		id := strings.Fields(blk)[0]
		names := ""
		for _, k := range []string{"application.name", "application.process.binary", "media.name"} {
			if m := regexp.MustCompile(k + ` = "([^"]*)"`).FindStringSubmatch(blk); m != nil {
				names += " " + strings.ToLower(m[1])
			}
		}
		app := regexp.MustCompile(`application\.name = "([^"]*)"`).FindStringSubmatch(blk)
		if app != nil {
			seen = append(seen, app[1])
		}
		if !strings.Contains(strings.ReplaceAll(names, " ", ""), want) {
			continue
		}
		switch kind {
		case "set":
			err = exec.Command("pactl", "set-sink-input-volume", id, fmt.Sprintf("%d%%", max(0, min(100, n)))).Run()
		case "up", "down": // never louder than 100
			cur := 100
			if m := regexp.MustCompile(`Volume:[^\n]*?(\d+)%`).FindStringSubmatch(blk); m != nil {
				cur, _ = strconv.Atoi(m[1])
			}
			step := map[string]int{"up": 15, "down": -15}[kind]
			err = exec.Command("pactl", "set-sink-input-volume", id, fmt.Sprintf("%d%%", max(0, min(100, cur+step)))).Run()
		default:
			err = exec.Command("pactl", "set-sink-input-mute", id, map[string]string{"mute": "1", "unmute": "0"}[kind]).Run()
		}
		if err == nil {
			hit++
		}
	}
	if hit == 0 {
		if len(seen) == 0 {
			return nil, errors.New("No program is playing sound right now.")
		}
		return nil, errors.New(name + " is not playing sound. These are: " + strings.Join(seen, ", ") + ".")
	}
	return []byte(`{"ok":true}`), nil
}
