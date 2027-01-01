package main

// Sagi ecosystem v1: local Link API, private sync files, and a small fetch proxy.
// Only the Sagi page may use the /act ops. Other apps on this computer use /link/v1 with a token
// that the owner approves in Sagi.

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"sync"
	"time"
)

// ---- small helpers

func ecoJSON(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(v)
}

func ecoDecode(body []byte, v any) error {
	if len(body) == 0 {
		return errors.New("Sagi did not understand that.")
	}
	if err := json.Unmarshal(body, v); err != nil {
		return errors.New("Sagi did not understand that.")
	}
	return nil
}

func ecoRandHex(n int) string {
	b := make([]byte, n)
	if _, err := rand.Read(b); err != nil {
		// crypto/rand failing is very rare. Time still makes the value hard to guess.
		for i := range b {
			b[i] = byte(time.Now().UnixNano() >> (uint(i%8) * 8))
		}
	}
	return hex.EncodeToString(b)
}

func ecoCode() string {
	b := make([]byte, 4)
	_, _ = rand.Read(b)
	n := (uint32(b[0])<<24 | uint32(b[1])<<16 | uint32(b[2])<<8 | uint32(b[3])) % 1000000
	return fmt.Sprintf("%06d", n)
}

var ecoHeaderName = regexp.MustCompile(`^[A-Za-z0-9-]+$`)
var ecoHostName = regexp.MustCompile(`^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$`)

func ecoHostOK(hosts []string, host string) bool {
	host = strings.ToLower(strings.TrimSpace(host))
	for _, h := range hosts {
		if h == host {
			return true
		}
	}
	return false
}

// ecoRedirectPolicy keeps a skill inside its allowed sites, also after redirects.
func ecoRedirectPolicy(hosts []string) func(*http.Request, []*http.Request) error {
	return func(r *http.Request, via []*http.Request) error {
		if len(via) >= 5 {
			return errors.New("Too many redirects.")
		}
		if r.URL.Scheme != "https" {
			return errors.New("The website tried to send Sagi to an unsafe address.")
		}
		if len(hosts) > 0 && !ecoHostOK(hosts, r.URL.Hostname()) {
			return errors.New("The website tried to send Sagi to a site this skill is not allowed to open.")
		}
		return nil
	}
}

func ecoShort(s string, n int) string {
	r := []rune(s)
	if len(r) > n {
		return string(r[:n])
	}
	return s
}

// ---- ops used by the Sagi page (through /act)

// ecoOp handles the ecosystem ops. mine is false for every other op, so act() keeps its old path.
func ecoOp(op string, body []byte) (out []byte, err error, mine bool) {
	switch op {
	case "fetch":
		out, err = ecoFetch(body)
	case "sync_read":
		out, err = ecoSyncRead(body)
	case "sync_write":
		out, err = ecoSyncWrite(body)
	case "mcp":
		out, err = mcpOp(body)
	case "link_status", "link_toggle", "link_approve", "link_deny", "link_revoke", "link_poll", "link_reply", "link_heartbeat":
		out, err = linkPageOp(op, body)
	default:
		return nil, nil, false
	}
	return out, err, true
}

// ---- fetch proxy for skills, connectors and the Sagi Link SDK

