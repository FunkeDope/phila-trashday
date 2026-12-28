package site

import (
	"encoding/json"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/zackwag/phila-trashday/internal/schedule"
)

func newYork(t *testing.T) *time.Location {
	t.Helper()
	loc, err := time.LoadLocation("America/New_York")
	if err != nil {
		t.Fatal(err)
	}
	return loc
}

func generate(t *testing.T, closures []schedule.Closure, now time.Time) string {
	t.Helper()
	dir := t.TempDir()
	if err := Write(dir, closures, now); err != nil {
		t.Fatal(err)
	}
	return dir
}

func read[T any](t *testing.T, path string) T {
	t.Helper()
	b, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	var v T
	if err := json.Unmarshal(b, &v); err != nil {
		t.Fatalf("%s: %v", path, err)
	}
	return v
}

// TestMatchesServer compares the schedules with the ones the original Go
// server gave for the city's ten combinations of days at the same moment.
// The only differences allowed are the second pickups it wrongly kept in the
// weeks of Juneteenth and Christmas 2027, both Saturdays.
func TestMatchesServer(t *testing.T) {
	dir := generate(t, nil, time.Date(2026, 12, 27, 12, 0, 0, 0, newYork(t)))
	paths, err := filepath.Glob("testdata/reference/*.json")
	if err != nil || len(paths) != 10 {
		t.Fatalf("got %d reference files (%v), want 10", len(paths), err)
	}
	fixedWeek := func(date string) bool {
		return (date >= "2027-06-14" && date <= "2027-06-20") || (date >= "2027-12-20" && date <= "2027-12-26")
	}
	for _, path := range paths {
		t.Run(filepath.Base(path), func(t *testing.T) {
			want := read[[]collectionJSON](t, path)
			before := len(want)
			want = slices.DeleteFunc(want, func(c collectionJSON) bool {
				return c.Slot == schedule.Secondary && fixedWeek(c.Date)
			})
			got := read[scheduleJSON](t, filepath.Join(dir, "schedules", filepath.Base(path)))
			if wantFixed := strings.Contains(path, "-"); (before-len(want) == 2) != wantFixed {
				t.Errorf("reference had %d pickups in the corrected weeks", before-len(want))
			}
			same := func(a, b collectionJSON) bool {
				return a.ID == b.ID && a.Date == b.Date && a.ScheduledDate == b.ScheduledDate && a.Moved == b.Moved &&
					a.Slot == b.Slot && a.Summary == b.Summary && slices.Equal(a.Kinds, b.Kinds) && a.Status == ""
			}
			if !slices.EqualFunc(got.Collections, want, same) {
				t.Errorf("schedule differs from the server's")
			}
		})
	}
}

func TestWriteCoversEveryCombination(t *testing.T) {
	dir := generate(t, nil, time.Date(2026, 12, 27, 12, 0, 0, 0, newYork(t)))
	for pattern, want := range map[string]int{"schedules/*.json": 30, "calendars/*/*.ics": 180} {
		got, err := filepath.Glob(filepath.Join(dir, pattern))
		if err != nil || len(got) != want {
			t.Errorf("%s: got %d files (%v), want %d", pattern, len(got), err, want)
		}
	}
}

func TestHolidaysAndSkips(t *testing.T) {
	dir := generate(t, nil, time.Date(2026, 6, 29, 12, 0, 0, 0, newYork(t)))
	july4 := holidayJSON{"2026-07-04", "Independence Day"}

	twice := read[scheduleJSON](t, filepath.Join(dir, "schedules", "mon-thu.json"))
	if !slices.Contains(twice.Holidays, july4) {
		t.Error("mon-thu leaves out a Saturday holiday that cancels its second pickup")
	}
	if !slices.Contains(twice.Skipped, skipJSON{"2026-07-02", "Independence Day"}) {
		t.Errorf("mon-thu skipped = %v, want July 2 among them", twice.Skipped)
	}
	once := read[scheduleJSON](t, filepath.Join(dir, "schedules", "mon.json"))
	if slices.Contains(once.Holidays, july4) || len(once.Skipped) != 0 || once.SecondaryDay != "" {
		t.Errorf("mon has holidays %v and skips %v, want no Saturday holiday or skips", once.Holidays, once.Skipped)
	}
}

