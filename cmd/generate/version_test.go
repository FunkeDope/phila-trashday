package main

import (
	"os"
	"path/filepath"
	"regexp"
	"testing"
)

func TestVersion(t *testing.T) {
	build := func(helper string) map[string]string {
		t.Helper()
		dir := t.TempDir()
		files := map[string]string{
			"index.html":  `<link href="style.css"><link href="icon.svg"><a href="https://example.com/a.js"></a><script src="app.js"></script>`,
			"app.js":      "import { a } from './lib/a.js';\nimport { b } from 'b';\n",
			"lib/a.js":    "import { c } from '../c.js';\n",
			"c.js":        helper,
			"style.css":   "a {}",
			"data/a.json": `"from './c.js'"`,
		}
		for name, text := range files {
			path := filepath.Join(dir, name)
			if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
				t.Fatal(err)
			}
			if err := os.WriteFile(path, []byte(text), 0o644); err != nil {
				t.Fatal(err)
			}
		}
		if err := version(dir); err != nil {
			t.Fatal(err)
		}
		for name := range files {
			b, err := os.ReadFile(filepath.Join(dir, name))
			if err != nil {
				t.Fatal(err)
			}
			files[name] = string(b)
		}
		return files
	}

	first := build("export const c = 1;")
	m := regexp.MustCompile(`app\.js\?v=([0-9a-f]{10})"`).FindStringSubmatch(first["index.html"])
	if m == nil {
		t.Fatalf("index.html has no version: %s", first["index.html"])
	}
	v := m[1]
	for name, want := range map[string]string{
		"index.html":  `<link href="style.css?v=` + v + `"><link href="icon.svg"><a href="https://example.com/a.js"></a><script src="app.js?v=` + v + `"></script>`,
		"app.js":      "import { a } from './lib/a.js?v=" + v + "';\nimport { b } from 'b';\n",
		"lib/a.js":    "import { c } from '../c.js?v=" + v + "';\n",
		"data/a.json": `"from './c.js'"`,
	} {
		if first[name] != want {
			t.Errorf("%s = %s, want %s", name, first[name], want)
		}
	}

	if again := build("export const c = 1;"); again["index.html"] != first["index.html"] {
		t.Error("the same files got another version")
	}
	if changed := build("export const c = 2;"); changed["index.html"] == first["index.html"] {
		t.Error("a changed file kept the version")
	}
}

// Every script and stylesheet the real page loads has a version.
func TestVersionCoversSite(t *testing.T) {
	dir := t.TempDir()
	if err := os.CopyFS(dir, os.DirFS("../../site")); err != nil {
		t.Fatal(err)
	}
	if err := version(dir); err != nil {
		t.Fatal(err)
	}
	bare := regexp.MustCompile(`(?:src|href)="[^":]+\.(?:js|css)"|(?:from|import)[ (]*['"]\.[^'"]+\.js['"]`)
	err := filepath.Walk(dir, func(path string, info os.FileInfo, err error) error {
		if err != nil || info.IsDir() || filepath.Ext(path) != ".js" && filepath.Ext(path) != ".html" {
			return err
		}
		b, err := os.ReadFile(path)
		if err != nil {
			return err
		}
		for _, ref := range bare.FindAllString(string(b), -1) {
			t.Errorf("%s: no version in %s", filepath.Base(path), ref)
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
}
