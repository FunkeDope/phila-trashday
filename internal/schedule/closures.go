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

// Closure is an announcement that affects the pickups from From to To,
// inclusive. It never moves one: the city has skipped pickups outright, so a
// new date can't be worked out.
type Closure struct {
	ID       string
	Kind     ClosureKind
	From, To time.Time
	// Title and URL are the announcement's.
	Title, URL string
	SentAt     time.Time
}

// covers reports whether d is one of the closure's days.
func (c Closure) covers(d time.Time) bool {
	return !d.Before(c.From) && !d.After(c.To)
}

// Apply returns collections with each one's closure set. When several closures
// cover a pickup, a suspension outranks the other kinds, and then the latest
// announcement wins.
func Apply(collections []Collection, closures []Closure) []Collection {
	out := slices.Clone(collections)
	for i := range out {
		out[i].Closure = closureFor(out[i].Date, closures)
	}
	return out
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
