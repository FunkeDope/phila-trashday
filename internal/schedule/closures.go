package schedule

import (
	"slices"
	"time"
)

// ClosureKind says what's known about a closure.
type ClosureKind string

// Closure kinds.
const (
	// Suspended means the city said there's no collection.
	Suspended ClosureKind = "suspended"
	// Possible means the city announced something that often changes
	// collections, like a snow emergency, without saying it has.
	Possible ClosureKind = "possible"
	// Unknown means an open-ended suspension hasn't been updated in a while.
	Unknown ClosureKind = "unknown"
)

// Move is a new pickup date the city announced.
type Move struct {
	From, To time.Time
}

// Closure is an announcement that affects the pickups from From to To,
// inclusive.
type Closure struct {
	ID       string
	Kind     ClosureKind
	From, To time.Time
	// Title and URL are the announcement's.
	Title, URL string
	SentAt     time.Time
	// Moves are the new dates the city stated. A closure without one for a
	// pickup never moves it: the city has skipped pickups outright, so a new
	// date can't be worked out.
	Moves []Move
}

// covers reports whether d is one of the closure's days.
func (c Closure) covers(d time.Time) bool {
	return !d.Before(c.From) && !d.After(c.To)
}

// Rescheduled reports whether the pickup is on a new date the city stated
// for a closure.
func (c Collection) Rescheduled() bool {
	return c.Closure != nil && !c.Closure.covers(c.Date)
}

// Apply returns collections with each one's closure set, and moved to its
// new date if the city stated one. When several closures cover a pickup, a
// suspension outranks the other kinds, and then the latest announcement
// wins.
func Apply(collections []Collection, closures []Closure) []Collection {
	out := slices.Clone(collections)
	for i := range out {
		c := closureFor(out[i].Date, closures)
		if c == nil {
			continue
		}
		out[i].Closure = c
		for _, m := range c.Moves {
			if m.From.Equal(out[i].Date) {
				out[i].Date = m.To
				break
			}
		}
	}
	slices.SortStableFunc(out, func(a, b Collection) int {
		return a.Date.Compare(b.Date)
	})
	return mergeSameDay(out)
}

func closureFor(d time.Time, closures []Closure) *Closure {
	var best *Closure
	for i := range closures {
		c := &closures[i]
		if !c.covers(d) {
			continue
		}
		if best == nil || c.outranks(*best) {
			best = c
		}
	}
	return best
}

func (c Closure) outranks(other Closure) bool {
	if (c.Kind == Suspended) != (other.Kind == Suspended) {
		return c.Kind == Suspended
	}
	return c.SentAt.After(other.SentAt)
}
