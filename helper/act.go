package main

// What Sagi may do on this Mac: find, read, open, create, move and delete files, and use email (mail.go).
// The page always decides whether to ask the owner first. This file adds limits that the page cannot remove:
// system folders, hidden folders and app data are off limits, programs cannot be created or started from a path,
// and deleting only ever moves things to the Trash. Windows has the same rules in act/Act.cs.

import (
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"runtime"
	"sort"
	"strings"
	"syscall"
	"time"
)

type actIn struct {
	Path, To, Words, Folder, URL, Name, Data, Browser      string
	Replace, Unread                                        bool
	Email, Kind, Password, Imap, SMTP, From, Subject, Body string
	Reply                                                  string
	ID                                                     json.Number
	Days, Count                                            int
}
type item struct {
	Path string `json:"path"`
	Kind string `json:"kind"`
	Size int64  `json:"size"`
	Time int64  `json:"time"`
}

var callOrText = regexp.MustCompile(`^(?:tel:\+\d{8,15}|sms:\+\d{8,15}(?:[?&]body=[A-Za-z0-9%._~!*()'-]*)?)$`)

func words(s string) map[string]bool {
	m := map[string]bool{}
	for _, w := range strings.Fields(s) {
		m[w] = true
	}
	return m
}

var (
	openable     = words("pdf docx xlsx pptx doc xls ppt odt ods odp rtf txt md csv tsv json log epub png jpg jpeg webp gif bmp heic tif tiff svg mp3 wav m4a flac ogg mp4 mov mkv avi webm zip pages numbers key")
	creatable    = words("txt md csv docx json")
	mainFolders  = []string{"Desktop", "Documents", "Downloads", "Pictures", "Music", "Movies"}
	notWord      = regexp.MustCompile(`[^\p{L}\p{M}\p{N}]+`)
	errProtected = errors.New("That place is protected. Sagi does not use system folders, hidden folders or app data.")
)

func ext(p string) string { return strings.ToLower(strings.TrimPrefix(filepath.Ext(p), ".")) }

func inside(p, folder string) bool {
	p, folder = strings.ToLower(p), strings.ToLower(folder)
	return p == folder || strings.HasPrefix(p, folder+"/")
}

func realHome() string {
	if h, err := filepath.EvalSymlinks(home); err == nil {
		return h
	}
	return home
}

func protected(p string) bool {
	h := realHome()
	cloud := filepath.Join(h, "Library/Mobile Documents/com~apple~CloudDocs")
	if !inside(p, h) && !(inside(p, "/Volumes") && !strings.EqualFold(p, "/Volumes")) {
		return true
	}
	if inside(p, filepath.Join(h, "Library")) && !inside(p, cloud) {
		return true
	}
	if inside(p, dir) {
		return true
	}
	for _, c := range strings.Split(p, "/") {
		if strings.HasPrefix(c, ".") {
			return true
		}
	}
	return false
}

// Follows links to the real place, so a link cannot lead into a protected folder.
func realPath(p string) (string, error) {
	rest, at := "", p
	for {
		if _, err := os.Lstat(at); err == nil {
			break
		}
		up := filepath.Dir(at)
		if up == at {
			return "", errors.New("I could not find that folder.")
		}
		rest, at = filepath.Join(filepath.Base(at), rest), up
	}
	r, err := filepath.EvalSymlinks(at)
	if err != nil {
		return "", errors.New("I could not open that place.")
	}
	return filepath.Join(r, rest), nil
}

