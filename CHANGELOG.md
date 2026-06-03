# Changelog

All notable changes to this project are documented here. The format is based on
[Keep a Changelog](https://keepachangelog.com/), and this project adheres to
[Semantic Versioning](https://semver.org/).

## [1.0.0] - 2026-06-03

Initial release.

### Added
- Create and remove habits, each with a weekly or monthly frequency goal
  (default: 1× per week).
- **Weekly** view — printable "HABIT TRACKER" table with responsive weekday headers
  (full / short / single-letter names depending on width).
- **Monthly** view — one row per habit with day cells that wrap to fit the width.
- **Yearly** view — twelve month calendars with a colored dot per habit per day and a
  color-code legend.
- **Overview** view — today's completion, current/best streaks, goal progress and totals.
- Goal-reached checkmark beside each habit name.
- Data stored in note-level metadata (`userData`) on a dedicated, auto-created
  "Daily Habits" note; syncs across devices.
- Desktop and mobile support, including a mobile-friendly fallback that opens the panel
  on startup.
