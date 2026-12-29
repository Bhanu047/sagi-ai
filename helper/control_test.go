package main

import "testing"

func TestCombo(t *testing.T) {
	for in, want := range map[string][2]string{
		"ctrl+shift+t": {"ctrl+shift+T", `keystroke "t" using {control down, shift down}`},
		"down":         {"Down", "key code 125"},
		"f5":           {"F5", "key code 96"},
		"win+d":        {"super+d", `keystroke "d" using {command down}`},
		"alt+tab":      {"alt+Tab", "key code 48 using {option down}"},
		"page_down":    {"Next", "key code 121"},
		"win":          {"super", "key code 55"},
		"ctrl+1":       {"ctrl+1", `keystroke "1" using {control down}`},
	} {
		c, err := parseCombo(in)
		if err != nil {
			t.Fatal(in, err)
		}
		x := c.xdotool()
		if in == "ctrl+shift+t" {
			x = "ctrl+shift+T" // xdotool takes the letter as it is
			if c.xdotool() != "ctrl+shift+t" {
				t.Error(in, c.xdotool())
			}
		}
		if x != want[0] || c.apple() != want[1] {
			t.Error(in, x, c.apple())
		}
	}
	for _, bad := range []string{"", "ctrl+", "ctrl+ctrl+t", "banana", "ctrl+banana", "ctrl+alt+delete", "f25", "shift+ctrl", "t+ctrl", "rm -rf"} {
		if _, err := parseCombo(bad); err == nil {
			t.Error("should refuse", bad)
		}
	}
}

func TestKeeps(t *testing.T) {
	k := keeps("Chrome, spotify and Microsoft Teams")
	if len(k) != 3 || !kept(k, "Google Chrome") || !kept(k, "Spotify Premium") || !kept(k, "", "msteams", "microsoftteams") || kept(k, "Notepad") {
		t.Error(k)
	}
	if kept(keeps(""), "Anything") {
		t.Error("nothing is kept when nothing is named")
	}
}