func resolve(p string) (string, error) {
	p = strings.Trim(strings.TrimSpace(p), `"`)
	if p == "" {
		return "", errors.New("No file or folder was given.")
	}
	if strings.ContainsAny(p, "\x00\n\r") {
		return "", errors.New("That file name has a character that is not allowed.")
	}
	if p == "~" || strings.HasPrefix(p, "~/") {
		p = strings.TrimPrefix(p[1:], "/")
	}
	if !strings.HasPrefix(p, "/") {
		first, rest, _ := strings.Cut(p, "/")
		if strings.EqualFold(first, "videos") {
			first = "Movies"
		}
		p = filepath.Join(home, first, rest)
	}
	r, err := realPath(filepath.Clean(p))
	if err != nil {
		return "", err
	}
	if protected(r) {
		return "", errProtected
	}
	return r, nil
}

func isDir(p string) bool  { s, err := os.Stat(p); return err == nil && s.IsDir() }
func isFile(p string) bool { s, err := os.Stat(p); return err == nil && s.Mode().IsRegular() }

func look(p string) item {
	i := item{Path: p, Kind: "none"}
	if s, err := os.Stat(p); err == nil {
		i.Time = s.ModTime().UnixMilli()
		if s.IsDir() {
			i.Kind = "folder"
		} else {
			i.Kind, i.Size = "file", s.Size()
		}
	}
	return i
}

func entries(d string) []string {
	l, _ := os.ReadDir(d)
	out := []string{}
	for _, e := range l {
		p := filepath.Join(d, e.Name())
		if !protected(p) && !strings.HasPrefix(e.Name(), "~$") {
			out = append(out, p)
		}
	}
	return out
}

func find(text, folder string) (any, error) {
	w := []string{}
	for _, x := range notWord.Split(strings.ToLower(text), -1) {
		if x != "" {
			w = append(w, x)
		}
	}
	roots := []string{}
	if strings.TrimSpace(folder) != "" {
		r, err := resolve(folder)
		if err != nil {
			return nil, err
		}
		if !isDir(r) {
			return nil, fmt.Errorf("I could not find the folder %s.", r)
		}
		roots = append(roots, r)
	} else {
		for _, m := range append(append([]string{}, mainFolders...), "Library/Mobile Documents/com~apple~CloudDocs") {
			if r, err := resolve(m); err == nil && isDir(r) {
				roots = append(roots, r)
			}
		}
	}
	newest := func(l []item, n int) []item {
		sort.SliceStable(l, func(a, b int) bool { return l[a].Time > l[b].Time })
		if len(l) > n {
			l = l[:n]
		}
		return l
	}
	if len(w) == 0 {
		all := []item{}
		for _, r := range roots {
			for _, e := range entries(r) {
				all = append(all, look(e))
			}
		}
		return map[string]any{"items": newest(all, 60), "more": len(all) > 60}, nil
	}
	type place struct {
		p     string
		depth int
	}
	q := []place{}
	for _, r := range roots {
		q = append(q, place{r, 0})
	}
	end, seen, best, hits, late := time.Now().Add(8*time.Second), map[string]bool{}, 0, []item{}, false
	for len(q) > 0 {
		if time.Now().After(end) {
			late = true
			break
		}
		d := q[0]
		q = q[1:]
		if seen[d.p] {
			continue
		}
		seen[d.p] = true
		for _, e := range entries(d.p) {
			name, n := strings.ToLower(filepath.Base(e)), 0
			for _, x := range w {
				if strings.Contains(name, x) {
					n++
				}
			}
			if n > best {
				best, hits = n, []item{}
			}
			if n > 0 && n == best {
				hits = append(hits, look(e))
			}
			// Lstat does not follow links, so linked folders are not entered. Apps look like folders; skip their insides.
			if s, err := os.Lstat(e); err == nil && s.IsDir() && d.depth < 9 && name != "node_modules" && ext(e) != "app" {
				q = append(q, place{e, d.depth + 1})
			}
		}
	}
	return map[string]any{"items": newest(hits, 25), "more": len(hits) > 25, "late": late}, nil
}

