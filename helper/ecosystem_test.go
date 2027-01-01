package main

import (
	"bufio"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"syscall"
	"testing"
	"time"
)

func ecoTestSetup(t *testing.T) {
	t.Helper()
	oldDir, oldHome := dir, home
	oldState, oldPairs, oldJobs, oldBeat, oldLoaded := linkState, linkPairs, linkJobs, linkBeat, linkLoaded
	dir, home = t.TempDir(), t.TempDir()
	linkState, linkPairs, linkJobs, linkBeat, linkLoaded = linkStore{}, nil, nil, struct {
		Online bool
		Model  string
		Name   string
		At     int64
	}{}, false
	t.Cleanup(func() {
		dir, home = oldDir, oldHome
		linkState, linkPairs, linkJobs, linkBeat, linkLoaded = oldState, oldPairs, oldJobs, oldBeat, oldLoaded
	})
}

func ecoDo(t *testing.T, base, method, path, body, token, host string) (*http.Response, string) {
	t.Helper()
	var rd io.Reader
	if body != "" {
		rd = strings.NewReader(body)
	}
	req, err := http.NewRequest(method, base+path, rd)
	if err != nil {
		t.Fatal(err)
	}
	if host == "" {
		host = addr
	}
	req.Host = host
	if body != "" {
		req.Header.Set("Content-Type", "application/json")
	}
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	b, _ := io.ReadAll(res.Body)
	return res, string(b)
}

func ecoPage(t *testing.T, op, body string) map[string]any {
	t.Helper()
	b, err, mine := ecoOp(op, []byte(body))
	if !mine {
		t.Fatalf("%s is not an ecosystem op", op)
	}
	if err != nil {
		t.Fatalf("%s: %v", op, err)
	}
	var out map[string]any
	if err := json.Unmarshal(b, &out); err != nil {
		t.Fatalf("%s gave bad JSON: %v", op, err)
	}
	return out
}

