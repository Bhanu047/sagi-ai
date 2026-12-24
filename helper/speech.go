package main

import (
	"bytes"
	"encoding/binary"
	"encoding/json"
	"errors"
	"math"
	"os"
	"regexp"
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
			"SherpaOnnxCreateSpeakerEmbeddingExtractor":                 &newWho,
			"SherpaOnnxSpeakerEmbeddingExtractorDim":                    &whoSize,
			"SherpaOnnxSpeakerEmbeddingExtractorCreateStream":           &whoLine,
			"SherpaOnnxOnlineStreamAcceptWaveform":                      &lineTake,
			"SherpaOnnxOnlineStreamInputFinished":                       &lineEnd,
			"SherpaOnnxDestroyOnlineStream":                             &freeLine,
			"SherpaOnnxSpeakerEmbeddingExtractorIsReady":                &whoReady,
			"SherpaOnnxSpeakerEmbeddingExtractorComputeEmbedding":       &whoIs,
			"SherpaOnnxSpeakerEmbeddingExtractorDestroyEmbedding":       &freeWhoIs,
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
		if have("tl") {
			if err := hearing("tl"); err != nil {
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

var (
	blocks  = []string{"hi", "bn", "pa", "gu", "or", "ta", "te", "kn", "ml"} // in the order of their letters, from U+0900 on
	word    = regexp.MustCompile(`\p{L}+(?:'[a-z]+)?|\d+`)
	english map[string]bool
)

func in(list, l string) bool { return l != "" && strings.Contains(list, " "+l+" ") }

func hearAny(wav []byte, lang, near string) (string, string, error) {
	if !canHear() {
		return "", "", errors.New("the voice files are missing")
	}
	hearMu.Lock()
	defer hearMu.Unlock()
	// "te,kn": the owner's own language first, then others that they also speak.
	near, also, _ := strings.Cut(near, ",")
	if k := ownEar[lang]; k != "" && have(k) {
		t, err := hear(quiet(wav), k)
		return t, "", err
	}
	if lang != "" {
		if listener(lang) == "omni" && len(wav) < 192044 {
			wav = quiet(wav)
		}
		t, err := hear(wav, lang)
		if listener(lang) == "omni" {
			t = turn(t, lang)
		}
		return t, "", err
	}
	if err := load(); err != nil {
		return "", "", err
	}
	l, err := guess(wav)
	if err != nil {
		return "", "", err
	}
	// The guess is often wrong for short sentences, so there the words themselves decide: real English words, or clean
	// letters of an Indian language.
	sec, ind, eu := float64(len(wav)-44)/32000, in(indian, l), in(europe, l)
	few := sec < 6
	if have("te") && (ind || few) {
		real, k, n, p, tried, mute := l == "en", 0.0, 0, "", false, false
		if real {
			k = 1
		}
		if few && have("en") {
			if p, err = hear(wav, "en"); err != nil {
				return "", "", err
			}
			tried = true
			k, n = known(p)
			real = k >= 0.75 && n > 0
			// "Ye bare": real words, but nobody says that. A short sentence needs an everyday word, or the sound of English.
			if real && near != "" && n < 7 && l != "en" && !everyday(p) {
				real, k = false, 0
			}
			// Clear English: no other listener has to hear it too. That saves a second or more.
			if l == "en" && k >= 0.85 && n >= 3 && everydays(p) >= 2 {
				return p, "en", nil
			}
			if n == 0 && !ind {
				if p, err = hear(quiet(wav), "en"); err != nil {
					return "", "", err
				}
				k, real = 1, true
				// Nothing in English is not always silence: it can be a sentence in the owner's own language.
				if _, m := known(p); m == 0 && near != "" {
					k, real, mute = 0, false, true
				}
			}
			if real && n > 1 && !ind && near == "" {
				if !eu {
					l = "en"
				}
				return p, l, nil
			}
		}
		w := wav
		if few {
			w = quiet(wav)
		}
		t, err := hear(w, "te")
		if err != nil {
			return "", "", err
		}
		all, top, pure := letters(t)
		if mute && (all < 0.9 || len(strings.Fields(t)) < 2) {
			return p, "en", nil
		}
		// "Tamila Pesse": no English words, and the Indian listener wrote Latin letters. The Telugu listener always writes
		// what it hears, and that shows whether it was an Indian language.
		if all < 0.3 && near != "" && k <= 0.5 && n > 0 && have("tl") {
			if u, e := hear(quiet(wav), "tl"); e == nil && spokenWords(u, near) != "" {
				t = u
				all, top, pure = letters(t)
			}
		}
		// Somebody who mostly speaks Telugu can say a sentence in Hindi, Tamil or Kannada. Then the small words tell it:
		// "kya" and "pesu" are never Telugu. "I do walleya cinema" is not English either: an unknown word, hardly an
		// everyday one, and a small word of the owner's own language.
		if other, clear := smallTalk(t, near); near != "" && !(other == "hi" && in(" pa gu bn or ", near)) && other != "" && (clear || k < 0.75 && other != near || other == near && k < 0.85 && n > 0 && all >= 0.9 && everydays(p) < 2) {
			if e := ownEar[other]; e != "" && have(e) {
				t, err = hear(quiet(wav), e)
				return t, other, err
			}
			return turn(t, other), other, nil
		}
		if pure >= 0.9 && top != near && in(" "+strings.ReplaceAll(also, ",", " ")+" ", top) {
			if e := ownEar[top]; e != "" && have(e) {
				t, err = hear(quiet(wav), e)
				return t, top, err
			}
			return t, top, nil
		}
		if pure >= 0.9 && (ind || top == near) || !real && (ind && all >= 0.5 || all >= 0.6 || near != "" && k <= 0.5 && all >= 0.3) {
			to := "hi"
			switch {
			// Long old Telugu words look like Malayalam. The owner's own language wins, unless the sound and the letters
			// both say another one.
			case near != "" && (few || l != top || pure < 0.9 || in(" te kn ml ", near) && in(" te kn ml ", top)):
				to = near
			case !few || l == top:
				to = top
			case in(" te kn ml ", top):
				to = "te"
			case top == "ta":
				to = "ta"
			}
			if e := ownEar[to]; e != "" && have(e) {
				if t, err = hear(quiet(wav), e); err != nil {
					return t, to, err
				}
				// A second look at what this listener wrote: "tamila pesu" in Telugu letters is still Tamil.
				if other := spokenWords(t, to); near != "" && other != "" && other != to && !(other == "hi" && in(" pa gu bn or ", to)) {
					if e = ownEar[other]; e != "" && have(e) {
						t, err = hear(quiet(wav), e)
						return t, other, err
					}
					return turn(t, other), other, nil
				}
				return t, to, nil
			}
			return turn(t, to), to, nil
		}
		if tried && (real || !eu) {
			return p, "en", nil
		}
	}
	if l == "" || ind && l != "te" && l != "hi" && l != "ta" || l != "en" && !eu && sec < 2.5 {
		l = "en" // too short to be sure, or Indian English that looks like Bengali
	}
	use := l
	if eu && have("en") {
		use = "en"
	}
	t, err := hear(wav, use)
	return t, l, err
}

// The same recording with a little silence around it. Short sentences are heard better that way. The last part before the first
// word is a very soft noise, like a quiet room: right after perfect silence the first letter gets lost ("naku" became "aku").
func quiet(wav []byte) []byte {
	b := make([]byte, len(wav)+51200)
	copy(b, wav[:44])
	for i, r := 44+9600, uint32(7); i < 44+19200; i += 2 {
		r = r*1103515245 + 12345
		v := int16((r>>16)%61) - 30
		b[i], b[i+1] = byte(v), byte(v>>8)
	}
	copy(b[44+19200:], wav[44:])
	return b
}

// How many of the words are real English words.
func known(t string) (float64, int) {
	if english == nil {
		english = map[string]bool{"sagi": true}
		b, _ := os.ReadFile(sub("speak", "lexicon-us-en.txt"))
		for _, x := range strings.Split(string(b), "\n") {
			if i := strings.IndexByte(x, ' '); i > 0 {
				english[strings.ToLower(x[:i])] = true
			}
		}
	}
	l, good := word.FindAllString(strings.ToLower(t), -1), 0
	for _, x := range l {
		if english[x] || x[0] >= '0' && x[0] <= '9' {
			good++
		}
	}
	return float64(good) / math.Max(1, float64(len(l))), len(l)
}

// all: the share of Indian letters. top: the language with the most letters, and pure: its share.
func letters(t string) (all float64, top string, pure float64) {
	var c [9]int
	n, a, best := 0, 0, 0
	for _, x := range t {
		if x >= 0x900 && x < 0xD80 {
			c[(x-0x900)>>7]++
			a++
			n++
		} else if unicode.IsLetter(x) {
			n++
		}
	}
	if n < 2 {
		return
	}
	for i, x := range c {
		if x > best {
			best, top = x, blocks[i]
		}
	}
	return float64(a) / float64(n), top, float64(best) / float64(n)
}

// The letters of these languages stand in the same order, so a sound written in a neighbour's letters can be written in the right ones.
func turn(t, to string) string {
	if to == "mr" || to == "ne" { // written like Hindi
		to = "hi"
	}
	b := rune(0)
	for i, x := range blocks {
		if x == to {
			b = rune(0x900 + 0x80*i)
		}
	}
	if to == "ta" {
		return tamil(t)
	}
	if b == 0 {
		return t
	}
	return strings.Map(func(x rune) rune {
		if x >= 0x900 && x < 0xD80 && x != 0x964 && x != 0x965 {
			x = b + x&0x7F
		}
		if x == 0xC3C {
			return -1
		}
		return x
	}, t)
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
	if in(" tl hq tq rq bq pq gq ", lang) {
		return lang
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
	case "tl", "hq", "tq", "rq", "bq", "pq", "gq":
		c.text(40, sub("voice", kind+"-model.int8.onnx"))
		c.text(104, sub("voice", kind+"-tokens.txt"))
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
	if len(earsUsed) > 4 {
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
	file := ""                                                                           // a voice of its own, not one of Kokoro's
	if sid, ok := indianVoice[lang]; ok && have("in") && (lang != "te" || !have("te")) { // Telugu has a better voice of its own
		lang, file, voice = "in", "in", sid
	} else if lang == "te" && have("te") || lang != "en" && lang != "te" && lang != "in" && lang != "tl" && have(lang) {
		file, voice = lang, 0
	} else if lang != "hi" {
		lang = "en"
	}
	mouth := mouths[lang]
	if mouth == 0 {
		if err := load(); err != nil {
			return nil, err
		}
		c := newBlock(448)
		defer c.pin.Unpin()
		if file != "" {
			c.text(0, sub("speak", file+".onnx"))
			c.text(16, sub("speak", file+"-tokens.txt"))
			if file != "in" { // this one reads letters, the others need the rules of the language
				c.text(24, sub("speak", "espeak-ng-data"))
			}
			c.real(32, 0.667)
			c.real(36, 0.8)
			c.real(40, 1)
		} else {
			c.text(128, sub("speak", "model.onnx"))
			c.text(136, sub("speak", "voices.bin"))
			c.text(144, sub("speak", "tokens.txt"))
			c.text(152, sub("speak", "espeak-ng-data"))
			c.real(160, 1)
			if lang == "hi" {
				c.text(184, "hi")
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

// Languages with a listener of their own, which is better than the one for all.
var ownEar = map[string]string{"te": "tl", "hi": "hq", "ta": "tq", "mr": "rq", "bn": "bq", "pa": "pq", "gu": "gq"}

const everydayWords = " you he she we they my your the are was do does did can could will would should what how why when where who which this that and or for with from not yes please open close play stop start set show tell give send read write call find search make add put turn go get help time day today tomorrow morning night music song news weather reminder timer alarm email mail message volume next back more less thank thanks hello hi hey okay ok good bye sagi speak talk say telugu hindi tamil english one two three four five ten minute minutes hour lock up down off new delete save remember about pause louder repeat again translate explain draw sing joke story name "

func everydays(t string) (n int) {
	for _, x := range word.FindAllString(strings.ToLower(t), -1) {
		if in(everydayWords, x) {
			n++
		}
	}
	return
}

func everyday(t string) bool { return everydays(t) > 0 }

// The voices inside the Indian voice file.
var indianVoice = map[string]int{"te": 19, "ta": 18, "kn": 8, "ml": 11, "mr": 12, "bn": 2, "pa": 15, "ne": 14}

// The same sound is written differently by each listener. A folded word keeps only what all of them hear: "peesu", "pesa" and
// "besu" become one. The letters of all Indian languages stand in the same order, so one table is enough.
func fold(w string) string {
	var o []rune
	for _, x := range w {
		if x < 0x900 || x >= 0xD80 {
			continue
		}
		ml := x >= 0xD00
		x &= 0x7F
		if ml && x >= 0x7A {
			x = []rune{0x28, 0x28, 0x30, 0x32, 0x32, 0x15}[x-0x7A]
		}
		switch {
		case x >= 0x15 && x <= 0x18:
			x = 0x15
		case x >= 0x1A && x <= 0x1D, x >= 0x36 && x <= 0x38:
			x = 0x38
		case x == 0x19, x == 0x1E, x == 0x23, x == 0x28, x == 0x29, x == 1, x == 2:
			x = 0x28
		case x >= 0x1F && x <= 0x22:
			x = 0x1F
		case x >= 0x24 && x <= 0x27:
			x = 0x24
		case x >= 0x2A && x <= 0x2D:
			x = 0x2A
		case x == 0x30, x == 0x31:
			x = 0x30
		case x >= 0x32 && x <= 0x34:
			x = 0x32
		case x == 5, x == 6:
			x = 5
		case x == 7, x == 8:
			x = 7
		case x == 0x3F, x == 0x40:
			x = 0x3F
		case x == 9, x == 0xA, x >= 0x12 && x <= 0x14:
			x = 9
		case x >= 0xE && x <= 0x10:
			x = 0xF
		case x == 0x41, x == 0x42, x >= 0x4A && x <= 0x4C:
			x = 0x41
		case x >= 0x46 && x <= 0x48:
			x = 0x47
		case x == 0x2E, x == 0x2F, x == 0x35, x == 0x39:
		default:
			continue
		}
		if len(o) == 0 || o[len(o)-1] != x {
			o = append(o, x)
		}
	}
	return string(o)
}

var (
	smallWords map[string]map[string]bool // for each language; a word that ends with * may go on
	tongues    = []string{"te", "hi", "ta", "kn", "ml", "mr"}
	called     = map[string][]string{"te": {"తెలుగు"}, "hi": {"హింది"}, "ta": {"తమిళ"}, "kn": {"కనడ"}, "ml": {"మలయాళ", "మలయాల", "మల్యాల"}, "mr": {"मराठी"}}
)

// spokenWords says which Indian language the small everyday words belong to, or "" when they do not tell. The owner's own
// language wins when it has as many of them.
func spokenWords(t, near string) string { l, _ := smallTalk(t, near); return l }

// The same, and whether it is beyond doubt: two or more such words, and nearly half of the sentence.
func smallTalk(t, near string) (string, bool) {
	if smallWords == nil {
		smallWords = map[string]map[string]bool{}
		b, _ := os.ReadFile(sub("speak", "small-words.txt"))
		for _, line := range strings.Split(string(b), "\n") {
			if f := strings.Fields(line); len(f) > 1 {
				m := map[string]bool{}
				for _, w := range f[1:] {
					k := fold(w)
					if strings.HasSuffix(w, "*") {
						k += "*"
					}
					m[k] = true
				}
				smallWords[f[0]] = m
			}
		}
	}
	var words []string
	for _, w := range strings.FieldsFunc(t, func(r rune) bool { return r == ' ' || r == ',' || r == '.' || r == '?' || r == '!' || r == 0x964 }) {
		if k := fold(w); k != "" {
			words = append(words, k)
		}
	}
	hits, named := map[string]int{}, map[string]bool{}
	for _, l := range tongues {
		for _, w := range words {
			ok := smallWords[l][w]
			for i := 3; !ok && i <= len(w); i++ {
				ok = smallWords[l][w[:i]+"*"]
			}
			if ok {
				hits[l]++
			}
			for _, c := range called[l] {
				named[l] = named[l] || strings.HasPrefix(w, fold(c))
			}
		}
	}
	best := ""
	for _, l := range tongues {
		if hits[l] > hits[best] || hits[l] == hits[best] && l == near {
			best = l
		}
	}
	n := hits[best]
	if n == 0 || best != near && (hits[near] >= n || n*5 < len(words) || n < 2 && len(words) > 2 && !named[best]) {
		return "", false
	}
	return best, n > 1 && n*5 >= len(words)*2
}

// Tamil has fewer letters than its neighbours, so several of theirs become one.
func tamil(t string) string {
	l, o := []rune(t), []rune{}
	for i, x := range l {
		if x < 0x900 || x >= 0xD80 || x == 0x964 || x == 0x965 || x >= 0xB80 && x < 0xC00 {
			o = append(o, x)
			continue
		}
		x &= 0x7F
		switch {
		case x >= 0x15 && x <= 0x18:
			x = 0x15
		case x == 0x1B, x == 0x36, x == 0x37, x == 0x38:
			x = 0x1A
		case x == 0x1D:
			x = 0x1C
		case x >= 0x1F && x <= 0x22:
			x = 0x1F
		case x >= 0x24 && x <= 0x27:
			x = 0x24
		case x >= 0x2A && x <= 0x2D:
			x = 0x2A
		case x == 1, x == 2: // the nasal sound takes the place of the next letter
			x = 0x2E
			if i+1 < len(l) {
				switch n := l[i+1] & 0x7F; {
				case n >= 0x15 && n <= 0x18:
					x = 0x19
				case n >= 0x1A && n <= 0x1D:
					x = 0x1E
				case n >= 0x1F && n <= 0x22:
					x = 0x23
				case n >= 0x24 && n <= 0x27:
					x = 0x28
				}
			}
			o = append(o, 0xB80+x, 0xBCD)
			continue
		case x == 0x3C, x == 0x0B, x == 0x43:
			continue
		}
		o = append(o, 0xB80+x)
	}
	return string(o)
}
