package main

import (
	"maps"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

const noClosures = `{"schemaVersion":1,"closures":[]}`

// writeFiles writes files, by path, under a new directory.
func writeFiles(t *testing.T, files map[string]string) string {
	t.Helper()
	dir := t.TempDir()
	for name, text := range files {
		path := filepath.Join(dir, name)
		if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(path, []byte(text), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	return dir
}

func TestRun(t *testing.T) {
	closures := filepath.Join(writeFiles(t, map[string]string{"closures.json": noClosures}), "closures.json")
	out := filepath.Join(t.TempDir(), "new", "dist")
	if err := run("../../site", closures, out, time.Now()); err != nil {
		t.Fatal(err)
	}
	for _, name := range []string{"index.html", "app.js", "schedules/tue-fri.json", "calendars/tue-fri/2000.ics"} {
		if _, err := os.Stat(filepath.Join(out, name)); err != nil {
			t.Error(err)
		}
	}
	if b, err := os.ReadFile(filepath.Join(out, "data", "closures.json")); err != nil || string(b) != noClosures {
		t.Errorf("data/closures.json = %q (%v), want it as given", b, err)
	}
}

// The day is the city's, whatever time zone the build runs in.
func TestRunUsesCityTime(t *testing.T) {
	dir := writeFiles(t, map[string]string{"closures.json": noClosures, "site/index.html": ""})
	out := filepath.Join(dir, "dist")
	// 10 PM on Tuesday, December 29 in Philadelphia.
	now := time.Date(2026, 12, 30, 3, 0, 0, 0, time.UTC)
	if err := run(filepath.Join(dir, "site"), filepath.Join(dir, "closures.json"), out, now); err != nil {
		t.Fatal(err)
	}
	b, err := os.ReadFile(filepath.Join(out, "schedules", "tue.json"))
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(b), `"id":"2026-12-22-primary"`) {
		t.Error("the pickup a week before the city's day is missing")
	}
}

func TestRunFailures(t *testing.T) {
	good := map[string]string{"closures.json": noClosures, "site/index.html": `<script src="app.js"></script>`, "site/app.js": ""}
	tests := []struct {
		name string
		// file and text are a file to add to the good ones.
		file, text       string
		assets, closures string
	}{
		{name: "no closures", assets: "site", closures: "missing.json"},
		{name: "bad closures", file: "closures.json", text: "<html>", assets: "site", closures: "closures.json"},
		{name: "no page", assets: "missing", closures: "closures.json"},
		{name: "broken import", file: "site/app.js", text: "import './gone.js';", assets: "site", closures: "closures.json"},
		{name: "file for the data directory", file: "site/data", assets: "site", closures: "closures.json"},
		{name: "directory for the closures", file: "site/data/closures.json/a", assets: "site", closures: "closures.json"},
		{name: "file for the schedules", file: "site/schedules", assets: "site", closures: "closures.json"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			files := maps.Clone(good)
			if tt.file != "" {
				files[tt.file] = tt.text
			}
			dir := writeFiles(t, files)
			out := filepath.Join(dir, "dist")
			if err := run(filepath.Join(dir, tt.assets), filepath.Join(dir, tt.closures), out, time.Now()); err == nil {
				t.Error("run() succeeded, want an error")
			}
			if _, err := os.Stat(out); !os.IsNotExist(err) {
				t.Errorf("run() left something in its output directory (%v)", err)
			}
		})
	}
}

// A directory that's there already is refused and left alone, even one the
// page's files wouldn't collide with.
func TestRunKeepsExistingOutput(t *testing.T) {
	dir := writeFiles(t, map[string]string{"closures.json": noClosures, "site/index.html": "", "dist/old.html": "old", "file": ""})
	for _, out := range []string{"dist", "file", "file/dist"} {
		if err := run(filepath.Join(dir, "site"), filepath.Join(dir, "closures.json"), filepath.Join(dir, out), time.Now()); err == nil {
			t.Errorf("run() wrote to %s", out)
		}
	}
	if b, err := os.ReadFile(filepath.Join(dir, "dist", "old.html")); err != nil || string(b) != "old" {
		t.Errorf("old.html = %q (%v), want it left alone", b, err)
	}
}
