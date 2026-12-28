package main

import (
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
)

// Where the page and its scripts name another script or stylesheet.
var (
	tagRef    = regexp.MustCompile(`((?:src|href)=")([^":?]+\.(?:js|css))"`)
	importRef = regexp.MustCompile(`((?:from|import) ')(\.{1,2}/[^'?]+\.js)'`)
)

// version adds a version to the address of every script and stylesheet the
// page in dir loads. Browsers keep each file for ten minutes on its own, so
// without one, a page opened just after a deployment can get some new files
// and some old ones that don't work together. The version is made from the
// files, so it changes only when they do.
func version(dir string) error {
	refs := map[string]*regexp.Regexp{".html": tagRef, ".js": importRef, ".css": nil}
	files := map[string][]byte{}
	sum := sha256.New()
	// WalkDir goes in name order, so the same files give the same version.
	err := filepath.WalkDir(dir, func(path string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() {
			return err
		}
		ref, isCode := refs[filepath.Ext(path)]
		if !isCode {
			return nil
		}
		b, err := os.ReadFile(path)
		if err != nil {
			return err
		}
		// Writing to a hash never fails.
		sum.Write(fmt.Appendf(nil, "%s %d\n", d.Name(), len(b)))
		sum.Write(b)
		if ref != nil {
			files[path] = b
		}
		return nil
	})
	if err != nil {
		return err
	}
	v := hex.EncodeToString(sum.Sum(nil))[:10]
	for path, b := range files {
		quote := `"`
		if filepath.Ext(path) == ".js" {
			quote = `'`
		}
		b = refs[filepath.Ext(path)].ReplaceAll(b, []byte("${1}${2}?v="+v+quote))
		if err := os.WriteFile(path, b, 0o644); err != nil {
			return err
		}
	}
	return nil
}
