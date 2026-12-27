package main

// The calendar is a private web address that can only be read. It is kept in the Keychain, like the email password.
// This file also takes the one picture of the screen that the owner agreed to.

import (
	"bytes"
	"errors"
	"io"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"runtime"
	"strings"
	"time"
)

const calKey = "calendar"

var webcal = regexp.MustCompile(`(?i)^webcals?://`)

func calendar(op string, a actIn) ([]byte, error, bool) {
	ok := []byte(`{"ok":true}`)
	switch op {
	case "calhas":
		if !exists(sub("calendar.on")) {
			return []byte(`{"ok":false}`), nil, true
		}
		return ok, nil, true
	case "caladd":
		u, err := url.Parse(webcal.ReplaceAllString(strings.TrimSpace(a.URL), "https://"))
		if err != nil || u.Scheme != "https" || u.Host == "" {
			return nil, errors.New("That is not a calendar address. It starts with https:// and is a long link."), true
		}
		if _, err := calGet(u.String()); err != nil {
			return nil, err, true
		}
		if err := savePassword(calKey, u.String()); err != nil {
			return nil, err, true
		}
		return ok, os.WriteFile(sub("calendar.on"), nil, 0o600), true
	case "caldel":
		forgetPassword(calKey)
		_ = os.Remove(sub("calendar.on"))
		return ok, nil, true
	case "cal":
		u, err := password(calKey)
		if err != nil {
			return nil, errors.New("No calendar is connected."), true
		}
		b, err := calGet(u)
		return b, err, true
	case "screen":
		b, err := screenshot()
		return b, err, true
	}
	return nil, nil, false
}

func calGet(address string) ([]byte, error) {
	fail := errors.New("Your calendar could not be opened. Check the address and your internet connection. Use the secret address, not the public one.")
	web := http.Client{Timeout: 25 * time.Second, CheckRedirect: func(r *http.Request, via []*http.Request) error {
		if r.URL.Scheme != "https" || len(via) > 5 {
			return errors.New("not safe")
		}
		return nil
	}}
	res, err := web.Get(address)
	if err != nil {
		return nil, fail
	}
	defer res.Body.Close()
	b, err := io.ReadAll(io.LimitReader(res.Body, 30<<20))
	if err != nil || res.StatusCode != 200 {
		return nil, fail
	}
	if !bytes.Contains(bytes.ToUpper(b[:min(len(b), 300)]), []byte("BEGIN:VCALENDAR")) {
		return nil, errors.New("That address is not a calendar. Copy the secret address in iCal format.")
	}
	return b, nil
}

func screenshot() ([]byte, error) {
	if linux {
		return linuxScreenshot()
	}
	if runtime.GOOS != "darwin" {
		return nil, errors.New("This works on Windows and Mac.")
	}
	dir, err := os.MkdirTemp("", "sagi-screen-")
	if err != nil {
		return nil, err
	}
	defer os.RemoveAll(dir)
	file := filepath.Join(dir, "screen.png")
	_ = exec.Command("/usr/sbin/screencapture", "-x", "-m", file).Run()
	b, err := os.ReadFile(file)
	if err != nil {
		return nil, errors.New("Your Mac did not allow the picture. Turn on Sagi in System Settings, Privacy & Security, Screen Recording.")
	}
	return b, nil
}