func TestLinkPairApproveAskFlow(t *testing.T) {
	ecoTestSetup(t)
	srv := httptest.NewServer(http.HandlerFunc(serve))
	defer srv.Close()

	// Off by default.
	res, _ := ecoDo(t, srv.URL, "POST", "/link/v1/pair", `{"name":"Notes"}`, "", "")
	if res.StatusCode != 403 {
		t.Fatalf("pair while off = %d, want 403", res.StatusCode)
	}
	// CORS preflight works even while off.
	req, _ := http.NewRequest("OPTIONS", srv.URL+"/link/v1/pair", nil)
	req.Host = addr
	res2, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	res2.Body.Close()
	if res2.StatusCode != 204 || res2.Header.Get("Access-Control-Allow-Origin") != "*" {
		t.Fatalf("preflight = %d, ACAO=%q", res2.StatusCode, res2.Header.Get("Access-Control-Allow-Origin"))
	}
	// Wrong host is refused.
	res, _ = ecoDo(t, srv.URL, "GET", "/link/v1/pair?id=x", "", "", "evil.example")
	if res.StatusCode != 403 {
		t.Fatalf("wrong host = %d, want 403", res.StatusCode)
	}

	ecoPage(t, "link_toggle", `{"on":true}`)

	res, body := ecoDo(t, srv.URL, "POST", "/link/v1/pair", `{"name":"Notes app","scopes":["read","ask","remember"]}`, "", "")
	if res.StatusCode != 200 {
		t.Fatalf("pair = %d %s", res.StatusCode, body)
	}
	var p struct {
		ID        string `json:"id"`
		Code      string `json:"code"`
		ExpiresAt int64  `json:"expiresAt"`
	}
	if err := json.Unmarshal([]byte(body), &p); err != nil {
		t.Fatal(err)
	}
	if !strings.HasPrefix(p.ID, "pr_") || len(p.Code) != 6 || p.ExpiresAt <= time.Now().UnixMilli() {
		t.Fatalf("bad pair response: %s", body)
	}
	// Status shows the pending request with its code.
	st := ecoPage(t, "link_status", `{}`)
	pending, _ := st["pending"].([]any)
	if len(pending) != 1 || pending[0].(map[string]any)["code"] != p.Code {
		t.Fatalf("pending not shown: %s", st)
	}
	// External app sees pending before approval.
	res, body = ecoDo(t, srv.URL, "GET", "/link/v1/pair?id="+p.ID, "", "", "")
	if res.StatusCode != 200 || !strings.Contains(body, `"pending"`) {
		t.Fatalf("pair poll pending = %d %s", res.StatusCode, body)
	}
	// Owner approves by code.
	approved := ecoPage(t, "link_approve", fmt.Sprintf(`{"code":%q}`, p.Code))
	appView := approved["app"].(map[string]any)
	if _, hasToken := appView["token"]; hasToken {
		t.Fatal("link_approve must not expose the token in the UI status")
	}
	// External app gets the token once approved.
	res, body = ecoDo(t, srv.URL, "GET", "/link/v1/pair?id="+p.ID, "", "", "")
	var polled struct {
		Status string   `json:"status"`
		Token  string   `json:"token"`
		Scopes []string `json:"scopes"`
	}
	if err := json.Unmarshal([]byte(body), &polled); err != nil {
		t.Fatal(err)
	}
	if polled.Status != "approved" || !strings.HasPrefix(polled.Token, "slk_") {
		t.Fatalf("pair poll approved = %d %s", res.StatusCode, body)
	}
	token := polled.Token
	// Tokens persist to link.json, mode 0600.
	if fi, err := os.Stat(sub("link.json")); err != nil || fi.Mode().Perm() != 0o600 {
		t.Fatalf("link.json mode/err: %v %v", fi, err)
	}

	ecoPage(t, "link_heartbeat", `{"online":true,"model":"sagi","name":"Bhanu"}`)
	res, body = ecoDo(t, srv.URL, "GET", "/link/v1/status", "", token, "")
	if res.StatusCode != 200 || !strings.Contains(body, `"online":true`) || !strings.Contains(body, `"model":"sagi"`) {
		t.Fatalf("status = %d %s", res.StatusCode, body)
	}
	// No token: 401.
	res, _ = ecoDo(t, srv.URL, "GET", "/link/v1/status", "", "", "")
	if res.StatusCode != 401 {
		t.Fatalf("status without token = %d", res.StatusCode)
	}

	// Ask → page polls → replies → app reads result.
	res, body = ecoDo(t, srv.URL, "POST", "/link/v1/ask", `{"text":"What is on my list?"}`, token, "")
	if res.StatusCode != 200 {
		t.Fatalf("ask = %d %s", res.StatusCode, body)
	}
	var job struct {
		ID string `json:"id"`
	}
	_ = json.Unmarshal([]byte(body), &job)
	if !strings.HasPrefix(job.ID, "jl_") {
		t.Fatalf("bad job id: %s", body)
	}
	jobsOut := ecoPage(t, "link_poll", `{}`)
	jobs, _ := jobsOut["jobs"].([]any)
	if len(jobs) != 1 || jobs[0].(map[string]any)["type"] != "ask" || jobs[0].(map[string]any)["text"] != "What is on my list?" {
		t.Fatalf("poll jobs = %s", jobsOut)
	}
	// Second poll does not hand out the same job again.
	if again := ecoPage(t, "link_poll", `{}`); len(again["jobs"].([]any)) != 0 {
		t.Fatalf("job polled twice: %s", again)
	}
	ecoPage(t, "link_reply", fmt.Sprintf(`{"id":%q,"reply":"You have 2 things."}`, job.ID))
	res, body = ecoDo(t, srv.URL, "GET", "/link/v1/result?id="+job.ID, "", token, "")
	if res.StatusCode != 200 || !strings.Contains(body, `"status":"done"`) || !strings.Contains(body, `"reply":"You have 2 things."`) {
		t.Fatalf("result = %d %s", res.StatusCode, body)
	}
	// Unknown job: 404.
	res, _ = ecoDo(t, srv.URL, "GET", "/link/v1/result?id=jl_missing", "", token, "")
	if res.StatusCode != 404 {
		t.Fatalf("unknown result = %d", res.StatusCode)
	}

	// Revoke: token stops working.
	appID := appView["id"].(string)
	ecoPage(t, "link_revoke", fmt.Sprintf(`{"id":%q}`, appID))
	res, _ = ecoDo(t, srv.URL, "GET", "/link/v1/status", "", token, "")
	if res.StatusCode != 401 {
		t.Fatalf("status after revoke = %d", res.StatusCode)
	}
	// Disable Link again.
	ecoPage(t, "link_toggle", `{"on":false}`)
	res, _ = ecoDo(t, srv.URL, "POST", "/link/v1/pair", `{"name":"Other"}`, "", "")
	if res.StatusCode != 403 {
		t.Fatalf("pair after disable = %d", res.StatusCode)
	}
}

