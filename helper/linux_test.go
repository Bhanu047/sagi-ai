package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

// Stand-ins for the desktop's programs. Each writes down how it was called.
func fakes(t *testing.T, progs map[string]string) string {
	t.Helper()
	bin, log := t.TempDir(), filepath.Join(t.TempDir(), "calls")
	for name, out := range progs {
		s := "#!/bin/sh\necho \"" + name + " $*\" >> '" + log + "'\n" + out + "\n"
		if err := os.WriteFile(filepath.Join(bin, name), []byte(s), 0o755); err != nil {
			t.Fatal(err)
		}
	}
	t.Setenv("PATH", bin+":/usr/bin:/bin") // for cat and rm inside the stand-ins
	return log
}

func calls(t *testing.T, log string) string { b, _ := os.ReadFile(log); return string(b) }

func TestLinuxSoundAndMusic(t *testing.T) {
	if !linux {
		t.Skip("Linux only")
	}
	log := fakes(t, map[string]string{"pactl": `[ "$1" = get-sink-volume ] && echo "Volume: front-left: 65536 / 120% / 0 dB"; true`, "playerctl": "true"})
	for _, k := range []string{"volume_up", "volume_down", "mute", "play_pause", "next_song", "previous_song"} {
		if _, err := linuxControl(k, 0); err != nil {
			t.Fatal(k, err)
		}
	}
	if _, err := linuxControl("set_volume", 41); err != nil {
		t.Fatal(err)
	}
	c := calls(t, log)
	for _, want := range []string{"pactl set-sink-volume @DEFAULT_SINK@ +10%", "pactl set-sink-volume @DEFAULT_SINK@ 100%", "pactl set-sink-volume @DEFAULT_SINK@ -10%", "pactl set-sink-mute @DEFAULT_SINK@ toggle", "playerctl play-pause", "playerctl next", "playerctl previous", "pactl set-sink-volume @DEFAULT_SINK@ 40%"} {
		if !strings.Contains(c, want+"\n") {
			t.Errorf("missing %q in\n%s", want, c)
		}
	}
	if _, err := linuxControl("set_volume", 500); err == nil {
		t.Error("a volume over 100 was taken")
	}
}

func TestLinuxMissingProgramSaysWhatToInstall(t *testing.T) {
	if !linux {
		t.Skip("Linux only")
	}
	fakes(t, map[string]string{})
	if _, err := linuxControl("play_pause", 0); err == nil || !strings.Contains(err.Error(), "sudo apt install playerctl") {
		t.Fatal(err)
	}
}

func TestLinuxLockUsesTheDesktopLock(t *testing.T) {
	if !linux {
		t.Skip("Linux only")
	}
	log := fakes(t, map[string]string{"xflock4": "true"})
	if _, err := linuxControl("lock", 0); err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(calls(t, log), "xflock4") {
		t.Fatal("xflock4 was not used")
	}
}

func TestLinuxApps(t *testing.T) {
	if !linux {
		t.Skip("Linux only")
	}
	h := t.TempDir()
	old := home
	home = h
	defer func() { home = old }()
	d := filepath.Join(h, ".local/share/applications")
	_ = os.MkdirAll(d, 0o755)
	_ = os.WriteFile(filepath.Join(d, "org.mozilla.firefox.desktop"), []byte("[Desktop Entry]\nName=Firefox Web Browser\nExec=firefox %u\n[Desktop Action new]\nName=New Window\n"), 0o644)
	_ = os.WriteFile(filepath.Join(d, "hidden.desktop"), []byte("[Desktop Entry]\nName=Secret Thing\nNoDisplay=true\n"), 0o644)
	log := fakes(t, map[string]string{"gtk-launch": "true"})
	if err := linuxOpenApp("firefox"); err != nil {
		t.Fatal(err)
	}
	time.Sleep(300 * time.Millisecond)
	if !strings.Contains(calls(t, log), "gtk-launch org.mozilla.firefox") {
		t.Fatal(calls(t, log))
	}
	if err := linuxOpenApp("secret thing"); err == nil {
		t.Fatal("a hidden app was opened")
	}
	for _, a := range menuApps() {
		if a.Name == "New Window" {
			t.Fatal("an action was taken as an app")
		}
	}
}

