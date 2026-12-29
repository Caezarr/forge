# Changelog

All notable changes to Forge are documented here.

## Unreleased

### Fixed

- An in-progress today (monk score still below 50, or an unfinished morning ritual) no longer resets a live streak. Streaks keep counting through yesterday until today is actually a miss.
- Training week numbers (and the every-fourth-week deload) count local calendar days, so they no longer flip mid-day or skip a week when Europe/Brussels springs forward.
- Skill target scaling uses completion in the last 7 local calendar days, not the last 7 sessions from weeks ago.
- Backup import coerces string XP/scores, fills missing quest arrays, and drops garbage or impossible date keys so totals stay numeric.

- Stale `public/robots.txt` and `public/sitemap.xml` no longer shadow `src/app/robots.ts` and `src/app/sitemap.ts` on `next start`, so crawlers get a live lastmod and `Disallow: /api/`.
- `/api/state` compares bearer tokens in constant time, returns 400 for malformed JSON or array profiles, and sends `Cache-Control: no-store` on GET.
- `/api/sync` returns 400 for malformed JSON or non-object bodies, looks up day-log ids with a `Set`, and sends `Cache-Control: no-store` on GET.
- Skill progression now matches generated quest labels (for example `Push-ups — 11 reps` and `Run 30'`) instead of only labels that contain the raw skill id, so last-week completion actually changes today's target.
- Weekly review windows use 7 and 30 local calendar days (not 8 / 31), aligned with weekly stats and the Today chart.
- Importing a backup rejects non-profile JSON instead of wiping local data, and incomplete profiles (missing logs/templates) migrate without crashing.
- Skill current level and goal stored as JSON strings are parsed as numbers so daily targets add instead of concatenating.
- Local reminders that already passed today roll to the next local day; invalid or null stored times keep the defaults.
- The inactivity reminder stays quiet if any quest is already done today.
- Completing a morning ritual credits the 100 XP quest on that ritual's date, not always "today".

### Added

- `SECURITY.md` with reporting contact and local-first hard rules.
- `CHANGELOG.md` for release-facing hygiene.
- `public/humans.txt` for site authorship metadata.

### Docs

- Expanded `llms.txt` with module map for morning execution, habits, training, and focus systems.
