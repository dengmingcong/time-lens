# TimeLens

<img src="assets/icon.svg" alt="TimeLens icon" width="96" height="96">

> Zoom into any moment, across the time zones you follow.

TimeLens is a Chrome extension: double-click or select a timestamp on any page and a card
shows that moment in the time zones you follow — no reload, no copy-paste into a converter.

<img src="docs/screenshots/popup-light.png" alt="The TimeLens popup, light mode" width="420">
<img src="docs/screenshots/popup-dark.png" alt="The TimeLens popup, dark mode" width="420">

## Features

- **Two-way conversion** — A Unix timestamp and a wall-clock date & time are two readings of the same instant; TimeLens converts in both directions.
- **Two input modes** — **Unix Time** takes 10-digit seconds, 13-digit milliseconds, or a fractional value kept exactly as typed; **Date & Time** reads wall-clock time in the input time zone you pick.
- **Up to 4 time zones** — Show up to four time zones side by side for the same instant.
- **Multi-dimensional search** — Find a time zone among 419 by IANA id, city, country, CLDR abbreviation, or UTC offset.
- **Your own date & time formats** — Keep your own list of format strings: 30 tokens, a cheat sheet that fills in a whole format, and a full reference page.
- **Double-click any timestamp** — Double-click or select a timestamp on any page and the overlay appears right where you were reading.
- **Full format** — Every time reads UTC offset + IANA id + a readable place name.
- **Pin several at once** — Keep up to 5 overlays pinned at the same time; double-clicking a new timestamp never pushes out the pinned ones, so moments can be compared side by side.
- **JSON Timestamp Converter** — Point a JMESPath expression at a JSON payload and every timestamp it finds is converted through your own time-zone list.
- **On by default everywhere** — Enabled on every site out of the box; switch it off per site and that list follows your browser's own sync.

## Interaction details

- **Jump to now** — One click refills the input with the current moment.
- **Digit counter** — A badge inside the input tells you how many digits the right answer has.
- **Enter commits** — Press Enter in the input to push it straight into the list below.
- **Native date & time picker** — Open the browser's own date & time picker instead of typing.
- **Continent grouping + Recent** — Results are grouped by continent, with your most recent picks under **Recent**.
- **Drag to reorder** — Drag the grip handle, or focus it and press `↑` / `↓`.
- **Delete in place** — A small inline confirmation, never a modal dialog.
- **Copy a row** — One click copies what that row shows.
- **Live preview** — Every format is previewed with the current time.
- **Remembered globally** — The format you pick applies on every site, not per site.
- **Drag, pin, copy, dismiss** — The page overlay can be dragged, pinned, copied row by row, and dismissed on its own.
- **The JSON never leaves the tab** — The pasted JSON lives in that tab's memory and is gone when you close it.
- **Auto-dismiss 1–10 s** — The overlay's disappear delay is adjustable.
- **Follows your system theme** — Light or dark follows your system setting, with zero JS.

## Permissions, and why they are needed

| Permission                                    | Why it is needed                                                                                                                                                                                      |
| --------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `storage`                                     | Stores your settings **locally** in your browser profile: time-zone list, format list, auto-dismiss duration and the per-site "off" list. It is also what the browser's built-in extension sync uses. |
| Host access to `http://*/*` and `https://*/*` | TimeLens works by recognising timestamps **on the page you are reading**. Declaring the hosts is what makes the content script load automatically, so the extension works with zero setup.            |

**TimeLens is enabled on every website by default.** The install prompt therefore reads
_"Read and change all your data on all websites"_ — this is the direct consequence of the
"works everywhere, no setup" behaviour.

If you only want TimeLens on some sites, switch it off per site:

- open the popup on the site you want to silence;
- turn the switch in the header off — the host name is shown next to it, so you always know
  which site you are changing;
- the site is added to a **disabled-site list** that is kept **only on this device** and in
  your browser's own extension sync, so the choice follows you to your other devices.

The extension never sends any data to a server. Everything except the disabled-site list
stays on the device.

## Install from source

```bash
pnpm install
pnpm build
```

Then open `chrome://extensions`, enable **Developer mode**, choose **Load unpacked** and
select the generated `build/chrome-mv3-prod/` directory.

To produce a zip archive for distribution:

```bash
pnpm package
```

## Development

```bash
pnpm dev        # watch build with hot reload
pnpm build      # production build into build/chrome-mv3-prod/
pnpm package    # production build + zip archive
pnpm typecheck  # tsc --noEmit
pnpm lint       # eslint
pnpm format     # prettier --write .
pnpm test       # vitest
```

### Tech stack

| Layer           | Choice                                                                    |
| --------------- | ------------------------------------------------------------------------- |
| Build base      | [Plasmo](https://docs.plasmo.com) 0.90.5 (pinned)                         |
| UI              | React 19 + TypeScript                                                     |
| Styling         | Tailwind CSS v3 + shadcn/ui (components vendored in `src/components/ui/`) |
| Tests           | Vitest + Testing Library                                                  |
| Package manager | pnpm                                                                      |

## License

Private project — all rights reserved.