func TestLinuxWindowsAndTyping(t *testing.T) {
	if !linux {
		t.Skip("Linux only")
	}
	log := fakes(t, map[string]string{
		"wmctrl":  `[ "$1" = -lx ] && printf '0x01  -1 xfdesktop.Xfdesktop  pc Desktop\n0x02  0 Mousepad.Mousepad  pc notes.txt - Mousepad\n0x03  0 xfce4-terminal.Xfce4-terminal  pc Terminal - me@pc\n0x04  0 SagiAI.SagiAI  pc Sagi AI\n'; true`,
		"xdotool": `[ "$1" = getactivewindow ] && echo "notes.txt - Mousepad"; true`,
		"xclip":   `[ "$3" = -o ] && printf 'old text'; cat >/dev/null; true`,
	})
	if _, err := linuxType("Hello, नमस्ते", "mousepad", "enter"); err != nil {
		t.Fatal(err)
	}
	c := calls(t, log)
	for _, want := range []string{"wmctrl -ia 0x02", "xclip -selection clipboard -i", "xdotool key --clearmodifiers ctrl+v", "xdotool key --clearmodifiers Return"} {
		if !strings.Contains(c, want) {
			t.Errorf("missing %q in\n%s", want, c)
		}
	}
	if _, err := linuxWindowDo("terminal", "close"); err == nil {
		t.Error("the terminal was closed")
	}
	if _, err := linuxWindowDo("sagi", "close"); err == nil {
		t.Error("Sagi closed herself")
	}
	if _, err := linuxWindowDo("desktop", "close"); err == nil {
		t.Error("the desktop was closed")
	}
	if _, err := linuxWindowDo("mousepad", "close"); err != nil || !strings.Contains(calls(t, log), "wmctrl -ic 0x02") {
		t.Fatal(err, calls(t, log))
	}
	if _, err := linuxWindowDo("word", "close"); err == nil || !strings.Contains(err.Error(), "not open") {
		t.Fatal(err)
	}
}

func TestLinuxWindowPlaces(t *testing.T) {
	if !linux {
		t.Skip("Linux only")
	}
	log := fakes(t, map[string]string{
		"wmctrl": `[ "$1" = -lx ] && printf '0x02  0 Mousepad.Mousepad  pc notes.txt - Mousepad
0x04  0 SagiAI.SagiAI  pc Sagi AI
'; true`,
		"xprop": `echo "_NET_WORKAREA(CARDINAL) = 0, 30, 1920, 1050, 0, 30, 1920, 1050"`,
	})
	for kind, want := range map[string]string{"maximize": "wmctrl -ir 0x02 -b add,maximized_vert,maximized_horz", "left": "wmctrl -ir 0x02 -e 0,0,30,960,1050", "right": "wmctrl -ir 0x02 -e 0,960,30,960,1050", "front": "wmctrl -ia 0x02"} {
		if _, err := linuxWindowDo("mousepad", kind); err != nil || !strings.Contains(calls(t, log), want) {
			t.Errorf("%s: %v, missing %q in\n%s", kind, err, want, calls(t, log))
		}
	}
	if _, err := linuxWindowDo("sagi", "left"); err == nil {
		t.Error("Sagi moved herself")
	}
	if _, err := linuxWindowDo("mousepad", "screen"); err == nil {
		t.Error("the other screen is not done on Linux yet, and must say so")
	}
	if _, err := linuxWindowDo("mousepad", "fly"); err == nil {
		t.Error("an unknown kind was accepted")
	}
}

func TestLinuxPasswordsGoToTheKeyring(t *testing.T) {
	if !linux {
		t.Skip("Linux only")
	}
	store := filepath.Join(t.TempDir(), "kept")
	log := fakes(t, map[string]string{"secret-tool": `case "$1" in store) cat > '` + store + `';; lookup) cat '` + store + `';; clear) rm -f '` + store + `';; esac`})
	if err := linuxSavePassword("me@example.com", "abcd efgh ijkl mnop"); err != nil {
		t.Fatal(err)
	}
	if strings.Contains(calls(t, log), "abcd") {
		t.Fatal("the password showed in the list of running programs")
	}
	if p, err := linuxPassword("me@example.com"); err != nil || p != "abcd efgh ijkl mnop" {
		t.Fatal(p, err)
	}
	linuxForget("me@example.com")
	if _, err := linuxPassword("me@example.com"); err == nil {
		t.Fatal("the password was not forgotten")
	}
}

func TestLinuxAutostart(t *testing.T) {
	if !linux {
		t.Skip("Linux only")
	}
	old, oldDir := home, dir
	home, dir = t.TempDir(), "/opt/my $agi"
	defer func() { home, dir = old, oldDir }()
	if err := linuxStartup(true); err != nil {
		t.Fatal(err)
	}
	b, _ := os.ReadFile(autostartFile())
	if !strings.Contains(string(b), `Exec="/opt/my \$agi/sagi-helper" -background`) {
		t.Fatal(string(b))
	}
	if err := linuxStartup(false); err != nil || exists(autostartFile()) {
		t.Fatal("autostart was not removed")
	}
}