func TestLinkScopesAndDeny(t *testing.T) {
	ecoTestSetup(t)
	srv := httptest.NewServer(http.HandlerFunc(serve))
	defer srv.Close()
	ecoPage(t, "link_toggle", `{"on":true}`)

	pair := func(name string, scopes []string) (id string) {
		in, _ := json.Marshal(map[string]any{"name": name, "scopes": scopes})
		res, body := ecoDo(t, srv.URL, "POST", "/link/v1/pair", string(in), "", "")
		if res.StatusCode != 200 {
			t.Fatalf("pair %s = %d %s", name, res.StatusCode, body)
		}
		var p struct {
			ID string `json:"id"`
		}
		_ = json.Unmarshal([]byte(body), &p)
		return p.ID
	}

	// Bad scope and bad name are refused.
	res, _ := ecoDo(t, srv.URL, "POST", "/link/v1/pair", `{"name":"Bad","scopes":["root"]}`, "", "")
	if res.StatusCode != 400 {
		t.Fatalf("bad scope = %d", res.StatusCode)
	}
	res, _ = ecoDo(t, srv.URL, "POST", "/link/v1/pair", `{"name":""}`, "", "")
	if res.StatusCode != 400 {
		t.Fatalf("empty name = %d", res.StatusCode)
	}

	// Read-only token cannot ask, remember or notify.
	id := pair("Reader", []string{"read"})
	// Approve using the pair id, then poll by pair id.
	if out := ecoPage(t, "link_approve", fmt.Sprintf(`{"id":%q}`, id)); out["ok"] != true {
		t.Fatalf("approve failed: %s", out)
	}
	_, body := ecoDo(t, srv.URL, "GET", "/link/v1/pair?id="+id, "", "", "")
	var polled struct {
		Token string `json:"token"`
	}
	_ = json.Unmarshal([]byte(body), &polled)
	if polled.Token == "" {
		t.Fatalf("no token: %s", body)
	}
	for _, p := range []struct{ path, body string }{
		{"/link/v1/ask", `{"text":"hello"}`},
		{"/link/v1/remember", `{"text":"my birthday is in May"}`},
		{"/link/v1/notify", `{"text":"hello"}`},
	} {
		res, _ := ecoDo(t, srv.URL, "POST", p.path, p.body, polled.Token, "")
		if res.StatusCode != 403 {
			t.Fatalf("%s with read scope = %d, want 403", p.path, res.StatusCode)
		}
	}
	// Deny a second request.
	id2 := pair("Denied app", []string{"read"})
	ecoPage(t, "link_deny", fmt.Sprintf(`{"id":%q}`, id2))
	_, body = ecoDo(t, srv.URL, "GET", "/link/v1/pair?id="+id2, "", "", "")
	if !strings.Contains(body, `"denied"`) {
		t.Fatalf("denied pair poll = %s", body)
	}

	// Unknown pair id is reported as unknown.
	_, body = ecoDo(t, srv.URL, "GET", "/link/v1/pair?id=pr_nope", "", "", "")
	if !strings.Contains(body, `"unknown"`) {
		t.Fatalf("unknown pair = %s", body)
	}
}

