package main

import (
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"strings"
	"sync"
	"time"
)

// Better listening and more voices. They are large, so Sagi downloads them only when the owner presses Download.
// Every file has a fixed version and is checked before it is used. start.ps1 and speak/Speak.cs do the same on Windows.

type part struct {
	dir, name, url string
	size           int64
	sum            string
}

const hugging = "https://huggingface.co/"
const parakeet = hugging + "csukuangfj/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8/resolve/47ae16ffe8296c615b38407145d645adf5f9e8c0/"
const omni = hugging + "csukuangfj/sherpa-onnx-omnilingual-asr-1600-languages-300M-ctc-int8-2025-11-12/resolve/6abf1ece20cd2308bdb7d13cd78ec1c44fa4c094/"

const conformer = hugging + "csndhanasekar/sherpa-onnx-indicconformer-te-int8/resolve/638940e6fe0302e50042e865a26d5e45579ebce5/"

var extras = map[string][]part{
	"tl": { // only for Telugu, and much better at it
		{"voice", "tl-tokens.txt", conformer + "tokens.txt", 2963, "02488cdcc1e893b392b1ba24f47508e7b7c64b117be249a0d09c5d8b65ecdfcb"},
		{"voice", "tl-model.int8.onnx", conformer + "model.int8.onnx", 137563720, "076cce7dfc7103d35776323c29cb13422be914d58018f625c08cbb0471683359"},
	},
	"en": {
		{"voice", "en-tokens.txt", parakeet + "tokens.txt", 93939, "d58544679ea4bc6ac563d1f545eb7d474bd6cfa467f0a6e2c1dc1c7d37e3c35d"},
		{"voice", "en-joiner.int8.onnx", parakeet + "joiner.int8.onnx", 6355277, "cbd02f3696e9944970111fb439d9c3fd365a80374565f13f2b9c7007d253fc98"},
		{"voice", "en-decoder.int8.onnx", parakeet + "decoder.int8.onnx", 11845274, "0222a86147299d4dee90edf95b6d13827edb42ad8b7c9cf0b2582f030937c0b5"},
		{"voice", "en-encoder.int8.onnx", parakeet + "encoder.int8.onnx", 653312901, "269c3819b33395c9a85b68afa6378d76cb52ccb2f38cb9e657285c23e0a1ebe8"},
	},
	"te": {
		{"speak", "te.onnx", hugging + "rhasspy/piper-voices/resolve/97f2183611472245675bc257b5849a85ad0e853e/te/te_IN/padmavathi/medium/te_IN-padmavathi-medium.onnx", 63516050, "414aa5960d91ceb6e45bbdf8c27fdc71af09f205130d7be4e99470f3c2cfa57d"},
		{"voice", "te-tokens.txt", omni + "tokens.txt", 86423, "a7a044c52cb29cbe8b0dc1953e92cefd4ca16b0ed968177b6beab21f9a7d0b31"},
		{"voice", "te-model.int8.onnx", omni + "model.int8.onnx", 365352120, "e7c4e54ee4c4c47829cc6667d5d00ed8ea7bef1dcfeef0fce766f77752a2726c"},
	},
}

var (
	extraMu   sync.Mutex
	extraNow  = map[string]string{} // "" or a number while downloading, or "error: ..."
	extraBusy = map[string]bool{}
)

func have(kind string) bool {
	for _, p := range extras[kind] {
		if !exists(sub(p.dir, p.name)) {
			return false
		}
	}
	return len(extras[kind]) > 0
}

func extraState(kind string) string {
	if have(kind) {
		return "ready"
	}
	extraMu.Lock()
	defer extraMu.Unlock()
	if s := extraNow[kind]; s != "" {
		return s
	}
	return "missing"
}

func getExtra(kind string) error {
	list := extras[kind]
	if list == nil {
		return errors.New("Sagi does not know that voice.")
	}
	extraMu.Lock()
	defer extraMu.Unlock()
	if extraBusy[kind] || have(kind) {
		return nil
	}
	extraBusy[kind], extraNow[kind] = true, "0"
	go func() {
		var all, before int64
		for _, p := range list {
			all += p.size
		}
		set := func(s string) { extraMu.Lock(); extraNow[kind] = s; extraMu.Unlock() }
		var err error
		for _, p := range list {
			if !exists(sub(p.dir, p.name)) {
				base := before
				if err = fetchPart(p, func(n int64) { last.Store(time.Now().UnixNano()); set(fmt.Sprint((base + n) * 100 / all)) }); err != nil {
					break
				}
			}
			before += p.size
		}
		extraMu.Lock()
		defer extraMu.Unlock()
		extraBusy[kind] = false
		if err != nil {
			extraNow[kind] = "error: " + err.Error()
		} else {
			delete(extraNow, kind)
		}
	}()
	return nil
}

