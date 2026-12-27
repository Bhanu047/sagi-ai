package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/netip"
	"net/url"
	"os"
	"os/exec"
	"regexp"
	"strings"
	"syscall"
	"time"
)

// Reading a web page. Only the public internet: never this computer, the router or anything else at home.
// act/Act.cs does the same on Windows.
var errHome = errors.New("Sagi only reads websites on the public internet.")

func atHome(ip netip.Addr) bool {
	ip = ip.Unmap()
	return !ip.IsGlobalUnicast() || ip.IsPrivate() || inTailnet(ip)
}

var pages = &http.Client{
	Timeout: 20 * time.Second,
	Transport: &http.Transport{
		DialContext: (&net.Dialer{Timeout: 10 * time.Second, Control: func(_, at string, _ syscall.RawConn) error {
			if a, err := netip.ParseAddrPort(at); err != nil || atHome(a.Addr()) {
				return errHome
			}
			return nil
		}}).DialContext,
		TLSHandshakeTimeout: 10 * time.Second,
		DisableKeepAlives:   true,
	},
	CheckRedirect: func(r *http.Request, via []*http.Request) error {
		if len(via) > 6 {
			return errors.New("The website keeps sending Sagi to another address.")
		}
		return nil
	},
}

func webAddress(s string) (*url.URL, error) {
	u, err := url.Parse(s)
	if err != nil || u.Hostname() == "" || (u.Scheme != "https" && u.Scheme != "http") {
		return nil, errors.New("That is not a website address.")
	}
	return u, nil
}

func readPage(s string) ([]byte, error) {
	u, err := webAddress(s)
	if err != nil {
		return nil, err
	}
	q, _ := http.NewRequest("GET", u.String(), nil)
	q.Header.Set("User-Agent", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36 Sagi")
	q.Header.Set("Accept", "text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.5")
	q.Header.Set("Accept-Language", "en-US,en;q=0.8")
	r, err := pages.Do(q)
	var no *net.DNSError
	if errors.Is(err, errHome) {
		return nil, errHome
	} else if errors.As(err, &no) {
		return nil, fmt.Errorf("There is no website at %s. The name may be spelled in another way. Search for the right address.", u.Hostname())
	} else if err != nil {
		return nil, errors.New("The website did not answer.")
	}
	defer r.Body.Close()
	if r.StatusCode == 404 {
		return nil, errors.New("That page does not exist.")
	} else if r.StatusCode >= 400 {
		return nil, fmt.Errorf("The website did not let Sagi in (%d).", r.StatusCode)
	}
	if t := r.Header.Get("Content-Type"); !regexp.MustCompile(`(?i)text/|html|xml|json`).MatchString(t) {
		return nil, errors.New("That address is a file, not a page.")
	}
	b, err := io.ReadAll(io.LimitReader(r.Body, 4000000))
	if err != nil && len(b) == 0 {
		return nil, errors.New("The website did not answer.")
	}
	return json.Marshal(map[string]any{"url": r.Request.URL.String(), "html": strings.ToValidUTF8(string(b), "")})
}

// Some websites are empty until a browser has run them. The computer's own browser does that, without a window and without the owner's sign-ins.
func render(s string) ([]byte, error) {
	u, err := webAddress(s)
	if err != nil {
		return nil, err
	}
	l, err := net.DefaultResolver.LookupNetIP(context.Background(), "ip", u.Hostname())
	if err != nil {
		return nil, errors.New("The website did not answer.")
	}
	for _, ip := range l {
		if atHome(ip) {
			return nil, errHome
		}
	}
	exe := ""
	for _, n := range []string{"Google Chrome", "Brave Browser", "Microsoft Edge"} {
		if p := "/Applications/" + n + ".app/Contents/MacOS/" + n; exe == "" && exists(p) {
			exe = p
		}
	}
	if linux {
		if b := chromium(); b != "" {
			exe, _ = exec.LookPath(b)
		}
	}
	if exe == "" {
		return nil, errors.New("No browser was found.")
	}
	dir, err := os.MkdirTemp("", "sagi-page-")
	if err != nil {
		return nil, err
	}
	defer os.RemoveAll(dir)
	c, stop := context.WithTimeout(context.Background(), 28*time.Second)
	defer stop()
	// The browser must go to the address that was checked above, and not ask for the name again.
	pin := "--no-pings"
	if _, e := netip.ParseAddr(u.Hostname()); e != nil && len(l) > 0 {
		a := l[0].Unmap().String()
		if l[0].Unmap().Is6() {
			a = "[" + a + "]"
		}
		pin = "--host-resolver-rules=MAP " + u.Hostname() + " " + a
	}
	b, _ := exec.CommandContext(c, exe, "--headless=new", "--disable-gpu", "--no-first-run", "--no-default-browser-check", "--disable-extensions", "--mute-audio", "--user-data-dir="+dir, pin, "--virtual-time-budget=9000", "--timeout=15000", "--dump-dom", u.String()).Output()
	if len(b) == 0 {
		return nil, errors.New("The page took too long.")
	}
	return json.Marshal(map[string]any{"url": u.String(), "html": strings.ToValidUTF8(string(b[:min(len(b), 4000000)]), "")})
}
