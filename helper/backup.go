package main

// Automatic backups live in Sagi's own folder. The last 7 days stay, and only the Sagi page can ask for them.
// The folder is inside Sagi's data folder, so Sagi's own file tools (and the AI) cannot change it.

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"time"
)

var backupName = regexp.MustCompile(`^Sagi backup \d{4}-\d{2}-\d{2}\.json$`)

func backupDir() string { return sub("backups") }

// Newest first.
func backupFiles() []string {
	ents, err := os.ReadDir(backupDir())
	if err != nil {
		return nil
	}
	names := []string{}
	for _, e := range ents {
		if !e.IsDir() && backupName.MatchString(e.Name()) {
			names = append(names, e.Name())
		}
	}
	sort.Sort(sort.Reverse(sort.StringSlice(names)))
	return names
}

type backupItem struct {
	Name string `json:"name"`
	Size int64  `json:"size"`
	Time int64  `json:"time"`
}

func backupOp(op string, a actIn) ([]byte, error, bool) {
	switch op {
	case "backup":
		if len(a.Data) < 3 || len(a.Data) > 20_000_000 {
			return nil, errors.New("The backup is empty or too big."), true
		}
		if !json.Valid([]byte(a.Data)) {
			return nil, errors.New("The backup is not valid."), true
		}
		if err := os.MkdirAll(backupDir(), 0o700); err != nil {
			return nil, errors.New("Sagi could not make the backup folder."), true
		}
		name := "Sagi backup " + time.Now().Format("2006-01-02") + ".json"
		p := filepath.Join(backupDir(), name)
		tmp := p + ".part"
		if err := os.WriteFile(tmp, []byte(a.Data), 0o600); err != nil {
			return nil, errors.New("The backup could not be saved."), true
		}
		if err := os.Rename(tmp, p); err != nil {
			_ = os.Remove(tmp)
			return nil, errors.New("The backup could not be saved."), true
		}
		kept := backupFiles()
		for _, n := range kept[min(7, len(kept)):] {
			_ = os.Remove(filepath.Join(backupDir(), n))
		}
		b, err := json.Marshal(map[string]any{"ok": true, "name": name, "time": time.Now().UnixMilli()})
		return b, err, true
	case "backuplist":
		out := []backupItem{}
		for _, n := range backupFiles() {
			if fi, err := os.Stat(filepath.Join(backupDir(), n)); err == nil {
				out = append(out, backupItem{Name: n, Size: fi.Size(), Time: fi.ModTime().UnixMilli()})
			}
		}
		b, err := json.Marshal(out)
		return b, err, true
	case "backupread":
		if !backupName.MatchString(a.Name) {
			return nil, errors.New("That is not a backup name."), true
		}
		b, err := os.ReadFile(filepath.Join(backupDir(), filepath.Base(a.Name)))
		if err != nil {
			return nil, errors.New("That backup could not be opened."), true
		}
		return b, nil, true
	}
	return nil, nil, false
}
