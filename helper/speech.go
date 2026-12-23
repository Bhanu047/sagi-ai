package main

import (
	"bytes"
	"encoding/binary"
	"encoding/json"
	"errors"
	"math"
	"runtime"
	"strings"
	"sync"
	"unicode"
	"unsafe"

	"github.com/ebitengine/purego"
)

// Speech uses the sherpa-onnx library in the speak folder. Models stay loaded, so answers start quickly.

func canHear() bool {
	return exists(sub("voice", "small-encoder.int8.onnx")) && exists(sub("voice", "small-decoder.int8.onnx")) && exists(sub("voice", "small-tokens.txt"))
}
func canSpeak() bool { return exists(sub("speak", "model.onnx")) && exists(sub("speak", "voices.bin")) }

var (
	loadOnce sync.Once
	loadErr  error
	hearMu   sync.Mutex
	sayMu    sync.Mutex
	ears     = map[string]uintptr{} // up to three listeners, so changing the language takes no time
	earsUsed []string
	mouths   = map[string]uintptr{}

	newEars    func(unsafe.Pointer) uintptr
	freeEars   func(uintptr)
	newStream  func(uintptr) uintptr
	freeStream func(uintptr)
	accept     func(uintptr, int32, *float32, int32)
	decode     func(uintptr, uintptr)
	resultJSON func(uintptr) unsafe.Pointer
	newGuess   func(unsafe.Pointer) uintptr
	guessLine  func(uintptr) uintptr
	guessWord  func(uintptr, uintptr) unsafe.Pointer
	freeGuess  func(unsafe.Pointer)
	freeJSON   func(unsafe.Pointer)
	newMouth   func(unsafe.Pointer) uintptr
	generate   func(uintptr, string, int32, float32) unsafe.Pointer
	freeAudio  func(unsafe.Pointer)
)

func load() error {
	loadOnce.Do(func() {
		ext := ".so"
		if runtime.GOOS == "darwin" {
			ext = ".dylib"
		}
		if _, loadErr = purego.Dlopen(sub("speak", "libonnxruntime"+ext), purego.RTLD_NOW|purego.RTLD_GLOBAL); loadErr != nil {
			return
		}
		var lib uintptr
		if lib, loadErr = purego.Dlopen(sub("speak", "libsherpa-onnx-c-api"+ext), purego.RTLD_NOW|purego.RTLD_GLOBAL); loadErr != nil {
			return
		}
		for name, fn := range map[string]any{
			"SherpaOnnxCreateOfflineRecognizer":                         &newEars,
			"SherpaOnnxDestroyOfflineRecognizer":                        &freeEars,
			"SherpaOnnxCreateOfflineStream":                             &newStream,
			"SherpaOnnxDestroyOfflineStream":                            &freeStream,
			"SherpaOnnxAcceptWaveformOffline":                           &accept,
			"SherpaOnnxDecodeOfflineStream":                             &decode,
			"SherpaOnnxGetOfflineStreamResultAsJson":                    &resultJSON,
			"SherpaOnnxDestroyOfflineStreamResultJson":                  &freeJSON,
			"SherpaOnnxCreateSpokenLanguageIdentification":              &newGuess,
			"SherpaOnnxSpokenLanguageIdentificationCreateOfflineStream": &guessLine,
			"SherpaOnnxSpokenLanguageIdentificationCompute":             &guessWord,
			"SherpaOnnxDestroySpokenLanguageIdentificationResult":       &freeGuess,
			"SherpaOnnxCreateOfflineTts":                                &newMouth,
			"SherpaOnnxOfflineTtsGenerate":                              &generate,
			"SherpaOnnxDestroyOfflineTtsGeneratedAudio":                 &freeAudio,
		} {
			purego.RegisterLibFunc(fn, lib, name)
		}
	})
	return loadErr
}

// A C settings block, filled in by position. The positions are those of sherpa-onnx v1.13.0 on 64-bit computers.
type block struct {
	words []uint64
	pin   runtime.Pinner
}

func newBlock(size int) *block { return &block{words: make([]uint64, size/8)} }
func (b *block) at(off int) unsafe.Pointer {
	return unsafe.Add(unsafe.Pointer(&b.words[0]), off)
}
func (b *block) text(off int, s string) {
	c := append([]byte(s), 0)
	b.pin.Pin(&c[0])
	*(*uintptr)(b.at(off)) = uintptr(unsafe.Pointer(&c[0]))
}
func (b *block) num(off int, n int32)    { *(*int32)(b.at(off)) = n }
func (b *block) real(off int, f float32) { *(*float32)(b.at(off)) = f }

func threads() int32 {
	n := runtime.NumCPU() / 2
	if n < 2 {
		n = 2
	}
	if n > 8 {
		n = 8
	}
	return int32(n)
}

func startHearing(lang string) error {
	hearMu.Lock()
	defer hearMu.Unlock()
	if lang == "" { // follow the speaker: get everything ready
		if err := load(); err != nil {
			return err
		}
		if _, err := guess(nil); err != nil {
			return err
		}
		if have("te") {
			if err := hearing("te"); err != nil {
				return err
			}
		}
		lang = "en"
	}
	return hearing(lang)
}

