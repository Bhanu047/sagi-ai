package main

// Local MCP servers for Sagi Connectors: one process per connector, JSON-RPC over stdio.
// Sagi runs the command the owner wrote in Connectors. No shell is used between the words.

import (
	"bufio"
	"encoding/json"
	"errors"
	"io"
	"os"
	"os/exec"
	"os/signal"
	"sort"
	"strings"
	"sync"
	"syscall"
	"time"
)

const (
	mcpCallTimeout = 15 * time.Second
	mcpIdleTimeout = 10 * time.Minute
)

type mcpTool struct {
	Name        string          `json:"name"`
	Description string          `json:"description"`
	InputSchema json.RawMessage `json:"inputSchema"`
}

type mcpRPC struct {
	JSONRPC string          `json:"jsonrpc"`
	ID      int             `json:"id,omitempty"`
	Method  string          `json:"method,omitempty"`
	Params  any             `json:"params,omitempty"`
	Result  json.RawMessage `json:"result,omitempty"`
	Error   *struct {
		Code    int    `json:"code"`
		Message string `json:"message"`
	} `json:"error,omitempty"`
}

type mcpProtocolError struct{ msg string }

func (e *mcpProtocolError) Error() string { return e.msg }

type mcpSession struct {
	key      string
	config   string
	cmd      *exec.Cmd
	stdin    io.WriteCloser
	sc       *bufio.Scanner
	done     chan struct{}
	nextID   int
	idle     *time.Timer
	closed   bool
	lastUsed time.Time
}

var (
	mcpGate     sync.Mutex
	mcpSessions = map[string]*mcpSession{}
	mcpPidMu    sync.Mutex
	mcpPids     = map[int]struct{}{}
)

func mcpSetGroup(cmd *exec.Cmd) {
	cmd.SysProcAttr = &syscall.SysProcAttr{Setpgid: true}
}

// mcpStopProcess asks the whole process group to stop, waits a little, then forces it.
// It reaches helpers that a wrapper command starts, such as npx and its child node process.
func mcpStopProcess(p *os.Process, done <-chan struct{}) {
	if p == nil || p.Pid <= 0 {
		if p != nil {
			_ = p.Kill()
		}
		return
	}
	pid := p.Pid
	_ = syscall.Kill(-pid, syscall.SIGTERM)
	select {
	case <-done:
	case <-time.After(700 * time.Millisecond):
	}
	_ = syscall.Kill(-pid, syscall.SIGKILL)
	select {
	case <-done:
	case <-time.After(2 * time.Second):
		_ = p.Kill()
	}
}

func mcpRememberPid(pid int) {
	mcpPidMu.Lock()
	mcpPids[pid] = struct{}{}
	mcpPidMu.Unlock()
}

func mcpForgetPid(pid int) {
	mcpPidMu.Lock()
	delete(mcpPids, pid)
	mcpPidMu.Unlock()
}

// mcpCleanupOnExit stops every local MCP process group at once when the helper gets a stop
// signal, without waiting for a running request.
func mcpCleanupOnExit() {
	sig := make(chan os.Signal, 1)
	signal.Notify(sig, os.Interrupt, syscall.SIGTERM)
	go func() {
		<-sig
		mcpPidMu.Lock()
		pids := make([]int, 0, len(mcpPids))
		for pid := range mcpPids {
			pids = append(pids, pid)
		}
		mcpPids = map[int]struct{}{}
		mcpPidMu.Unlock()
		for _, pid := range pids {
			_ = syscall.Kill(-pid, syscall.SIGTERM)
		}
		time.Sleep(150 * time.Millisecond)
		for _, pid := range pids {
			_ = syscall.Kill(-pid, syscall.SIGKILL)
		}
		os.Exit(0)
	}()
}

func mcpSend(w io.Writer, v any) error {
	b, err := json.Marshal(v)
	if err != nil {
		return err
	}
	b = append(b, '\n')
	_, err = w.Write(b)
	return err
}

