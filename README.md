<h1 align="center">Time Lens</h1>

<p align="center">
  <img alt="Chrome Manifest V3" src="https://img.shields.io/badge/Chrome-Manifest%20V3-4285F4?logo=googlechrome&logoColor=white&style=flat-square">
  <img alt="React 19" src="https://img.shields.io/badge/React-19-149ECA?logo=react&logoColor=white&style=flat-square">
  <img alt="TypeScript 6" src="https://img.shields.io/badge/TypeScript-6-3178C6?logo=typescript&logoColor=white&style=flat-square">
  <img alt="License: Private" src="https://img.shields.io/badge/license-Private-6B7280?style=flat-square">
</p>

<p align="center">
  <strong>Zoom into any moment, across the time zones you follow.</strong>
</p>

<p align="center">
  <img src="docs/screenshots/popup-light.png" alt="The Time Lens popup, light mode" width="420">
</p>

<p align="center">
  TimeLens is a Chrome extension: double-click or select a timestamp on any page and a card
  shows that moment in the time zones you follow — no reload, no copy-paste into a converter.
</p>

## Features

* **Two-way conversion**: Convert Unix timestamps (10-digit seconds, 13-digit milliseconds, or fractional values) to wall-clock dates and times, and back.
* **Side-by-side comparison**: View up to 4 time zones at once.
* **Fast time zone search**: Search 419 time zones by IANA ID, city, country, CLDR abbreviation, or UTC offset.
* **Custom format strings**: Build output formats with 30 tokens, backed by an inline cheat sheet and reference page.
* **On-page overlays**: Inspect recognized timestamps in place with UTC offset, IANA ID, and place name.
* **Pinned overlays**: Pin up to 5 overlays on the page to compare values while scrolling.
* **JSON Timestamp Converter**: Query and convert timestamps inside JSON payloads with JMESPath, launched from the popup **Extensions** dropdown menu.
* **Per-site controls**: Enabled on all sites by default, with per-site toggles to turn it off wherever you prefer.

## Interaction details

<details> <summary>Expand full interaction details</summary>

### Input & conversion

* Use **Jump to now** to reset the active input to the current time.
* A valid-length badge indicates expected input lengths (`10 or 13 digits`).
* Press **Enter** to commit typed values, or pick a date and time with the native picker.
* Preview custom format strings live; your chosen format is remembered globally.

### Time zone management

* Browse zones grouped by continent with a **Recent** picks section.
* Drag to reorder saved time zones, or use `↑`/`↓` keyboard controls.
* Confirm removals inline and copy any row's formatted output with one click.

### On-page overlays

* Drag overlays to reposition them, pin them in place, copy their values, or dismiss them manually.
* Configure the auto-dismiss delay between 1 and 10 seconds.

### JSON converter & theming

* JSON payloads stay tab-local and in memory only.
* Follows your system light/dark theme with zero JavaScript required.

</details>

## Permissions & Privacy

TimeLens requests only the permissions needed for recognizing timestamps on pages and remembering your preferences.

| Permission | Purpose |
| :--- | :--- |
| `storage` | Saves your time zone list, format settings, overlay behavior, and disabled-site list. |
| `http://*/*`, `https://*/*` | Enables on-page timestamp recognition and overlays across standard web pages. |

To disable TimeLens on a specific site:

* Open the TimeLens popup while viewing the site.
* Toggle the site switch off to pause timestamp recognition on that domain.
* Reload the tab if an overlay is already visible.

No data is sent to external servers. Your settings and disabled-site list are stored locally and synced through Chrome's built-in extension storage/sync on your signed-in browser profile.

## Install from source

```bash
pnpm install && pnpm build
```

1. Open `chrome://extensions` in a Chromium-based browser.
2. Enable **Developer mode**.
3. Click **Load unpacked** and select `build/chrome-mv3-prod/`.

To create a distributable ZIP archive:

```bash
pnpm package
```

## Development

Run any project script with `pnpm`:

| Script | Purpose |
| :--- | :--- |
| `pnpm dev` | Start the development server with live reload. |
| `pnpm build` | Build the production extension bundle. |
| `pnpm package` | Package the extension as a ZIP archive. |
| `pnpm typecheck` | Run TypeScript type checking. |
| `pnpm lint` | Run ESLint checks. |
| `pnpm format` | Format source files. |
| `pnpm test` | Run the test suite. |

### Tech stack

| Layer | Technology |
| :--- | :--- |
| Extension framework | [Plasmo](https://docs.plasmo.com) `0.90.5` (pinned) |
| UI & language | React 19 + TypeScript |
| Styling & components | Tailwind CSS v3 + vendored shadcn/ui (`src/components/ui/`) |
| Testing | Vitest + Testing Library |
| Package manager | `pnpm` |

## License

Private project — all rights reserved.