// The owner's main folders cannot be moved or deleted.
func own(p string) error {
	if !exists(p) {
		return fmt.Errorf("I could not find %s.", p)
	}
	bad := inside(realHome(), p) || filepath.Dir(p) == "/Volumes"
	for _, m := range mainFolders {
		if r, err := realPath(filepath.Join(home, m)); err == nil && inside(r, p) {
			bad = true
		}
	}
	if bad {
		return errors.New("That is one of your main folders, so Sagi will not move or delete it.")
	}
	return nil
}

func trash(p string) error {
	if !inside(p, realHome()) {
		return errors.New("Sagi only deletes from your home folder, so that it can be brought back from the Trash.")
	}
	if linux {
		return linuxTrash(p)
	}
	if runtime.GOOS == "darwin" && exists("/usr/bin/trash") {
		if exec.Command("/usr/bin/trash", p).Run() == nil && !exists(p) {
			return nil
		}
	}
	bin := filepath.Join(home, ".Trash")
	_ = os.Mkdir(bin, 0o700)
	to := filepath.Join(bin, filepath.Base(p))
	if _, err := os.Lstat(to); err == nil {
		to = filepath.Join(bin, strings.TrimSuffix(filepath.Base(p), filepath.Ext(p))+time.Now().Format(" 2006-01-02 15.04.05.000")+filepath.Ext(p))
	}
	if err := os.Rename(p, to); err != nil {
		return errors.New("I could not move it to the Trash.")
	}
	return nil
}

var papers = words("pdf docx xlsx pptx txt md csv")

// Every document in a folder and the folders inside it, for "My documents".
func tree(root string) ([]byte, error) {
	if !isDir(root) {
		return nil, fmt.Errorf("I could not find the folder %s.", root)
	}
	type place struct {
		p     string
		depth int
	}
	q, l, more, end := []place{{root, 0}}, []item{}, false, time.Now().Add(20*time.Second)
	for len(q) > 0 {
		if time.Now().After(end) || len(l) > 20000 {
			more = true
			break
		}
		d := q[0]
		q = q[1:]
		for _, e := range entries(d.p) {
			s, err := os.Lstat(e)
			if err != nil {
				continue
			}
			if s.IsDir() {
				if d.depth < 9 && filepath.Base(e) != "node_modules" && ext(e) != "app" {
					q = append(q, place{e, d.depth + 1})
				}
			} else if papers[ext(e)] && s.Mode().IsRegular() && s.Size() > 0 && s.Size() <= 25000000 {
				l = append(l, look(e))
			}
		}
	}
	sort.Slice(l, func(i, j int) bool { return l[i].Time > l[j].Time })
	if len(l) > 3000 {
		l, more = l[:3000], true
	}
	return json.Marshal(map[string]any{"items": l, "more": more})
}

// Sound, music and locking.
func control(kind string, n int) ([]byte, error) {
	if linux {
		return linuxControl(kind, n)
	}
	player := func(cmd string) string {
		return `if application "Spotify" is running then
tell application "Spotify" to ` + cmd + `
else
tell application "Music" to ` + cmd + `
end if`
	}
	script := map[string]string{
		"volume_up":     "set volume output volume ((output volume of (get volume settings)) + 10)",
		"volume_down":   "set volume output volume ((output volume of (get volume settings)) - 10)",
		"mute":          "set volume output muted (not (output muted of (get volume settings)))",
		"set_volume":    fmt.Sprintf("set volume output volume %d", n-1),
		"play_pause":    player("playpause"),
		"next_song":     player("next track"),
		"previous_song": player("previous track"),
	}[kind]
	var err error
	switch {
	case kind == "lock":
		err = exec.Command("pmset", "displaysleepnow").Run()
	case script == "" || kind == "set_volume" && (n < 1 || n > 101):
		return nil, errors.New("Sagi does not know how to do that.")
	default:
		err = exec.Command("osascript", "-e", script).Run()
	}
	if err != nil {
		return nil, errors.New("Your Mac did not do that. It may ask once if Sagi may control the music app.")
	}
	return []byte(`{"ok":true}`), nil
}