// mcpWait reads replies until it finds the one with this id. A timeout does not block forever:
// the caller removes the session and stops its process group, which also ends this read.
func mcpWait(sc *bufio.Scanner, id int, timeout time.Duration) (*mcpRPC, error) {
	type reply struct {
		r   *mcpRPC
		err error
	}
	ch := make(chan reply, 1)
	go func() {
		for sc.Scan() {
			line := strings.TrimSpace(sc.Text())
			if line == "" || !strings.HasPrefix(line, "{") {
				continue
			}
			var m mcpRPC
			if json.Unmarshal([]byte(line), &m) != nil {
				continue
			}
			if m.ID != id {
				continue
			}
			if m.Error != nil {
				msg := strings.TrimSpace(m.Error.Message)
				if msg == "" {
					msg = "The MCP server refused the request."
				}
				ch <- reply{err: &mcpProtocolError{msg: ecoShort(msg, 300)}}
				return
			}
			ch <- reply{r: &m}
			return
		}
		if err := sc.Err(); err != nil {
			ch <- reply{err: errors.New("The MCP server stopped before it answered.")}
			return
		}
		ch <- reply{err: errors.New("The MCP server closed its connection before it answered.")}
	}()
	timer := time.NewTimer(timeout)
	defer timer.Stop()
	select {
	case <-timer.C:
		return nil, errors.New("The MCP server did not answer in time.")
	case r := <-ch:
		return r.r, r.err
	}
}

func mcpStopSession(s *mcpSession) {
	if s == nil || s.closed {
		return
	}
	s.closed = true
	if s.idle != nil {
		s.idle.Stop()
		s.idle = nil
	}
	_ = s.stdin.Close()
	pid := 0
	if s.cmd != nil && s.cmd.Process != nil {
		pid = s.cmd.Process.Pid
	}
	mcpStopProcess(s.cmd.Process, s.done)
	if pid > 0 {
		mcpForgetPid(pid)
	}
}

func mcpArmIdleLocked(s *mcpSession) {
	if s.idle != nil {
		s.idle.Stop()
	}
	s.idle = time.AfterFunc(mcpIdleTimeout, func() {
		mcpGate.Lock()
		defer mcpGate.Unlock()
		if mcpSessions[s.key] != s || time.Since(s.lastUsed) < mcpIdleTimeout {
			return
		}
		delete(mcpSessions, s.key)
		mcpStopSession(s)
	})
}

func mcpActiveLocked(key string) *mcpSession {
	s := mcpSessions[key]
	if s == nil {
		return nil
	}
	select {
	case <-s.done:
		delete(mcpSessions, key)
		mcpStopSession(s)
		return nil
	default:
		return s
	}
}

func mcpStart(key, config, cmdName string, args, env []string) (*mcpSession, error) {
	cmd := exec.Command(cmdName, args...)
	cmd.Env = env
	cmd.Stderr = io.Discard
	stdin, err := cmd.StdinPipe()
	if err != nil {
		return nil, errors.New("Sagi could not start the MCP server.")
	}
	stdout, err := cmd.StdoutPipe()
	if err != nil {
		return nil, errors.New("Sagi could not start the MCP server.")
	}
	mcpSetGroup(cmd)
	if err := cmd.Start(); err != nil {
		return nil, errors.New("Sagi could not start the MCP server. Check the command and try again.")
	}
	pid := cmd.Process.Pid
	mcpRememberPid(pid)
	s := &mcpSession{key: key, config: config, cmd: cmd, stdin: stdin, done: make(chan struct{}), nextID: 2}
	go func() { _ = cmd.Wait(); mcpForgetPid(pid); close(s.done) }()
	s.sc = bufio.NewScanner(stdout)
	s.sc.Buffer(make([]byte, 64*1024), 2<<20)

	init := mcpRPC{JSONRPC: "2.0", ID: 1, Method: "initialize", Params: map[string]any{
		"protocolVersion": "2025-03-26",
		"capabilities":    map[string]any{},
		"clientInfo":      map[string]any{"name": "Sagi", "version": "1.0.0"},
	}}
	if err := mcpSend(stdin, init); err != nil {
		mcpStopSession(s)
		return nil, errors.New("Sagi could not talk to the MCP server.")
	}
	if _, err := mcpWait(s.sc, 1, mcpCallTimeout); err != nil {
		mcpStopSession(s)
		return nil, err
	}
	if err := mcpSend(stdin, mcpRPC{JSONRPC: "2.0", Method: "notifications/initialized"}); err != nil {
		mcpStopSession(s)
		return nil, errors.New("Sagi could not talk to the MCP server.")
	}
	return s, nil
}