func ecoFetch(body []byte) ([]byte, error) {
	var in struct {
		URL     string            `json:"url"`
		Method  string            `json:"method"`
		Headers map[string]string `json:"headers"`
		Body    string            `json:"body"`
		Hosts   []string          `json:"hosts"`
	}
	if err := ecoDecode(body, &in); err != nil {
		return nil, err
	}
	u, err := url.Parse(strings.TrimSpace(in.URL))
	if err != nil || u.Hostname() == "" {
		return nil, errors.New("That is not a web address.")
	}
	if u.Scheme != "https" {
		return nil, errors.New("Only safe https addresses can be used.")
	}
	if u.User != nil {
		return nil, errors.New("Do not put a password in the web address.")
	}
	hosts := make([]string, 0, len(in.Hosts))
	for _, h := range in.Hosts {
		h = strings.ToLower(strings.TrimSpace(h))
		if h == "" {
			continue
		}
		if !ecoHostName.MatchString(h) || strings.Contains(h, "..") || len(hosts) >= 20 {
			return nil, errors.New("That skill has an invalid site list.")
		}
		hosts = append(hosts, h)
	}
	if len(hosts) > 0 && !ecoHostOK(hosts, u.Hostname()) {
		return nil, errors.New("This skill is not allowed to open that site.")
	}
	method := strings.ToUpper(strings.TrimSpace(in.Method))
	if method == "" {
		method = http.MethodGet
	}
	if method != http.MethodGet && method != http.MethodPost {
		return nil, errors.New("Only GET and POST are allowed.")
	}
	if len(in.Headers) > 20 {
		return nil, errors.New("Too many headers.")
	}
	names := make([]string, 0, len(in.Headers))
	for k := range in.Headers {
		names = append(names, k)
	}
	sort.Strings(names)
	reqHeaders := http.Header{}
	for _, k := range names {
		v := strings.TrimSpace(in.Headers[k])
		lk := strings.ToLower(k)
		if !ecoHeaderName.MatchString(k) || lk == "host" || lk == "content-length" || strings.ContainsAny(k, "\r\n") {
			return nil, errors.New("One of the headers is not allowed.")
		}
		if strings.ContainsAny(v, "\r\n") || len(v) > 4000 {
			return nil, errors.New("One of the headers is not allowed.")
		}
		reqHeaders.Set(k, v)
	}
	var rbody io.Reader
	if method == http.MethodPost {
		if len(in.Body) > 1<<20 {
			return nil, errors.New("That request is too large.")
		}
		rbody = strings.NewReader(in.Body)
	}
	req, err := http.NewRequest(method, u.String(), rbody)
	if err != nil {
		return nil, errors.New("That is not a web address.")
	}
	for k, vs := range reqHeaders {
		for _, v := range vs {
			req.Header.Add(k, v)
		}
	}
	client := &http.Client{
		Timeout:       15 * time.Second,
		CheckRedirect: ecoRedirectPolicy(hosts),
	}
	resp, err := client.Do(req)
	if err != nil {
		if s := err.Error(); strings.Contains(s, "not allowed to open") || strings.Contains(s, "unsafe address") || strings.Contains(s, "Too many redirects") {
			return nil, errors.New("The website tried to send Sagi to a site it is not allowed to open.")
		}
		return nil, errors.New("Sagi could not reach that website.")
	}
	defer resp.Body.Close()
	raw, err := io.ReadAll(io.LimitReader(resp.Body, (2<<20)+1))
	if err != nil {
		return nil, errors.New("The website stopped sending its answer.")
	}
	if len(raw) > 2<<20 {
		return nil, errors.New("The answer is too large.")
	}
	text := ecoShort(string(raw), 200000)
	out := map[string]any{"status": resp.StatusCode, "type": resp.Header.Get("Content-Type"), "text": text}
	return json.Marshal(out)
}

// ---- private sync file, inside a folder in the owner's home (for example an iCloud or Drive folder)

func ecoFolder(folder string) (string, error) {
	folder = strings.TrimSpace(folder)
	if folder == "" {
		folder = "SagiSync"
	}
	if len(folder) > 300 || strings.ContainsAny(folder, "\\\x00") || filepath.IsAbs(folder) || strings.HasPrefix(folder, "/") || filepath.VolumeName(folder) != "" {
		return "", errors.New("Use a folder inside your home folder, like SagiSync.")
	}
	for _, part := range strings.Split(folder, "/") {
		if part == ".." {
			return "", errors.New("Use a folder inside your home folder, like SagiSync.")
		}
	}
	clean := filepath.Clean(folder)
	if clean == "." || clean == ".." || strings.HasPrefix(clean, "..") || filepath.IsAbs(clean) {
		return "", errors.New("Use a folder inside your home folder, like SagiSync.")
	}
	if strings.TrimSpace(home) == "" {
		return "", errors.New("Sagi could not find your home folder.")
	}
	root := filepath.Clean(home)
	full := filepath.Join(root, clean)
	rel, err := filepath.Rel(root, full)
	if err != nil || rel == ".." || strings.HasPrefix(rel, ".."+string(filepath.Separator)) {
		return "", errors.New("Use a folder inside your home folder, like SagiSync.")
	}
	return full, nil
}