// Downloads one file. A lost connection continues where it stopped.
func fetchPart(p part, tell func(int64)) error {
	to := sub(p.dir, p.name)
	tmp := to + ".part"
	bad := errors.New("The download stopped. Check your internet connection and try again.")
	for try := 0; try < 6; try++ {
		if try > 0 {
			time.Sleep(time.Duration(try) * 2 * time.Second)
		}
		f, err := os.OpenFile(tmp, os.O_CREATE|os.O_RDWR, 0o644)
		if err != nil {
			return errors.New("Sagi could not save the file.")
		}
		at, _ := f.Seek(0, io.SeekEnd)
		if at < p.size {
			r, _ := http.NewRequest("GET", p.url, nil)
			if at > 0 {
				r.Header.Set("Range", fmt.Sprintf("bytes=%d-", at))
			}
			res, err := http.DefaultClient.Do(r)
			if err != nil {
				f.Close()
				continue
			}
			if res.StatusCode == 200 && at > 0 {
				_ = f.Truncate(0)
				at, _ = f.Seek(0, io.SeekStart)
			}
			if res.StatusCode != 200 && res.StatusCode != 206 {
				res.Body.Close()
				f.Close()
				continue
			}
			buf := make([]byte, 1<<18)
			for at <= p.size {
				n, err := res.Body.Read(buf)
				if n > 0 {
					if _, e := f.Write(buf[:n]); e != nil {
						res.Body.Close()
						f.Close()
						return errors.New("There is not enough free space on this computer.")
					}
					at += int64(n)
					tell(at)
				}
				if err != nil {
					break
				}
			}
			res.Body.Close()
		}
		if at < p.size {
			f.Close()
			continue
		}
		h := sha256.New()
		_, _ = f.Seek(0, io.SeekStart)
		_, _ = io.Copy(h, f)
		if hex.EncodeToString(h.Sum(nil)) != p.sum {
			f.Close()
			_ = os.Remove(tmp)
			continue
		}
		if p.name == "te.onnx" {
			_, err = f.Write(voiceNotes())
		}
		if e := f.Close(); err != nil || e != nil {
			_ = os.Remove(tmp)
			return errors.New("Sagi could not save the file.")
		}
		return os.Rename(tmp, to)
	}
	return bad
}

// The speech engine reads these notes from the end of the voice file. The voice itself does not have them.
func voiceNotes() []byte {
	var out []byte
	for _, kv := range [][2]string{{"model_type", "vits"}, {"comment", "piper"}, {"language", "Telugu"}, {"voice", "te"}, {"has_espeak", "1"}, {"n_speakers", "1"}, {"sample_rate", "22050"}} {
		m := append([]byte{10, byte(len(kv[0]))}, kv[0]...)
		m = append(append(m, 18, byte(len(kv[1]))), kv[1]...)
		out = append(append(out, 114, byte(len(m))), m...)
	}
	return out
}

// Whisper cuts letters of other languages into pieces, and the engine drops the pieces. In this copy of the list each
// piece is written as %XX, and plainText puts the letters together again.
func safeTokens() (string, error) {
	to := sub("voice", "safe-tokens.txt")
	if exists(to) {
		return to, nil
	}
	b, err := os.ReadFile(sub("voice", "small-tokens.txt"))
	if err != nil {
		return "", err
	}
	var out strings.Builder
	for _, l := range strings.Split(strings.TrimSpace(string(b)), "\n") {
		i := strings.LastIndexByte(l, ' ')
		if i < 0 {
			continue
		}
		raw, err := base64.StdEncoding.DecodeString(l[:i])
		if err != nil { // the end mark is a plain "="
			out.WriteString(l + "\n")
			continue
		}
		var s strings.Builder
		for _, c := range raw {
			if c < 128 && c != '%' {
				s.WriteByte(c)
			} else {
				fmt.Fprintf(&s, "%%%02X", c)
			}
		}
		out.WriteString(base64.StdEncoding.EncodeToString([]byte(s.String())) + l[i:] + "\n")
	}
	if err := os.WriteFile(to+".part", []byte(out.String()), 0o644); err != nil {
		return "", err
	}
	return to, os.Rename(to+".part", to)
}

func plainText(s string) string {
	b := make([]byte, 0, len(s))
	for i := 0; i < len(s); i++ {
		if s[i] == '%' && i+2 < len(s) {
			if v, err := hex.DecodeString(s[i+1 : i+3]); err == nil {
				b = append(b, v[0])
				i += 2
				continue
			}
		}
		b = append(b, s[i])
	}
	return strings.ToValidUTF8(string(b), "")
}
