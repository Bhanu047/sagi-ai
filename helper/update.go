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
	"syscall"
	"time"
)

const releases = "https://github.com/Bhanu047/sagi-ai/releases/download/"

func update() error {
	web := http.Client{Timeout: 5 * time.Minute}
	res, err := web.Get("https://api.github.com/repos/Bhanu047/sagi-ai/releases/latest")
	if err != nil {
		return errors.New("Check your internet connection.")
	}
	defer res.Body.Close()
	var r struct {
		Tag    string `json:"tag_name"`
		Assets []struct{ Name, Digest string }
	}
	_ = json.NewDecoder(io.LimitReader(res.Body, 1<<20)).Decode(&r)
	want := ""
	for _, a := range r.Assets {
		if a.Name == "Sagi-Mac.tar.gz" {
			want = a.Digest
		}
	}
	if want == "" || !regexp.MustCompile(`^v\d+$`).MatchString(r.Tag) {
		return errors.New("The newest version is not ready yet. Please try again later.")
	}
	got, err := web.Get(releases + r.Tag + "/Sagi-Mac.tar.gz")
	if err != nil {
		return errors.New("Check your internet connection.")
	}
	defer got.Body.Close()
	tmp, err := os.MkdirTemp("", "sagi-new-")
	if err != nil {
		return err
	}
	file := filepath.Join(tmp, "Sagi-Mac.tar.gz")
	f, err := os.Create(file)
	if err != nil {
		return err
	}
	sum := sha256.New()
	_, err = io.Copy(io.MultiWriter(f, sum), io.LimitReader(got.Body, 200<<20))
	if e := f.Close(); err != nil || e != nil || "sha256:"+hex.EncodeToString(sum.Sum(nil)) != want {
		return errors.New("The download was damaged. Please try again.")
	}
	if exec.Command("tar", "xzf", file, "-C", tmp).Run() != nil || !exists(filepath.Join(tmp, "install.sh")) {
		return errors.New("The download is not complete. Please try again.")
	}
	// In its own session, because the installer stops this helper.
	c := exec.Command("/bin/bash", "-c", `sleep 1; ./install.sh > /dev/null 2>&1; cd / && rm -rf "$0"`, tmp)
	c.Dir = tmp
	c.SysProcAttr = &syscall.SysProcAttr{Setsid: true}
	return c.Start()
}