func ecoSyncRead(body []byte) ([]byte, error) {
	var in struct {
		Folder string `json:"folder"`
	}
	if err := ecoDecode(body, &in); err != nil {
		return nil, err
	}
	dir, err := ecoFolder(in.Folder)
	if err != nil {
		return nil, err
	}
	p := filepath.Join(dir, "sagi-sync.enc")
	f, err := os.Open(p)
	if err != nil {
		if os.IsNotExist(err) {
			return []byte{}, nil
		}
		return nil, errors.New("Sagi could not read the sync file.")
	}
	defer f.Close()
	b, err := io.ReadAll(io.LimitReader(f, (8<<20)+1))
	if err != nil {
		return nil, errors.New("Sagi could not read the sync file.")
	}
	if len(b) > 8<<20 {
		return nil, errors.New("The sync file is too large.")
	}
	return b, nil
}

func ecoSyncWrite(body []byte) ([]byte, error) {
	var in struct {
		Folder string `json:"folder"`
		Data   string `json:"data"`
	}
	if err := ecoDecode(body, &in); err != nil {
		return nil, err
	}
	if len(in.Data) > 8<<20 {
		return nil, errors.New("The sync file is too large.")
	}
	dir, err := ecoFolder(in.Folder)
	if err != nil {
		return nil, err
	}
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return nil, errors.New("Sagi could not make the sync folder.")
	}
	p := filepath.Join(dir, "sagi-sync.enc")
	tmp := filepath.Join(dir, ".sagi-sync-"+ecoRandHex(6)+".tmp")
	if err := os.WriteFile(tmp, []byte(in.Data), 0o600); err != nil {
		return nil, errors.New("Sagi could not save the sync file.")
	}
	if err := os.Rename(tmp, p); err != nil {
		_ = os.Remove(tmp)
		return nil, errors.New("Sagi could not save the sync file.")
	}
	return []byte("ok"), nil
}

// ---- Sagi Link: apps on this computer ask the owner, then use a token

var linkScopes = map[string]bool{"read": true, "ask": true, "remember": true, "notify": true}

type linkApp struct {
	ID        string   `json:"id"`
	Name      string   `json:"name"`
	Scopes    []string `json:"scopes"`
	Token     string   `json:"token"`
	CreatedAt int64    `json:"createdAt"`
	LastUsed  int64    `json:"lastUsed"`
}

type linkPair struct {
	ID        string   `json:"id"`
	Name      string   `json:"name"`
	Scopes    []string `json:"scopes"`
	Code      string   `json:"code"`
	At        int64    `json:"at"`
	ExpiresAt int64    `json:"expiresAt"`
	State     string   `json:"state"`
	AppID     string   `json:"-"`
}

type linkJob struct {
	ID      string `json:"id"`
	Type    string `json:"type"`
	AppID   string `json:"appId"`
	App     string `json:"app"`
	Text    string `json:"text"`
	At      int64  `json:"at"`
	State   string `json:"state"`
	Reply   string `json:"reply,omitempty"`
	Error   string `json:"error,omitempty"`
	TakenAt int64  `json:"-"`
}

type linkStore struct {
	Enabled bool       `json:"enabled"`
	Apps    []*linkApp `json:"apps"`
}

var linkMu sync.Mutex
var linkLoaded bool
var linkState linkStore
var linkPairs []*linkPair
var linkJobs []*linkJob
var linkBeat struct {
	Online bool
	Model  string
	Name   string
	At     int64
}

func linkLoadLocked() {
	if linkLoaded {
		return
	}
	linkLoaded = true
	if dir == "" {
		return
	}
	b, err := os.ReadFile(sub("link.json"))
	if err != nil {
		return
	}
	var s linkStore
	if json.Unmarshal(b, &s) == nil {
		linkState.Enabled = s.Enabled
		for _, a := range s.Apps {
			if a != nil && a.ID != "" && a.Token != "" {
				linkState.Apps = append(linkState.Apps, a)
			}
		}
	}
}

