package schedule

import (
	"fmt"
	"slices"
	"testing"
	"time"
)

// Years to check the rules in: enough for every holiday to be on every
// weekday it can.
const firstYear, lastYear = 2020, 2060

func holidaysThrough(first, last int) Holidays {
	h := Holidays{}
	for year := first; year <= last; year++ {
		for d, name := range CityHolidays(year) {
			h[d] = name
		}
	}
	return h
}

func allDays() []Days {
	var out []Days
	for primary := time.Monday; primary <= time.Friday; primary++ {
		out = append(out, Days{Primary: primary})
		for secondary := time.Monday; secondary <= time.Saturday; secondary++ {
			out = append(out, Days{Primary: primary, Secondary: secondary, HasSecondary: true})
		}
	}
	return out
}

func daysBetween(a, b time.Time) int {
	return int(b.Sub(a).Hours() / 24)
}

// TestRules checks what has to be true of every address's schedule, in every
// week of many years.
func TestRules(t *testing.T) {
	h := holidaysThrough(firstYear-1, lastYear+1)
	from := monday(time.Date(firstYear, 1, 1, 0, 0, 0, 0, time.UTC))
	to := monday(time.Date(lastYear, 12, 31, 0, 0, 0, 0, time.UTC)).AddDate(0, 0, 6)
	weeks := (daysBetween(from, to) + 1) / 7

	for _, days := range allDays() {
		t.Run(fmt.Sprintf("%s %s %t", days.Primary, days.Secondary, days.HasSecondary), func(t *testing.T) {
			ids := map[string]bool{}
			primaries := 0
			seconds := map[time.Time]bool{}
			var last time.Time
			for _, c := range Build(days, h, from, to) {
				if !c.Date.After(last) {
					t.Errorf("%s is on %s, not after the one before it", c.ID, c.Date.Format(DateLayout))
				}
				last = c.Date
				if ids[c.ID] {
					t.Errorf("two pickups are %s", c.ID)
				}
				ids[c.ID] = true
				if name, ok := h[c.Date]; ok && c.Date.Weekday() != time.Saturday {
					t.Errorf("%s is on %s", c.ID, name)
				}

				week := monday(c.Scheduled)
				if !monday(c.Date).Equal(week) {
					t.Errorf("%s moved to another week, to %s", c.ID, c.Date.Format(DateLayout))
				}
				if c.Slot == Primary {
					primaries++
					if n := daysBetween(c.Scheduled, c.Date); n < 0 || n > 2 {
						t.Errorf("%s moved %d days", c.ID, n)
					}
					continue
				}
				seconds[week] = true
				if d, canceled := h.cancelsSecondary(week); canceled || c.Moved() {
					t.Errorf("%s isn't canceled or is moved in the week of %s", c.ID, h[d])
				}
			}
			if primaries != weeks {
				t.Errorf("got %d primary pickups in %d weeks", primaries, weeks)
			}

			// Each second pickup either happens or a holiday cancels it.
			for _, s := range Skipped(days, h, from, to) {
				week := monday(s.Date)
				if seconds[week] || s.Holiday == "" || ids[s.Date.Format(DateLayout)+"-secondary"] {
					t.Errorf("%s is skipped for %q but also happens", s.Date.Format(DateLayout), s.Holiday)
				}
			}
			for week := from; days.hasSecondPickup() && !week.After(to); week = week.AddDate(0, 0, 7) {
				if _, canceled := h.cancelsSecondary(week); !canceled && !seconds[week] {
					t.Errorf("the week of %s has no second pickup", week.Format(DateLayout))
				}
			}
		})
	}
}

// Where the window starts and ends never changes the pickups inside it, or
// a feed's events would change from day to day.
func TestWindowEdges(t *testing.T) {
	h := holidaysThrough(2025, 2029)
	start, end := date(t, "2026-06-01"), date(t, "2028-02-01")
	for _, days := range allDays() {
		all := Build(days, h, start, end)
		skipped := Skipped(days, h, start, end)
		for from := start.AddDate(0, 0, 7); from.Before(end.AddDate(0, 0, -14)); from = from.AddDate(0, 0, 1) {
			to := from.AddDate(0, 0, 13)
			outside := func(d time.Time) bool { return d.Before(from) || d.After(to) }

			want := slices.DeleteFunc(slices.Clone(all), func(c Collection) bool { return outside(c.Date) })
			if got := Build(days, h, from, to); !slices.Equal(format(got), format(want)) {
				t.Fatalf("%+v from %s: got %v, want %v", days, from.Format(DateLayout), format(got), format(want))
			}
			wantSkipped := slices.DeleteFunc(slices.Clone(skipped), func(s Skip) bool { return outside(s.Date) })
			if got := Skipped(days, h, from, to); !slices.Equal(got, wantSkipped) {
				t.Fatalf("%+v from %s: got skips %v, want %v", days, from.Format(DateLayout), got, wantSkipped)
			}
		}
	}
}

func TestCityHolidaysEveryYear(t *testing.T) {
	for year := 1990; year <= 2100; year++ {
		h := CityHolidays(year)
		if len(h) != 13 {
			t.Errorf("%d has %d holidays, want 13", year, len(h))
		}
		for d, name := range h {
			if d.Weekday() == time.Sunday || d.Year() != year {
				t.Errorf("%s is on %s", name, d.Format("Monday, 2006-01-02"))
			}
		}
	}
}

// New Year's Day 2028 is a Saturday and 2034's is a Sunday, observed on
// Monday, so they affect different weeks.
func TestNewYear(t *testing.T) {
	days := Days{Primary: time.Monday, Secondary: time.Thursday, HasSecondary: true}
	h := holidaysThrough(2027, 2034)
	tests := []struct {
		name, from, to string
		want           []string
	}{
		{"Saturday", "2027-12-27", "2028-01-09", []string{
			"2027-12-27 2027-12-27-primary Trash and recycling",
			"2028-01-03 2028-01-03-primary Trash and recycling",
			"2028-01-06 2028-01-06-secondary Trash",
		}},
		{"Sunday", "2033-12-26", "2034-01-08", []string{
			// Christmas 2033 is also a Sunday.
			"2033-12-27 2033-12-26-primary Trash and recycling",
			"2034-01-03 2034-01-02-primary Trash and recycling",
		}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := format(Build(days, h, date(t, tt.from), date(t, tt.to))); !slices.Equal(got, tt.want) {
				t.Errorf("Build() = %v, want %v", got, tt.want)
			}
		})
	}
}