func mcpSessionForLocked(key, config, cmdName string, args, env []string) (*mcpSession, error) {
	if s := mcpActiveLocked(key); s != nil {
		if s.config != config {
			// The connector changed its command or settings. Stop the old group and start fresh.
			delete(mcpSessions, key)
			mcpStopSession(s)
		} else {
			if s.idle != nil {
				s.idle.Stop()
				s.idle = nil
			}
			s.lastUsed = time.Now()
			return s, nil
		}
	}
	s, err := mcpStart(key, config, cmdName, args, env)
	if err != nil {
		return nil, err
	}
	s.lastUsed = time.Now()
	mcpSessions[key] = s
	return s, nil
}

// mcpAfterLocked keeps the process after a normal answer or a protocol error, and stops
// the process group after a timeout, a broken pipe, or a closed server.
func mcpAfterLocked(s *mcpSession, err error) {
	var pe *mcpProtocolError
	if err != nil && !errors.As(err, &pe) {
		if mcpSessions[s.key] == s {
			delete(mcpSessions, s.key)
		}
		mcpStopSession(s)
		return
	}
	s.lastUsed = time.Now()
	mcpArmIdleLocked(s)
}

func mcpStopAll() {
	mcpGate.Lock()
	defer mcpGate.Unlock()
	for k, s := range mcpSessions {
		delete(mcpSessions, k)
		mcpStopSession(s)
	}
}