func TestClosures(t *testing.T) {
	day := func(s string) time.Time {
		d, err := time.Parse(schedule.DateLayout, s)
		if err != nil {
			t.Fatal(err)
		}
		return d
	}
	now := time.Date(2026, 2, 22, 12, 0, 0, 0, newYork(t))
	tests := []struct {
		name        string
		closure     schedule.Closure
		status      string
		date        string
		contains    string
		notContains string
	}{
		{"suspended", schedule.Closure{Kind: schedule.Suspended}, "suspended", "2026-02-23",
			"SUMMARY:Suspended: Trash and recycling", "TRIGGER"},
		{"possible", schedule.Closure{Kind: schedule.Possible}, "possible", "2026-02-23",
			"Collection may be delayed or suspended.", "Suspended:"},
		{"unknown", schedule.Closure{Kind: schedule.Unknown}, "unknown", "2026-02-23",
			"Collection may still be suspended.", "Suspended:"},
		{"rescheduled", schedule.Closure{Kind: schedule.Suspended, Moves: []schedule.Move{{From: day("2026-02-23"), To: day("2026-02-25")}}},
			"rescheduled", "2026-02-25", `Moved from Monday\, February 23 by the City.`, "Suspended:"},
		{"rescheduled within the closure", schedule.Closure{Kind: schedule.Suspended, Moves: []schedule.Move{{From: day("2026-02-23"), To: day("2026-02-24")}}},
			"rescheduled", "2026-02-24", `Moved from Monday\, February 23 by the City.`, "Suspended:"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			tt.closure.ID, tt.closure.Title, tt.closure.URL = "oem-1", "Storm", "https://example.com/s"
			tt.closure.From, tt.closure.To = day("2026-02-23"), day("2026-02-24")
			dir := generate(t, []schedule.Closure{tt.closure}, now)

			got := read[scheduleJSON](t, filepath.Join(dir, "schedules", "mon.json")).Collections
			i := slices.IndexFunc(got, func(c collectionJSON) bool { return c.ID == "2026-02-23-primary" })
			if i < 0 || got[i].Status != tt.status || got[i].Date != tt.date || got[i].ClosureID != "oem-1" {
				t.Fatalf("pickup = %+v, want status %q on %s", got, tt.status, tt.date)
			}

			b, err := os.ReadFile(filepath.Join(dir, "calendars", "mon", "2000.ics"))
			if err != nil {
				t.Fatal(err)
			}
			feed := strings.ReplaceAll(string(b), "\r\n ", "")
			_, event, _ := strings.Cut(feed, "UID:2026-02-23-primary.mon@")
			event, _, _ = strings.Cut(event, "END:VEVENT")
			if !strings.Contains(event, tt.contains) || strings.Contains(event, tt.notContains) ||
				!strings.Contains(event, "City notice: Storm https://example.com/s") {
				t.Errorf("event =\n%s", event)
			}
		})
	}
}

func TestReminders(t *testing.T) {
	dir := generate(t, nil, time.Date(2026, 12, 27, 12, 0, 0, 0, newYork(t)))
	for name, want := range map[string]string{"1800": "TRIGGER:-PT6H", "2000": "TRIGGER:-PT4H", "2200": "TRIGGER:-PT2H", "off": ""} {
		b, err := os.ReadFile(filepath.Join(dir, "calendars", "tue-fri", name+".ics"))
		if err != nil {
			t.Fatal(err)
		}
		if want == "" && strings.Contains(string(b), "TRIGGER") || !strings.Contains(string(b), want) {
			t.Errorf("%s.ics doesn't have the reminder %q", name, want)
		}
	}
}

func TestParseClosures(t *testing.T) {
	const good = `{"schemaVersion":1,"closures":[{"id":"oem-1","kind":"suspended","from":"2026-07-17","to":"2026-07-17",` +
		`"title":"T","url":"https://example.com","sentAt":"2026-07-17T09:31:00Z","moves":[{"from":"2026-07-17","to":"2026-07-18"}]}]}`
	got, err := ParseClosures([]byte(good))
	if err != nil {
		t.Fatal(err)
	}
	if len(got) != 1 || got[0].Kind != schedule.Suspended || got[0].From.Format(schedule.DateLayout) != "2026-07-17" ||
		len(got[0].Moves) != 1 || got[0].SentAt.IsZero() {
		t.Errorf("ParseClosures() = %+v", got)
	}

	for name, edit := range map[string][2]string{
		"not JSON":       {`{"schemaVersion"`, `<html>`},
		"schema version": {`"schemaVersion":1`, `"schemaVersion":2`},
		"kind":           {`"suspended"`, `"closed"`},
		"from":           {`"from":"2026-07-17","to":"2026-07-17"`, `"from":"7/17","to":"2026-07-17"`},
		"to":             {`"from":"2026-07-17","to":"2026-07-17"`, `"from":"2026-07-17","to":""`},
		"order":          {`"from":"2026-07-17","to":"2026-07-17"`, `"from":"2026-07-17","to":"2026-07-16"`},
		"move":           {`"to":"2026-07-18"`, `"to":"Saturday"`},
		"move outside":   {`"moves":[{"from":"2026-07-17"`, `"moves":[{"from":"2026-07-16"`},
		"no closures":    {`"closures"`, `"closed"`},
	} {
		if _, err := ParseClosures([]byte(strings.Replace(good, edit[0], edit[1], 1))); err == nil {
			t.Errorf("%s: ParseClosures() succeeded, want an error", name)
		}
	}
}

func TestWriteFailure(t *testing.T) {
	for _, name := range []string{"schedules", "calendars"} {
		dir := t.TempDir()
		if err := os.WriteFile(filepath.Join(dir, name), nil, 0o644); err != nil {
			t.Fatal(err)
		}
		if err := Write(dir, nil, time.Now()); err == nil {
			t.Errorf("Write() succeeded with a file for %s", name)
		}
	}
	dir := t.TempDir()
	if err := os.MkdirAll(filepath.Join(dir, "schedules", "mon.json"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := Write(dir, nil, time.Now()); err == nil {
		t.Error("Write() succeeded with a directory for a file")
	}
}

// Pickups run from a week ago to a year ahead of the day it is in the city.
func TestWindow(t *testing.T) {
	// 11 PM on Tuesday, December 29 is already Wednesday in UTC.
	dir := generate(t, nil, time.Date(2026, 12, 29, 23, 0, 0, 0, newYork(t)))
	got := read[scheduleJSON](t, filepath.Join(dir, "schedules", "tue.json"))
	first, last := got.Collections[0].Date, got.Collections[len(got.Collections)-1].Date
	if first != "2026-12-22" || last != "2027-12-28" {
		t.Errorf("pickups run from %s to %s, want 2026-12-22 to 2027-12-28", first, last)
	}
	if want := time.Date(2026, 12, 30, 4, 0, 0, 0, time.UTC); !got.GeneratedAt.Equal(want) {
		t.Errorf("generated_at = %s, want %s", got.GeneratedAt, want)
	}
}
