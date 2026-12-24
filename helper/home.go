package main

import (
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"net"
	"net/http"
	"net/url"
	"os"
	"regexp"
	"strings"
	"time"
)

// Smart home, through the free Home Assistant that runs in the owner's own home. The key is kept in the Keychain.
// Only the few actions below are possible. Unlocking a door is not one of them.
const homeKey = "smart home"

var (
	homeThing = regexp.MustCompile(`^[a-z_]{2,20}\.[a-z0-9_]{1,120}$`)
	homeCan   = map[string]string{"light": "turn_on turn_off", "switch": "turn_on turn_off", "fan": "turn_on turn_off", "input_boolean": "turn_on turn_off", "scene": "turn_on",
		"climate": "turn_on turn_off set_temperature", "media_player": "turn_on turn_off media_play media_pause volume_set", "cover": "open_cover close_cover", "lock": "lock", "vacuum": "start return_to_base"}
	errSmart = errors.New("Home Assistant did not answer. Is it on, and is this computer at home on the same network?")
)

// Without https the key would travel in the open, so that is allowed only inside the home.
func homeAddress(s string) (string, error) {
	u, err := url.Parse(strings.TrimRight(strings.TrimSpace(s), "/"))
	bad := errors.New("That is not the address of Home Assistant. It looks like http://homeassistant.local:8123")
	if err != nil || u.Host == "" || u.User != nil || u.RawQuery != "" || u.Path != "" {
		return "", bad
	}
	if u.Scheme == "https" {
		return u.String(), nil
	}
	ip := net.ParseIP(u.Hostname())
	if u.Scheme != "http" || !(ip != nil && (ip.IsPrivate() || ip.IsLoopback()) || strings.HasSuffix(strings.ToLower(u.Hostname()), ".local") || u.Hostname() == "localhost") {
		return "", bad
	}
	return u.String(), nil
}

func homeCall(address, key, method, path string, body []byte) ([]byte, error) {
	r, err := http.NewRequest(method, address+path, bytes.NewReader(body))
	if err != nil {
		return nil, errSmart
	}
	r.Header.Set("Authorization", "Bearer "+key)
	r.Header.Set("Content-Type", "application/json")
	web := http.Client{Timeout: 12 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	res, err := web.Do(r)
	if err != nil {
		return nil, errSmart
	}
	defer res.Body.Close()
	if res.StatusCode == 401 || res.StatusCode == 403 {
		return nil, errors.New("Home Assistant does not accept this key. Make a new one and connect again.")
	}
	if res.StatusCode != 200 && res.StatusCode != 201 {
		return nil, errSmart
	}
	b, err := io.ReadAll(io.LimitReader(res.Body, 8<<20))
	if err != nil {
		return nil, errSmart
	}
	return b, nil
}

func smartHome(op string, a actIn) ([]byte, error, bool) {
	ok := []byte(`{"ok":true}`)
	open := func() (string, string, error) {
		p, err := password(homeKey)
		u, k, both := strings.Cut(p, " ")
		if err != nil || !both {
			return "", "", errors.New("No smart home is connected.")
		}
		return u, k, nil
	}
	switch op {
	case "homehas":
		if !exists(sub("home.on")) {
			return []byte(`{"ok":false}`), nil, true
		}
		return ok, nil, true
	case "homeadd":
		u, err := homeAddress(a.URL)
		if err != nil {
			return nil, err, true
		}
		k := strings.TrimSpace(a.Password)
		if len(k) < 20 || strings.ContainsAny(k, " \r\n\t\"\\") {
			return nil, errors.New("Paste the long key from Home Assistant first."), true
		}
		if _, err := homeCall(u, k, "GET", "/api/", nil); err != nil {
			return nil, err, true
		}
		if err := savePassword(homeKey, u+" "+k); err != nil {
			return nil, err, true
		}
		return ok, os.WriteFile(sub("home.on"), nil, 0o600), true
	case "homedel":
		forgetPassword(homeKey)
		_ = os.Remove(sub("home.on"))
		return ok, nil, true
	case "home":
		u, k, err := open()
		if err != nil {
			return nil, err, true
		}
		b, err := homeCall(u, k, "GET", "/api/states", nil)
		return b, err, true
	case "homedo":
		kind, _, _ := strings.Cut(a.Name, ".")
		if !homeThing.MatchString(a.Name) || a.Kind == "" || !strings.Contains(" "+homeCan[kind]+" ", " "+a.Kind+" ") {
			return nil, errors.New("Sagi cannot do that with this device."), true
		}
		u, k, err := open()
		if err != nil {
			return nil, err, true
		}
		m := map[string]any{"entity_id": a.Name}
		switch {
		case kind == "light" && a.Kind == "turn_on" && a.Count > 0:
			m["brightness_pct"] = min(a.Count, 100)
		case a.Kind == "set_temperature":
			if a.Count < 5 || a.Count > 95 {
				return nil, errors.New("Which temperature?"), true
			}
			m["temperature"] = a.Count
		case a.Kind == "volume_set":
			m["volume_level"] = float64(max(0, min(a.Count, 100))) / 100
		}
		body, _ := json.Marshal(m)
		if _, err := homeCall(u, k, "POST", "/api/services/"+kind+"/"+a.Kind, body); err != nil {
			return nil, err, true
		}
		return ok, nil, true
	}
	return nil, nil, false
}
