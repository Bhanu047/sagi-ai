package main

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestBackupsKeepSevenDays(t *testing.T) {
	old := dir
	dir = t.TempDir()
	defer func() { dir = old }()
	payload := `{"sagi":1,"chats":[]}`

	b, err, mine := backupOp("backup", actIn{Data: payload})
	if !mine || err != nil {
		t.Fatalf("backup failed: %v", err)
	}
	var saved map[string]any
	if err := json.Unmarshal(b, &saved); err != nil || saved["ok"] != true {
		t.Fatalf("bad answer: %s (%v)", b, err)
	}
	name := "Sagi backup " + time.Now().Format("2006-01-02") + ".json"
	if saved["name"] != name {
		t.Fatalf("name is %v, want %s", saved["name"], name)
	}

	// Nine older days, then one more backup today: only the newest 7 stay.
	d := backupDir()
	for i := 1; i <= 9; i++ {
		day := time.Now().AddDate(0, 0, -i).Format("2006-01-02")
		if err := os.WriteFile(filepath.Join(d, "Sagi backup "+day+".json"), []byte(payload), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	if _, err, _ := backupOp("backup", actIn{Data: payload}); err != nil {
		t.Fatalf("second backup: %v", err)
	}
	names := backupFiles()
	if len(names) != 7 || names[0] != name {
		t.Fatalf("kept %d files, first is %s: %v", len(names), names[0], names)
	}
	gone := time.Now().AddDate(0, 0, -9).Format("2006-01-02")
	if exists(filepath.Join(d, "Sagi backup "+gone+".json")) {
		t.Fatalf("%s should have been removed", gone)
	}

	l, err, _ := backupOp("backuplist", actIn{})
	if err != nil || !strings.Contains(string(l), name) {
		t.Fatalf("list: %s (%v)", l, err)
	}
	got, err, _ := backupOp("backupread", actIn{Name: name})
	if err != nil || string(got) != payload {
		t.Fatalf("read: %s (%v)", got, err)
	}
	for _, bad := range []actIn{{Data: ""}, {Data: "not json"}, {Name: "../Sagi backup 2026-01-01.json"}, {Name: "mail.json"}} {
		op := "backup"
		if bad.Name != "" {
			op = "backupread"
		}
		if _, err, _ := backupOp(op, bad); err == nil {
			t.Fatalf("%s %+v should fail", op, bad)
		}
	}
}
