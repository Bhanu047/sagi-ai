package main

import (
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"time"
)

var videoID = regexp.MustCompile(`^\{"videoId":"([\w-]{11})"`)
var videoTitle = regexp.MustCompile(`"title":\{"runs":\[\{"text":("(?:[^"\\]|\\.)*")`)

// The videos that YouTube finds for these words.
func songs(words string) ([]byte, error) {
	if strings.TrimSpace(words) == "" || len(words) > 600 {
		return nil, errors.New("Which song?")
	}
	fail := errors.New("YouTube could not be reached. Check your internet connection.")
	r, err := http.NewRequest("GET", "https://www.youtube.com/results?sp=EgIQAQ%3D%3D&hl=en&search_query="+url.QueryEscape(words), nil)
	if err != nil {
		return nil, fail
	}
	r.Header.Set("User-Agent", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36")
	r.Header.Set("Accept-Language", "en")
	r.Header.Set("Cookie", "SOCS=CAI")
	web := http.Client{Timeout: 12 * time.Second}
	res, err := web.Do(r)
	if err != nil {
		return nil, fail
	}
	defer res.Body.Close()
	b, err := io.ReadAll(io.LimitReader(res.Body, 16<<20))
	if err != nil || res.StatusCode != 200 {
		return nil, fail
	}
	return json.Marshal(map[string]any{"items": pickVideos(string(b))})
}

func pickVideos(page string) []map[string]string {
	list, had := []map[string]string{}, map[string]bool{}
	for i, p := range strings.Split(page, `"videoRenderer":`) {
		id := videoID.FindStringSubmatch(p)
		if i == 0 || id == nil || had[id[1]] {
			continue
		}
		had[id[1]] = true
		title := "a video"
		if m := videoTitle.FindStringSubmatch(p); m != nil {
			_ = json.Unmarshal([]byte(m[1]), &title)
		}
		if t := []rune(title); len(t) > 120 {
			title = string(t[:120])
		}
		if list = append(list, map[string]string{"id": id[1], "title": title}); len(list) == 10 {
			break
		}
	}
	return list
}