func launch(args ...string) error {
	if os.Getenv("SAGI_NO_OPEN") != "" {
		return nil
	}
	name := "open"
	if runtime.GOOS != "darwin" {
		name = "xdg-open"
	}
	return exec.Command(name, args...).Run()
}

func act(op string, body []byte) ([]byte, error) {
	if b, err, mine := ecoOp(op, body); mine {
		return b, err
	}
	var a actIn
	if err := json.Unmarshal(body, &a); err != nil {
		return nil, errors.New("Sagi did not understand that.")
	}
	out := func(v any, err error) ([]byte, error) {
		if err != nil {
			return nil, err
		}
		return json.Marshal(v)
	}
	done := func(p string) ([]byte, error) { return json.Marshal(map[string]any{"ok": true, "path": p}) }
	var p string
	switch op {
	case "look", "read", "open", "write", "move", "trash", "tree":
		var err error
		if p, err = resolve(a.Path); err != nil {
			return nil, err
		}
	}
	switch op {
	case "look":
		return out(look(p), nil)
	case "find":
		return out(find(a.Words, a.Folder))
	case "read":
		if !isFile(p) {
			return nil, fmt.Errorf("I could not find the file %s.", p)
		}
		if look(p).Size > 25_000_000 {
			return nil, errors.New("That file is too big. The limit is 25 MB.")
		}
		b, err := os.ReadFile(p)
		if err != nil {
			return nil, errors.New(onMac("Your Mac did not let Sagi read that file. Look in System Settings, Privacy & Security, Files and Folders.", "Your computer did not let Sagi read that file."))
		}
		return b, nil
	case "open":
		if isFile(p) && !openable[ext(p)] || isDir(p) && ext(p) == "app" {
			return nil, errors.New("Sagi only opens documents, pictures, music and videos. It does not start programs from a file.")
		}
		if !exists(p) {
			return nil, fmt.Errorf("I could not find %s.", p)
		}
		if launch(p) != nil {
			return nil, errors.New(onMac("Your Mac could not open it.", "Your computer could not open it."))
		}
		return done(p)
	case "web":
		// A phone call or a text message: only a plain number, and for a message its text.
		if callOrText.MatchString(a.URL) {
			if launch(a.URL) != nil {
				return nil, errors.New("This computer has no app for calls and text messages.")
			}
			return json.Marshal(map[string]any{"ok": true})
		}
		u, err := url.Parse(a.URL)
		if err != nil || u.Host == "" || (u.Scheme != "https" && u.Scheme != "http") {
			return nil, errors.New("That is not a website address.")
		}
		if a.Browser != "" {
			app := map[string]string{"brave": "Brave Browser", "chrome": "Google Chrome", "edge": "Microsoft Edge", "firefox": "Firefox", "opera": "Opera", "vivaldi": "Vivaldi", "safari": "Safari"}[strings.ToLower(a.Browser)]
			if app == "" || launch("-a", app, u.String()) != nil {
				return nil, fmt.Errorf("I could not find %s on this computer.", a.Browser)
			}
			return json.Marshal(map[string]any{"ok": true, "name": app})
		}
		if launch(u.String()) != nil {
			return nil, errors.New(onMac("Your Mac could not open it.", "Your computer could not open it."))
		}
		return done("")
	case "page":
		return readPage(a.URL)
	case "render":
		return render(a.URL)
	case "song":
		return songs(a.Words)
	case "captions":
		return captions(a.URL)
	case "savepic":
		return savePicture(a.URL, a.Name)
	case "tree":
		return tree(p)
	case "control":
		return power(a.Kind, a.Count)
	case "window":
		return window(a.Name, a.Kind)
	case "press":
		return pressKeys(a.Kind, a.Name, a.Count)
	case "mouse":
		return mouse(a.Kind, a.Count)
	case "closeall":
		return closeAll(a.Name, a.Words)
	case "switch":
		return toggle(a.Kind, a.Path)
	case "appvol":
		return appVolume(a.Name, a.Kind, a.Count-1)
	case "stats":
		return json.Marshal(stats())
	case "space":
		var s syscall.Statfs_t
		if err := syscall.Statfs(sub(""), &s); err != nil {
			return nil, errors.New("The free space could not be read.")
		}
		return json.Marshal(map[string]any{"free": s.Bavail * uint64(s.Bsize), "all": s.Blocks * uint64(s.Bsize)})
	case "type":
		return typeText(a.Words, a.Name, a.Kind)
	case "target":
		return target(a.Name)
	case "settings":
		return settings(a.Name)
	case "update":
		return out(map[string]any{"ok": true}, update())
	case "app":
		n := strings.TrimSpace(a.Name)
		if n == "" || strings.ContainsAny(n, "/\x00\n") {
			return nil, errors.New("That is not the name of an app.")
		}
		if linux {
			if err := linuxOpenApp(n); err != nil {
				return nil, err
			}
		} else if launch("-a", n) != nil {
			return nil, fmt.Errorf("I could not find an app called %s.", n)
		}
		return json.Marshal(map[string]any{"ok": true, "name": n})
	case "write":
		b, err := base64.StdEncoding.DecodeString(a.Data)
		if err != nil {
			return nil, errors.New("Sagi did not understand that.")
		}
		if !creatable[ext(p)] {
			return nil, errors.New("Sagi can make Word (.docx), text (.txt, .md), table (.csv) and .json files.")
		}
		if isDir(p) {
			return nil, errors.New("There is already a folder with that name.")
		}
		if exists(p) {
			if !a.Replace {
				return nil, errors.New("There is already a file with that name.")
			}
			if err := trash(p); err != nil { // the old one can be brought back
				return nil, err
			}
		}
		if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
			return nil, errors.New("I could not make that folder.")
		}
		f, err := os.OpenFile(p, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0o644)
		if err != nil {
			return nil, errors.New(onMac("Your Mac did not let Sagi save there.", "Your computer did not let Sagi save there."))
		}
		_, err = f.Write(b)
		if e := f.Close(); err != nil || e != nil {
			return nil, errors.New("The file could not be saved completely.")
		}
		return done(p)
	case "move":
		to, err := resolve(a.To)
		if err != nil {
			return nil, err
		}
		if err := own(p); err != nil {
			return nil, err
		}
		if isDir(to) {
			to = filepath.Join(to, filepath.Base(p))
		}
		if exists(to) {
			return nil, fmt.Errorf("There is already something at %s.", to)
		}
		if isFile(p) && ext(p) != ext(to) {
			return nil, fmt.Errorf("Keep the same ending (.%s) in the new name.", ext(p))
		}
		if os.MkdirAll(filepath.Dir(to), 0o755) != nil || os.Rename(p, to) != nil {
			return nil, errors.New("I could not move it there.")
		}
		return done(to)
	case "trash":
		if err := own(p); err != nil {
			return nil, err
		}
		if err := trash(p); err != nil {
			return nil, err
		}
		return done(p)
	}
	if b, err, mine := smartHome(op, a); mine {
		return b, err
	}
	if b, err, mine := calendar(op, a); mine {
		return b, err
	}
	if b, err, mine := backupOp(op, a); mine {
		return b, err
	}
	return mail(op, a)
}

func serveAct(w http.ResponseWriter, r *http.Request) {
	if r.Header.Get("Origin") != origin {
		plain(w, 403, "")
		return
	}
	b, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 25<<20))
	if err != nil {
		plain(w, 403, "")
		return
	}
	o, err := act(r.URL.Query().Get("op"), b)
	if err != nil {
		plain(w, 400, err.Error())
		return
	}
	w.Header().Set("Content-Type", "application/octet-stream")
	_, _ = w.Write(o)
}
