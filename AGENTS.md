# AGENTS.md

## Project overview

phila-trashday tells Philadelphia residents when to put out trash and recycling. It's a static site on GitHub Pages, built when the code changes: a Go generator writes a schedule and calendars for every combination of pickup days, and the page looks up an address's days in the city's AIS API and loads the matching file. The page reads the city's emergency alerts itself, through the Cloudflare Worker `trash-relay`, and marks closures with `site/alerts/` (shared with the build's collector, which saves a fallback copy in `closures.json`). Neither side has dependencies, and the page has no build step.

## Build / Run

```sh
node collector/index.mjs --out closures.json
go run ./cmd/generate -closures closures.json -out dist
```

`dist` must not exist yet. Serve it under a subpath to match GitHub Pages, where the site is at `/{repository}/`.

## Test

```sh
go vet ./...
go test -race -cover ./...
npm test
```

- `collector/test/` replays real alerts from `fixtures/oem-alerts.json`. When an alert is misread, add it there first. Reduce its HTML to paragraphs, and leave out email addresses.
- `internal/site/testdata/reference/` is output captured from the original server, which the generator has to match apart from the weeks `TestMatchesServer` lists.
- `test/` covers the page's modules. `site/app.js` has no automated tests, so check changes to it in a browser: search, keyboard selection, an address with several matches, an unknown one, saving and removing one, the reminder picker, and each closure status, at phone and desktop widths. Don't trust a test tool's click to show something is visible: it scrolls inside clipped boxes, which people can't.
- Lint (`.github/workflows/lint.yml`) runs golangci-lint (`.golangci.yml`) and actionlint.

## Repository structure

- `site/alerts/`: reads OEM's alerts (`oem.js`) and works out closures (`classify.js`, `dates.js`). The page uses it through `site/live.js`; `collector/index.mjs` uses it at build to write the fallback `closures.json`.
- `cmd/generate/`: writes the site.
- `internal/schedule/`: the pickup, holiday and closure rules. Pure functions, no I/O.
- `internal/ical/`: the iCalendar writer.
- `internal/site/`: reads `closures.json` and writes the schedules and calendars.
- `site/`: the page. `app.js` runs the search and `view.js` lays out the result, in the layout chosen; `style.css` has what the layouts share and `looks/` has one stylesheet for each, every rule under `html[data-layout="…"]`; `dom.js` builds elements; the other modules don't touch the DOM. `suggest.js` matches what's typed with every address at the house number, and `explain.js` has the reason and source for each date.

## Conventions

- `closures.json` is the contract between the collector and the generator. Change `schemaVersion` with its shape. The generator rejects anything it doesn't expect.
- Never infer a new date for a suspended pickup. Fill `moves` only with dates the City states.
- A feed that fails or comes back empty is a failure, never "no closures".
- The schedule rules live only in Go. Don't repeat them in JavaScript.
- Dates in Go are `time.Time` at midnight UTC, made with `schedule.Day`. Dates in `site/alerts/` are `YYYY-MM-DD` strings.
- A pickup's ID is its usual date plus its slot. Never derive it from the moved date: calendars match events by UID.
- Don't fetch anything from phila.gov that blocks scripts (`www.phila.gov`, `api.phila.gov/phila/trashday`), and don't work around the block.
- The page builds the DOM with `textContent`, never `innerHTML`, and drops links that aren't `http` or `https`. Alerts and addresses are written elsewhere.
- Every date and rule on the page cites the City page it comes from (`SOURCES` in `explain.js`). Quote the page's own words, and check them when changing a rule.
- `site/model.js` works out everything the page shows, and `site/view.js` lays it out. Facts and rules never go in `view.js`.
- The page answers one question, when trash day is. Each layout in `LAYOUTS` shows only the day, the bins, when to put them out and anything different; everything else goes under More.
- A layout follows one published design system: its fonts, sizes, colors and components come from that system's own stylesheet or guidelines, named at the top of the layout's file. Don't invent a look or mix systems.
- The Philly layout looks like phila.gov, so it never shows the City's logo or seal or calls the site official, and About in the footer always says the site isn't run by the City.
- About in the footer says what the site does with data. Keep it true: if the page starts sending anything anywhere new, change the text.
- Explanations and sources stay one tap away from the answer, not repeated down a list.
- Use relative URLs in `site/`.
- `site/layout.js` runs before the first paint and sets the saved layout. It lists the layout ids itself, so add a new layout's id there as well as in `LAYOUTS`.
- Never wait for something slow before drawing. An address looked up before is drawn from what's remembered and checked behind; live alerts never hold up the answer; a lookup with nothing to show yet shows the loader.
- Keep `internal/schedule` and `internal/ical` where they are, so upstream's fixes merge.
- Doc comments on every exported identifier, comments that explain why, errors wrapped with `%w`, table-driven tests.

## Commit and PR conventions

- Conventional Commits for commit messages and PR titles, enforced by CI.
- Never commit to `main` directly.
