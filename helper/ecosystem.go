package main

// Sagi ecosystem v1: local Link API, private sync files, and a small fetch proxy.
// Only the Sagi page may use the /act ops. Other apps on this computer use /link/v1 with a token
// that the owner approves in Sagi.

import (
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/netip"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"sync"
	"syscall"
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

// ecoRandRead can be replaced in tests to check that failures are refused and never replaced with weak values.
var ecoRandRead = rand.Read

func ecoRandHex(n int) (string, error) {
	b := make([]byte, n)
	if _, err := ecoRandRead(b); err != nil {
		return "", errors.New("Sagi could not make a safe random value.")
	}
	return hex.EncodeToString(b), nil
}

func ecoCode() (string, error) {
	b := make([]byte, 4)
	if _, err := ecoRandRead(b); err != nil {
		return "", errors.New("Sagi could not make a safe random value.")
	}
	n := (uint32(b[0])<<24 | uint32(b[1])<<16 | uint32(b[2])<<8 | uint32(b[3])) % 1000000
	return fmt.Sprintf("%06d", n), nil
}

// ecoTokenEqual compares two secrets in constant time. Empty tokens never match.
func ecoTokenEqual(a, b string) bool {
	if len(a) == 0 || len(a) != len(b) {
		return false
	}
	return subtle.ConstantTimeCompare([]byte(a), []byte(b)) == 1
}

var errEcoUnsafeAddr = errors.New("unsafe address")

// ecoOriginKey gives scheme://host:port for a strict same-origin comparison.
func ecoOriginKey(u *url.URL) string {
	if u == nil {
		return ""
	}
	scheme := strings.ToLower(u.Scheme)
	host := strings.ToLower(u.Hostname())
	port := u.Port()
	if port == "" {
		switch scheme {
		case "https":
			port = "443"
		case "http":
			port = "80"
		}
	}
	return scheme + "://" + host + ":" + port
}

func ecoSameOrigin(a, b *url.URL) bool {
	ka := ecoOriginKey(a)
	return ka != "" && ka == ecoOriginKey(b)
}

// ecoLocalHost is true for the computer itself and names that only exist on the home network.
func ecoLocalHost(host string) bool {
	h := strings.ToLower(strings.Trim(strings.TrimSpace(host), "[]"))
	return h == "localhost" || h == "127.0.0.1" || h == "::1" || strings.HasSuffix(h, ".local")
}

// ecoDialGuard refuses a dial that goes to a private, loopback or link-local address, unless the
// address in the request was already a literal local/LAN host. A public name that resolves to a
// home address is refused, so DNS rebinding cannot reach this computer or the home network.
func ecoDialGuard(host string, allowLiteral bool) func(string, string, syscall.RawConn) error {
	h := strings.ToLower(strings.Trim(strings.TrimSpace(host), "[]"))
	target, ipErr := netip.ParseAddr(h)
	loopName := h == "localhost" || h == "127.0.0.1" || h == "::1"
	mdnsName := strings.HasSuffix(h, ".local")
	return func(_, at string, _ syscall.RawConn) error {
		a, err := netip.ParseAddrPort(at)
		if err != nil {
			return errEcoUnsafeAddr
		}
		ip := a.Addr().Unmap()
		if !atHome(ip) {
			return nil
		}
		if !allowLiteral {
			return errEcoUnsafeAddr
		}
		if ipErr == nil {
			// The address in the request was a literal IP: only that exact address may be dialed.
			if ip == target.Unmap() {
				return nil
			}
			return errEcoUnsafeAddr
		}
		if loopName && ip.IsLoopback() {
			return nil
		}
		if mdnsName && (ip.IsPrivate() || ip.IsLinkLocalUnicast()) {
			return nil
		}
		return errEcoUnsafeAddr
	}
}

// ecoTransport uses no system proxy (which could bypass the dial guard) and checks every dial, including redirects.
func ecoTransport(host string, allowLiteral bool) *http.Transport {
	return &http.Transport{
		Proxy: nil,
		DialContext: (&net.Dialer{
			Timeout: 10 * time.Second,
			Control: ecoDialGuard(host, allowLiteral),
		}).DialContext,
		TLSHandshakeTimeout: 10 * time.Second,
		DisableKeepAlives:   true,
	}
}

func ecoSHA(b []byte) string {
	h := sha256.Sum256(b)
	return hex.EncodeToString(h[:])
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
		if len(via) > 0 && !ecoSameOrigin(via[0].URL, r.URL) {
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
	case "mcp_http":
		out, err = ecoMcpHTTP(body)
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
		if !ecoHeaderName.MatchString(k) || lk == "host" || lk == "content-length" || lk == "connection" || lk == "transfer-encoding" || lk == "accept-encoding" || lk == "upgrade" || strings.ContainsAny(k, "\r\n") {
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
		Transport:     ecoTransport(u.Hostname(), false),
		CheckRedirect: ecoRedirectPolicy(hosts),
	}
	resp, err := client.Do(req)
	if err != nil {
		if errors.Is(err, errEcoUnsafeAddr) {
			return nil, errors.New("The website tried to send Sagi to a site it is not allowed to open.")
		}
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

// ecoMcpHTTP lets the Sagi page talk to remote MCP servers even when the server does not allow
// browser connections (CORS). It uses only POST, accepts https or http on this computer, and keeps
// request headers on this computer.
func ecoMcpHTTP(body []byte) ([]byte, error) {
	var in struct {
		URL     string            `json:"url"`
		Headers map[string]string `json:"headers"`
		Body    string            `json:"body"`
	}
	if err := ecoDecode(body, &in); err != nil {
		return nil, err
	}
	u, err := url.Parse(strings.TrimSpace(in.URL))
	if err != nil || u.Hostname() == "" || u.User != nil {
		return nil, errors.New("That is not a connector address.")
	}
	local := func(h string) bool {
		h = strings.ToLower(strings.Trim(h, "[]"))
		return h == "localhost" || h == "127.0.0.1" || h == "::1" || strings.HasSuffix(h, ".local")
	}
	scheme := strings.ToLower(u.Scheme)
	if scheme != "https" && !(scheme == "http" && local(u.Hostname())) {
		return nil, errors.New("Remote connectors need a safe https address, or http for this computer.")
	}
	if len(in.Headers) > 20 {
		return nil, errors.New("Too many headers.")
	}
	names := make([]string, 0, len(in.Headers))
	for k := range in.Headers {
		names = append(names, k)
	}
	sort.Strings(names)
	bad := map[string]bool{"host": true, "content-length": true, "connection": true, "transfer-encoding": true, "accept-encoding": true, "upgrade": true}
	reqHeaders := http.Header{}
	for _, k := range names {
		v := strings.TrimSpace(in.Headers[k])
		lk := strings.ToLower(k)
		if !ecoHeaderName.MatchString(k) || bad[lk] || strings.ContainsAny(k, "\r\n") {
			return nil, errors.New("One of the headers is not allowed.")
		}
		if strings.ContainsAny(v, "\r\n") || len(v) > 4000 {
			return nil, errors.New("One of the headers is not allowed.")
		}
		reqHeaders.Set(k, v)
	}
	if len(in.Body) > 1<<20 {
		return nil, errors.New("That request is too large.")
	}
	req, err := http.NewRequest(http.MethodPost, u.String(), strings.NewReader(in.Body))
	if err != nil {
		return nil, errors.New("That is not a connector address.")
	}
	for k, vs := range reqHeaders {
		for _, v := range vs {
			req.Header.Add(k, v)
		}
	}
	client := &http.Client{
		Timeout:   20 * time.Second,
		Transport: ecoTransport(u.Hostname(), true),
		CheckRedirect: func(r *http.Request, via []*http.Request) error {
			if len(via) >= 4 {
				return errors.New("The connector tried to send Sagi to an unsafe address.")
			}
			if r.URL.User != nil {
				return errors.New("The connector tried to send Sagi to an unsafe address.")
			}
			s := strings.ToLower(r.URL.Scheme)
			if s != "https" && !(s == "http" && local(r.URL.Hostname())) {
				return errors.New("The connector tried to send Sagi to an unsafe address.")
			}
			// Never carry connector headers (such as an API key) to another site or port.
			if len(via) > 0 && !ecoSameOrigin(via[0].URL, r.URL) {
				return errors.New("The connector tried to send Sagi to an unsafe address.")
			}
			return nil
		},
	}
	resp, err := client.Do(req)
	if err != nil {
		if errors.Is(err, errEcoUnsafeAddr) {
			return nil, errors.New("The connector tried to send Sagi to an unsafe address.")
		}
		if s := err.Error(); strings.Contains(s, "unsafe address") || strings.Contains(s, "Too many redirects") {
			return nil, errors.New("The connector tried to send Sagi to an unsafe address.")
		}
		return nil, errors.New("Sagi could not reach this connector. Check the address and your internet connection.")
	}
	defer resp.Body.Close()
	raw, err := io.ReadAll(io.LimitReader(resp.Body, (2<<20)+1))
	if err != nil {
		return nil, errors.New("The connector stopped sending its answer.")
	}
	if len(raw) > 2<<20 {
		return nil, errors.New("The answer is too large.")
	}
	return json.Marshal(map[string]any{
		"status": resp.StatusCode, "type": resp.Header.Get("Content-Type"),
		"sessionId": resp.Header.Get("Mcp-Session-Id"), "text": string(raw),
	})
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
	unsafe := errors.New("Use a folder inside your home folder, like SagiSync.")
	root := filepath.Clean(home)
	if real, err := filepath.EvalSymlinks(root); err == nil {
		root = real
	} else if !os.IsNotExist(err) {
		return "", unsafe
	}
	full := filepath.Join(root, clean)
	// Resolve the nearest existing ancestor, so a symlink inside home cannot lead outside it.
	cur, rest := full, ""
	for {
		real, err := filepath.EvalSymlinks(cur)
		if err == nil {
			full = filepath.Join(real, rest)
			break
		}
		if !os.IsNotExist(err) {
			return "", unsafe
		}
		parent := filepath.Dir(cur)
		if parent == cur {
			return "", unsafe
		}
		if rest == "" {
			rest = filepath.Base(cur)
		} else {
			rest = filepath.Join(filepath.Base(cur), rest)
		}
		cur = parent
	}
	rel, err := filepath.Rel(root, full)
	if err != nil || rel == ".." || strings.HasPrefix(rel, ".."+string(filepath.Separator)) || filepath.IsAbs(rel) {
		return "", unsafe
	}
	return full, nil
}

var ecoSyncMu sync.Mutex

// ecoReadSyncFile reads the sync file while refusing symlinks and files that are too large.
func ecoReadSyncFile(p string) ([]byte, bool, error) {
	if fi, err := os.Lstat(p); err == nil {
		if fi.Mode()&os.ModeSymlink != 0 || !fi.Mode().IsRegular() {
			return nil, false, errors.New("The sync file is not safe.")
		}
		if fi.Size() > 8<<20 {
			return nil, false, errors.New("The sync file is too large.")
		}
	} else if !os.IsNotExist(err) {
		return nil, false, errors.New("Sagi could not read the sync file.")
	}
	f, err := os.Open(p)
	if err != nil {
		if os.IsNotExist(err) {
			return nil, false, nil
		}
		return nil, false, errors.New("Sagi could not read the sync file.")
	}
	defer f.Close()
	b, err := io.ReadAll(io.LimitReader(f, (8<<20)+1))
	if err != nil {
		return nil, false, errors.New("Sagi could not read the sync file.")
	}
	if len(b) > 8<<20 {
		return nil, false, errors.New("The sync file is too large.")
	}
	return b, true, nil
}

// ecoSyncRead returns JSON {data, rev}. rev is a hash of the locked file, used for safe writes.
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
	ecoSyncMu.Lock()
	defer ecoSyncMu.Unlock()
	b, exists, err := ecoReadSyncFile(filepath.Join(dir, "sagi-sync.enc"))
	if err != nil {
		return nil, err
	}
	rev := ""
	if exists {
		rev = ecoSHA(b)
	}
	return json.Marshal(map[string]any{"data": string(b), "rev": rev})
}

// ecoSyncWrite stores the locked file. When ifRev is provided, it refuses to replace a newer copy.
func ecoSyncWrite(body []byte) ([]byte, error) {
	var in struct {
		Folder string  `json:"folder"`
		Data   string  `json:"data"`
		IfRev  *string `json:"ifRev"`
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
	ecoSyncMu.Lock()
	defer ecoSyncMu.Unlock()
	p := filepath.Join(dir, "sagi-sync.enc")
	if fi, err := os.Lstat(p); err == nil && fi.Mode()&os.ModeSymlink != 0 {
		return nil, errors.New("The sync file is not safe.")
	}
	if in.IfRev != nil {
		cur, exists, err := ecoReadSyncFile(p)
		if err != nil {
			return nil, err
		}
		rev := ""
		if exists {
			rev = ecoSHA(cur)
		}
		if rev != *in.IfRev {
			return nil, errors.New("The sync changed on another computer. Sync again to merge the new changes.")
		}
	}
	name, err := ecoRandHex(6)
	if err != nil {
		return nil, errors.New("Sagi could not save the sync file.")
	}
	tmp := filepath.Join(dir, ".sagi-sync-"+name+".tmp")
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

var linkScopes = map[string]bool{"read": true, "ask": true, "remember": true, "notify": true, "automate": true}

const (
	linkTokenTTL   int64 = 30 * 24 * 60 * 60 * 1000 // 30 days, moved forward when the app is used
	linkMaxPending       = 3                        // waiting pairing requests at one time
)

type linkApp struct {
	ID        string   `json:"id"`
	Name      string   `json:"name"`
	Scopes    []string `json:"scopes"`
	Token     string   `json:"token"`
	CreatedAt int64    `json:"createdAt"`
	LastUsed  int64    `json:"lastUsed"`
	ExpiresAt int64    `json:"expiresAt,omitempty"`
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

func linkLoadLocked() error {
	if linkLoaded {
		return nil
	}
	if dir == "" {
		linkLoaded = true
		return nil
	}
	b, err := os.ReadFile(sub("link.json"))
	if err != nil {
		if os.IsNotExist(err) {
			linkLoaded = true
			return nil
		}
		return errors.New("Sagi could not read the Link app list.")
	}
	var s linkStore
	if err := json.Unmarshal(b, &s); err != nil {
		return errors.New("The Sagi Link app list is damaged. Remove link.json in Sagi's folder, then pair again.")
	}
	linkState.Enabled = s.Enabled
	linkState.Apps = nil
	for _, a := range s.Apps {
		if a != nil && a.ID != "" && a.Token != "" {
			if a.ExpiresAt == 0 {
				if a.CreatedAt > 0 {
					a.ExpiresAt = a.CreatedAt + linkTokenTTL
				} else {
					a.ExpiresAt = time.Now().UnixMilli() + linkTokenTTL
				}
			}
			linkState.Apps = append(linkState.Apps, a)
		}
	}
	linkLoaded = true
	return nil
}

func linkSaveLocked() error {
	if dir == "" {
		return errors.New("Sagi's folder is not ready.")
	}
	b, err := json.Marshal(linkState)
	if err != nil {
		return errors.New("Sagi could not save the Link app list.")
	}
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return errors.New("Sagi could not save the Link app list.")
	}
	name, err := ecoRandHex(6)
	if err != nil {
		return err
	}
	tmp := sub("link-" + name + ".tmp")
	if err := os.WriteFile(tmp, b, 0o600); err != nil {
		_ = os.Remove(tmp)
		return errors.New("Sagi could not save the Link app list.")
	}
	if err := os.Rename(tmp, sub("link.json")); err != nil {
		_ = os.Remove(tmp)
		return errors.New("Sagi could not save the Link app list.")
	}
	return nil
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
	var found *linkApp
	for _, a := range linkState.Apps {
		if a != nil && ecoTokenEqual(a.Token, tok) {
			found = a
		}
	}
	return found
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

// linkPairOriginAllowed limits pairing requests from a browser to the Sagi page on this computer.
func linkPairOriginAllowed(origin string) bool {
	if origin == "" {
		return false
	}
	u, err := url.Parse(origin)
	if err != nil || (u.Scheme != "http" && u.Scheme != "https") {
		return false
	}
	h := strings.ToLower(u.Hostname())
	return (h == "localhost" || h == "127.0.0.1" || h == "::1") && u.Port() == "8765"
}

func linkCORS(w http.ResponseWriter, r *http.Request, pair bool) {
	if pair {
		// Pairing prompts are for the Sagi page only. Other websites must not queue them.
		origin := r.Header.Get("Origin")
		if origin == "" || !linkPairOriginAllowed(origin) {
			return
		}
		w.Header().Set("Access-Control-Allow-Origin", origin)
		w.Header().Add("Vary", "Origin")
	} else {
		w.Header().Set("Access-Control-Allow-Origin", "*")
	}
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
	path := strings.TrimPrefix(r.URL.Path, "/link/v1")
	pair := path == "/pair"
	linkCORS(w, r, pair)
	w.Header().Set("Cache-Control", "no-store")
	origin := r.Header.Get("Origin")
	if pair && origin != "" && !linkPairOriginAllowed(origin) {
		linkErr(w, http.StatusForbidden, "Sagi Link pairing is only for the Sagi page.")
		return
	}
	if r.Method == http.MethodOptions {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	if !linkHostOK(r.Host) {
		linkErr(w, http.StatusForbidden, "Sagi Link is only for this computer.")
		return
	}
	linkMu.Lock()
	loadErr := linkLoadLocked()
	enabled := linkState.Enabled
	linkMu.Unlock()
	if loadErr != nil {
		linkErr(w, http.StatusInternalServerError, loadErr.Error())
		return
	}
	if !enabled {
		linkErr(w, http.StatusForbidden, "Sagi Link is off.")
		return
	}
	switch path {
	case "/pair":
		linkPairEndpoint(w, r)
	case "/status", "/ask", "/remember", "/notify", "/automate", "/result":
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
	if waiting >= linkMaxPending {
		linkErr(w, 429, "Too many pairing requests. Try again in a few minutes.")
		return
	}
	id, err := ecoRandHex(8)
	if err != nil {
		linkErr(w, 500, err.Error())
		return
	}
	code, err := ecoCode()
	if err != nil {
		linkErr(w, 500, err.Error())
		return
	}
	p := &linkPair{ID: "pr_" + id, Name: name, Scopes: clean, Code: code, At: now, ExpiresAt: now + 300000, State: "pending"}
	linkPairs = append(linkPairs, p)
	ecoJSON(w, 200, map[string]any{"id": p.ID, "code": p.Code, "expiresAt": p.ExpiresAt})
}

func linkAuth(r *http.Request) (*linkApp, error) {
	h := strings.TrimSpace(r.Header.Get("Authorization"))
	if !strings.HasPrefix(h, "Bearer ") {
		return nil, nil
	}
	tok := strings.TrimSpace(strings.TrimPrefix(h, "Bearer "))
	if tok == "" {
		return nil, nil
	}
	linkMu.Lock()
	defer linkMu.Unlock()
	if err := linkLoadLocked(); err != nil {
		return nil, err
	}
	a := linkAppByTokenLocked(tok)
	if a == nil {
		return nil, nil
	}
	now := time.Now().UnixMilli()
	if a.ExpiresAt == 0 {
		if a.CreatedAt > 0 {
			a.ExpiresAt = a.CreatedAt + linkTokenTTL
		} else {
			a.ExpiresAt = now + linkTokenTTL
		}
	}
	if now >= a.ExpiresAt {
		return nil, nil
	}
	last := a.LastUsed
	a.LastUsed = now
	a.ExpiresAt = now + linkTokenTTL
	if now-last >= 60000 {
		if err := linkSaveLocked(); err != nil {
			return nil, err
		}
	}
	return a, nil
}

func linkAPI(w http.ResponseWriter, r *http.Request, path string) {
	app, err := linkAuth(r)
	if err != nil {
		linkErr(w, http.StatusInternalServerError, err.Error())
		return
	}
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
		jid, err := ecoRandHex(8)
		if err != nil {
			linkErr(w, 500, err.Error())
			return
		}
		now := time.Now().UnixMilli()
		linkMu.Lock()
		linkCleanupLocked(now)
		j := &linkJob{ID: "jl_" + jid, Type: kind, AppID: app.ID, App: app.Name, Text: text, At: now, State: "waiting"}
		linkJobs = append(linkJobs, j)
		linkMu.Unlock()
		ecoJSON(w, 200, map[string]any{"id": j.ID, "status": "waiting"})
	case "/automate":
		if r.Method != http.MethodPost {
			linkErr(w, 405, "Use POST here.")
			return
		}
		if !linkHasScope(app, "automate") {
			linkErr(w, 403, "This app is not allowed to run automations.")
			return
		}
		var in struct {
			ID   string `json:"id"`
			Rule string `json:"rule"`
		}
		if err := linkReadJSON(r, &in); err != nil {
			linkErr(w, 400, err.Error())
			return
		}
		text := strings.TrimSpace(in.ID)
		if text == "" {
			text = strings.TrimSpace(in.Rule)
		}
		if len([]rune(text)) < 1 || len([]rune(text)) > 80 {
			linkErr(w, 400, "Choose an automation first.")
			return
		}
		jid, err := ecoRandHex(8)
		if err != nil {
			linkErr(w, 500, err.Error())
			return
		}
		now := time.Now().UnixMilli()
		linkMu.Lock()
		linkCleanupLocked(now)
		j := &linkJob{ID: "jl_" + jid, Type: "automate", AppID: app.ID, App: app.Name, Text: text, At: now, State: "waiting"}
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
		if err := linkLoadLocked(); err != nil {
			return nil, err
		}
		linkCleanupLocked(now)
		apps := make([]map[string]any, 0, len(linkState.Apps))
		for _, a := range linkState.Apps {
			apps = append(apps, map[string]any{"id": a.ID, "name": a.Name, "scopes": a.Scopes, "createdAt": a.CreatedAt, "lastUsed": a.LastUsed, "expiresAt": a.ExpiresAt})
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
		defer linkMu.Unlock()
		if err := linkLoadLocked(); err != nil {
			return nil, err
		}
		prev := linkState.Enabled
		linkState.Enabled = in.On
		if err := linkSaveLocked(); err != nil {
			linkState.Enabled = prev
			return nil, err
		}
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
		if err := linkLoadLocked(); err != nil {
			return nil, err
		}
		linkCleanupLocked(now)
		p := linkPairByLocked(what)
		if p == nil {
			return nil, errors.New("That pairing request is over. Ask the app to try again.")
		}
		if p.State != "pending" {
			return nil, errors.New("That pairing request was already answered.")
		}
		aid, err := ecoRandHex(8)
		if err != nil {
			return nil, err
		}
		tok, err := ecoRandHex(32)
		if err != nil {
			return nil, err
		}
		a := &linkApp{ID: "tk_" + aid, Name: p.Name, Scopes: p.Scopes, Token: "slk_" + tok, CreatedAt: now, ExpiresAt: now + linkTokenTTL}
		prevApps, prevExp := linkState.Apps, p.ExpiresAt
		linkState.Apps = append(linkState.Apps, a)
		p.State = "approved"
		p.AppID = a.ID
		p.ExpiresAt = now + 600000
		if err := linkSaveLocked(); err != nil {
			linkState.Apps = prevApps
			p.State, p.AppID, p.ExpiresAt = "pending", "", prevExp
			return nil, err
		}
		return json.Marshal(map[string]any{"ok": true, "app": map[string]any{"id": a.ID, "name": a.Name, "scopes": a.Scopes, "createdAt": a.CreatedAt, "expiresAt": a.ExpiresAt, "lastUsed": 0}})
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
		defer linkMu.Unlock()
		if err := linkLoadLocked(); err != nil {
			return nil, err
		}
		prev := linkState.Apps
		keep := make([]*linkApp, 0, len(prev))
		for _, a := range prev {
			if a.ID != in.ID {
				keep = append(keep, a)
			}
		}
		linkState.Apps = keep
		if err := linkSaveLocked(); err != nil {
			linkState.Apps = prev
			return nil, err
		}
		return json.Marshal(map[string]any{"ok": true})
	case "link_poll":
		linkMu.Lock()
		linkCleanupLocked(now)
		out := make([]map[string]any, 0)
		for _, j := range linkJobs {
			waiting := j.State == "waiting"
			// A job stuck in "taken" for 15 seconds goes back to Sagi, for example after a page reload.
			stale := j.State == "taken" && now-j.TakenAt > 15000
			if (waiting || stale) && (j.Type == "ask" || j.Type == "remember" || j.Type == "automate") {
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