func linkSaveLocked() {
	if dir == "" {
		return
	}
	b, _ := json.Marshal(linkState)
	_ = os.WriteFile(sub("link.json"), b, 0o600)
}

func linkCleanupLocked(now int64) {
	pairs := linkPairs[:0]
	for _, p := range linkPairs {
		if p.ExpiresAt > now {
			pairs = append(pairs, p)
		}
	}
	linkPairs = pairs
	jobs := linkJobs[:0]
	for _, j := range linkJobs {
		if now-j.At < 600000 && j.State != "expired" {
			jobs = append(jobs, j)
		}
	}
	if len(jobs) > 20 {
		jobs = jobs[len(jobs)-20:]
	}
	linkJobs = jobs
}

func linkPairByLocked(what string) *linkPair {
	what = strings.TrimSpace(what)
	if what == "" {
		return nil
	}
	for _, p := range linkPairs {
		if p.ID == what || p.Code == what {
			return p
		}
	}
	return nil
}

func linkJobByLocked(id string) *linkJob {
	for _, j := range linkJobs {
		if j.ID == id {
			return j
		}
	}
	return nil
}

func linkAppByTokenLocked(tok string) *linkApp {
	for _, a := range linkState.Apps {
		if a.Token == tok && tok != "" {
			return a
		}
	}
	return nil
}

func linkHasScope(a *linkApp, scope string) bool {
	for _, s := range a.Scopes {
		if s == scope {
			return true
		}
	}
	return false
}

func linkReadJSON(r *http.Request, v any) error {
	b, err := io.ReadAll(io.LimitReader(r.Body, (64<<10)+1))
	if err != nil || len(b) > 64<<10 {
		return errors.New("Sagi did not understand that.")
	}
	if err := ecoDecode(b, v); err != nil {
		return err
	}
	return nil
}

