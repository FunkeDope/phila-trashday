package ical

import (
	"strings"
	"testing"
	"time"
	"unicode"
	"unicode/utf8"
)

// unescape undoes escape, as a calendar app would.
var unescape = strings.NewReplacer(`\\`, `\`, `\;`, ";", `\,`, ",", `\n`, "\n")

// FuzzWrite checks that any text comes out as valid lines, and reads back
// the same but for what iCalendar can't hold.
func FuzzWrite(f *testing.F) {
	for _, s := range []string{
		"", "Trash", `a\b;c,d`, "a\nb\r\nc\rd", "END:VEVENT\r\nBEGIN:VEVENT", "\x00\x07\t\x7f", "\xff\xfe",
		strings.Repeat("é", 100), strings.Repeat("🗑️", 40), strings.Repeat("a", 62) + "é", `\n`, strings.Repeat(`\`, 80),
	} {
		f.Add(s)
	}
	f.Fuzz(func(t *testing.T, s string) {
		var b strings.Builder
		cal := Calendar{ProdID: "x", Events: []Event{{UID: "1", Summary: "s", Description: s}}}
		if err := Write(&b, cal, time.Unix(0, 0)); err != nil {
			t.Fatal(err)
		}
		body, ok := strings.CutSuffix(b.String(), "\r\n")
		if !ok {
			t.Fatal("output doesn't end in CRLF")
		}
		for _, line := range strings.Split(body, "\r\n") {
			if len(line) > lineLimit {
				t.Errorf("line is %d octets: %q", len(line), line)
			}
			if !utf8.ValidString(line) {
				t.Errorf("line splits a character: %q", line)
			}
			if strings.ContainsFunc(line, func(r rune) bool { return r <= unicode.MaxASCII && unicode.IsControl(r) && r != '\t' }) {
				t.Errorf("line has a control character: %q", line)
			}
		}

		got := ""
		for _, line := range strings.Split(strings.ReplaceAll(body, "\r\n ", ""), "\r\n") {
			if text, ok := strings.CutPrefix(line, "DESCRIPTION:"); ok {
				got = unescape.Replace(text)
			}
		}
		want := strings.NewReplacer("\r\n", "\n", "\r", "\n").Replace(strings.ToValidUTF8(s, ""))
		want = strings.Map(func(r rune) rune {
			if r <= unicode.MaxASCII && unicode.IsControl(r) && r != '\n' && r != '\t' {
				return -1
			}
			return r
		}, want)
		// Invalid bytes become replacement characters, so only valid text
		// reads back the same.
		if utf8.ValidString(s) && got != want {
			t.Errorf("read back %q, want %q", got, want)
		}
	})
}
