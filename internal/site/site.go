// Package site generates the schedules and calendar feeds the page loads. A
// schedule depends only on an address's pickup days, so there's one set of
// files for each combination of days, and nothing about addresses is stored.
package site

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/zackwag/phila-trashday/internal/ical"
	"github.com/zackwag/phila-trashday/internal/schedule"
)

// The window of collections: a week of past pickups, so a subscriber doesn't
// see one disappear the moment it's over, and a year ahead.
const (
	daysBack  = 7
	daysAhead = 365
)

// refresh is how often the feeds ask subscribers to fetch them again.
const refresh = time.Hour

// reminder is a choice of calendar reminder: the hour the evening before a
// pickup, or none.
type reminder struct {
	name string
	hour int
}

// reminders are the choices the page offers, by file name.
var reminders = []reminder{
	{"1800", 18}, {"1900", 19}, {"2000", 20}, {"2100", 21}, {"2200", 22}, {"off", 0},
}

// alarm returns the reminder as an offset from the start of the pickup day,
// so 8 PM is -4h.
func (r reminder) alarm() *time.Duration {
	if r.name == "off" {
		return nil
	}
	offset := time.Duration(r.hour-24) * time.Hour
	return &offset
}

type collectionJSON struct {
	ID            string          `json:"id"`
	Date          string          `json:"date"`
	ScheduledDate string          `json:"scheduled_date"`
	Moved         bool            `json:"moved"`
	Slot          schedule.Slot   `json:"slot"`
	Kinds         []schedule.Kind `json:"kinds"`
	Summary       string          `json:"summary"`
	// Status is the kind of closure that affects the pickup, or
	// "rescheduled" when the city stated its new date.
	Status    string `json:"status,omitempty"`
	ClosureID string `json:"closure_id,omitempty"`
}

type skipJSON struct {
	Date    string `json:"date"`
	Holiday string `json:"holiday"`
}

type holidayJSON struct {
	Date string `json:"date"`
	Name string `json:"name"`
}

type scheduleJSON struct {
	PrimaryDay   string           `json:"primary_day"`
	SecondaryDay string           `json:"secondary_day,omitempty"`
	GeneratedAt  time.Time        `json:"generated_at"`
	Holidays     []holidayJSON    `json:"holidays"`
	Collections  []collectionJSON `json:"collections"`
	Skipped      []skipJSON       `json:"skipped"`
}

// AllDays returns every combination of pickup days there are files for: each
// weekday, alone and with each other day but Sunday as the second. The city
// uses only some of them, but covering the rest means a new combination
// works without a change here.
func AllDays() []schedule.Days {
	var out []schedule.Days
	for primary := time.Monday; primary <= time.Friday; primary++ {
		out = append(out, schedule.Days{Primary: primary})
		for secondary := time.Monday; secondary <= time.Saturday; secondary++ {
			if secondary != primary {
				out = append(out, schedule.Days{Primary: primary, Secondary: secondary, HasSecondary: true})
			}
		}
	}
	return out
}

// Slug names a combination of days in file names, like "tue" or "tue-fri".
func Slug(d schedule.Days) string {
	short := func(wd time.Weekday) string { return strings.ToLower(wd.String()[:3]) }
	if !d.HasSecondary {
		return short(d.Primary)
	}
	return short(d.Primary) + "-" + short(d.Secondary)
}

// Write writes schedules/{days}.json and calendars/{days}/{reminder}.ics
// under dir, for every combination of days. now is in the city's time zone,
// which decides what today is.
func Write(dir string, closures []schedule.Closure, now time.Time) error {
	today := schedule.Day(now)
	from, to := today.AddDate(0, 0, -daysBack), today.AddDate(0, 0, daysAhead)
	// Pickups are built from the week before from, so the year before is
	// included too.
	holidays := schedule.Holidays{}
	for year := from.Year() - 1; year <= to.Year(); year++ {
		for d, name := range schedule.CityHolidays(year) {
			holidays[d] = name
		}
	}

	for _, days := range AllDays() {
		collections := schedule.Apply(schedule.Build(days, holidays, from, to), closures)
		body, err := json.Marshal(toJSON(days, holidays, collections, from, to, now))
		if err != nil {
			return fmt.Errorf("encode %s: %w", Slug(days), err)
		}
		if err := writeFile(filepath.Join(dir, "schedules", Slug(days)+".json"), body); err != nil {
			return err
		}
		for _, r := range reminders {
			var b strings.Builder
			if err := ical.Write(&b, calendar(days, collections, r), now); err != nil {
				return err
			}
			if err := writeFile(filepath.Join(dir, "calendars", Slug(days), r.name+".ics"), []byte(b.String())); err != nil {
				return err
			}
		}
	}
	return nil
}

