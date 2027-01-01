package main

import (
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

func TestPhoneWrongKeyRateLimit(t *testing.T) {
	phoneMu.Lock()
	oldKey, oldWrong := phoneKey, wrongKeys
	phoneKey, wrongKeys = "ABCDEFGHIJKLMNOPQRSTUV12", map[string][]time.Time{}
	phoneMu.Unlock()
	t.Cleanup(func() {
		phoneMu.Lock()
		phoneKey, wrongKeys = oldKey, oldWrong
		phoneMu.Unlock()
	})
	req := func(key string) *http.Request {
		r := httptest.NewRequest("POST", "/p/send", nil)
		r.RemoteAddr = "192.168.1.50:5555"
		if key != "" {
			r.Header.Set("X-Sagi-Key", key)
		}
		return r
	}
	if !rightKey(req("ABCDEFGHIJKLMNOPQRSTUV12")) {
		t.Fatal("correct key was refused")
	}
	for i := 0; i < 5; i++ {
		if rightKey(req("wrong-key")) {
			t.Fatal("wrong key was accepted")
		}
	}
	if rightKey(req("ABCDEFGHIJKLMNOPQRSTUV12")) {
		t.Fatal("correct key was accepted while the device is locked out")
	}
}

func TestPhoneWrongKeysSweep(t *testing.T) {
	phoneMu.Lock()
	oldWrong := wrongKeys
	wrongKeys = map[string][]time.Time{}
	now := time.Now()
	wrongKeys["old.example"] = []time.Time{now.Add(-2 * time.Minute)}
	wrongKeys["fresh.example"] = []time.Time{now.Add(-10 * time.Second)}
	sweepWrongKeysLocked(now)
	_, oldStill := wrongKeys["old.example"]
	_, freshStill := wrongKeys["fresh.example"]
	if oldStill {
		phoneMu.Unlock()
		t.Fatal("old wrong-key entry was not removed")
	}
	if !freshStill {
		phoneMu.Unlock()
		t.Fatal("fresh wrong-key entry was removed too early")
	}
	for i := 0; i < 700; i++ {
		wrongKeys[string(rune('a'+i%26))+string(rune('a'+(i/26)%26))+string(rune('a'+(i/676)%26))] = []time.Time{now.Add(-5 * time.Second)}
	}
	sweepWrongKeysLocked(now)
	n := len(wrongKeys)
	phoneMu.Unlock()
	t.Cleanup(func() {
		phoneMu.Lock()
		wrongKeys = oldWrong
		phoneMu.Unlock()
	})
	if n > 513 {
		t.Fatalf("wrongKeys grew to %d entries, want it bounded", n)
	}
}

func TestPhoneFromHome(t *testing.T) {
	for _, tc := range []struct {
		remote string
		want   bool
	}{
		{"192.168.1.20:5000", true},
		{"10.0.0.5:5000", true},
		{"127.0.0.1:5000", true},
		{"8.8.8.8:5000", false},
		{"not-an-address", false},
	} {
		if got := fromHome(tc.remote); got != tc.want {
			t.Fatalf("fromHome(%q) = %v, want %v", tc.remote, got, tc.want)
		}
	}
	if !phoneKeys.MatchString("ABCDEFGHIJKLMNOPQRSTUV12") || phoneKeys.MatchString("short") {
		t.Fatal("phone key pattern is wrong")
	}
}
