package main

import (
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestRun(t *testing.T) {
	dir := t.TempDir()
	closures := filepath.Join(dir, "closures.json")
	if err := os.WriteFile(closures, []byte(`{"schemaVersion":1,"closures":[]}`), 0o644); err != nil {
		t.Fatal(err)
	}
	out := filepath.Join(dir, "dist")
	if err := run("../../site", closures, out, time.Now()); err != nil {
		t.Fatal(err)
	}
	for _, name := range []string{"index.html", "app.js", "data/closures.json", "schedules/tue-fri.json", "calendars/tue-fri/2000.ics"} {
		if _, err := os.Stat(filepath.Join(out, name)); err != nil {
			t.Error(err)
		}
	}

	if err := run("../../site", closures, out, time.Now()); err == nil {
		t.Error("run() overwrote an earlier build")
	}
	if err := run("../../site", filepath.Join(dir, "missing.json"), filepath.Join(dir, "other"), time.Now()); err == nil {
		t.Error("run() succeeded without closures")
	}
}