// mcpOp is /act?op=mcp. It starts the server once for a connector id, reuses that process,
// and stops the full process group on stop, config change, timeout, or after ten idle minutes.
func mcpOp(body []byte) ([]byte, error) {
	var in struct {
		ID        string            `json:"id"`
		Command   string            `json:"command"`
		Args      []string          `json:"args"`
		Env       map[string]string `json:"env"`
		Action    string            `json:"action"`
		Tool      string            `json:"tool"`
		Arguments json.RawMessage   `json:"arguments"`
	}
	if err := ecoDecode(body, &in); err != nil {
		return nil, err
	}
	id := strings.TrimSpace(in.ID)
	if len(id) > 80 || strings.ContainsAny(id, "\x00\r\n") {
		return nil, errors.New("That connector name is not right.")
	}
	action := strings.ToLower(strings.TrimSpace(in.Action))
	if action != "list" && action != "call" && action != "stop" {
		return nil, errors.New("Choose what the MCP server should do.")
	}
	if action == "stop" && id != "" {
		mcpGate.Lock()
		defer mcpGate.Unlock()
		key := "id:" + id
		if s := mcpSessions[key]; s != nil {
			delete(mcpSessions, key)
			mcpStopSession(s)
		}
		return json.Marshal(map[string]any{"ok": true})
	}
	cmdName := strings.TrimSpace(in.Command)
	if cmdName == "" || strings.ContainsRune(cmdName, 0) || len(cmdName) > 500 {
		return nil, errors.New("Write the command for the MCP server first.")
	}
	args := make([]string, len(in.Args))
	copy(args, in.Args)
	if len(args) > 50 {
		return nil, errors.New("Too many arguments for the MCP server.")
	}
	for _, a := range args {
		if strings.ContainsRune(a, 0) || len(a) > 4000 {
			return nil, errors.New("One MCP argument is not allowed.")
		}
	}
	if len(in.Env) > 50 {
		return nil, errors.New("Too many environment values for the MCP server.")
	}
	env := os.Environ()
	envMap := make(map[string]string, len(in.Env))
	keys := make([]string, 0, len(in.Env))
	for k := range in.Env {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	for _, k := range keys {
		v := in.Env[k]
		if k == "" || strings.ContainsAny(k, "=\x00\r\n") || strings.ContainsAny(v, "\x00") {
			return nil, errors.New("One environment value is not allowed.")
		}
		envMap[k] = v
		env = append(env, k+"="+v)
	}
	tool := strings.TrimSpace(in.Tool)
	var argsObj map[string]any
	if action != "stop" {
		if action == "call" && tool == "" {
			return nil, errors.New("Choose an MCP tool first.")
		}
		argsJSON := in.Arguments
		if len(argsJSON) == 0 || string(argsJSON) == "null" {
			argsJSON = json.RawMessage(`{}`)
		}
		if err := json.Unmarshal(argsJSON, &argsObj); err != nil {
			return nil, errors.New("The MCP tool arguments are not clear.")
		}
	}
	keyBytes, _ := json.Marshal(struct {
		Command string
		Args    []string
		Env     map[string]string
	}{cmdName, args, envMap})
	config := string(keyBytes)
	key := "cfg:" + config
	if id != "" {
		key = "id:" + id
	}

	mcpGate.Lock()
	defer mcpGate.Unlock()

	if action == "stop" {
		if s := mcpSessions[key]; s != nil {
			delete(mcpSessions, key)
			mcpStopSession(s)
		}
		return json.Marshal(map[string]any{"ok": true})
	}

	s, err := mcpSessionForLocked(key, config, cmdName, args, env)
	if err != nil {
		return nil, err
	}
	reqID := s.nextID
	s.nextID++
	method := "tools/list"
	var params any
	if action == "call" {
		method = "tools/call"
		params = map[string]any{"name": tool, "arguments": argsObj}
	}
	if err := mcpSend(s.stdin, mcpRPC{JSONRPC: "2.0", ID: reqID, Method: method, Params: params}); err != nil {
		err = errors.New("Sagi could not talk to the MCP server.")
		mcpAfterLocked(s, err)
		return nil, err
	}
	res, err := mcpWait(s.sc, reqID, mcpCallTimeout)
	mcpAfterLocked(s, err)
	if err != nil {
		return nil, err
	}

	if action == "list" {
		var list struct {
			Tools []mcpTool `json:"tools"`
		}
		if len(res.Result) > 0 {
			if err := json.Unmarshal(res.Result, &list); err != nil {
				return nil, errors.New("The MCP server sent a tool list that Sagi did not understand.")
			}
		}
		if list.Tools == nil {
			list.Tools = []mcpTool{}
		}
		for i := range list.Tools {
			if len(list.Tools[i].InputSchema) == 0 || string(list.Tools[i].InputSchema) == "null" {
				list.Tools[i].InputSchema = json.RawMessage(`{"type":"object","properties":{}}`)
			}
		}
		return json.Marshal(map[string]any{"tools": list.Tools})
	}

	var call struct {
		Content json.RawMessage `json:"content"`
		IsError bool            `json:"isError"`
	}
	if len(res.Result) > 0 {
		if err := json.Unmarshal(res.Result, &call); err != nil {
			return nil, errors.New("The MCP server sent an answer that Sagi did not understand.")
		}
	}
	if len(call.Content) == 0 || string(call.Content) == "null" {
		call.Content = json.RawMessage(`[]`)
	}
	if len(call.Content) > 200000 {
		call.Content = json.RawMessage(`[{"type":"text","text":"[The answer is too large.]"}]`)
	}
	return json.Marshal(map[string]any{"content": call.Content, "isError": call.IsError})
}
