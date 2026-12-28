package main

import (
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io/fs"
	"maps"
	"os"
	"path"
	"path/filepath"
	"regexp"
	"slices"
)

// refs match where a page or a script names another script or stylesheet, by
// the extension of the file they're in. The groups are what comes before the
// address, the address, and the quote after it.
var refs = map[string]*regexp.Regexp{
	// Addresses on other sites have a scheme or start with two slashes.
	".html": regexp.MustCompile(`((?:src|href)=["'])(/?[^"':?/][^"':?]*\.(?:js|css))(["'])`),
	// Any relative import counts, so one without an extension, which a
	// browser can't load, is reported too.
	".js": regexp.MustCompile(`(\b(?:from\s*|import\s*(?:\(\s*)?)["'])(\.{1,2}/[^"']*)(["'])`),
}

// version adds a version to the address of every script and stylesheet the
// page in dir loads, and fails if one doesn't exist. Browsers keep each file
// for ten minutes on its own, so without one, a page opened just after a
// deployment can get some new files and some old ones that don't work
// together. The version is made from the files, so it changes only when they
// do.
func version(dir string) error {
	files := map[string][]byte{}
	sum := sha256.New()
	fsys := os.DirFS(dir)
	// WalkDir goes in name order, so the same files give the same version.
	err := fs.WalkDir(fsys, ".", func(name string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() {
			return err
		}
		switch path.Ext(name) {
		case ".html", ".js", ".css":
		default:
			return nil
		}
		b, err := fs.ReadFile(fsys, name)
		if err != nil {
			return err
		}
		// Writing to a hash never fails.
		sum.Write(fmt.Appendf(nil, "%s %d\n", name, len(b)))
		sum.Write(b)
		files[name] = b
		return nil
	})
	if err != nil {
		return err
	}

	v := hex.EncodeToString(sum.Sum(nil))[:10]
	var missing []error
	for _, name := range slices.Sorted(maps.Keys(files)) {
		ref := refs[path.Ext(name)]
		if ref == nil {
			continue
		}
		b := files[name]
		for _, m := range ref.FindAllSubmatch(b, -1) {
			if _, ok := files[path.Join(path.Dir(name), string(m[2]))]; !ok {
				missing = append(missing, fmt.Errorf("%s loads %s, which doesn't exist", name, m[2]))
			}
		}
		b = ref.ReplaceAll(b, []byte("${1}${2}?v="+v+"${3}"))
		if err := os.WriteFile(filepath.Join(dir, filepath.FromSlash(name)), b, 0o644); err != nil {
			return err
		}
	}
	return errors.Join(missing...)
}
