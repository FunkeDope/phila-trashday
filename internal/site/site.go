// Package site generates the schedules and calendar feeds the page loads. A
// schedule depends only on an address's pickup days, so there's one set of
// files for each combination of days, and nothing about addresses is stored.
package site

import (
	"bytes"
	"encoding/json"
	"fmt"
	"maps"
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
		maps.Copy(holidays, schedule.CityHolidays(year))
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
		for _, r := range reminders() {
			var b bytes.Buffer
			if err := ical.Write(&b, calendar(days, collections, r), now); err != nil {
				return fmt.Errorf("encode %s calendar: %w", Slug(days), err)
			}
			if err := writeFile(filepath.Join(dir, "calendars", Slug(days), r.name+".ics"), b.Bytes()); err != nil {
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
