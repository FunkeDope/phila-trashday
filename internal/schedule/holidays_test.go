package schedule

import (
	"slices"
	"testing"
)

func TestBetween(t *testing.T) {
	h := Holidays{
		date(t, "2026-07-04"): "Independence Day", // a Saturday
		date(t, "2026-07-05"): "Sunday holiday",
		date(t, "2026-11-26"): "Thanksgiving Day",
		date(t, "2026-11-11"): "Veterans Day",
		date(t, "2026-12-25"): "Christmas Day",
		date(t, "2027-01-01"): "New Year's Day",
	}
	got := h.Between(date(t, "2026-07-01"), date(t, "2026-12-25"))
	var names []string
	for _, holiday := range got {
		names = append(names, holiday.Date.Format(DateLayout)+" "+holiday.Name)
	}
	want := []string{"2026-07-04 Independence Day", "2026-11-11 Veterans Day", "2026-11-26 Thanksgiving Day", "2026-12-25 Christmas Day"}
	if !slices.Equal(names, want) {
		t.Errorf("Between() = %v, want %v", names, want)
	}
}