// Follow the speaker. A quick guess says which language it is, and the letters of the Indian listener confirm it.
// speak/Speak.cs does the same on Windows.
const (
	indian = " te kn ml si ta hi ur mr pa ne bn as gu or sd sa "
	europe = " es fr de it pt nl pl ru uk cs sk ro hu bg hr sl da sv fi et lv lt mt el "
)

var before = "en"

func in(list, l string) bool { return l != "" && strings.Contains(list, " "+l+" ") }

func hearAny(wav []byte, lang string) (string, string, error) {
	if !canHear() {
		return "", "", errors.New("the voice files are missing")
	}
	hearMu.Lock()
	defer hearMu.Unlock()
	if lang != "" {
		t, err := hear(wav, lang)
		return t, "", err
	}
	if err := load(); err != nil {
		return "", "", err
	}
	l, err := guess(wav)
	if err != nil {
		return "", "", err
	}
	sec, ind, eu := float64(len(wav)-44)/32000, in(indian, l), in(europe, l)
	short := 2.5
	if l == "en" {
		short = 5
	}
	if have("te") && (ind || sec < short || in(indian, before) && l != "en") {
		t, err := hear(wav, "te")
		if err != nil {
			return "", "", err
		}
		if s := letters(t); s != "" && (ind || s == "te" || s == before) {
			before = s
			return t, s, nil
		}
	}
	if l == "" || sec < 2.5 || ind && l != "te" && l != "hi" && l != "ta" {
		l = "en" // too short to be sure, or Indian English that looks like Bengali
	}
	before = l
	use := l
	if eu && l != "en" && have("en") {
		use = "en"
	}
	t, err := hear(wav, use)
	return t, l, err
}

// "te", "hi" or "ta" when nearly all letters of the text are from that language.
func letters(t string) string {
	te, hi, ta, all := 0, 0, 0, 0
	for _, c := range t {
		switch {
		case c >= 0xC00 && c <= 0xC7F:
			te++
		case c >= 0x900 && c <= 0x97F:
			hi++
		case c >= 0xB80 && c <= 0xBFF:
			ta++
		case !unicode.IsLetter(c):
			continue
		}
		all++
	}
	switch {
	case all < 2:
		return ""
	case te*10 >= all*7:
		return "te"
	case hi*10 >= all*7:
		return "hi"
	case ta*10 >= all*7:
		return "ta"
	}
	return ""
}

var guesser uintptr

// Which language is spoken, as two letters. Without a recording it only gets ready.
func guess(wav []byte) (string, error) {
	if guesser == 0 {
		c := newBlock(40)
		defer c.pin.Unpin()
		c.text(0, sub("voice", "small-encoder.int8.onnx"))
		c.text(8, sub("voice", "small-decoder.int8.onnx"))
		c.num(24, threads())
		c.text(32, "cpu")
		if guesser = newGuess(c.at(0)); guesser == 0 {
			return "", errors.New("Listening could not start.")
		}
	}
	if len(wav) < 48 {
		return "", nil
	}
	f := numbers(wav)
	s := guessLine(guesser)
	defer freeStream(s)
	accept(s, 16000, &f[0], int32(len(f)))
	r := guessWord(guesser, s)
	if r == nil {
		return "en", nil
	}
	defer freeGuess(r)
	p := *(*unsafe.Pointer)(r)
	l := []byte{}
	for i := 0; p != nil && i < 8; i++ {
		b := *(*byte)(unsafe.Add(p, i))
		if b == 0 {
			break
		}
		l = append(l, b)
	}
	return string(l), nil
}

func numbers(wav []byte) []float32 {
	data := wav[44:]
	f := make([]float32, len(data)/2)
	for i := range f {
		f[i] = float32(int16(binary.LittleEndian.Uint16(data[i*2:]))) / 32768
	}
	return f
}

// Which listener is best for a language, from what is on this computer.
func listener(lang string) string {
	if (lang == "en" || lang == "es") && have("en") {
		return "parakeet"
	}
	if (lang == "te" || lang == "hi" || lang == "ta") && have("te") {
		return "omni"
	}
	return "whisper " + lang
}