func linkCORS(w http.ResponseWriter) {
	w.Header().Set("Access-Control-Allow-Origin", "*")
	w.Header().Set("Access-Control-Allow-Headers", "Authorization, Content-Type")
	w.Header().Set("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
	w.Header().Set("Access-Control-Max-Age", "600")
}

func linkHostOK(host string) bool {
	switch host {
	case addr, "127.0.0.1:8765", "[::1]:8765":
		return true
	}
	return false
}

func linkErr(w http.ResponseWriter, code int, msg string) {
	ecoJSON(w, code, map[string]any{"error": msg})
}

func serveLink(w http.ResponseWriter, r *http.Request) {
	linkCORS(w)
	w.Header().Set("Cache-Control", "no-store")
	if r.Method == http.MethodOptions {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	if !linkHostOK(r.Host) {
		linkErr(w, http.StatusForbidden, "Sagi Link is only for this computer.")
		return
	}
	path := strings.TrimPrefix(r.URL.Path, "/link/v1")
	linkMu.Lock()
	linkLoadLocked()
	enabled := linkState.Enabled
	linkMu.Unlock()
	if !enabled {
		linkErr(w, http.StatusForbidden, "Sagi Link is off.")
		return
	}
	switch path {
	case "/pair":
		linkPairEndpoint(w, r)
	case "/status", "/ask", "/remember", "/notify", "/result":
		linkAPI(w, r, path)
	default:
		linkErr(w, http.StatusNotFound, "There is no such Sagi Link address.")
	}
}

func linkPairEndpoint(w http.ResponseWriter, r *http.Request) {
	if r.Method == http.MethodGet {
		id := r.URL.Query().Get("id")
		linkMu.Lock()
		defer linkMu.Unlock()
		linkCleanupLocked(time.Now().UnixMilli())
		p := linkPairByLocked(id)
		if p == nil || p.ID != strings.TrimSpace(id) {
			ecoJSON(w, 200, map[string]any{"status": "unknown"})
			return
		}
		if p.State == "approved" {
			for _, a := range linkState.Apps {
				if a.ID == p.AppID {
					ecoJSON(w, 200, map[string]any{"status": "approved", "token": a.Token, "scopes": p.Scopes, "name": p.Name})
					return
				}
			}
			ecoJSON(w, 200, map[string]any{"status": "unknown"})
			return
		}
		ecoJSON(w, 200, map[string]any{"status": p.State})
		return
	}
	if r.Method != http.MethodPost {
		linkErr(w, http.StatusMethodNotAllowed, "Use GET or POST here.")
		return
	}
	var in struct {
		Name   string   `json:"name"`
		Scopes []string `json:"scopes"`
	}
	if err := linkReadJSON(r, &in); err != nil {
		linkErr(w, 400, err.Error())
		return
	}
	name := strings.TrimSpace(in.Name)
	if len([]rune(name)) < 1 || len([]rune(name)) > 60 {
		linkErr(w, 400, "Give the app a short name.")
		return
	}
	scopes := in.Scopes
	if len(scopes) == 0 {
		scopes = []string{"read"}
	}
	seen := map[string]bool{}
	clean := []string{}
	for _, s := range scopes {
		s = strings.ToLower(strings.TrimSpace(s))
		if !linkScopes[s] {
			linkErr(w, 400, "That permission is not known.")
			return
		}
		if !seen[s] {
			seen[s] = true
			clean = append(clean, s)
		}
	}
	now := time.Now().UnixMilli()
	linkMu.Lock()
	defer linkMu.Unlock()
	linkCleanupLocked(now)
	waiting := 0
	for _, p := range linkPairs {
		if p.State == "pending" {
			waiting++
		}
	}
	if waiting >= 10 {
		linkErr(w, 429, "Too many pairing requests. Try again in a few minutes.")
		return
	}
	p := &linkPair{ID: "pr_" + ecoRandHex(8), Name: name, Scopes: clean, Code: ecoCode(), At: now, ExpiresAt: now + 300000, State: "pending"}
	linkPairs = append(linkPairs, p)
	ecoJSON(w, 200, map[string]any{"id": p.ID, "code": p.Code, "expiresAt": p.ExpiresAt})
}

func linkAuth(r *http.Request) *linkApp {
	h := strings.TrimSpace(r.Header.Get("Authorization"))
	if !strings.HasPrefix(h, "Bearer ") {
		return nil
	}
	tok := strings.TrimSpace(strings.TrimPrefix(h, "Bearer "))
	if tok == "" {
		return nil
	}
	linkMu.Lock()
	defer linkMu.Unlock()
	linkLoadLocked()
	a := linkAppByTokenLocked(tok)
	if a == nil {
		return nil
	}
	a.LastUsed = time.Now().UnixMilli()
	linkSaveLocked()
	return a
}

func linkAPI(w http.ResponseWriter, r *http.Request, path string) {
	app := linkAuth(r)
	if app == nil {
		linkErr(w, http.StatusUnauthorized, "Pair this app with Sagi first.")
		return
	}
	switch path {
	case "/status":
		if r.Method != http.MethodGet {
			linkErr(w, 405, "Use GET here.")
			return
		}
		if !linkHasScope(app, "read") {
			linkErr(w, 403, "This app is not allowed to read Sagi's status.")
			return
		}
		linkMu.Lock()
		name := linkBeat.Name
		if name == "" {
			name = "Sagi"
		}
		now := time.Now().UnixMilli()
		online := linkBeat.Online && linkBeat.At > 0 && now-linkBeat.At < 60000
		out := map[string]any{"ok": true, "app": "Sagi", "name": name, "online": online, "model": linkBeat.Model, "at": linkBeat.At}
		linkMu.Unlock()
		ecoJSON(w, 200, out)
	case "/ask", "/remember":
		if r.Method != http.MethodPost {
			linkErr(w, 405, "Use POST here.")
			return
		}
		scope, kind, maxLen := "ask", "ask", 2000
		if path == "/remember" {
			scope, kind, maxLen = "remember", "remember", 400
		}
		if !linkHasScope(app, scope) {
			linkErr(w, 403, "This app is not allowed to do that.")
			return
		}
		var in struct {
			Text string `json:"text"`
		}
		if err := linkReadJSON(r, &in); err != nil {
			linkErr(w, 400, err.Error())
			return
		}
		text := strings.TrimSpace(in.Text)
		if len([]rune(text)) < 1 || len([]rune(text)) > maxLen {
			linkErr(w, 400, "Write a short request first.")
			return
		}
		now := time.Now().UnixMilli()
		linkMu.Lock()
		linkCleanupLocked(now)
		j := &linkJob{ID: "jl_" + ecoRandHex(8), Type: kind, AppID: app.ID, App: app.Name, Text: text, At: now, State: "waiting"}
		linkJobs = append(linkJobs, j)
		linkMu.Unlock()
		ecoJSON(w, 200, map[string]any{"id": j.ID, "status": "waiting"})
	case "/notify":
		if r.Method != http.MethodPost {
			linkErr(w, 405, "Use POST here.")
			return
		}
		if !linkHasScope(app, "notify") {
			linkErr(w, 403, "This app is not allowed to send notifications.")
			return
		}
		var in struct {
			Text  string `json:"text"`
			Title string `json:"title"`
		}
		if err := linkReadJSON(r, &in); err != nil {
			linkErr(w, 400, err.Error())
			return
		}
		text := strings.TrimSpace(in.Text)
		if len([]rune(text)) < 1 || len([]rune(text)) > 200 {
			linkErr(w, 400, "Write a short message first.")
			return
		}
		title := strings.TrimSpace(in.Title)
		if title == "" {
			title = "Sagi"
		}
		notify(ecoShort(title, 60), ecoShort(text, 200))
		ecoJSON(w, 200, map[string]any{"ok": true})
	case "/result":
		if r.Method != http.MethodGet {
			linkErr(w, 405, "Use GET here.")
			return
		}
		id := r.URL.Query().Get("id")
		linkMu.Lock()
		linkCleanupLocked(time.Now().UnixMilli())
		j := linkJobByLocked(id)
		if j == nil || j.AppID != app.ID {
			linkMu.Unlock()
			linkErr(w, 404, "That request is not here any more.")
			return
		}
		out := map[string]any{"id": j.ID, "status": j.State}
		if j.Reply != "" {
			out["reply"] = j.Reply
		}
		if j.Error != "" {
			out["error"] = j.Error
		}
		linkMu.Unlock()
		ecoJSON(w, 200, out)
	}
}

// linkPageOp is called by the Sagi page itself (Origin checked by serveAct).
func linkPageOp(op string, body []byte) ([]byte, error) {
	now := time.Now().UnixMilli()
	switch op {
	case "link_status":
		linkMu.Lock()
		defer linkMu.Unlock()
		linkLoadLocked()
		linkCleanupLocked(now)
		apps := make([]map[string]any, 0, len(linkState.Apps))
		for _, a := range linkState.Apps {
			apps = append(apps, map[string]any{"id": a.ID, "name": a.Name, "scopes": a.Scopes, "createdAt": a.CreatedAt, "lastUsed": a.LastUsed})
		}
		pending := make([]map[string]any, 0)
		for _, p := range linkPairs {
			if p.State == "pending" {
				pending = append(pending, map[string]any{"id": p.ID, "name": p.Name, "scopes": p.Scopes, "code": p.Code, "at": p.At, "expiresAt": p.ExpiresAt})
			}
		}
		jobs := make([]map[string]any, 0)
		for i := len(linkJobs) - 1; i >= 0 && len(jobs) < 20; i-- {
			j := linkJobs[i]
			jobs = append(jobs, map[string]any{"id": j.ID, "type": j.Type, "app": j.App, "text": j.Text, "at": j.At, "state": j.State, "reply": j.Reply})
		}
		return json.Marshal(map[string]any{"enabled": linkState.Enabled, "pairUrl": "http://localhost:8765/link/v1", "apps": apps, "pending": pending, "jobs": jobs})
	case "link_toggle":
		var in struct {
			On bool `json:"on"`
		}
		if err := ecoDecode(body, &in); err != nil {
			return nil, err
		}
		linkMu.Lock()
		linkLoadLocked()
		linkState.Enabled = in.On
		linkSaveLocked()
		linkMu.Unlock()
		return json.Marshal(map[string]any{"enabled": in.On})
	case "link_approve":
		var in struct {
			Code string `json:"code"`
			ID   string `json:"id"`
		}
		if err := ecoDecode(body, &in); err != nil {
			return nil, err
		}
		what := in.ID
		if what == "" {
			what = in.Code
		}
		linkMu.Lock()
		defer linkMu.Unlock()
		linkLoadLocked()
		linkCleanupLocked(now)
		p := linkPairByLocked(what)
		if p == nil {
			return nil, errors.New("That pairing request is over. Ask the app to try again.")
		}
		if p.State != "pending" {
			return nil, errors.New("That pairing request was already answered.")
		}
		a := &linkApp{ID: "tk_" + ecoRandHex(8), Name: p.Name, Scopes: p.Scopes, Token: "slk_" + ecoRandHex(32), CreatedAt: now}
		linkState.Apps = append(linkState.Apps, a)
		p.State = "approved"
		p.AppID = a.ID
		p.ExpiresAt = now + 600000
		linkSaveLocked()
		return json.Marshal(map[string]any{"ok": true, "app": map[string]any{"id": a.ID, "name": a.Name, "scopes": a.Scopes, "createdAt": a.CreatedAt, "lastUsed": 0}})
	case "link_deny":
		var in struct {
			Code string `json:"code"`
			ID   string `json:"id"`
		}
		if err := ecoDecode(body, &in); err != nil {
			return nil, err
		}
		what := in.ID
		if what == "" {
			what = in.Code
		}
		linkMu.Lock()
		defer linkMu.Unlock()
		linkCleanupLocked(now)
		p := linkPairByLocked(what)
		if p == nil {
			return nil, errors.New("That pairing request is over.")
		}
		if p.State == "pending" {
			p.State = "denied"
		}
		return json.Marshal(map[string]any{"ok": true})
	case "link_revoke":
		var in struct {
			ID string `json:"id"`
		}
		if err := ecoDecode(body, &in); err != nil {
			return nil, err
		}
		linkMu.Lock()
		linkLoadLocked()
		keep := linkState.Apps[:0]
		for _, a := range linkState.Apps {
			if a.ID != in.ID {
				keep = append(keep, a)
			}
		}
		linkState.Apps = keep
		linkSaveLocked()
		linkMu.Unlock()
		return json.Marshal(map[string]any{"ok": true})
	case "link_poll":
		linkMu.Lock()
		linkCleanupLocked(now)
		out := make([]map[string]any, 0)
		for _, j := range linkJobs {
			waiting := j.State == "waiting"
			// A job stuck in "taken" for 15 seconds goes back to Sagi, for example after a page reload.
			stale := j.State == "taken" && now-j.TakenAt > 15000
			if (waiting || stale) && (j.Type == "ask" || j.Type == "remember") {
				j.State = "taken"
				j.TakenAt = now
				out = append(out, map[string]any{"id": j.ID, "type": j.Type, "app": j.App, "text": j.Text})
			}
		}
		linkMu.Unlock()
		return json.Marshal(map[string]any{"jobs": out})
	case "link_reply":
		var in struct {
			ID    string `json:"id"`
			Reply string `json:"reply"`
			Error string `json:"error"`
		}
		if err := ecoDecode(body, &in); err != nil {
			return nil, err
		}
		linkMu.Lock()
		j := linkJobByLocked(in.ID)
		if j == nil {
			linkMu.Unlock()
			return nil, errors.New("That request is over.")
		}
		if in.Error != "" {
			j.State = "error"
			j.Error = ecoShort(in.Error, 500)
		} else {
			j.State = "done"
			j.Reply = ecoShort(in.Reply, 8000)
		}
		linkMu.Unlock()
		return json.Marshal(map[string]any{"ok": true})
	case "link_heartbeat":
		var in struct {
			Online bool   `json:"online"`
			Model  string `json:"model"`
			Name   string `json:"name"`
		}
		if err := ecoDecode(body, &in); err != nil {
			return nil, err
		}
		linkMu.Lock()
		linkBeat.Online = in.Online
		linkBeat.Model = ecoShort(strings.TrimSpace(in.Model), 80)
		linkBeat.Name = ecoShort(strings.TrimSpace(in.Name), 80)
		linkBeat.At = now
		linkMu.Unlock()
		return json.Marshal(map[string]any{"ok": true})
	}
	return nil, errors.New("Sagi did not understand that.")
}