func TestSyncFolderSafetyAndFiles(t *testing.T) {
	ecoTestSetup(t)
	if _, err, mine := ecoOp("sync_read", []byte(`{"folder":"SagiSync"}`)); !mine || err != nil {
		t.Fatalf("read empty: mine=%v err=%v", mine, err)
	}
	out, err, _ := ecoOp("sync_write", []byte(`{"folder":"SagiSync","data":"locked-data"}`))
	if err != nil || string(out) != "ok" {
		t.Fatalf("sync_write = %q %v", out, err)
	}
	fi, err := os.Stat(home + "/SagiSync/sagi-sync.enc")
	if err != nil {
		t.Fatal(err)
	}
	if fi.Mode().Perm() != 0o600 {
		t.Fatalf("file mode = %v, want 0600", fi.Mode().Perm())
	}
	out, err, _ = ecoOp("sync_read", []byte(`{"folder":"SagiSync"}`))
	if err != nil || string(out) != "locked-data" {
		t.Fatalf("sync_read = %q %v", out, err)
	}
	// Nested folder with spaces works (iCloud Drive path).
	nested := "Library/Mobile Documents/com~apple~CloudDocs/Sagi Sync"
	if _, err, _ := ecoOp("sync_write", []byte(fmt.Sprintf(`{"folder":%q,"data":"nested"}`, nested))); err != nil {
		t.Fatalf("nested write: %v", err)
	}
	out, err, _ = ecoOp("sync_read", []byte(fmt.Sprintf(`{"folder":%q}`, nested)))
	if err != nil || string(out) != "nested" {
		t.Fatalf("nested read = %q %v", out, err)
	}
	// Any attempt to leave the home folder is refused for reads and writes.
	for _, f := range []string{"../outside", "/tmp", "SagiSync/../../x", `..\x`, "a/b/../../../c", "."} {
		body := []byte(fmt.Sprintf(`{"folder":%q,"data":"x"}`, f))
		if _, err, _ := ecoOp("sync_write", body); err == nil {
			t.Fatalf("sync_write accepted unsafe folder %q", f)
		}
		if _, err, _ := ecoOp("sync_read", []byte(fmt.Sprintf(`{"folder":%q}`, f))); err == nil {
			t.Fatalf("sync_read accepted unsafe folder %q", f)
		}
	}
}

func TestFetchValidation(t *testing.T) {
	bad := []string{
		`{"url":"http://example.com/a"}`,
		`{"url":"https://user:pass@example.com/a"}`,
		`{"url":"https://example.com/a","method":"DELETE"}`,
		`{"url":"https://example.com/a","headers":{"Host":"evil"}}`,
		`{"url":"https://example.com/a","headers":{"Content-Length":"10"}}`,
		`{"url":"not a url"}`,
		`{"url":"https://example.com/a","hosts":["api.github.com"]}`,
		`{"url":"https://example.com/a","hosts":["bad host"]}`,
		`{"url":"https://example.com/a","hosts":["evil..example"]}`,
	}
	for _, b := range bad {
		if _, err, mine := ecoOp("fetch", []byte(b)); !mine || err == nil {
			t.Fatalf("fetch accepted bad request %s (mine=%v err=%v)", b, mine, err)
		}
	}
	// ecoOp returns mine=false for an old op so act() keeps working.
	if _, _, mine := ecoOp("stats", []byte(`{}`)); mine {
		t.Fatal("ecoOp claimed an old op")
	}
}

func TestFetchHostsAndRedirectPolicy(t *testing.T) {
	if !ecoHostOK([]string{"api.github.com"}, "API.GitHub.com") {
		t.Fatal("host check should ignore case")
	}
	if ecoHostOK([]string{"api.github.com"}, "evil.example") {
		t.Fatal("host check accepted a different host")
	}
	req := func(raw string) *http.Request {
		r, err := http.NewRequest("GET", raw, nil)
		if err != nil {
			t.Fatal(err)
		}
		return r
	}
	policy := ecoRedirectPolicy([]string{"api.github.com"})
	if err := policy(req("https://api.github.com/repos/a/b"), nil); err != nil {
		t.Fatalf("allowed redirect refused: %v", err)
	}
	if err := policy(req("https://evil.example/a"), nil); err == nil {
		t.Fatal("redirect to an unlisted host was allowed")
	}
	if err := ecoRedirectPolicy(nil)(req("http://example.com/a"), nil); err == nil {
		t.Fatal("http redirect was allowed")
	}
	via := make([]*http.Request, 5)
	if err := policy(req("https://api.github.com/a"), via); err == nil {
		t.Fatal("too many redirects were allowed")
	}
}

