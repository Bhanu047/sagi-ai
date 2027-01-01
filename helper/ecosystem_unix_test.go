//go:build !windows

package main

import (
	"os"
	"path/filepath"
	"strings"
	"syscall"
	"testing"
	"time"
)

func TestSyncRefusesNonRegularFile(t *testing.T) {
	ecoTestSetup(t)
	dirPath := filepath.Join(home, "SagiSync")
	if err := os.MkdirAll(dirPath, 0o700); err != nil {
		t.Fatal(err)
	}
	if err := syscall.Mkfifo(filepath.Join(dirPath, "sagi-sync.enc"), 0o600); err != nil {
		t.Skipf("named pipes are not available: %v", err)
	}
	done := make(chan error, 1)
	go func() {
		_, err, _ := ecoOp("sync_read", []byte(`{"folder":"SagiSync"}`))
		done <- err
	}()
	select {
	case err := <-done:
		if err == nil || !strings.Contains(err.Error(), "not safe") {
			t.Fatalf("sync_read on a named pipe = %v, want refusal", err)
		}
	case <-time.After(2 * time.Second):
		t.Fatal("sync_read blocked on a named pipe")
	}
	if _, err, _ := ecoOp("sync_write", []byte(`{"folder":"SagiSync","data":"x","ifRev":""}`)); err == nil || !strings.Contains(err.Error(), "not safe") {
		t.Fatalf("sync_write on a named pipe = %v, want refusal", err)
	}
}
