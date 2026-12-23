package main

import "testing"

func TestPickVideos(t *testing.T) {
	l := pickVideos(`x "videoRenderer":{"videoId":"abcdefghi-1","thumbnail":{},"title":{"runs":[{"text":"Krishna \"Maya\" \u0026 more"}]}} "videoRenderer":{"videoId":"abcdefghi-1"} "videoRenderer":{"videoId":"bad"} "videoRenderer":{"videoId":"abcdefghi_2"}`)
	if len(l) != 2 || l[0]["title"] != `Krishna "Maya" & more` || l[1]["id"] != "abcdefghi_2" || l[1]["title"] != "a video" {
		t.Fatal(l)
	}
}
