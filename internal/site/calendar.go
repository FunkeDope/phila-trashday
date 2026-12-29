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

// reminderEvery is the time between the reminders there are feeds for. The
// page puts any other time in the file it downloads (site/page/calendar.js).
const reminderEvery = 15 * time.Minute

// reminder is a choice of calendar reminder. alarm is its offset from the
// start of the pickup day, so 8 PM the evening before is -4h, or nil for none.
type reminder struct {
	name  string
	alarm *time.Duration
}

// reminders returns the choices, by file name: each time the day before a
// pickup, like "1800", and "off".
func reminders() []reminder {
	const day = 24 * time.Hour
	out := []reminder{{name: "off"}}
	for at := time.Duration(0); at < day; at += reminderEvery {
		offset := at - day
		name := fmt.Sprintf("%02d%02d", int(at.Hours()), int(at.Minutes())%60)
		out = append(out, reminder{name, &offset})
	}
	return out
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
			Alarm:   r.alarm,
		}
		var notes []string
		if c.Moved() {
			notes = append(notes, fmt.Sprintf("Moved from %s for a holiday.", c.Scheduled.Format("Monday, January 2")))
		}
		if c.Closure != nil {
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
			notes = append(notes, strings.TrimSpace("City notice: "+c.Closure.Title+" "+c.Closure.URL))
		}
		e.Description = strings.Join(notes, "\n")
		cal.Events[i] = e
	}
	return cal
}
