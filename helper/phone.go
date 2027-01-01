package main

import (
	"context"
	"crypto/subtle"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/netip"
	"os"
	"os/exec"
	"regexp"
	"sort"
	"sync"
	"time"
)

// Sagi on the phone. This small server is the only part that other devices at home can reach, and only while the owner
// has turned it on. It passes on questions and answers, nothing else. act/Phone.cs does the same on Windows.

var phonePorts = []int{8766, 18766, 28766, 38766}

type question struct {
	ID    string `json:"id"`
	Text  string `json:"text"`
	Fresh bool   `json:"fresh"`
	Kind  string `json:"kind"` // "" for a message, "chats" for the list of chats, "open" for one of them
	Chat  string `json:"chat"`
}
type answer struct {
	N    int    `json:"n"`
	Text string `json:"text"`
	Did  string `json:"did"`
	Done bool   `json:"done"`
	Chat string `json:"chat"`
	Ask  any    `json:"ask"` // a question with Yes and No
	at   time.Time
}

var (
	phoneMu   sync.Mutex
	phoneSrv  *http.Server
	phoneKey  string
	phonePort int
	awake     bool // keep the Mac from sleeping while the phone may ask
	stirred   time.Time
	questions []question
	answers   = map[string]*answer{}
	wrongKeys = map[string][]time.Time{}
	phoneID   = regexp.MustCompile(`^[a-z0-9]{8,40}$`)
	phoneKeys = regexp.MustCompile(`^[A-Za-z0-9_-]{20,40}$`)
)

// The addresses of this computer at home, the one that is used for the internet first.
func homeAddresses() (home, away []string) {
	best, l := "", []string{}
	away = []string{}
	if c, err := net.Dial("udp4", "192.0.2.1:9"); err == nil { // sends nothing
		best = c.LocalAddr().(*net.UDPAddr).IP.String()
		c.Close()
	}
	all, _ := net.InterfaceAddrs()
	for _, a := range all {
		if n, ok := a.(*net.IPNet); ok && n.IP.To4() != nil {
			if n.IP.IsPrivate() {
				l = append(l, n.IP.String())
			} else if inTailnet(netip.AddrFrom4([4]byte(n.IP.To4()))) {
				away = append(away, n.IP.String())
			}
		}
	}
	sort.SliceStable(l, func(i, j int) bool { return l[i] == best && l[j] != best })
	return l, away
}

// Tailscale gives the owner's own devices these addresses, so that they reach each other from anywhere, encrypted.
var tailnet = netip.MustParsePrefix("100.64.0.0/10")

func inTailnet(ip netip.Addr) bool { return tailnet.Contains(ip) }

func fromHome(remote string) bool {
	a, err := netip.ParseAddrPort(remote)
	if err != nil {
		return false
	}
	ip := a.Addr().Unmap()
	if inTailnet(ip) { // only when this computer is part of it
		_, away := homeAddresses()
		return len(away) > 0
	}
	return ip.IsPrivate() || ip.IsLoopback() || ip.IsLinkLocalUnicast()
}

func phoneOn(key string) error {
	if !phoneKeys.MatchString(key) {
		return errors.New("The code is not right.")
	}
	phoneMu.Lock()
	defer phoneMu.Unlock()
	phoneKey = key
	if phoneSrv != nil {
		return nil
	}
	var l net.Listener
	var err error
	for _, p := range phonePorts {
		if l, err = net.Listen("tcp", fmt.Sprintf(":%d", p)); err == nil {
			phonePort = p
			break
		}
	}
	if err != nil {
		return errors.New(onMac("Your Mac", "Your computer") + " did not open the door for the phone. " + err.Error())
	}
	phoneSrv = &http.Server{Handler: http.HandlerFunc(servePhone), ReadTimeout: 15 * time.Second, WriteTimeout: 40 * time.Second, IdleTimeout: 60 * time.Second, MaxHeaderBytes: 16 << 10}
	go phoneSrv.Serve(l)
	return nil
}

func phoneOff() {
	phoneMu.Lock()
	s := phoneSrv
	phoneSrv, phoneKey, questions, answers = nil, "", nil, map[string]*answer{}
	phoneMu.Unlock()
	if s != nil {
		c, stop := context.WithTimeout(context.Background(), time.Second)
		defer stop()
		if s.Shutdown(c) != nil {
			s.Close()
		}
	}
}

// sweepWrongKeysLocked forgets old failed tries, so the map cannot grow forever.
func sweepWrongKeysLocked(now time.Time) {
	for ip, list := range wrongKeys {
		recent := list[:0]
		for _, t := range list {
			if now.Sub(t) < time.Minute {
				recent = append(recent, t)
			}
		}
		if len(recent) == 0 {
			delete(wrongKeys, ip)
		} else {
			wrongKeys[ip] = recent
		}
	}
	if len(wrongKeys) > 512 {
		n := len(wrongKeys) - 256
		for ip := range wrongKeys {
			delete(wrongKeys, ip)
			n--
			if n <= 0 {
				break
			}
		}
	}
}

