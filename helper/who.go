package main

import (
	"errors"
	"strconv"
	"strings"
	"sync"
	"unsafe"
)

// The sound of a voice as a list of numbers. The same person gives nearly the same numbers with every sentence, so the page
// can tell whether the owner is speaking. Nothing is stored here, and nothing leaves the computer.
var (
	newWho    func(unsafe.Pointer) uintptr
	whoSize   func(uintptr) int32
	whoLine   func(uintptr) uintptr
	lineTake  func(uintptr, int32, *float32, int32)
	lineEnd   func(uintptr)
	freeLine  func(uintptr)
	whoReady  func(uintptr, uintptr) int32
	whoIs     func(uintptr, uintptr) unsafe.Pointer
	freeWhoIs func(unsafe.Pointer)
	whoEar    uintptr
	whoMu     sync.Mutex
)

func who(wav []byte) (string, error) {
	if !have("me") {
		return "", errors.New("missing")
	}
	if err := load(); err != nil {
		return "", err
	}
	whoMu.Lock()
	defer whoMu.Unlock()
	if whoEar == 0 {
		c := newBlock(24) // model, threads and debug, provider
		c.text(0, sub("voice", "me.onnx"))
		c.num(8, 2)
		c.text(16, "cpu")
		whoEar = newWho(c.at(0))
		c.pin.Unpin()
		if whoEar == 0 {
			return "", errors.New("the voice check could not start")
		}
	}
	f := numbers(wav)
	if len(f) < 8000 {
		return "", errors.New("too short")
	}
	s := whoLine(whoEar)
	defer freeLine(s)
	lineTake(s, 16000, &f[0], int32(len(f)))
	lineEnd(s)
	if whoReady(whoEar, s) == 0 {
		return "", errors.New("too short")
	}
	p := whoIs(whoEar, s)
	if p == nil {
		return "", errors.New("no result")
	}
	defer freeWhoIs(p)
	o := make([]string, whoSize(whoEar))
	for i, x := range unsafe.Slice((*float32)(p), len(o)) {
		o[i] = strconv.FormatFloat(float64(x), 'f', 4, 32)
	}
	return strings.Join(o, ","), nil
}