func TestLinkJobRequeueAndStaleBeat(t *testing.T) {
	ecoTestSetup(t)
	srv := httptest.NewServer(http.HandlerFunc(serve))
	defer srv.Close()
	linkState = linkStore{Enabled: true, Apps: []*linkApp{{ID: "app1", Name: "Test app", Token: "slk_test", Scopes: []string{"read", "ask", "remember"}}}}

	res, body := ecoDo(t, srv.URL, "POST", "/link/v1/ask", `{"text":"Hello"}`, "slk_test", "")
	if res.StatusCode != 200 {
		t.Fatalf("ask = %d %s", res.StatusCode, body)
	}
	out := ecoPage(t, "link_poll", `{}`)
	jobs, _ := out["jobs"].([]any)
	if len(jobs) != 1 {
		t.Fatalf("first poll = %v, want 1 job", out)
	}
	j, _ := jobs[0].(map[string]any)
	// A job stuck in taken comes back after the lease.
	linkMu.Lock()
	linkJobs[len(linkJobs)-1].TakenAt = time.Now().UnixMilli() - 16000
	linkMu.Unlock()
	again := ecoPage(t, "link_poll", `{}`)
	if againJobs, _ := again["jobs"].([]any); len(againJobs) != 1 {
		t.Fatalf("stale poll = %v, want the same job again", again)
	}
	id, _ := j["id"].(string)
	ecoPage(t, "link_reply", fmt.Sprintf(`{"id":%q,"reply":"Hi"}`, id))
	if after := ecoPage(t, "link_poll", `{}`); len(after["jobs"].([]any)) != 0 {
		t.Fatalf("poll after reply = %v, want no jobs", after)
	}

	// An old heartbeat must not show Sagi as online.
	linkMu.Lock()
	linkBeat.Online = true
	linkBeat.At = time.Now().UnixMilli() - 61000
	linkMu.Unlock()
	status := func() bool {
		_, b := ecoDo(t, srv.URL, "GET", "/link/v1/status", "", "slk_test", "")
		var v struct {
			Online bool `json:"online"`
		}
		if err := json.Unmarshal([]byte(b), &v); err != nil {
			t.Fatal(err)
		}
		return v.Online
	}
	if status() {
		t.Fatal("stale heartbeat says online")
	}
	ecoPage(t, "link_heartbeat", `{"online":true,"model":"m","name":"N"}`)
	if !status() {
		t.Fatal("fresh heartbeat says offline")
	}
}

// TestMCPHelperProcess is both a test and the fake MCP server it starts.
func TestMCPHelperProcess(t *testing.T) {
	if os.Getenv("MCP_HELPER") != "1" {
		return
	}
	sc := bufio.NewScanner(os.Stdin)
	for sc.Scan() {
		var req struct {
			ID     int             `json:"id"`
			Method string          `json:"method"`
			Params json.RawMessage `json:"params"`
		}
		if json.Unmarshal(sc.Bytes(), &req) != nil {
			continue
		}
		var out string
		switch req.Method {
		case "initialize":
			out = fmt.Sprintf(`{"jsonrpc":"2.0","id":%d,"result":{"protocolVersion":"2025-03-26","capabilities":{},"serverInfo":{"name":"fake","version":"1"}}}`, req.ID)
		case "notifications/initialized":
			continue
		case "tools/list":
			out = fmt.Sprintf(`{"jsonrpc":"2.0","id":%d,"result":{"tools":[{"name":"echo","description":"Say it back","inputSchema":{"type":"object","properties":{"text":{"type":"string"}},"required":["text"]}}]}}`, req.ID)
		case "tools/call":
			var p struct {
				Name      string         `json:"name"`
				Arguments map[string]any `json:"arguments"`
			}
			_ = json.Unmarshal(req.Params, &p)
			if p.Name != "echo" {
				out = fmt.Sprintf(`{"jsonrpc":"2.0","id":%d,"error":{"code":-32602,"message":"No such tool"}}`, req.ID)
			} else {
				text, _ := json.Marshal(fmt.Sprintf("echo: %v pid=%d", p.Arguments["text"], os.Getpid()))
				out = fmt.Sprintf(`{"jsonrpc":"2.0","id":%d,"result":{"content":[{"type":"text","text":%s}],"isError":false}}`, req.ID, text)
			}
		default:
			continue
		}
		_, _ = fmt.Fprintln(os.Stdout, out)
	}
	os.Exit(0)
}