// Five wrong codes in a minute, and that device has to wait.
func rightKey(r *http.Request) bool {
	ip, _, _ := net.SplitHostPort(r.RemoteAddr)
	now := time.Now()
	phoneMu.Lock()
	defer phoneMu.Unlock()
	sweepWrongKeysLocked(now)
	recent := wrongKeys[ip]
	if len(recent) >= 5 {
		return false
	}
	if phoneKey != "" && subtle.ConstantTimeCompare([]byte(r.Header.Get("X-Sagi-Key")), []byte(phoneKey)) == 1 {
		return true
	}
	wrongKeys[ip] = append(recent, now)
	return false
}

func servePhone(w http.ResponseWriter, r *http.Request) {
	last.Store(time.Now().UnixNano())
	h := w.Header()
	h.Set("Cache-Control", "no-store")
	h.Set("X-Content-Type-Options", "nosniff")
	h.Set("X-Frame-Options", "DENY")
	h.Set("Referrer-Policy", "no-referrer")
	host, _, err := net.SplitHostPort(r.Host)
	if _, bad := netip.ParseAddr(host); err != nil || bad != nil || !fromHome(r.RemoteAddr) {
		plain(w, 403, "")
		return
	}
	if r.Method == http.MethodGet {
		f, t := "", ""
		switch r.URL.Path {
		case "/":
			f, t = "phone.html", "text/html; charset=utf-8"
		case "/g2":
			f, t = "g2.html", "text/html; charset=utf-8"
		case "/g2.js":
			f, t = "g2.js", "text/javascript; charset=utf-8"
		case "/icon.png":
			f, t = "icon.png", "image/png"
		}
		b, err := os.ReadFile(sub("www", f))
		if f == "" || err != nil {
			plain(w, 404, "")
			return
		}
		h.Set("Content-Type", t)
		_, _ = w.Write(b)
		return
	}
	if o := r.Header.Get("Origin"); r.Method != http.MethodPost || o != "http://"+r.Host || !rightKey(r) {
		plain(w, 403, "")
		return
	}
	b, err := io.ReadAll(io.LimitReader(r.Body, 4<<20))
	var q struct {
		question
		N int `json:"n"`
	}
	if err != nil || json.Unmarshal(b, &q) != nil || !phoneID.MatchString(q.ID) {
		plain(w, 400, "")
		return
	}
	out := func(v any) { h.Set("Content-Type", "application/json"); _ = json.NewEncoder(w).Encode(v) }
	switch r.URL.Path {
	case "/p/send":
		phoneMu.Lock()
		defer phoneMu.Unlock()
		if q.Text == "" && q.Kind == "" || q.Kind != "sync" && q.Kind != "hear" && len(q.Text) > 32000 || len(q.Kind) > 10 || len(q.Chat) > 60 || len(questions) > 5 {
			plain(w, 400, "")
			return
		}
		for id, a := range answers {
			if time.Since(a.at) > time.Hour {
				delete(answers, id)
			}
		}
		if answers[q.ID] == nil {
			answers[q.ID] = &answer{at: time.Now()}
			questions = append(questions, q.question)
		}
		out(map[string]bool{"ok": true})
	case "/p/read":
		for end := time.Now().Add(20 * time.Second); ; time.Sleep(150 * time.Millisecond) {
			phoneMu.Lock()
			a := answers[q.ID]
			var c answer
			if a != nil {
				c = *a
			}
			phoneMu.Unlock()
			if a == nil {
				plain(w, 404, "")
				return
			}
			if c.N > q.N || time.Now().After(end) || r.Context().Err() != nil {
				out(c)
				return
			}
		}
	default:
		plain(w, 404, "")
	}
}

// What Sagi's own page on this computer may ask. main.go has checked that it is really that page.
func phoneLocal(path string, b []byte) (any, error) {
	switch path {
	case "/phone":
		var a struct {
			On, Awake bool
			Key       string
		}
		if err := json.Unmarshal(b, &a); err != nil {
			return nil, err
		}
		if !a.On {
			phoneOff()
			return map[string]any{"on": false}, nil
		}
		if err := phoneOn(a.Key); err != nil {
			return nil, err
		}
		phoneMu.Lock()
		awake, stirred = a.Awake, time.Time{}
		port := phonePort
		phoneMu.Unlock()
		home, away := homeAddresses()
		return map[string]any{"on": true, "port": port, "addresses": home, "away": away}, nil
	case "/phone/next":
		phoneMu.Lock()
		defer phoneMu.Unlock()
		if awake && time.Since(stirred) > 40*time.Second {
			stirred = time.Now()
			if c := exec.Command("caffeinate", "-i", "-t", "90"); c.Start() == nil {
				go c.Wait()
			}
		}
		if len(questions) == 0 {
			return map[string]any{}, nil
		}
		q := questions[0]
		questions = questions[1:]
		return q, nil
	case "/phone/out":
		var a struct {
			ID, Text, Did, Chat string
			Done                bool
			Ask                 any
		}
		if err := json.Unmarshal(b, &a); err != nil {
			return nil, err
		}
		phoneMu.Lock()
		defer phoneMu.Unlock()
		if x := answers[a.ID]; x != nil {
			if !x.Done { // a late piece must not reopen a finished answer
				x.N, x.Text, x.Did, x.Chat, x.Done, x.Ask = x.N+1, a.Text, a.Did, a.Chat, a.Done, a.Ask
			}
		}
		return map[string]any{"ok": true}, nil
	}
	return nil, errors.New("not found")
}
