package schedule

import (
	"slices"
	"testing"
	"time"
)

func TestApply(t *testing.T) {
	at := func(hour int) time.Time { return time.Date(2026, 7, 17, hour, 0, 0, 0, time.UTC) }
	closure := func(id string, kind ClosureKind, from, to string, hour int) Closure {
		return Closure{ID: id, Kind: kind, From: date(t, from), To: date(t, to), SentAt: at(hour)}
	}
	tests := []struct {
		name     string
		closures []Closure
		// want is the closure on Friday, July 17's pickup.
		want string
	}{
		{"none", nil, ""},
		{"covered", []Closure{closure("a", Suspended, "2026-07-17", "2026-07-17", 9)}, "a"},
		{"before", []Closure{closure("a", Suspended, "2026-07-15", "2026-07-16", 9)}, ""},
		{"after", []Closure{closure("a", Suspended, "2026-07-18", "2026-07-19", 9)}, ""},
		{"latest wins", []Closure{
			closure("a", Suspended, "2026-07-17", "2026-07-17", 9),
			closure("b", Suspended, "2026-07-17", "2026-07-17", 10),
		}, "b"},
		{"suspension outranks a later possible one", []Closure{
			closure("a", Suspended, "2026-07-17", "2026-07-17", 9),
			closure("b", Possible, "2026-07-13", "2026-07-19", 10),
		}, "a"},
		{"suspension outranks an earlier possible one", []Closure{
			closure("b", Possible, "2026-07-13", "2026-07-19", 8),
			closure("a", Suspended, "2026-07-17", "2026-07-17", 9),
		}, "a"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			before := Build(Days{Primary: time.Friday}, nil, date(t, "2026-07-13"), date(t, "2026-07-19"))
			got := Apply(before, tt.closures)
			if len(got) != 1 || !got[0].Date.Equal(date(t, "2026-07-17")) || got[0].Rescheduled {
				t.Fatalf("Apply() = %v, want one pickup left on July 17", format(got))
			}
			id := ""
			if got[0].Closure != nil {
				id = got[0].Closure.ID
			}
			if id != tt.want {
				t.Errorf("closure = %q, want %q", id, tt.want)
			}
			if before[0].Closure != nil {
				t.Error("Apply() changed its argument")
			}
		})
	}
}

// TestApplyMoves uses the dates the city gave for the February 2026 storm.
func TestApplyMoves(t *testing.T) {
	storm := Closure{
		Kind: Suspended, From: date(t, "2026-02-23"), To: date(t, "2026-02-24"),
		Moves: []Move{
			{date(t, "2026-02-23"), date(t, "2026-02-25")},
			{date(t, "2026-02-24"), date(t, "2026-02-26")},
		},
	}
	for primary, want := range map[time.Weekday]string{time.Monday: "2026-02-25", time.Tuesday: "2026-02-26"} {
		got := Apply(Build(Days{Primary: primary}, nil, storm.From, date(t, "2026-03-01")), []Closure{storm})
		if len(got) != 1 || got[0].Date.Format(DateLayout) != want || !got[0].Rescheduled || !got[0].Moved() {
			t.Errorf("%s: got %v, want it rescheduled to %s", primary, format(got), want)
		}
	}
}

// A new date can be another of the days the closure covers.
func TestApplyMovesWithinClosure(t *testing.T) {
	storm := Closure{
		Kind: Suspended, From: date(t, "2026-02-23"), To: date(t, "2026-02-27"),
		Moves: []Move{{date(t, "2026-02-23"), date(t, "2026-02-26")}},
	}
	got := Apply(Build(Days{Primary: time.Monday}, nil, storm.From, date(t, "2026-03-01")), []Closure{storm})
	if len(got) != 1 || !got[0].Date.Equal(date(t, "2026-02-26")) || !got[0].Rescheduled {
		t.Errorf("got %+v, want one pickup rescheduled to February 26", got)
	}
}

// A pickup the City moves onto another one's day shares its event.
func TestApplyMovesOntoAnotherPickup(t *testing.T) {
	storm := Closure{
		Kind: Suspended, From: date(t, "2026-02-23"), To: date(t, "2026-02-23"),
		Moves: []Move{{date(t, "2026-02-23"), date(t, "2026-02-26")}},
	}
	days := Days{Primary: time.Thursday, Secondary: time.Monday, HasSecondary: true}
	before := Build(days, nil, storm.From, date(t, "2026-03-01"))
	want := format(before)
	got := Apply(before, []Closure{storm})
	if len(got) != 1 || !got[0].Date.Equal(date(t, "2026-02-26")) || got[0].Summary() != "Trash and recycling" {
		t.Errorf("Apply() = %v, want one pickup of both on February 26", format(got))
	}
	if after := format(before); !slices.Equal(after, want) {
		t.Errorf("Apply() changed its argument to %v, want %v", after, want)
	}
}