func writeFile(path string, body []byte) error {
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return fmt.Errorf("create output directory: %w", err)
	}
	if err := os.WriteFile(path, body, 0o644); err != nil {
		return fmt.Errorf("write output: %w", err)
	}
	return nil
}

func toJSON(days schedule.Days, holidays schedule.Holidays, collections []schedule.Collection, from, to, now time.Time) scheduleJSON {
	out := scheduleJSON{
		PrimaryDay:  days.Primary.String(),
		GeneratedAt: now.UTC(),
		Holidays:    []holidayJSON{},
		Collections: make([]collectionJSON, len(collections)),
		Skipped:     []skipJSON{},
	}
	if days.HasSecondary {
		out.SecondaryDay = days.Secondary.String()
	}
	for _, h := range holidays.Between(from, to) {
		// A Saturday holiday only cancels second pickups.
		if h.Date.Weekday() == time.Saturday && !days.HasSecondary {
			continue
		}
		out.Holidays = append(out.Holidays, holidayJSON{Date: h.Date.Format(schedule.DateLayout), Name: h.Name})
	}
	for i, c := range collections {
		out.Collections[i] = collectionJSON{
			ID:            c.ID,
			Date:          c.Date.Format(schedule.DateLayout),
			ScheduledDate: c.Scheduled.Format(schedule.DateLayout),
			Moved:         c.Moved(),
			Slot:          c.Slot,
			Kinds:         c.Kinds,
			Summary:       c.Summary(),
			Status:        status(c),
		}
		if c.Closure != nil {
			out.Collections[i].ClosureID = c.Closure.ID
		}
	}
	for _, s := range schedule.Skipped(days, holidays, from, to) {
		out.Skipped = append(out.Skipped, skipJSON{Date: s.Date.Format(schedule.DateLayout), Holiday: s.Holiday})
	}
	return out
}

func status(c schedule.Collection) string {
	switch {
	case c.Closure == nil:
		return ""
	case c.Rescheduled():
		return "rescheduled"
	default:
		return string(c.Closure.Kind)
	}
}

func calendar(days schedule.Days, collections []schedule.Collection, r reminder) ical.Calendar {
	cal := ical.Calendar{
		ProdID:  "-//phila-trashday//EN",
		Name:    "Trash and recycling",
		Refresh: refresh,
		Events:  make([]ical.Event, len(collections)),
	}
	for i, c := range collections {
		// The ID is the pickup's usual date, so one that moves is the same
		// event on a new day.
		e := ical.Event{
			UID:     c.ID + "." + Slug(days) + "@phila-trashday",
			Date:    c.Date,
			Summary: c.Summary(),
			Alarm:   r.alarm(),
		}
		var notes []string
		if c.Moved() {
			reason := "for a holiday"
			if c.Rescheduled() {
				reason = "by the City"
			}
			notes = append(notes, fmt.Sprintf("Moved from %s %s.", c.Scheduled.Format("Monday, January 2"), reason))
		}
		if c.Closure != nil && !c.Rescheduled() {
			switch c.Closure.Kind {
			case schedule.Suspended:
				e.Summary = "Suspended: " + e.Summary
				e.Alarm = nil
				notes = append(notes, "Collection suspended. New date not announced.")
			case schedule.Possible:
				notes = append(notes, "Collection may be delayed or suspended.")
			case schedule.Unknown:
				notes = append(notes, "Collection may still be suspended.")
			}
		}
		if c.Closure != nil {
			notes = append(notes, strings.TrimSpace("City notice: "+c.Closure.Title+" "+c.Closure.URL))
		}
		e.Description = strings.Join(notes, "\n")
		cal.Events[i] = e
	}
	return cal
}