func hearing(lang string) error {
	kind := listener(lang)
	for i, k := range earsUsed {
		if k == kind {
			earsUsed = append(append(earsUsed[:i:i], earsUsed[i+1:]...), k)
			return nil
		}
	}
	if err := load(); err != nil {
		return err
	}
	c := newBlock(608)
	defer c.pin.Unpin()
	c.num(0, 16000)
	c.num(4, 80)
	c.num(112, threads())
	c.text(120, "cpu")
	c.text(528, "greedy_search")
	switch kind {
	case "parakeet":
		c.text(8, sub("voice", "en-encoder.int8.onnx"))
		c.text(16, sub("voice", "en-decoder.int8.onnx"))
		c.text(24, sub("voice", "en-joiner.int8.onnx"))
		c.text(104, sub("voice", "en-tokens.txt"))
		c.text(128, "nemo_transducer")
	case "omni":
		c.text(304, sub("voice", "te-model.int8.onnx"))
		c.text(104, sub("voice", "te-tokens.txt"))
	default:
		tokens, err := safeTokens()
		if err != nil {
			return err
		}
		c.text(48, sub("voice", "small-encoder.int8.onnx"))
		c.text(56, sub("voice", "small-decoder.int8.onnx"))
		c.text(64, lang)
		c.text(72, "transcribe")
		c.num(80, 300)
		c.text(104, tokens)
	}
	made := newEars(c.at(0))
	if made == 0 {
		return errors.New("Listening could not start.")
	}
	if len(earsUsed) > 2 {
		freeEars(ears[earsUsed[0]])
		delete(ears, earsUsed[0])
		earsUsed = earsUsed[1:]
	}
	ears[kind], earsUsed = made, append(earsUsed, kind)
	return nil
}

// Takes the WAV file the page makes (16-bit, 16 kHz, one channel) and returns the words.
func hear(wav []byte, lang string) (string, error) {
	if err := hearing(lang); err != nil {
		return "", err
	}
	f := numbers(wav)
	if len(f) == 0 {
		return "", nil
	}
	kind := listener(lang)
	if room := 29*16000 - len(f); lang != "en" && strings.HasPrefix(kind, "whisper") && room > 0 {
		f = append(f, make([]float32, min(room, 14*16000))...) // Whisper writes long sentences only when it has time for them
	}
	who := ears[kind]
	s := newStream(who)
	defer freeStream(s)
	accept(s, 16000, &f[0], int32(len(f)))
	decode(who, s)
	p := resultJSON(s)
	if p == nil {
		return "", errors.New("no result")
	}
	defer freeJSON(p)
	n := 0
	for *(*byte)(unsafe.Add(p, n)) != 0 {
		n++
	}
	var out struct{ Text string }
	if err := json.Unmarshal(unsafe.Slice((*byte)(p), n), &out); err != nil {
		return "", err
	}
	if strings.HasPrefix(kind, "whisper") {
		return plainText(out.Text), nil
	}
	return out.Text, nil
}

// Speaks the text and returns a complete WAV file.
func say(text string, voice int, speed float32, lang string) ([]byte, error) {
	if !canSpeak() {
		return nil, errors.New("the voice files are missing")
	}
	sayMu.Lock()
	defer sayMu.Unlock()
	if !in(" hi es fr it pt ", lang) && (lang != "te" || !have("te")) {
		lang = "en"
	}
	mouth := mouths[lang]
	if mouth == 0 {
		if err := load(); err != nil {
			return nil, err
		}
		c := newBlock(448)
		defer c.pin.Unpin()
		if lang == "te" {
			c.text(0, sub("speak", "te.onnx"))
			c.text(16, sub("speak", "te-tokens.txt"))
			c.text(24, sub("speak", "espeak-ng-data"))
			c.real(32, 0.667)
			c.real(36, 0.8)
			c.real(40, 1)
		} else {
			c.text(128, sub("speak", "model.onnx"))
			c.text(136, sub("speak", "voices.bin"))
			c.text(144, sub("speak", "tokens.txt"))
			c.text(152, sub("speak", "espeak-ng-data"))
			c.real(160, 1)
			if lang == "pt" {
				c.text(184, "pt-br")
			} else if lang != "en" {
				c.text(184, lang)
			} else {
				c.text(176, sub("speak", "lexicon-us-en.txt")+","+sub("speak", "lexicon-zh.txt"))
			}
		}
		c.num(56, threads())
		c.text(64, "cpu")
		c.num(424, 1)
		c.real(440, 0.2)
		if mouth = newMouth(c.at(0)); mouth == 0 {
			return nil, errors.New("The voice could not start.")
		}
		mouths[lang] = mouth
	}
	a := generate(mouth, strings.ReplaceAll(text, "\x00", ""), int32(voice), speed)
	if a == nil {
		return nil, errors.New("The voice made no sound.")
	}
	defer freeAudio(a)
	n, rate := int(*(*int32)(unsafe.Add(a, 8))), uint32(*(*int32)(unsafe.Add(a, 12)))
	var out bytes.Buffer
	w := func(v any) { _ = binary.Write(&out, binary.LittleEndian, v) }
	out.WriteString("RIFF")
	w(uint32(36 + n*2))
	out.WriteString("WAVEfmt ")
	w(uint32(16))
	w([]uint16{1, 1})
	w([]uint32{rate, rate * 2})
	w([]uint16{2, 16})
	out.WriteString("data")
	w(uint32(n * 2))
	if n > 0 {
		pcm := make([]int16, n)
		for i, x := range unsafe.Slice(*(**float32)(a), n) {
			pcm[i] = int16(math.Max(-1, math.Min(1, float64(x))) * 32767)
		}
		w(pcm)
	}
	return out.Bytes(), nil
}
