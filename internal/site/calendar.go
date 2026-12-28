package site

import (
	"fmt"
	"strings"
	"time"

	"github.com/zackwag/phila-trashday/internal/ical"
	"github.com/zackwag/phila-trashday/internal/schedule"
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

// calendar returns the feed for days with the reminder r.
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
			if c.Rescheduled {
				reason = "by the City"
			}
			notes = append(notes, fmt.Sprintf("Moved from %s %s.", c.Scheduled.Format("Monday, January 2"), reason))
		}
		if c.Closure != nil && !c.Rescheduled {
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
