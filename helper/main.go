// Sagi's helper for macOS: a tiny web server that only this computer can reach,
// plus speech, reminders and the app window. Windows uses start.ps1 instead.
package main

import (
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"runtime"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

const (
	addr   = "localhost:8765"
	origin = "http://" + addr
	agent  = "ai.sagi.helper"
)

var (
	dir        string // Sagi's own folder
	home       string
	noWindow   = flag.Bool("no-window", false, "only run the server")
	fromApp    = flag.Bool("app", false, "started by Sagi's own window")
	background = flag.Bool("background", false, "start quietly, for login")
	idleFor    = flag.Duration("idle", 15*time.Minute, "stop after this long with no open window")
	last       atomic.Int64
	fileName   = regexp.MustCompile(`^/[A-Za-z0-9_-]+\.[a-z0-9]+$`)
	types      = map[string]string{".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".png": "image/png", ".webp": "image/webp", ".jpg": "image/jpeg", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".wasm": "application/wasm", ".txt": "text/plain; charset=utf-8"}
)

func exists(p string) bool   { _, err := os.Stat(p); return err == nil }
func sub(p ...string) string { return filepath.Join(append([]string{dir}, p...)...) }

func openWindow() {
	if *noWindow || *background || *fromApp {
		return
	}
	if app := filepath.Join(home, "Applications", "Sagi AI.app"); runtime.GOOS == "darwin" && exists(filepath.Join(app, "Contents", "MacOS", "SagiWindow")) {
		_ = exec.Command("open", app).Run()
		return
	}
	if runtime.GOOS != "darwin" {
		linuxWindow()
		return
	}
	for _, name := range []string{"Google Chrome", "Microsoft Edge", "Brave Browser"} {
		for _, root := range []string{"/Applications", filepath.Join(home, "Applications")} {
			if exists(filepath.Join(root, name+".app")) {
				if exec.Command("open", "-na", name, "--args", "--app="+origin+"/", "--user-data-dir="+sub("data"), "--no-first-run", "--no-default-browser-check", "--window-size=1180,820").Run() == nil {
					return
				}
			}
		}
	}
	_ = exec.Command("open", origin+"/").Run()
}

func startOllama() {
	if *noWindow || *background {
		return
	}
	if c, err := net.DialTimeout("tcp", "127.0.0.1:11434", 2*time.Second); err == nil {
		c.Close()
		return
	}
	if runtime.GOOS == "darwin" && exec.Command("open", "-ga", "Ollama").Run() == nil {
		return
	}
	_ = exec.Command("ollama", "serve").Start()
}

// ---- reminders

type reminder struct {
	ID   string `json:"id"`
	Text string `json:"text"`
	Due  int64  `json:"due"`
}

var (
	remMu     sync.Mutex
	reminders = []reminder{}
)

func saveReminders() {
	b, _ := json.Marshal(reminders)
	_ = os.WriteFile(sub("reminders.json"), b, 0o600)
}

func notify(title, text string) {
	if runtime.GOOS == "darwin" {
		// The words are passed as arguments, so nothing in them can run as a script.
		_ = exec.Command("osascript", "-e", "on run argv", "-e", `display notification (item 2 of argv) with title (item 1 of argv) sound name "Glass"`, "-e", "end run", title, text).Run()
		return
	}
	linuxNotify(title, text)
}

func stepReminders() (waiting bool) {
	remMu.Lock()
	now := time.Now().UnixMilli()
	keep, due := []reminder{}, []reminder{}
	for _, r := range reminders {
		if r.Due <= now {
			due = append(due, r)
		} else {
			keep = append(keep, r)
		}
	}
	if len(due) > 0 {
		reminders = keep
		saveReminders()
	}
	waiting = len(keep) > 0
	remMu.Unlock()
	for _, r := range due {
		title := "Reminder from Sagi"
		if now-r.Due > 120000 {
			title = "You missed a reminder"
		}
		if strings.HasPrefix(r.Text, "Sagi ") && strings.Contains(r.Text, " is ready. Open Sagi and press Update") {
			title = "New version"
		}
		notify(title, r.Text)
	}
	return
}

// ---- start when the user logs in

func agentFile() string { return filepath.Join(home, "Library", "LaunchAgents", agent+".plist") }

func setStartup(how string) error {
	on := how == "on" || how == "tray"
	if linux {
		return linuxStartup(on)
	}
	if runtime.GOOS != "darwin" {
		return fmt.Errorf("this works on a Mac only")
	}
	if !on {
		if err := os.Remove(agentFile()); err != nil && !os.IsNotExist(err) {
			return err
		}
		return nil
	}
	run, arg := sub("sagi-helper"), "-background"
	if w := filepath.Join(home, "Applications", "Sagi AI.app", "Contents", "MacOS", "SagiWindow"); how == "tray" && exists(w) {
		run, arg = w, "-tray"
	}
	esc := strings.NewReplacer("&", "&amp;", "<", "&lt;", ">", "&gt;")
	plist := `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>Label</key><string>` + agent + `</string>
<key>ProgramArguments</key><array><string>` + esc.Replace(run) + `</string><string>` + arg + `</string></array>
<key>RunAtLoad</key><true/>
</dict></plist>
`
	if err := os.MkdirAll(filepath.Dir(agentFile()), 0o755); err != nil {
		return err
	}
	return os.WriteFile(agentFile(), []byte(plist), 0o644)
}

// ---- web server

func plain(w http.ResponseWriter, code int, s string) {
	w.Header().Set("Content-Type", "text/plain; charset=utf-8")
	w.WriteHeader(code)
	_, _ = io.WriteString(w, s)
}
func ready(ok bool) string {
	if ok {
		return "ready"
	}
	return "missing"
}

// Reads a request that only the Sagi page itself may send.
func body(w http.ResponseWriter, r *http.Request, max int64) ([]byte, bool) {
	if r.Header.Get("Origin") != origin {
		plain(w, 403, "")
		return nil, false
	}
	b, err := io.ReadAll(http.MaxBytesReader(w, r.Body, max))
	if err != nil {
		plain(w, 403, "")
		return nil, false
	}
	return b, true
}

func serve(w http.ResponseWriter, r *http.Request) {
	last.Store(time.Now().UnixNano())
	if strings.HasPrefix(r.URL.Path, "/link/v1/") {
		serveLink(w, r)
		return
	}
	if r.Host != addr {
		plain(w, 403, "")
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	post := r.Method == http.MethodPost
	path := r.URL.Path
	switch {
	case path == "/ping":
		plain(w, 200, "sagi-ok")
	case path == "/voice":
		plain(w, 200, ready(canHear()))
	case path == "/speak":
		plain(w, 200, ready(canSpeak()))
	case post && (path == "/phone" || path == "/phone/next" || path == "/phone/out"):
		if b, ok := body(w, r, 1<<20); ok {
			v, err := phoneLocal(path, b)
			if err != nil {
				plain(w, 500, err.Error())
				return
			}
			w.Header().Set("Content-Type", "application/json")
			_ = json.NewEncoder(w).Encode(v)
		}
	case path == "/extra" && !post:
		plain(w, 200, extraState(language(r)))
	case path == "/extra":
		if _, ok := body(w, r, 100); ok {
			if err := getExtra(language(r)); err != nil {
				plain(w, 500, err.Error())
			} else {
				plain(w, 200, extraState(language(r)))
			}
		}
	case path == "/startup" && !post:
		s := "off"
		if exists(agentFile()) {
			s = "on"
		}
		plain(w, 200, s)
	case path == "/startup":
		if b, ok := body(w, r, 100); ok {
			if err := setStartup(string(b)); err != nil {
				plain(w, 500, err.Error())
			} else {
				plain(w, 200, "ok")
			}
		}
	case path == "/reminders" && post:
		if b, ok := body(w, r, 1<<20); ok {
			list := []reminder{}
			if err := json.Unmarshal(b, &list); err != nil {
				plain(w, 500, "bad list")
				return
			}
			remMu.Lock()
			reminders = list
			saveReminders()
			remMu.Unlock()
			plain(w, 200, "ok")
		}
	case path == "/hear" && post:
		if _, ok := body(w, r, 100); ok {
			if canHear() {
				_ = startHearing(language(r))
			}
			plain(w, 200, "")
		}
	case path == "/stt" && post:
		if b, ok := body(w, r, 2<<20); ok {
			if len(b) <= 44 {
				plain(w, 403, "")
				return
			}
			text, spoken, err := hearAny(b, language(r), r.URL.Query().Get("near"))
			if err != nil {
				plain(w, 500, err.Error())
				return
			}
			w.Header().Set("X-Sagi-Lang", spoken)
			plain(w, 200, text)
		}
	case path == "/who" && post:
		if b, ok := body(w, r, 2<<20); ok {
			t, err := "", errors.New("too short")
			if len(b) > 44 {
				t, err = who(b)
			}
			if err != nil {
				plain(w, 500, err.Error())
				return
			}
			plain(w, 200, t)
		}
	case path == "/act" && post:
		serveAct(w, r)
	case path == "/tts" && post:
		if b, ok := body(w, r, 4<<10); ok {
			wav, err := say(string(b), number(r, "sid", 2, 0, 52), float32(number(r, "speed", 90, 50, 150))/100, language(r))
			if err != nil {
				plain(w, 500, err.Error())
				return
			}
			w.Header().Set("Content-Type", "audio/wav")
			_, _ = w.Write(wav)
		}
	default:
		if path == "/" {
			path = "/index.html"
		}
		if !fileName.MatchString(path) {
			plain(w, 404, "")
			return
		}
		b, err := os.ReadFile(sub("www", path[1:]))
		if err != nil {
			plain(w, 404, "")
			return
		}
		t := types[filepath.Ext(path)]
		if t == "" {
			t = "text/plain; charset=utf-8"
		}
		w.Header().Set("Content-Type", t)
		_, _ = w.Write(b)
	}
}

func language(r *http.Request) string {
	if l := r.URL.Query().Get("lang"); regexp.MustCompile(`^[a-z]{2}$`).MatchString(l) {
		return l
	}
	return ""
}
func number(r *http.Request, name string, def, min, max int) int {
	n, err := strconv.Atoi(r.URL.Query().Get(name))
	if err != nil {
		n = def
	}
	if n < min {
		n = min
	}
	if n > max {
		n = max
	}
	return n
}

func main() {
	flag.Parse()
	defer mcpStopAll()
	mcpCleanupOnExit()
	exe, err := os.Executable()
	if err != nil {
		panic(err)
	}
	if real, err := filepath.EvalSymlinks(exe); err == nil {
		exe = real
	}
	dir = filepath.Dir(exe)
	home, _ = os.UserHomeDir()

	// Already running? Just open the window.
	quick := http.Client{Timeout: 2 * time.Second}
	if res, err := quick.Get(origin + "/ping"); err == nil {
		b, _ := io.ReadAll(io.LimitReader(res.Body, 100))
		res.Body.Close()
		if string(b) == "sagi-ok" {
			openWindow()
			startOllama()
			return
		}
	}
	if b, err := os.ReadFile(sub("reminders.json")); err == nil {
		_ = json.Unmarshal(b, &reminders)
	}
	// "localhost" can mean either of these two addresses. Neither can be reached from another computer.
	l, err := net.Listen("tcp4", "127.0.0.1:8765")
	if err != nil {
		fmt.Fprintln(os.Stderr, "Sagi could not start:", err)
		os.Exit(1)
	}
	h := http.HandlerFunc(serve)
	if l6, err := net.Listen("tcp6", "[::1]:8765"); err == nil {
		go func() { _ = http.Serve(l6, h) }()
	}
	last.Store(time.Now().UnixNano())
	go func() { _ = http.Serve(l, h) }()
	openWindow()
	startOllama()
	for {
		waiting := stepReminders()
		if !waiting && !*background && !exists(agentFile()) && time.Since(time.Unix(0, last.Load())) > *idleFor {
			return
		}
		time.Sleep(time.Second)
	}
}
