package main

import (
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"net"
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
	// Tells voices apart (3D-Speaker CAM++, Apache 2.0).
	"me": {{"voice", "me.onnx", hugging + "csukuangfj/speaker-embedding-models/resolve/3b5eb92b942ace929e479b6987108d291438547f/3dspeaker_speech_campplus_sv_en_voxceleb_16k.onnx", 29596979, "98daf9bcf1c8abf3db374fec4c27a5eda7c58705bb3f180d057b085a72a88bb5"}},
	// Better listening for Indian languages (AI4Bharat IndicConformer).
	"rq": {
		{"voice", "rq-tokens.txt", hugging + "parismitaglobalsolutions/indicconformer-sherpa-onnx/resolve/9721eb71eea141fae0982cfcdb9dd2e3d4953c4a/tokens.txt", 67605, "ee60967630213f31951817ac8b402b92ec18cce80718a24a49b388e56672dfb2"},
		{"voice", "rq-model.int8.onnx", hugging + "parismitaglobalsolutions/indicconformer-sherpa-onnx/resolve/9721eb71eea141fae0982cfcdb9dd2e3d4953c4a/mr/model.int8.onnx", 197595593, "1ea81e55c4b9b12624c9d02a5b9c1b6f7c871c78a55ff52d333f81cb5136eaf2"},
	},
	"bq": {
		{"voice", "bq-tokens.txt", hugging + "parismitaglobalsolutions/indicconformer-sherpa-onnx/resolve/9721eb71eea141fae0982cfcdb9dd2e3d4953c4a/tokens.txt", 67605, "ee60967630213f31951817ac8b402b92ec18cce80718a24a49b388e56672dfb2"},
		{"voice", "bq-model.int8.onnx", hugging + "parismitaglobalsolutions/indicconformer-sherpa-onnx/resolve/9721eb71eea141fae0982cfcdb9dd2e3d4953c4a/bn/model.int8.onnx", 197595578, "e9120a534f69df065314be468bf15579f1b92a4cd8c07ad119b80b69244718a8"},
	},
	"pq": {
		{"voice", "pq-tokens.txt", hugging + "parismitaglobalsolutions/indicconformer-sherpa-onnx/resolve/9721eb71eea141fae0982cfcdb9dd2e3d4953c4a/tokens.txt", 67605, "ee60967630213f31951817ac8b402b92ec18cce80718a24a49b388e56672dfb2"},
		{"voice", "pq-model.int8.onnx", hugging + "parismitaglobalsolutions/indicconformer-sherpa-onnx/resolve/9721eb71eea141fae0982cfcdb9dd2e3d4953c4a/pa/model.int8.onnx", 197595548, "ccd02e5ae7e71b6719de517c2819ce570247c1d9e79b3348e76cfd5eb3e5dbbc"},
	},
	"gq": {
		{"voice", "gq-tokens.txt", hugging + "parismitaglobalsolutions/indicconformer-sherpa-onnx/resolve/9721eb71eea141fae0982cfcdb9dd2e3d4953c4a/tokens.txt", 67605, "ee60967630213f31951817ac8b402b92ec18cce80718a24a49b388e56672dfb2"},
		{"voice", "gq-model.int8.onnx", hugging + "parismitaglobalsolutions/indicconformer-sherpa-onnx/resolve/9721eb71eea141fae0982cfcdb9dd2e3d4953c4a/gu/model.int8.onnx", 197595461, "822ed7f0b809bbd479275bf91c913d05564b88c0d082bbcba2f37999b88cb598"},
	},
	"hq": {
		{"voice", "hq-tokens.txt", hugging + "parismitaglobalsolutions/indicconformer-sherpa-onnx/resolve/9721eb71eea141fae0982cfcdb9dd2e3d4953c4a/tokens.txt", 67605, "ee60967630213f31951817ac8b402b92ec18cce80718a24a49b388e56672dfb2"},
		{"voice", "hq-model.int8.onnx", hugging + "parismitaglobalsolutions/indicconformer-sherpa-onnx/resolve/9721eb71eea141fae0982cfcdb9dd2e3d4953c4a/hi/model.int8.onnx", 197595593, "915c71e04dd7e5378a4057fdebb252b3a587188e4e99db6d7ce0909ad5ad05fa"},
	},
	"tq": {
		{"voice", "tq-tokens.txt", hugging + "csndhanasekar/sherpa-onnx-indicconformer-ta-int8/resolve/a41ba03ed8e489eda5e108cb49099b7c9cf83e8b/tokens.txt", 3299, "61c6ad5e1d4b28ebbd38853209cf169bdc4dcd62cc32d9ec5185f3530371636d"},
		{"voice", "tq-model.int8.onnx", hugging + "csndhanasekar/sherpa-onnx-indicconformer-ta-int8/resolve/a41ba03ed8e489eda5e108cb49099b7c9cf83e8b/model.int8.onnx", 137563718, "dfedd42ca1a143fa0f08808b6b5d8f03d1a86e904d68375b335e39417128c0de"},
	},
	// Indian languages (AI4Bharat, CC BY 4.0) and one voice each for more languages of the world (Piper).
	"in": {
		{"speak", "in-tokens.txt", hugging + "MatiasLin/sherpa-onnx-vits-rasa-13/resolve/b5afd4e991e3bdd6195528de650e2ed219d47506/tokens.txt", 9556, "32ad56b2533484ccd61f8c783cc32b1f90ae06e65469476548c2f832eb6d3a9c"},
		{"speak", "in.onnx", hugging + "MatiasLin/sherpa-onnx-vits-rasa-13/resolve/b5afd4e991e3bdd6195528de650e2ed219d47506/model.onnx", 123338635, "4473f8d0b6f738196c1626bbf337cda99b34749b638bb7234c4cb8e1992bf804"},
	},
	"de": {
		{"speak", "de-tokens.txt", hugging + "csukuangfj/vits-piper-de_DE-thorsten-medium/resolve/da8bed7888b27d17e1aa8fbd53e6703ab939583a/tokens.txt", 907, "2619c1a9de1bcf928162f40c583caf39368cfd6b2340c7bcad51dc634411ec36"},
		{"speak", "de.onnx", hugging + "csukuangfj/vits-piper-de_DE-thorsten-medium/resolve/da8bed7888b27d17e1aa8fbd53e6703ab939583a/de_DE-thorsten-medium.onnx", 63201421, "1c305abe13dda2f50a9783da3e7645396833cdf2d09f24fa9a823c91293d65a6"},
	},
	"fr": {
		{"speak", "fr-tokens.txt", hugging + "csukuangfj/vits-piper-fr_FR-siwis-medium/resolve/6b956227093bc8f9c05e5549508c4a510e97ef26/tokens.txt", 921, "87c8ef66eae5473ed0cc0366b3964c736ca6c5f676c979522ea31234e47430b9"},
		{"speak", "fr.onnx", hugging + "csukuangfj/vits-piper-fr_FR-siwis-medium/resolve/6b956227093bc8f9c05e5549508c4a510e97ef26/fr_FR-siwis-medium.onnx", 63201421, "830f55d861ce7c8a442fd5593890ff5ee50c9d5efd4c4f42d24d537fe46d2d52"},
	},
	"es": {
		{"speak", "es-tokens.txt", hugging + "csukuangfj/vits-piper-es_MX-claude-high/resolve/802b53b82c60d3de4f8b965314ac99bbec2499b0/tokens.txt", 940, "ef3a7e4a8d1af0c9d4dc45aaae1a6242ebe24a7ed6f3d025a49eb29682784c6d"},
		{"speak", "es.onnx", hugging + "csukuangfj/vits-piper-es_MX-claude-high/resolve/802b53b82c60d3de4f8b965314ac99bbec2499b0/es_MX-claude-high.onnx", 63122441, "f5eceb904655a60141037d957f21e6257efa93b8c8b7b818c0c57396217bcb1c"},
	},
	"pt": {
		{"speak", "pt-tokens.txt", hugging + "csukuangfj/vits-piper-pt_BR-faber-medium/resolve/4f385076a8f9d5bc7b4cd9fea4dc77e6e8ca8167/tokens.txt", 907, "2619c1a9de1bcf928162f40c583caf39368cfd6b2340c7bcad51dc634411ec36"},
		{"speak", "pt.onnx", hugging + "csukuangfj/vits-piper-pt_BR-faber-medium/resolve/4f385076a8f9d5bc7b4cd9fea4dc77e6e8ca8167/pt_BR-faber-medium.onnx", 63201428, "39fb6b580d6d40a3230b7a9d0851d282074537b9694892b5b3cd90ff87c6cbb3"},
	},
	"nl": {
		{"speak", "nl-tokens.txt", hugging + "csukuangfj/vits-piper-nl_BE-nathalie-medium/resolve/1356793b677b4effa325817d758902c88d775709/tokens.txt", 921, "87c8ef66eae5473ed0cc0366b3964c736ca6c5f676c979522ea31234e47430b9"},
		{"speak", "nl.onnx", hugging + "csukuangfj/vits-piper-nl_BE-nathalie-medium/resolve/1356793b677b4effa325817d758902c88d775709/nl_BE-nathalie-medium.onnx", 63201420, "d6901ce5548dc4ca2d7f42fd5e53647fdd790b5b6a4350aa8b4e24adc3e903dc"},
	},
	"pl": {
		{"speak", "pl-tokens.txt", hugging + "csukuangfj/vits-piper-pl_PL-gosia-medium/resolve/bdee685fb766e9f9c97caa75094f9a3d13441521/tokens.txt", 907, "2619c1a9de1bcf928162f40c583caf39368cfd6b2340c7bcad51dc634411ec36"},
		{"speak", "pl.onnx", hugging + "csukuangfj/vits-piper-pl_PL-gosia-medium/resolve/bdee685fb766e9f9c97caa75094f9a3d13441521/pl_PL-gosia-medium.onnx", 63201421, "6e02e04a26ff2a96fe5780dad58df0d5249177ba96a6bbe1fe2ba5a6714d17e4"},
	},
	"cs": {
		{"speak", "cs-tokens.txt", hugging + "csukuangfj/vits-piper-cs_CZ-jirka-medium/resolve/14061e2f0c1b212be50bc32445e77b490c041ef4/tokens.txt", 954, "620e1aecf1a68fea3ba5850d137b0138fa2037c9b372dad13b95a2a215d0849a"},
		{"speak", "cs.onnx", hugging + "csukuangfj/vits-piper-cs_CZ-jirka-medium/resolve/14061e2f0c1b212be50bc32445e77b490c041ef4/cs_CZ-jirka-medium.onnx", 63201422, "d41a2b0a0d488c5796b8eed3403155ee0556b7642268111f655334df97e918b8"},
	},
	"sv": {
		{"speak", "sv-tokens.txt", hugging + "csukuangfj/vits-piper-sv_SE-nst-medium/resolve/04df2eea5794c14b235bb25f35f69bf4f7d5592d/tokens.txt", 763, "42d1a69ed2b91a51928a711aa228ed9f3dc021c6d359a3e9c4f37eb1d20f80bd"},
		{"speak", "sv.onnx", hugging + "csukuangfj/vits-piper-sv_SE-nst-medium/resolve/04df2eea5794c14b235bb25f35f69bf4f7d5592d/sv_SE-nst-medium.onnx", 63104654, "61dd6f6a45801fb51117a74cff17957428d7156d747b163fa1fbb9c1df26278d"},
	},
	"ro": {
		{"speak", "ro-tokens.txt", hugging + "csukuangfj/vits-piper-ro_RO-mihai-medium/resolve/b7955c4f2151846c863e197689ec2bcb74b1de8d/tokens.txt", 921, "87c8ef66eae5473ed0cc0366b3964c736ca6c5f676c979522ea31234e47430b9"},
		{"speak", "ro.onnx", hugging + "csukuangfj/vits-piper-ro_RO-mihai-medium/resolve/b7955c4f2151846c863e197689ec2bcb74b1de8d/ro_RO-mihai-medium.onnx", 63201423, "bbeedb8a14a28a089c5bc47e689dc6053c6190abbd00d591033de0f4ed6eae8b"},
	},
	"vi": {
		{"speak", "vi-tokens.txt", hugging + "csukuangfj/vits-piper-vi_VN-vais1000-medium/resolve/3d92898cf942406c23330da466a831d3d923c2a2/tokens.txt", 921, "87c8ef66eae5473ed0cc0366b3964c736ca6c5f676c979522ea31234e47430b9"},
		{"speak", "vi.onnx", hugging + "csukuangfj/vits-piper-vi_VN-vais1000-medium/resolve/3d92898cf942406c23330da466a831d3d923c2a2/vi_VN-vais1000-medium.onnx", 63201425, "7264e130a2f2e62c2dd586e3790ba054b669f9f72a2bdb2c0d60207136611576"},
	},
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

// Large downloads get timeouts on connecting and waiting for the answer, but not a short total limit.
var extraClient = &http.Client{
	Timeout: 60 * time.Minute,
	Transport: &http.Transport{
		DialContext:           (&net.Dialer{Timeout: 15 * time.Second}).DialContext,
		TLSHandshakeTimeout:   15 * time.Second,
		ResponseHeaderTimeout: 30 * time.Second,
		IdleConnTimeout:       60 * time.Second,
	},
}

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
		var err error
		set := func(s string) { extraMu.Lock(); extraNow[kind] = s; extraMu.Unlock() }
		// The busy flag is always cleared, also after a panic or an early error.
		defer func() {
			if p := recover(); p != nil {
				err = errors.New("The download stopped.")
			}
			extraMu.Lock()
			extraBusy[kind] = false
			if err != nil {
				extraNow[kind] = "error: " + err.Error()
			} else {
				delete(extraNow, kind)
			}
			extraMu.Unlock()
		}()
		var all, before int64
		for _, p := range list {
			all += p.size
		}
		for _, p := range list {
			if !exists(sub(p.dir, p.name)) {
				base := before
				if err = fetchPart(p, func(n int64) { last.Store(time.Now().UnixNano()); set(fmt.Sprint((base + n) * 100 / all)) }); err != nil {
					return
				}
			}
			before += p.size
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
			res, err := extraClient.Do(r)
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
		if p.name == "in.onnx" {
			_, err = f.Write(calmVoice())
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

// The Indian voice wants to know its mood, but the speech engine does not send one. So the mood "talking" (4) is added to the
// end of the file as a fixed value.
func calmVoice() []byte {
	n := "emotion_id"
	t := append([]byte{8, 1, 16, 7, 56, 4, 66, byte(len(n))}, n...)
	g := append([]byte{42, byte(len(t))}, t...)
	return append([]byte{58, byte(len(g))}, g...)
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
