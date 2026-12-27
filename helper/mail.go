package main

// Email over IMAP (reading) and SMTP (sending), always with TLS.
// The password is kept in the Mac's Keychain, and only the address is written to a file.

import (
	"bufio"
	"bytes"
	"crypto/rand"
	"crypto/tls"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"mime"
	"net"
	mail2 "net/mail"
	"net/smtp"
	"os"
	"os/exec"
	"regexp"
	"runtime"
	"sort"
	"strconv"
	"strings"
	"time"
)

type account struct {
	N     int    `json:"n"`
	Email string `json:"email"`
	Kind  string `json:"kind"`
	Imap  string `json:"imap,omitempty"`
	SMTP  string `json:"smtp,omitempty"`
}

var (
	address   = regexp.MustCompile("^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(\\.[A-Za-z0-9-]+)+$")
	spaces    = regexp.MustCompile(`\s+`)
	uidWord   = regexp.MustCompile(`\bUID (\d+)`)
	literal   = regexp.MustCompile(`\{(\d+)\}$`)
	listLine  = regexp.MustCompile(`^\* LIST \(([^)]*)\) (?:"(?:[^"\\]|\\.)*"|NIL) ("(?:[^"\\]|\\.)*"|\S+)?`)
	escaped   = regexp.MustCompile(`\\(.)`)
	uidOnly   = regexp.MustCompile(`^\d{1,10}$`)
	messageID = regexp.MustCompile(`^<[^<>\s]{3,500}>$`)
	status    = regexp.MustCompile(`^\w+\s*(\[[^\]]*\]\s*)?`)
)

func accounts() []account {
	l := []account{}
	if b, err := os.ReadFile(sub("mail.json")); err == nil {
		_ = json.Unmarshal(b, &l)
	}
	return l
}
func saveAccounts(l []account) error {
	b, _ := json.Marshal(l)
	return os.WriteFile(sub("mail.json"), b, 0o600)
}
func without(l []account, email string) []account {
	out := []account{}
	for _, x := range l {
		if !strings.EqualFold(x.Email, email) {
			out = append(out, x)
		}
	}
	return out
}

// ---- the password

const keyName = "Sagi AI email"

