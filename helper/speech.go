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
	ears     uintptr
	earsLang string
	mouth    uintptr

	newEars    func(unsafe.Pointer) uintptr
	freeEars   func(uintptr)
	newStream  func(uintptr) uintptr
	freeStream func(uintptr)
	accept     func(uintptr, int32, *float32, int32)
	decode     func(uintptr, uintptr)
	resultJSON func(uintptr) unsafe.Pointer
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
			"SherpaOnnxCreateOfflineRecognizer":         &newEars,
			"SherpaOnnxDestroyOfflineRecognizer":        &freeEars,
			"SherpaOnnxCreateOfflineStream":             &newStream,
			"SherpaOnnxDestroyOfflineStream":            &freeStream,
			"SherpaOnnxAcceptWaveformOffline":           &accept,
			"SherpaOnnxDecodeOfflineStream":             &decode,
			"SherpaOnnxGetOfflineStreamResultAsJson":    &resultJSON,
			"SherpaOnnxDestroyOfflineStreamResultJson":  &freeJSON,
			"SherpaOnnxCreateOfflineTts":                &newMouth,
			"SherpaOnnxOfflineTtsGenerate":              &generate,
			"SherpaOnnxDestroyOfflineTtsGeneratedAudio": &freeAudio,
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
	return hearing(lang)
}

func hearing(lang string) error {
	if ears != 0 && earsLang == lang {
		return nil
	}
	if err := load(); err != nil {
		return err
	}
	c := newBlock(608)
	defer c.pin.Unpin()
	c.num(0, 16000)
	c.num(4, 80)
	c.text(48, sub("voice", "small-encoder.int8.onnx"))
	c.text(56, sub("voice", "small-decoder.int8.onnx"))
	c.text(64, lang)
	c.text(72, "transcribe")
	c.num(80, 300)
	c.text(104, sub("voice", "small-tokens.txt"))
	c.num(112, threads())
	c.text(120, "cpu")
	c.text(528, "greedy_search")
	made := newEars(c.at(0))
	if made == 0 {
		return errors.New("Listening could not start.")
	}
	if ears != 0 {
		freeEars(ears)
	}
	ears, earsLang = made, lang
	return nil
}

// Takes the WAV file the page makes (16-bit, 16 kHz, one channel) and returns the words.
func hear(wav []byte, lang string) (string, error) {
	if !canHear() {
		return "", errors.New("the voice files are missing")
	}
	hearMu.Lock()
	defer hearMu.Unlock()
	if err := hearing(lang); err != nil {
		return "", err
	}
	data := wav[44:]
	f := make([]float32, len(data)/2)
	if len(f) == 0 {
		return "", nil
	}
	for i := range f {
		f[i] = float32(int16(binary.LittleEndian.Uint16(data[i*2:]))) / 32768
	}
	s := newStream(ears)
	defer freeStream(s)
	accept(s, 16000, &f[0], int32(len(f)))
	decode(ears, s)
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
	return out.Text, nil
}

// Speaks the text and returns a complete WAV file.
func say(text string, voice int, speed float32) ([]byte, error) {
	if !canSpeak() {
		return nil, errors.New("the voice files are missing")
	}
	sayMu.Lock()
	defer sayMu.Unlock()
	if mouth == 0 {
		if err := load(); err != nil {
			return nil, err
		}
		c := newBlock(448)
		defer c.pin.Unpin()
		c.text(128, sub("speak", "model.onnx"))
		c.text(136, sub("speak", "voices.bin"))
		c.text(144, sub("speak", "tokens.txt"))
		c.text(152, sub("speak", "espeak-ng-data"))
		c.real(160, 1)
		c.text(176, sub("speak", "lexicon-us-en.txt")+","+sub("speak", "lexicon-zh.txt"))
		c.num(56, threads())
		c.text(64, "cpu")
		c.num(424, 1)
		c.real(440, 0.2)
		if mouth = newMouth(c.at(0)); mouth == 0 {
			return nil, errors.New("The voice could not start.")
		}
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
