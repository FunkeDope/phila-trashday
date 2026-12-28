package site

import (
	"time"

	"github.com/zackwag/phila-trashday/internal/schedule"
)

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

// toJSON returns the schedule for days as the page reads it.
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

// status returns what the page shows about a pickup's closure.
func status(c schedule.Collection) string {
	switch {
	case c.Closure == nil:
		return ""
	case c.Rescheduled:
		return "rescheduled"
	default:
		return string(c.Closure.Kind)
	}
}