func TestMCPListAndCall(t *testing.T) {
	exe, err := os.Executable()
	if err != nil {
		t.Skip("no test binary path")
	}
	args := []string{"-test.run=TestMCPHelperProcess"}
	env := map[string]string{"MCP_HELPER": "1"}
	stopID := []byte(`{"id":"mc_test","action":"stop"}`)
	body := func(action, tool, toolArgs string) []byte {
		in := map[string]any{"id": "mc_test", "command": exe, "args": args, "env": env, "action": action}
		if tool != "" {
			in["tool"] = tool
		}
		if toolArgs != "" {
			in["arguments"] = json.RawMessage(toolArgs)
		}
		b, _ := json.Marshal(in)
		return b
	}
	defer func() { _, _, _ = ecoOp("mcp", stopID) }()
	out, err, mine := ecoOp("mcp", body("list", "", ""))
	if !mine || err != nil {
		t.Fatalf("mcp list: mine=%v err=%v", mine, err)
	}
	var list struct {
		Tools []mcpTool `json:"tools"`
	}
	if err := json.Unmarshal(out, &list); err != nil {
		t.Fatal(err)
	}
	if len(list.Tools) != 1 || list.Tools[0].Name != "echo" || list.Tools[0].Description != "Say it back" {
		t.Fatalf("tools = %+v", list.Tools)
	}
	parse := func(out []byte, want string) (string, int) {
		t.Helper()
		var res struct {
			Content []struct {
				Type string `json:"type"`
				Text string `json:"text"`
			} `json:"content"`
			IsError bool `json:"isError"`
		}
		if err := json.Unmarshal(out, &res); err != nil {
			t.Fatal(err)
		}
		if res.IsError || len(res.Content) != 1 {
			t.Fatalf("call result = %s", out)
		}
		var pid int
		if _, err := fmt.Sscanf(res.Content[0].Text, "echo: "+want+" pid=%d", &pid); err != nil || pid == 0 {
			t.Fatalf("call result = %s", out)
		}
		return res.Content[0].Text, pid
	}
	out, err, _ = ecoOp("mcp", body("call", "echo", `{"text":"hi"}`))
	if err != nil {
		t.Fatalf("mcp call: %v", err)
	}
	_, pid1 := parse(out, "hi")
	// A second call uses the same running process.
	out, err, _ = ecoOp("mcp", body("call", "echo", `{"text":"again"}`))
	if err != nil {
		t.Fatalf("mcp call again: %v", err)
	}
	_, pid2 := parse(out, "again")
	if pid1 != pid2 {
		t.Fatalf("server restarted between calls: %d then %d", pid1, pid2)
	}
	mcpGate.Lock()
	sessions := len(mcpSessions)
	mcpGate.Unlock()
	if sessions != 1 {
		t.Fatalf("sessions = %d, want 1", sessions)
	}

	// An MCP error comes back as a friendly error, not a hang, and keeps the process for the next call.
	if _, err, _ := ecoOp("mcp", body("call", "missing", `{}`)); err == nil || !strings.Contains(err.Error(), "No such tool") {
		t.Fatalf("missing tool err = %v", err)
	}
	out, err, _ = ecoOp("mcp", body("call", "echo", `{"text":"still"}`))
	if err != nil {
		t.Fatalf("call after protocol error: %v", err)
	}
	_, pid3 := parse(out, "still")
	if pid3 != pid1 {
		t.Fatalf("server restarted after protocol error: %d then %d", pid1, pid3)
	}

	waitDead := func(pid int) {
		t.Helper()
		deadline := time.Now().Add(2 * time.Second)
		for syscall.Kill(pid, 0) == nil && time.Now().Before(deadline) {
			time.Sleep(20 * time.Millisecond)
		}
		if err := syscall.Kill(pid, 0); err == nil {
			t.Fatalf("server process %d is still alive", pid)
		}
	}
	// A changed command starts a new process and stops the old group.
	changed, _ := json.Marshal(map[string]any{
		"id": "mc_test", "command": exe, "args": args,
		"env": map[string]string{"MCP_HELPER": "1", "MCP_EXTRA": "x"},
		"action": "call", "tool": "echo", "arguments": map[string]any{"text": "new"},
	})
	out, err, _ = ecoOp("mcp", changed)
	if err != nil {
		t.Fatalf("call after config change: %v", err)
	}
	_, pid4 := parse(out, "new")
	if pid4 == pid1 {
		t.Fatalf("server did not restart after a config change: pid %d", pid4)
	}
	waitDead(pid1)

	// Stop by connector id ends the process and removes the session.
	if _, err, mine := ecoOp("mcp", stopID); !mine || err != nil {
		t.Fatalf("mcp stop: mine=%v err=%v", mine, err)
	}
	mcpGate.Lock()
	sessions = len(mcpSessions)
	mcpGate.Unlock()
	if sessions != 0 {
		t.Fatalf("sessions after stop = %d, want 0", sessions)
	}
	waitDead(pid4)

	// Missing command is refused before starting anything.
	if _, err, _ := ecoOp("mcp", []byte(`{"command":"","action":"list"}`)); err == nil {
		t.Fatal("empty command accepted")
	}
}
