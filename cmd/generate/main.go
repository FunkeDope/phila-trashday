// Command generate builds the static site: the page's files, a schedule and
// calendar feeds for every combination of pickup days, and the closures they
// were built with.
package main

import (
	"errors"
	"flag"
	"fmt"
	"os"
	"path/filepath"
	"time"
	_ "time/tzdata" // so the city's time zone loads anywhere

	"github.com/zackwag/phila-trashday/internal/schedule"
	"github.com/zackwag/phila-trashday/internal/site"
)

func main() {
	assets := flag.String("assets", "site", "directory of the page's files")
	closures := flag.String("closures", "closures.json", "closures file written by the collector")
	out := flag.String("out", "dist", "directory to write, which must not exist")
	now := time.Now()
	flag.Func("now", "time to build for, like 2026-12-28T12:00:00-05:00 (default the current time)", func(s string) (err error) {
		now, err = time.Parse(time.RFC3339, s)
		return err
	})
	flag.Parse()

	if err := run(*assets, *closures, *out, now); err != nil {
		fmt.Fprintln(os.Stderr, "generate:", err)
		os.Exit(1)
	}
}

func run(assets, closuresPath, out string, now time.Time) error {
	loc, err := time.LoadLocation("America/New_York")
	if err != nil {
		return fmt.Errorf("load Philadelphia's time zone: %w", err)
	}
	raw, err := os.ReadFile(closuresPath)
	if err != nil {
		return fmt.Errorf("read closures: %w", err)
	}
	closures, err := site.ParseClosures(raw)
	if err != nil {
		return err
	}

	if err := os.MkdirAll(filepath.Dir(out), 0o755); err != nil {
		return fmt.Errorf("create output directory: %w", err)
	}
	// Mkdir refuses a directory that exists, so stale files can't be
	// published.
	if err := os.Mkdir(out, 0o755); err != nil {
		return fmt.Errorf("create output directory: %w", err)
	}
	if err := build(assets, out, raw, closures, now.In(loc)); err != nil {
		// Half a site shouldn't be published, or be in the way of the next
		// build.
		return errors.Join(err, os.RemoveAll(out))
	}
	return nil
}

// build fills out, which is empty. raw is the file closures came from.
func build(assets, out string, raw []byte, closures []schedule.Closure, now time.Time) error {
	if err := os.CopyFS(out, os.DirFS(assets)); err != nil {
		return fmt.Errorf("copy the page: %w", err)
	}
	if err := version(out); err != nil {
		return fmt.Errorf("version the page's files: %w", err)
	}
	if err := os.MkdirAll(filepath.Join(out, "data"), 0o755); err != nil {
		return fmt.Errorf("create data directory: %w", err)
	}
	if err := os.WriteFile(filepath.Join(out, "data", "closures.json"), raw, 0o644); err != nil {
		return fmt.Errorf("write closures: %w", err)
	}
	return site.Write(out, closures, now)
}
