package main

import (
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
)

// versioned returns files as version leaves them, and the version.
func versioned(t *testing.T, files map[string]string) (map[string]string, string) {
	t.Helper()
	dir := writeFiles(t, files)
	if err := version(dir); err != nil {
		t.Fatal(err)
	}
	out := map[string]string{}
	v := ""
	for name := range files {
		b, err := os.ReadFile(filepath.Join(dir, name))
		if err != nil {
			t.Fatal(err)
		}
		out[name] = string(b)
		if m := regexp.MustCompile(`\?v=([0-9a-f]{10})\b`).FindStringSubmatch(out[name]); m != nil {
			v = m[1]
		}
	}
	return out, v
}

func TestVersion(t *testing.T) {
	// {v} is where the version goes.
	want := map[string]string{
		"index.html": `<link href="css/style.css{v}"><link href="icon.svg"><link href='css/style.css{v}'>` +
			`<link rel="modulepreload" href="lib/a.js{v}"><script src="app.js{v}"></script>` +
			`<a href="https://example.com/a.js"></a><script src="//example.com/a.js"></script><a href="./">Home</a>`,
		"app.js": "import { a } from './lib/a.js{v}';\nimport { b } from 'b';\nimport './c.js{v}';\n" +
			"import {\n  d,\n  e,\n} from './lib/deep/d.js{v}';\nimport f from \"./c.js{v}\";\nimport g from\n  './c.js{v}';\n" +
			"import{h}from'./c.js{v}';\nconst i = await import('./lib/a.js{v}');\nconst j = Array.from('./c.js');\n",
		"lib/a.js":      "export { c } from '../c.js{v}';\nexport * from './deep/d.js{v}';\n",
		"lib/deep/d.js": "import { c } from '../../c.js{v}';\n",
		"c.js":          "export const c = 1;",
		"css/style.css": "a {}",
		"data/a.json":   `"from './c.js'"`,
	}
	files := map[string]string{}
	for name, text := range want {
		files[name] = strings.ReplaceAll(text, "{v}", "")
	}
	got, v := versioned(t, files)
	if v == "" {
		t.Fatal("no file has a version")
	}
	for name, text := range want {
		if text = strings.ReplaceAll(text, "{v}", "?v="+v); got[name] != text {
			t.Errorf("%s = %s\nwant %s", name, got[name], text)
		}
	}
}

func TestVersionChangesWithFiles(t *testing.T) {
	files := func() map[string]string {
		return map[string]string{"index.html": `<script src="app.js"></script>`, "app.js": "1", "a/x.css": "a {}"}
	}
	_, first := versioned(t, files())
	if _, again := versioned(t, files()); again != first {
		t.Error("the same files got another version")
	}

	changed := files()
	changed["app.js"] = "2"
	if _, v := versioned(t, changed); v == first {
		t.Error("a changed file kept the version")
	}

	moved := files()
	delete(moved, "a/x.css")
	moved["b/x.css"] = "a {}"
	if _, v := versioned(t, moved); v == first {
		t.Error("a file moved to another directory kept the version")
	}
}

func TestVersionMissingFiles(t *testing.T) {
	tests := []struct {
		name, file, text string
		// want is the address the error names.
		want string
	}{
		{"script", "index.html", `<script src="gone.js"></script>`, "gone.js"},
		{"stylesheet", "index.html", `<link rel="stylesheet" href="lib/gone.css">`, "lib/gone.css"},
		{"preload", "index.html", `<link rel="modulepreload" href="a.js">`, "a.js"},
		{"import", "lib/b.js", "import { a } from './gone.js';", "./gone.js"},
		{"multi-line import", "lib/b.js", "import {\n  a,\n} from './gone.js';", "./gone.js"},
		{"export", "lib/b.js", "export { a } from '../a.js';", "../a.js"},
		{"dynamic import", "lib/b.js", "import('./gone.js');", "./gone.js"},
		{"outside the site", "lib/b.js", "import '../../lib/a.js';", "../../lib/a.js"},
		{"no extension", "lib/b.js", "import './a';", "./a"},
		{"case", "lib/b.js", "import './A.js';", "./A.js"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			dir := writeFiles(t, map[string]string{"lib/a.js": "", tt.file: tt.text})
			want := tt.file + " loads " + tt.want + ", which doesn't exist"
			if err := version(dir); err == nil || err.Error() != want {
				t.Errorf("version() = %v, want %q", err, want)
			}
		})
	}
}

// Every script and stylesheet the real page loads exists and has a version.
func TestVersionCoversSite(t *testing.T) {
	dir := t.TempDir()
	if err := os.CopyFS(dir, os.DirFS("../../site")); err != nil {
		t.Fatal(err)
	}
	if err := version(dir); err != nil {
		t.Fatal(err)
	}
	bare := regexp.MustCompile(`(?:src|href)=["'][^"':]+\.(?:js|css)["']|(?:from|import)[\s(]*['"]\.[^'"]+\.js['"]`)
	err := filepath.WalkDir(dir, func(path string, d os.DirEntry, err error) error {
		if err != nil || d.IsDir() || filepath.Ext(path) != ".js" && filepath.Ext(path) != ".html" {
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
