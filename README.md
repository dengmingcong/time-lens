# TimeLens

Double-click or select a timestamp on any page to see it in the time zones you follow.

TimeLens is a Chrome extension (Manifest V3) that turns any Unix timestamp into the local
time of the time zones you care about — no page reload, no copy-paste into a converter.

- **Version**: 0.4.0
- **Platform**: desktop Chromium browsers (Chrome, Edge, Brave, Arc, …)
- **Language**: English only

---

## Features

### Two-way converter

- **Timestamp mode** — paste a Unix timestamp and see the local time of every configured
  time zone. Both 10-digit seconds (`1765900000`) and 13-digit milliseconds
  (`1765900000000`) are recognised, and a fractional form (`1765900000.123`) is preserved
  exactly as you typed it.
- **Datetime mode** — paste a date and time (`2026-12-16 16:13:20`). It is parsed with your
  own format string first and falls back to ISO; a value without any time-zone information
  is understood in **your browser's local time zone**. The result is identical to the one
  the timestamp mode produces for the same instant.

Both modes keep their own input, and neither mode ever shows a Unix timestamp in
datetime mode.

### Your time-zone list

- Up to **5 time zones**, searched by a wide range of keywords: IANA id, city, country,
  CLDR short name, time-zone abbreviation (`CST`) and UTC offset (`+8`, `GMT+8`,
  `UTC+08:00`).
- When the list is full, a line above the search box says so — you always know why the
  box is greyed out.
- Results are grouped by continent, and the three most recently used time zones appear
  under a **Recent** group. Searching switches to a flat, duplicate-free list.
- **Drag to reorder** with the grip handle (or with `↑` / `↓` when the handle has focus).
- **Delete in place** — a small inline confirmation, never a modal dialog.
- **Copy** any row with one click.

### Your own date-time formats

- Maintain a list of format strings: add, edit, delete and reorder them.
- Every format has a **live preview** rendered with the current time.
- The first entry is the default (`YYYY-MM-DD HH:mm:ss`).
- The format you pick is **remembered globally** — the same format is used on every website,
  no matter which site you are on. If the remembered format is deleted later, the first entry
  is used again.

Supported tokens (30): `YYYY` `YY` `MMMM` `MMM` `MM` `M` `DD` `Do` `D` `DDDD` `DDD`
`dddd` `ddd` `d` `HH` `H` `hh` `h` `mm` `m` `ss` `s` `SSS` `A` `a` `Q` `Z` `ZZ` `X` `x`
— the **View all tokens** page in the help popover lists every one of them, grouped by
what they show.

Not sure how to write one? The question-mark button inside the format-string field opens a
cheat sheet: a table of every token (what it does, what it renders) plus ready-made formats
— click one and it fills **both** the name and the format string. The **View all tokens**
link in that cheat sheet opens a full reference page in a new tab.

### On-page overlay

Double-clicking (or selecting) a timestamp on any page opens a small overlay that shows the
same local times as the popup, in the same full format — `UTC offset + IANA id + readable
place`, for example `(UTC+08:00) Asia/Shanghai - Beijing, Shanghai`. The overlay can be
dragged, pinned, copied and dismissed automatically.

### Batch conversion

A dedicated tab converts every timestamp found in a JSON payload with a single JMESPath
expression. The pasted JSON never leaves the tab — the session lives in the tab's memory
only and is gone when you close it.

---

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

---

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

### Repository layout

```text
src/
  popup.tsx          # toolbar popup (Plasmo entry)
  background.ts      # service worker (Plasmo entry)
  contents/          # content script entry — .ts on purpose, so no React runtime
  tabs/              # standalone extension pages (batch conversion)
  components/        # popup UI
  components/ui/     # vendored shadcn/ui components
  content/           # content-script logic (no React, no Tailwind)
  lib/               # pure logic — no chrome.* and no DOM
  shared/            # types, storage, messaging shared by all entry points
tests/               # unit tests
```

## License

Private project — all rights reserved.
