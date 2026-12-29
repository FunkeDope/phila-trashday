# phila-trashday

Tells you when to put out trash and recycling in Philadelphia. Search for an address to see its pickups, including second weekly pickups, holiday changes and closures the City announces, and subscribe to them as a calendar. It's a static site, hosted on GitHub Pages.

This is a fork of [zackwag/phila-trashday](https://github.com/zackwag/phila-trashday), which runs as a server on a home network. This version has no server.

## How it works

A schedule depends only on an address's pickup days, the holidays and any closures, so every schedule is generated ahead of time.

1. When the code changes, and three times a day (about 6 AM, 3 PM and 9 PM, an hour later in daylight time), a GitHub Actions workflow generates a schedule and calendars for every combination of pickup days (`cmd/generate`), and deploys them with the page (`site/`). It also saves a copy of the closures in the alerts of the Philadelphia Office of Emergency Management (OEM) at that moment (`collector/`). Each script and stylesheet gets a version in its address, so a browser never mixes files from two deployments. The build fails if a page or script names a file that isn't there.
2. Each time the page opens, it reads OEM's alerts through a Cloudflare Worker, `trash-relay` (in the owner's skiddie.life repository), and works out the closures itself (`site/alerts/`, `site/schedule/live.js`). A page left open reads them again every 15 minutes. The feed has no CORS header, so a browser can't read it directly. If the relay doesn't answer, the page uses the saved copy and says how old it is.
3. The page looks an address up in the city's [AIS API](https://api.phila.gov/ais/v1/) to get its pickup days, and loads the files for them.

Addresses are suggested as you type from the city's property records on [Carto](https://phl.carto.com), and from AIS for the ones they don't have. The house number goes from the browser to Carto, and the address to AIS. Saved addresses stay in the browser's local storage. A new visit opens the one set to open first, or else the last one looked at; reloading a tab keeps the address it had.

## Closures

| OEM's alert | What the page shows |
| --- | --- |
| Says trash or recycling collection is suspended or canceled | "Suspended. No new date yet.", for the days it names. If it names none, from the day it was sent until collection resumes, or for that day |
| The same, "until further notice" | Suspended until an alert says collection resumes. After 7 days without news, "May still be suspended.", and after 30, nothing |
| Says trash or recycling collection is delayed, or doesn't plainly say it's suspended | "May be delayed or suspended.", for the rest of that week |
| Declares or lifts a snow emergency | "May be delayed or suspended.", through the week it's lifted |

A later alert that collection is back, or that the suspension is lifted, ends either kind of suspension early.

If the last successful check was more than 2 hours ago, the page says "Closure status unknown."

### Limits

- A closure that OEM doesn't send an alert about isn't detected.
- New dates for suspended pickups aren't shown, because OEM's alerts don't give them. They aren't estimated: the City has skipped suspended pickups outright before.
- The rules for reading alerts were written from July 2025 to December 2026's, which have only one trash suspension. A differently worded alert could be missed.
- GitHub turns off scheduled workflows in public repositories after 60 days without activity. The page still works, but its schedules and calendars run out a year after the last build. Turn the **Pages** workflow back on from the repository's **Actions** tab.

## Holidays

The city's holidays are computed for every year: the federal holidays, plus Good Friday and the day after Thanksgiving. One on a Sunday is observed on Monday.

- A weekday holiday moves the primary pickup a day later if it's on or after the holiday that week.
- Any holiday from Monday to Saturday cancels that week's trash-only second pickup.

These match the City's notices for Thanksgiving and Christmas 2026 and the week of July 4, 2026.

## Designs

The page has eight designs, switched from the menu in the header and remembered in the browser: a plain default, five others in the same Philly style, Material You and Apple. Each says what to do, like "Put Trash and Recycling Out Tonight (Monday)", in as few words as it can. It always names the day, counts the days when it's three or more away, and the day the City collects is only ever called the trash day. On trash day it says to hurry all day, since the truck can come at any hour. Anything different is noted by the answer. Tapping a marked day in a calendar shows what's collected, or why nothing is.

Each design is a file in `site/designs/`, listed in `site/designs/index.js`. The Philly ones share `philly.js` and `site/looks/philly.css`.

| Design | What it shows |
| --- | --- |
| Default | The answer, whether the address gets two pickups a week, the next trash days and a five-week calendar, kept plain |
| Curb | A block of rowhouses, with the bins that go out at the curb |
| Timeline | Each night to put it out, trash day and holiday, in order |
| Tiles | The next trash day, recycling day and holiday, the next 7 days and the usual days |
| Tear-off | A wall calendar page for the next night, and one for each after it |
| Schedule | A table of put-out nights and trash days |

They use the City of Philadelphia's published colors, type and icons, and the bell from the City's logo. They leave out the City's seal, navigation and "official website" wording, and About says the site isn't run by the City.

