package main

// The Update button: downloads the newest release, checks it, and lets its own installer finish the job.

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strings"
	"syscall"
	"time"
)

const releases = "https://github.com/Bhanu047/sagi-ai/releases/download/"

func update() error {
	pkg := onMac("Sagi-Mac.tar.gz", "Sagi-Linux.tar.gz")
	web := http.Client{Timeout: 5 * time.Minute}
	var r struct {
		Tag    string `json:"tag_name"`
		Assets []struct{ Name, Digest string }
	}
	want := ""
	if res, err := web.Get("https://api.github.com/repos/Bhanu047/sagi-ai/releases/latest"); err == nil {
		if res.StatusCode == 200 {
			_ = json.NewDecoder(io.LimitReader(res.Body, 1<<20)).Decode(&r)
		}
		res.Body.Close()
	}
	for _, a := range r.Assets {
		if a.Name == pkg {
			want = a.Digest
		}
	}
	// GitHub's API answers only 60 times an hour per internet address (an office or a VPN shares one). Then the plain file
	// with the fingerprints, which is a normal download, gives the same.
	if !regexp.MustCompile(`^sha256:[0-9a-f]{64}$`).MatchString(want) || !regexp.MustCompile(`^v\d+$`).MatchString(r.Tag) {
		tag, sum, err := sums(&web, pkg)
		if err != nil {
			return err
		}
		r.Tag, want = tag, sum
	}
	if want == "" || !regexp.MustCompile(`^v\d+$`).MatchString(r.Tag) {
		return errors.New("The newest version is not ready yet. Please try again later.")
	}
	got, err := web.Get(releases + r.Tag + "/" + pkg)
	if err != nil {
		return errors.New("Check your internet connection.")
	}
	defer got.Body.Close()
	tmp, err := os.MkdirTemp("", "sagi-new-")
	if err != nil {
		return err
	}
	file := filepath.Join(tmp, pkg)
	f, err := os.Create(file)
	if err != nil {
		return err
	}
	sum := sha256.New()
	_, err = io.Copy(io.MultiWriter(f, sum), io.LimitReader(got.Body, 200<<20))
	if e := f.Close(); err != nil || e != nil || "sha256:"+hex.EncodeToString(sum.Sum(nil)) != want {
		return errors.New("The download was damaged. Please try again.")
	}
	if exec.Command("tar", "xzf", file, "-C", tmp).Run() != nil || !exists(filepath.Join(tmp, onMac("install.sh", "install-linux.sh"))) {
		return errors.New("The download is not complete. Please try again.")
	}
	// In its own session, because the installer stops this helper.
	c := exec.Command("/bin/bash", "-c", `sleep 1; ./`+onMac("install.sh", "install-linux.sh")+` > /dev/null 2>&1; cd / && rm -rf "$0"`, tmp)
	c.Dir = tmp
	c.SysProcAttr = &syscall.SysProcAttr{Setsid: true}
	return c.Start()
}

// The release's file with the fingerprints: the version on the first line, then "checksum  name" lines.
func sums(web *http.Client, name string) (string, string, error) {
	res, err := web.Get("https://github.com/Bhanu047/sagi-ai/releases/latest/download/SHA256SUMS.txt")
	if err != nil {
		return "", "", errors.New("Check your internet connection.")
	}
	defer res.Body.Close()
	if res.StatusCode != 200 {
		return "", "", errors.New("The newest version is not ready yet. Please try again later.")
	}
	b, _ := io.ReadAll(io.LimitReader(res.Body, 1<<16))
	return parseSums(string(b), name)
}

func parseSums(b, name string) (string, string, error) {
	lines := strings.Split(strings.ReplaceAll(b, "\r", ""), "\n")
	line := regexp.MustCompile(`^([0-9a-f]{64}) +\*?` + regexp.QuoteMeta(name) + `$`)
	tag := strings.TrimSpace(lines[0])
	if !regexp.MustCompile(`^v\d+$`).MatchString(tag) {
		return "", "", errors.New("The newest version is not ready yet. Please try again later.")
	}
	for _, l := range lines[1:] {
		if m := line.FindStringSubmatch(l); m != nil {
			return tag, "sha256:" + m[1], nil
		}
	}
	return "", "", errors.New("The newest version is not ready yet. Please try again later.")
}
