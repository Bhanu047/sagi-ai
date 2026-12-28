package main

import (
	"runtime"
	"testing"
)

func TestStats(t *testing.T) {
	if runtime.GOOS != "linux" {
		t.Skip("reads /proc")
	}
	s := stats()
	if s.MemAll <= 0 || s.Mem <= 0 || s.Mem > s.MemAll {
		t.Fatalf("memory: %+v", s)
	}
	if s.CPU < 0 || s.CPU > 100 {
		t.Fatalf("processor: %+v", s)
	}
	if s.Up <= 0 {
		t.Fatalf("uptime: %+v", s)
	}
}
