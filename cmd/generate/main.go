// Command generate builds the static site: the page's files, a schedule and
// calendar feeds for every combination of pickup days, and the closures they
// were built with.
package main

import (
	"flag"
	"fmt"
	"os"
	"path/filepath"
	"time"
	_ "time/tzdata" // so the city's time zone loads anywhere

	"github.com/zackwag/phila-trashday/internal/site"
)

func main() {
	assets := flag.String("assets", "site", "directory of the page's files")
	closures := flag.String("closures", "closures.json", "closures file written by the collector")
	out := flag.String("out", "dist", "directory to write, which must not exist")
	flag.Parse()

	if err := run(*assets, *closures, *out, time.Now()); err != nil {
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

	// CopyFS refuses to overwrite, so stale files can't be published.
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
	return site.Write(out, closures, now.In(loc))
}
