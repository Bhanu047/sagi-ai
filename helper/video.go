package main

// The spoken words of a YouTube video, and saving free pictures.

import (
	"bytes"
	"encoding/json"
	"errors"
	"html"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"
)

var (
	videoRe  = regexp.MustCompile(`^[\w-]{11}$`)
	tubeKey  = regexp.MustCompile(`"INNERTUBE_API_KEY":\s*"([\w-]+)"`)
	spoken   = regexp.MustCompile(`<text start="([\d.]+)"[^>]*>([\s\S]*?)</text>`)
	tags     = regexp.MustCompile(`<[^>]+>`)
	pictures = regexp.MustCompile(`(?i)^\.(jpe?g|png|webp|gif)$`)
	badName  = regexp.MustCompile(`[^\p{L}\p{M}\p{N} _-]+`)
)

const chrome = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36"

// videoHostAllowed keeps YouTube and Wikimedia requests on their own sites, also after redirects.
func videoHostAllowed(host string) bool {
	h := strings.ToLower(strings.TrimSuffix(strings.TrimSpace(host), "."))
	return h == "youtube.com" || strings.HasSuffix(h, ".youtube.com") || h == "wikimedia.org" || strings.HasSuffix(h, ".wikimedia.org")
}

func videoRedirectPolicy(r *http.Request, via []*http.Request) error {
	if len(via) >= 4 {
		return errors.New("Too many redirects.")
	}
	if r.URL.Scheme != "https" || r.URL.User != nil || !videoHostAllowed(r.URL.Hostname()) {
		return errors.New("The website tried to send Sagi to an unsafe address.")
	}
	return nil
}

func fetch(u, post, agent string, limit int64) ([]byte, error) {
	method, body := "GET", io.Reader(nil)
	if post != "" {
		method, body = "POST", bytes.NewReader([]byte(post))
	}
	r, err := http.NewRequest(method, u, body)
	if err != nil {
		return nil, err
	}
	r.Header.Set("User-Agent", agent)
	r.Header.Set("Accept-Language", "en")
	r.Header.Set("Cookie", "SOCS=CAI")
	if post != "" {
		r.Header.Set("Content-Type", "application/json")
	}
	// Public internet only, no system proxy, and redirects stay on the same site.
	res, err := (&http.Client{Timeout: 20 * time.Second, Transport: ecoTransport("", false), CheckRedirect: videoRedirectPolicy}).Do(r)
	if err != nil {
		return nil, err
	}
	defer res.Body.Close()
	b, err := io.ReadAll(io.LimitReader(res.Body, limit+1))
	if err == nil && (res.StatusCode != 200 || int64(len(b)) > limit) {
		err = errors.New(res.Status)
	}
	return b, err
}

func words1(xml string) [][2]any {
	l := [][2]any{}
	for _, m := range spoken.FindAllStringSubmatch(xml, -1) {
		at, _ := strconv.ParseFloat(m[1], 64)
		t := strings.TrimSpace(strings.ReplaceAll(html.UnescapeString(tags.ReplaceAllString(html.UnescapeString(m[2]), "")), "\n", " "))
		if t != "" {
			l = append(l, [2]any{int(at), t})
		}
	}
	return l
}

func captions(id string) ([]byte, error) {
	if !videoRe.MatchString(id) {
		return nil, errors.New("Which video?")
	}
	page, err := fetch("https://www.youtube.com/watch?v="+id, "", chrome, 16<<20)
	if err != nil {
		return nil, errors.New("YouTube could not be reached. Check your internet connection.")
	}
	u := "https://www.youtube.com/youtubei/v1/player"
	if k := tubeKey.FindSubmatch(page); k != nil {
		u += "?key=" + string(k[1])
	}
	b, err := fetch(u, `{"context":{"client":{"clientName":"ANDROID","clientVersion":"20.10.38"}},"videoId":"`+id+`"}`, "com.google.android.youtube/20.10.38 (Linux; U; Android 14)", 16<<20)
	if err != nil {
		return nil, errors.New("YouTube could not be reached. Check your internet connection.")
	}
	type track struct {
		BaseURL, LanguageCode, Kind string
	}
	var v struct {
		VideoDetails      struct{ Title, Author, LengthSeconds string }
		PlayabilityStatus struct{ Status string }
		Captions          struct {
			PlayerCaptionsTracklistRenderer struct{ CaptionTracks []track }
		}
	}
	_ = json.Unmarshal(b, &v)
	l := v.Captions.PlayerCaptionsTracklistRenderer.CaptionTracks
	if len(l) == 0 {
		if s := v.PlayabilityStatus.Status; s != "OK" && s != "" {
			return nil, errors.New("YouTube does not let Sagi read this video right now.")
		}
		return nil, errors.New("This video has no captions, so Sagi cannot know what is said in it.")
	}
	// Captions written by people are better than automatic ones, and English is best understood.
	rank := func(t track) int {
		n := 0
		if t.Kind != "asr" {
			n += 2
		}
		if strings.HasPrefix(t.LanguageCode, "en") {
			n++
		}
		return n
	}
	sort.SliceStable(l, func(i, j int) bool { return rank(l[i]) > rank(l[j]) })
	fail := errors.New("YouTube did not give the words of this video.")
	base, _ := url.Parse("https://www.youtube.com")
	t, err := base.Parse(strings.ReplaceAll(l[0].BaseURL, "&fmt=srv3", ""))
	if err != nil || t.Scheme != "https" || !strings.HasSuffix(t.Hostname(), ".youtube.com") {
		return nil, fail
	}
	x, err := fetch(t.String(), "", chrome, 16<<20)
	lines := words1(string(x))
	if err != nil || len(lines) == 0 {
		return nil, fail
	}
	secs, _ := strconv.Atoi(v.VideoDetails.LengthSeconds)
	return json.Marshal(map[string]any{"title": v.VideoDetails.Title, "by": v.VideoDetails.Author, "seconds": secs, "lang": l[0].LanguageCode, "lines": lines})
}

func savePicture(address, name string) ([]byte, error) {
	u, err := url.Parse(address)
	if err != nil || u.Scheme != "https" || !strings.HasSuffix(u.Host, ".wikimedia.org") {
		return nil, errors.New("Sagi saves pictures from Wikimedia only.")
	}
	e := strings.ToLower(filepath.Ext(u.Path))
	if !pictures.MatchString(e) {
		return nil, errors.New("That is not a picture.")
	}
	n := strings.TrimSpace(badName.ReplaceAllString(name, " "))
	if r := []rune(n); len(r) > 60 {
		n = strings.TrimSpace(string(r[:60]))
	}
	if n == "" {
		n = "Picture"
	}
	b, err := fetch(u.String(), "", "SagiAI/2 (https://github.com/Bhanu047/sagi-ai)", 25_000_000)
	if err != nil {
		return nil, errors.New("The picture could not be downloaded.")
	}
	home, _ := os.UserHomeDir()
	d := filepath.Join(home, "Pictures", "Sagi")
	if err = os.MkdirAll(d, 0o755); err != nil {
		return nil, err
	}
	f := filepath.Join(d, n+e)
	for i := 2; exists(f); i++ {
		f = filepath.Join(d, n+" "+strconv.Itoa(i)+e)
	}
	if err = os.WriteFile(f, b, 0o644); err != nil {
		return nil, err
	}
	return json.Marshal(map[string]any{"ok": true, "path": f})
}