func savePassword(email, pass string) error {
	if linux && os.Getenv("SAGI_TEST_SECRETS") == "" {
		return linuxSavePassword(email, pass)
	}
	if runtime.GOOS != "darwin" {
		return os.WriteFile(sub("secret-"+email), []byte(pass), 0o600) // only used while testing on Linux
	}
	// Sent through standard input, so the password never shows up in the list of running programs.
	q := func(s string) string { return `"` + strings.NewReplacer(`\`, `\\`, `"`, `\"`).Replace(s) + `"` }
	c := exec.Command("/usr/bin/security", "-i")
	c.Stdin = strings.NewReader("add-generic-password -U -s " + q(keyName) + " -a " + q(email) + " -w " + q(pass) + "\n")
	_ = c.Run()
	if got, err := password(email); err != nil || got != pass {
		return errors.New("Your Mac's Keychain did not save the password.")
	}
	return nil
}
func password(email string) (string, error) {
	var b []byte
	var err error
	if linux && os.Getenv("SAGI_TEST_SECRETS") == "" {
		return linuxPassword(email)
	}
	if runtime.GOOS != "darwin" {
		b, err = os.ReadFile(sub("secret-" + email))
	} else {
		b, err = exec.Command("/usr/bin/security", "find-generic-password", "-s", keyName, "-a", email, "-w").Output()
	}
	if err != nil {
		return "", fmt.Errorf("The saved password for %s could not be opened. Remove the account and add it again.", email)
	}
	return strings.TrimSpace(string(b)), nil
}
func forgetPassword(email string) {
	if linux && os.Getenv("SAGI_TEST_SECRETS") == "" {
		linuxForget(email)
		return
	}
	if runtime.GOOS != "darwin" {
		_ = os.Remove(sub("secret-" + email))
		return
	}
	_ = exec.Command("/usr/bin/security", "delete-generic-password", "-s", keyName, "-a", email).Run()
}

// ---- IMAP

type reply struct {
	text string
	data [][]byte
}
type imap struct {
	c   net.Conn
	r   *bufio.Reader
	tag int
}

func dialImap(server string) (*imap, error) {
	host, _, _ := net.SplitHostPort(server)
	c, err := tls.DialWithDialer(&net.Dialer{Timeout: 12 * time.Second}, "tcp", server, &tls.Config{ServerName: host, MinVersion: tls.VersionTLS12})
	if err != nil {
		return nil, fmt.Errorf("I could not reach %s. Check your internet connection.", host)
	}
	_ = c.SetDeadline(time.Now().Add(60 * time.Second))
	m := &imap{c: c, r: bufio.NewReader(c)}
	if _, err := m.line(); err != nil {
		c.Close()
		return nil, err
	}
	return m, nil
}
func (m *imap) close() { _, _ = io.WriteString(m.c, "Z LOGOUT\r\n"); m.c.Close() }

// Reads one answer. Long parts come as {size} followed by that many bytes.
func (m *imap) line() (reply, error) {
	var r reply
	for {
		s, err := m.r.ReadString('\n')
		if err != nil {
			return r, errors.New("The email server closed the connection.")
		}
		s = strings.TrimRight(s, "\r\n")
		k := literal.FindStringSubmatchIndex(s)
		if k == nil {
			r.text += s
			return r, nil
		}
		n, _ := strconv.Atoi(s[k[2]:k[3]])
		if n > 40_000_000 {
			return r, errors.New("That email is too big.")
		}
		b := make([]byte, n)
		if _, err := io.ReadFull(m.r, b); err != nil {
			return r, errors.New("The email server closed the connection.")
		}
		r.text += s[:k[0]] + " "
		r.data = append(r.data, b)
	}
}

type text string // text from a person, which has to be quoted

func (m *imap) run(parts ...any) ([]reply, error) {
	m.tag++
	id := "A" + strconv.Itoa(m.tag)
	line := id
	for _, p := range parts {
		line += " "
		t, isText := p.(text)
		if !isText {
			line += p.(string)
			continue
		}
		v, ascii := []rune{}, true
		for _, c := range string(t) {
			if c < 32 {
				c = ' '
			}
			ascii = ascii && c < 127
			v = append(v, c)
		}
		if ascii {
			line += `"` + strings.NewReplacer(`\`, `\\`, `"`, `\"`).Replace(string(v)) + `"`
			continue
		}
		if _, err := fmt.Fprintf(m.c, "%s{%d}\r\n", line, len(string(v))); err != nil {
			return nil, err
		}
		if r, err := m.line(); err != nil || !strings.HasPrefix(r.text, "+") {
			return nil, errors.New("The email server did not accept that search.")
		}
		line = string(v)
	}
	if _, err := io.WriteString(m.c, line+"\r\n"); err != nil {
		return nil, errors.New("The email server closed the connection.")
	}
	all := []reply{}
	for {
		r, err := m.line()
		if err != nil {
			return nil, err
		}
		rest, mine := strings.CutPrefix(r.text, id+" ")
		if !mine {
			all = append(all, r)
			continue
		}
		if strings.HasPrefix(strings.ToUpper(rest), "OK") {
			return all, nil
		}
		return nil, errors.New("The email server said: " + status.ReplaceAllString(rest, ""))
	}
}
func (m *imap) login(user, pass string) error {
	if _, err := m.run("LOGIN", text(user), text(pass)); err != nil {
		return errors.New("Signing in did not work. Check the email address and the app password. " + err.Error())
	}
	return nil
}

// The real name of a special folder, such as "[Gmail]/Trash".
func (m *imap) special(mark string, names ...string) (string, error) {
	all, err := m.run("LIST", `""`, `"*"`)
	if err != nil {
		return "", err
	}
	byName := ""
	for _, r := range all {
		k := listLine.FindStringSubmatch(r.text)
		if k == nil {
			continue
		}
		n := k[2]
		if len(r.data) > 0 {
			n = string(r.data[0])
		} else if strings.HasPrefix(n, `"`) {
			n = escaped.ReplaceAllString(n[1:len(n)-1], "$1")
		}
		for _, f := range strings.Fields(k[1]) {
			if strings.EqualFold(f, `\`+mark) {
				return n, nil
			}
		}
		for _, x := range names {
			if strings.EqualFold(x, n) {
				byName = n
			}
		}
	}
	if byName == "" {
		return "", fmt.Errorf("I could not find the %s folder in this email account.", mark)
	}
	return byName, nil
}
func (m *imap) folder(which string, change bool) error {
	n := "INBOX"
	if which == "sent" {
		var err error
		if n, err = m.special("Sent", "Sent", "Sent Mail", "Sent Items"); err != nil {
			return err
		}
	}
	how := "EXAMINE"
	if change {
		how = "SELECT"
	}
	_, err := m.run(how, text(n))
	return err
}

func account1(email string) (account, error) {
	for _, x := range accounts() {
		if strings.EqualFold(x.Email, email) {
			if x.Kind == "outlook" {
				return x, errors.New("Sagi cannot read Outlook email yet. It can only prepare new emails there.")
			}
			return x, nil
		}
	}
	return account{}, errors.New("That email account is not connected.")
}

// ---- what the page can ask for

func withMail(a actIn, use func(m *imap) ([]byte, error)) ([]byte, error) {
	x, err := account1(a.Email)
	if err != nil {
		return nil, err
	}
	pass, err := password(x.Email)
	if err != nil {
		return nil, err
	}
	m, err := dialImap(x.Imap)
	if err != nil {
		return nil, err
	}
	defer m.close()
	if err := m.login(x.Email, pass); err != nil {
		return nil, err
	}
	return use(m)
}

func mailGet(a actIn, part string) ([]byte, error) {
	if !uidOnly.MatchString(a.ID.String()) {
		return nil, errors.New("That is not an email number.")
	}
	return withMail(a, func(m *imap) ([]byte, error) {
		if err := m.folder(a.Folder, false); err != nil {
			return nil, err
		}
		all, err := m.run("UID FETCH", a.ID.String(), "("+part+")")
		if err != nil {
			return nil, err
		}
		for _, r := range all {
			if len(r.data) > 0 {
				return r.data[0], nil
			}
		}
		return nil, errors.New("I could not find that email. It may have been moved or deleted.")
	})
}

func mail(op string, a actIn) ([]byte, error) {
	ok := func() ([]byte, error) { return []byte(`{"ok":true}`), nil }
	switch op {
	case "accounts":
		out := []map[string]any{}
		for _, x := range accounts() {
			out = append(out, map[string]any{"n": x.N, "email": x.Email, "kind": x.Kind})
		}
		return json.Marshal(out)
	case "mailadd":
		x := account{Email: strings.TrimSpace(a.Email), Kind: a.Kind, N: 1}
		pass := spaces.ReplaceAllString(a.Password, "")
		if !address.MatchString(x.Email) {
			return nil, errors.New("That does not look like an email address.")
		}
		switch a.Kind {
		case "gmail":
			x.Imap, x.SMTP = "imap.gmail.com:993", "smtp.gmail.com:587"
		case "yahoo":
			x.Imap, x.SMTP = "imap.mail.yahoo.com:993", "smtp.mail.yahoo.com:587"
		case "other":
			x.Imap, x.SMTP = a.Imap, a.SMTP
		case "outlook":
		default:
			return nil, errors.New("Sagi does not know this kind of email.")
		}
		if a.Kind != "outlook" {
			if len(pass) < 6 {
				return nil, errors.New("Paste the app password first.")
			}
			m, err := dialImap(x.Imap)
			if err != nil {
				return nil, err
			}
			err = m.login(x.Email, pass)
			m.close()
			if err != nil {
				return nil, err
			}
			if err := savePassword(x.Email, pass); err != nil {
				return nil, err
			}
		}
		l := accounts()
		for _, k := range l {
			if k.N >= x.N {
				x.N = k.N + 1
			}
		}
		if err := saveAccounts(append(without(l, x.Email), x)); err != nil {
			return nil, errors.New("The account could not be saved.")
		}
		return ok()
	case "maildel":
		for _, x := range accounts() {
			if strings.EqualFold(x.Email, a.Email) {
				forgetPassword(x.Email)
			}
		}
		if err := saveAccounts(without(accounts(), a.Email)); err != nil {
			return nil, errors.New("The account could not be removed.")
		}
		return ok()
	case "mail":
		return withMail(a, func(m *imap) ([]byte, error) { return mailList(m, a) })
	case "mailread":
		return mailGet(a, "BODY.PEEK[]<0.3000000>")
	case "mailhead":
		return mailGet(a, "BODY.PEEK[HEADER]")
	case "mailtrash":
		if !uidOnly.MatchString(a.ID.String()) {
			return nil, errors.New("That is not an email number.")
		}
		return withMail(a, func(m *imap) ([]byte, error) {
			bin, err := m.special("Trash", "Trash", "Deleted Items", "Bin")
			if err != nil {
				return nil, err
			}
			if err := m.folder(a.Folder, true); err != nil {
				return nil, err
			}
			if _, err := m.run("UID MOVE", a.ID.String(), text(bin)); err != nil {
				return nil, err
			}
			return ok()
		})
	case "mailsend":
		if err := mailSend(a); err != nil {
			return nil, err
		}
		return ok()
	}
	return nil, errors.New("Sagi does not know how to do that.")
}

func mailList(m *imap, a actIn) ([]byte, error) {
	if err := m.folder(a.Folder, false); err != nil {
		return nil, err
	}
	c, person := []any{}, ""
	add := func(key, v string) { c = append(c, key, text(v)); person += v }
	if a.Unread {
		c = append(c, "UNSEEN")
	}
	if f := strings.TrimSpace(a.From); f != "" {
		add("FROM", f)
	}
	n := 0
	for _, w := range regexp.MustCompile(`[\s,;"]+`).Split(a.Words, -1) {
		if len([]rune(w)) > 1 && n < 6 {
			add("TEXT", w)
			n++
		}
	}
	if a.Days > 0 {
		c = append(c, "SINCE", time.Now().AddDate(0, 0, -min(a.Days, 3650)).Format("02-Jan-2006"))
	}
	if len(c) == 0 {
		c = append(c, "ALL")
	}
	how := "UID SEARCH"
	if strings.IndexFunc(person, func(r rune) bool { return r > 126 }) >= 0 {
		how += " CHARSET UTF-8"
	}
	all, err := m.run(append([]any{how}, c...)...)
	if err != nil {
		return nil, err
	}
	ids := []int{}
	for _, r := range all {
		if f := strings.Fields(r.text); len(f) > 2 && strings.EqualFold(f[1], "SEARCH") {
			for _, x := range f[2:] {
				if v, err := strconv.Atoi(x); err == nil {
					ids = append(ids, v)
				}
			}
		}
	}
	sort.Ints(ids)
	total, count := len(ids), a.Count
	if count <= 0 {
		count = 10
	}
	if count = min(count, 25); total > count {
		ids = ids[total-count:]
	}
	items := []map[string]any{}
	if len(ids) > 0 {
		s := []string{}
		for _, v := range ids {
			s = append(s, strconv.Itoa(v))
		}
		got, err := m.run("UID FETCH", strings.Join(s, ","), "(UID FLAGS BODY.PEEK[HEADER.FIELDS (FROM TO SUBJECT DATE)])")
		if err != nil {
			return nil, err
		}
		for _, r := range got {
			if u := uidWord.FindStringSubmatch(r.text); u != nil && len(r.data) > 0 {
				id, _ := strconv.Atoi(u[1])
				items = append(items, map[string]any{"id": id, "seen": strings.Contains(strings.ToLower(r.text), `\seen`), "head": base64.StdEncoding.EncodeToString(r.data[0])})
			}
		}
	}
	return json.Marshal(map[string]any{"total": total, "items": items})
}

func mailSend(a actIn) error {
	x, err := account1(a.Email)
	if err != nil {
		return err
	}
	to := []string{}
	for _, t := range strings.FieldsFunc(a.To, func(r rune) bool { return r == ',' || r == ';' }) {
		if t = strings.TrimSpace(t); t == "" {
			continue
		}
		if !address.MatchString(t) {
			return fmt.Errorf("%q is not an email address.", t)
		}
		to = append(to, t)
	}
	if len(to) == 0 {
		return errors.New("No email address was given.")
	}
	if len(to) > 20 {
		return errors.New("Sagi sends to 20 people at most.")
	}
	pass, err := password(x.Email)
	if err != nil {
		return err
	}
	clean := func(s string) string { return strings.TrimSpace(spaces.ReplaceAllString(s, " ")) }
	id := make([]byte, 16)
	_, _ = rand.Read(id)
	var b bytes.Buffer
	from := netAddress(clean(a.Name), x.Email)
	fmt.Fprintf(&b, "From: %s\r\nTo: %s\r\nSubject: %s\r\nDate: %s\r\nMessage-ID: <%s@%s>\r\n", from, strings.Join(to, ", "), mime.QEncoding.Encode("utf-8", clean(a.Subject)), time.Now().Format(time.RFC1123Z), hex.EncodeToString(id), x.Email[strings.LastIndex(x.Email, "@")+1:])
	if messageID.MatchString(a.Reply) {
		fmt.Fprintf(&b, "In-Reply-To: %s\r\nReferences: %s\r\n", a.Reply, a.Reply)
	}
	b.WriteString("MIME-Version: 1.0\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Transfer-Encoding: base64\r\n\r\n")
	e := base64.StdEncoding.EncodeToString([]byte(strings.ReplaceAll(strings.ReplaceAll(a.Body, "\r\n", "\n"), "\n", "\r\n")))
	for ; len(e) > 76; e = e[76:] {
		b.WriteString(e[:76] + "\r\n")
	}
	b.WriteString(e + "\r\n")

	fail := func(err error) error { return errors.New("The email was not sent. " + err.Error()) }
	host, _, _ := net.SplitHostPort(x.SMTP)
	c, err := net.DialTimeout("tcp", x.SMTP, 12*time.Second)
	if err != nil {
		return fail(errors.New("Check your internet connection."))
	}
	_ = c.SetDeadline(time.Now().Add(45 * time.Second))
	s, err := smtp.NewClient(c, host)
	if err != nil {
		return fail(err)
	}
	defer s.Close()
	if err := s.StartTLS(&tls.Config{ServerName: host, MinVersion: tls.VersionTLS12}); err != nil {
		return fail(err)
	}
	if err := s.Auth(smtp.PlainAuth("", x.Email, pass, host)); err != nil {
		return fail(err)
	}
	if err := s.Mail(x.Email); err != nil {
		return fail(err)
	}
	for _, t := range to {
		if err := s.Rcpt(t); err != nil {
			return fail(err)
		}
	}
	w, err := s.Data()
	if err != nil {
		return fail(err)
	}
	if _, err := w.Write(b.Bytes()); err != nil {
		return fail(err)
	}
	if err := w.Close(); err != nil {
		return fail(err)
	}
	_ = s.Quit()
	return nil
}

func netAddress(name, email string) string {
	return (&mailAddress{Name: name, Address: email}).String()
}

type mailAddress = mail2.Address
