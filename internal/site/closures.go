package site

import (
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/zackwag/phila-trashday/internal/schedule"
)

// schemaVersion is the version of closures.json this package reads. The
// collector in collector/ writes it.
const schemaVersion = 1

type closuresFile struct {
	SchemaVersion int           `json:"schemaVersion"`
	Closures      []closureJSON `json:"closures"`
}

type closureJSON struct {
	ID     string               `json:"id"`
	Kind   schedule.ClosureKind `json:"kind"`
	From   string               `json:"from"`
	To     string               `json:"to"`
	Title  string               `json:"title"`
	URL    string               `json:"url"`
	SentAt time.Time            `json:"sentAt"`
	Moves  []moveJSON           `json:"moves"`
}

type moveJSON struct {
	From string `json:"from"`
	To   string `json:"to"`
}

// ParseClosures reads closures.json. It's strict, so a mistake in the
// collector stops a deployment rather than publishing a wrong schedule.
func ParseClosures(b []byte) ([]schedule.Closure, error) {
	var f closuresFile
	if err := json.Unmarshal(b, &f); err != nil {
		return nil, fmt.Errorf("decode closures: %w", err)
	}
	if f.SchemaVersion != schemaVersion {
		return nil, fmt.Errorf("closures have schema version %d, want %d", f.SchemaVersion, schemaVersion)
	}
	// No closures is an empty list, so a missing one is a mistake.
	if f.Closures == nil {
		return nil, errors.New("closures file has no list of closures")
	}
	out := make([]schedule.Closure, len(f.Closures))
	for i, c := range f.Closures {
		closure, err := c.parse()
		if err != nil {
			return nil, fmt.Errorf("closure %q: %w", c.ID, err)
		}
		out[i] = closure
	}
	return out, nil
}

func (c closureJSON) parse() (schedule.Closure, error) {
	switch c.Kind {
	case schedule.Suspended, schedule.Possible, schedule.Unknown:
	default:
		return schedule.Closure{}, fmt.Errorf("unknown kind %q", c.Kind)
	}
	out := schedule.Closure{ID: c.ID, Kind: c.Kind, Title: c.Title, URL: c.URL, SentAt: c.SentAt}
	var err error
	if out.From, out.To, err = parseDates(c.From, c.To); err != nil {
		return schedule.Closure{}, err
	}
	if out.To.Before(out.From) {
		return schedule.Closure{}, fmt.Errorf("ends %s, before it starts on %s", c.To, c.From)
	}
	for _, m := range c.Moves {
		from, to, err := parseDates(m.From, m.To)
		if err != nil {
			return schedule.Closure{}, err
		}
		if from.Before(out.From) || from.After(out.To) {
			return schedule.Closure{}, fmt.Errorf("moves a pickup on %s, which it doesn't cover", m.From)
		}
		out.Moves = append(out.Moves, schedule.Move{From: from, To: to})
	}
	return out, nil
}

func parseDates(from, to string) (f, t time.Time, err error) {
	if f, err = time.Parse(schedule.DateLayout, from); err != nil {
		return f, t, fmt.Errorf("bad date: %w", err)
	}
	if t, err = time.Parse(schedule.DateLayout, to); err != nil {
		return f, t, fmt.Errorf("bad date: %w", err)
	}
	return f, t, nil
}