Material You follows Google's Material Design 3, in Philly blue or the phone's own color where the browser shares it (Firefox on Android). Apple follows Apple's Human Interface Guidelines for iOS, light and dark. They share `system.js`, which keeps the rest under More. The words every design uses are in `words.js`, and the controls in `controls.js`.

The icons in `site/designs/icons.js` are Font Awesome Free's (CC BY 4.0), as in the City's component library.

The fonts in `site/fonts/` are Montserrat and Open Sans (OFL) for Philly, and Roboto (Apache 2.0) for Material You.

## Reasons and sources

Each change to a date says what it was for, with a link to the City page the rule comes from. Those pages and what they say are in `site/schedule/explain.js`. An address gets a second weekly pickup if the City's record for it lists a second trash day.

The City's rules have trash go out the evening before. They also set hours for it, which the page doesn't show: they say when bins are allowed out, not when the truck comes.

## Code

| Path | What |
| --- | --- |
| `cmd/generate/` | Builds the site |
| `internal/schedule/` | The pickup days, holidays and closures |
| `internal/site/`, `internal/ical/` | The schedule files and calendars |
| `collector/` | Saves the closures at build time |
| `site/app.js` | Finds an address's schedule, and draws it again when something changes |
| `site/address/` | Reading, suggesting and looking up addresses |
| `site/alerts/` | Reading OEM's alerts. The collector uses it too |
| `site/schedule/` | Turns a schedule and closures into the model that designs draw |
| `site/designs/`, `site/looks/` | What each design draws, and its styles |
| `site/page/` | The search box, menu, messages and saved addresses |
| `site/lib/` | Dates and building elements |
| `site/first-frame.js` | Runs before the page is drawn, so it starts in the saved design |

The page is plain JavaScript modules, with nothing to compile. To add a module, import it and add it to the `modulepreload` list in `site/index.html`. To add a design, add it to `site/designs/index.js` and to the list in `site/first-frame.js`. A test fails if either list is out of date.

## Generated files

| Path | What |
| --- | --- |
| `schedules/{days}.json` | A year of pickups, with the holidays and skipped pickups. `days` is like `tue` or `tue-fri` |
| `calendars/{days}/{reminder}.ics` | The same as a calendar, with a reminder the day before at each quarter of an hour, like `1800` or `1815`, or `off` |
| `data/closures.json` | The closures, the alert behind each one, and when alerts were last read |

**Add to calendar** asks which app (`site/page/add.js`):

- **Apple Calendar**, on Apple devices, subscribes to a feed, with its reminder.
- **Google Calendar** on a computer subscribes to a feed. Google ignores a feed's reminders, so a notification has to be set there. Its phone apps can't subscribe, so on a phone it opens a weekly event at the reminder's time, which doesn't follow holidays.
- **Outlook or another app** downloads a file, which doesn't update after it's added.

The reminder is at 6 PM unless changed. A file or a weekly event has the exact time picked, and a feed the last quarter of an hour by then. **Copy link** gives the feed's address.

A pickup's ID is its usual date plus its slot, like `2026-11-11-primary`, so a calendar shows a moved pickup as moved. Calendars get holiday changes, but closures only as of the last deploy, so check the page for a closure.

## Hosting your own

1. Fork the repository, and enable workflows in its **Actions** tab.
2. In **Settings**, **Pages**, set **Source** to **GitHub Actions**.
3. Run the **Pages** workflow, or push to `main`.

## Building

Needs Go 1.27 and Node 22 or later. The site and the generator have no dependencies.

```sh
node collector/index.mjs --out closures.json
go run ./cmd/generate -closures closures.json -out dist
npx http-server dist
```

`dist` must not exist yet. `-now` builds for another time, like `-now 2026-12-24T12:00:00-05:00`.

## Tests

```sh
go test -race ./...    # schedules, calendars and the build
npm test               # the page's logic and the collector
```

The linter and the browser tests have dependencies, for development only:

```sh
npm ci
npx playwright install chromium firefox webkit
npm run lint
npm run test:e2e
```

The browser tests (`test/e2e/`) build the site for a set time, stand in for the City's services, and check every design in Chrome, Firefox and Safari’s engine, on desktops and phones, light and dark, for WCAG 2.2 AA problems. They also check that every design fits a phone with text at twice the usual size. `npm run test:coverage` shows what the Node tests cover.

## Credit

The schedule and holiday rules and the calendar writer are from [zackwag/phila-trashday](https://github.com/zackwag/phila-trashday). The holiday rules follow the `phila_gov` source in [Waste Collection Schedule](https://github.com/mampfes/hacs_waste_collection_schedule).

This site isn't run by the City of Philadelphia.

## License

MIT
