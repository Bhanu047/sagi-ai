package main

// How this computer is doing, for the left side of Sagi's screen: processor use, memory, the battery and
// how long it has been on. Only read from this computer; nothing leaves it. -1 means not known.

import (
	"bufio"
	"context"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"runtime"
	"strconv"
	"strings"
	"sync"
	"time"
)

var statMu sync.Mutex
var lastIdle, lastAll uint64

type sysStats struct {
	CPU    int   `json:"cpu"`
	Mem    int64 `json:"mem"`
	MemAll int64 `json:"memAll"`
	Bat    int   `json:"bat"`
	Plug   bool  `json:"plug"`
	Up     int64 `json:"up"`
}

func stats() sysStats {
	s := sysStats{CPU: -1, Mem: -1, MemAll: -1, Bat: -1}
	if runtime.GOOS == "darwin" {
		macStats(&s)
	} else {
		linuxStats(&s)
	}
	return s
}

// small: one quick command, never more than two seconds
func quick(name string, args ...string) string {
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	b, err := exec.CommandContext(ctx, name, args...).Output()
	if err != nil {
		return ""
	}
	return string(b)
}

func linuxStats(s *sysStats) {
	statMu.Lock()
	if lastAll == 0 { // the very first look: take two readings a moment apart
		lastIdle, lastAll = procStat()
		time.Sleep(250 * time.Millisecond)
	}
	idle, all := procStat()
	if all > lastAll {
		s.CPU = clamp(int(100*(1-float64(idle-lastIdle)/float64(all-lastAll))+.5), 0, 100)
		lastIdle, lastAll = idle, all
	}
	statMu.Unlock()
	if b, err := os.ReadFile("/proc/meminfo"); err == nil {
		kv := map[string]int64{}
		for _, l := range strings.Split(string(b), "\n") {
			p := strings.Fields(l)
			if len(p) >= 2 {
				n, _ := strconv.ParseInt(p[1], 10, 64)
				kv[strings.TrimSuffix(p[0], ":")] = n * 1024
			}
		}
		if kv["MemTotal"] > 0 {
			s.MemAll = kv["MemTotal"]
			s.Mem = kv["MemTotal"] - kv["MemAvailable"]
		}
	}
	if b, err := os.ReadFile("/proc/uptime"); err == nil {
		if f, err := strconv.ParseFloat(strings.Fields(string(b) + " 0")[0], 64); err == nil {
			s.Up = int64(f)
		}
	}
	bats, _ := filepath.Glob("/sys/class/power_supply/BAT*")
	for _, d := range bats {
		if b, err := os.ReadFile(filepath.Join(d, "capacity")); err == nil {
			if n, err := strconv.Atoi(strings.TrimSpace(string(b))); err == nil && n >= 0 && n <= 100 {
				s.Bat = n
				st, _ := os.ReadFile(filepath.Join(d, "status"))
				s.Plug = !strings.Contains(string(st), "Discharging")
				break
			}
		}
	}
}

var reBatt = regexp.MustCompile(`(\d{1,3})%;\s*([a-zA-Z ]+);`)
var rePage = regexp.MustCompile(`page size of (\d+)`)
var reBoot = regexp.MustCompile(`sec = (\d+)`)

func macStats(s *sysStats) {
	if n, err := strconv.ParseInt(strings.TrimSpace(quick("sysctl", "-n", "hw.memsize")), 10, 64); err == nil && n > 0 {
		s.MemAll = n
		v := quick("vm_stat")
		page := int64(4096)
		if m := rePage.FindStringSubmatch(v); m != nil {
			page, _ = strconv.ParseInt(m[1], 10, 64)
		}
		get := func(k string) int64 {
			re := regexp.MustCompile(regexp.QuoteMeta(k) + `:\s+(\d+)`)
			if m := re.FindStringSubmatch(v); m != nil {
				x, _ := strconv.ParseInt(m[1], 10, 64)
				return x
			}
			return 0
		}
		used := (get("Pages active") + get("Pages wired down") + get("Pages occupied by compressor")) * page
		if used > 0 && used <= n {
			s.Mem = used
		}
	}
	// processor: the share all programs use now, spread over the cores
	if out := quick("ps", "-A", "-o", "%cpu="); out != "" {
		total := 0.0
		for _, l := range strings.Fields(out) {
			if f, err := strconv.ParseFloat(strings.Replace(l, ",", ".", 1), 64); err == nil {
				total += f
			}
		}
		s.CPU = clamp(int(total/float64(runtime.NumCPU())+.5), 0, 100)
	}
	if m := reBatt.FindStringSubmatch(quick("pmset", "-g", "batt")); m != nil {
		s.Bat, _ = strconv.Atoi(m[1])
		s.Plug = !strings.Contains(strings.ToLower(m[2]), "discharging")
	}
	if m := reBoot.FindStringSubmatch(quick("sysctl", "-n", "kern.boottime")); m != nil {
		if b, err := strconv.ParseInt(m[1], 10, 64); err == nil {
			s.Up = time.Now().Unix() - b
		}
	}
}

// the processor's busy and idle time since the computer started
func procStat() (idle, all uint64) {
	f, err := os.Open("/proc/stat")
	if err != nil {
		return 0, 0
	}
	defer f.Close()
	sc := bufio.NewScanner(f)
	if !sc.Scan() {
		return 0, 0
	}
	p := strings.Fields(sc.Text())
	if len(p) < 5 || p[0] != "cpu" {
		return 0, 0
	}
	for i, v := range p[1:] {
		n, _ := strconv.ParseUint(v, 10, 64)
		all += n
		if i == 3 || i == 4 { // idle, and waiting for the disk
			idle += n
		}
	}
	return idle, all
}

func clamp(n, lo, hi int) int {
	if n < lo {
		return lo
	}
	if n > hi {
		return hi
	}
	return n
}
