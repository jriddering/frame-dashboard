# Frame Dashboard

A touch dashboard for a wall-mounted 10.1" Onn photo frame (1280x800, Android 13, WebView 106).
It is a static page on GitHub Pages. A GitHub Action refreshes the data every 30 minutes.

## Files you can edit

| File | What it holds |
|---|---|
| `data/phenology.json` | Daily notes, keyed by `MM-DD`: `"04-15": "Glacier lilies are up."` |
| `data/birds.json`, `data/trees.json` | Species cards. Photos for new species are found automatically. |
| `data/bird_weeks.json` | Which bird shows in each week of the year (53 names, Monday to Sunday) |
| `data/birds_later.json` | Bird cards set aside for a later set; not shown |
| `data/watchlist.json` | Ticker symbols |

On a day with no note, the page shows the most recent earlier one and its date. Entries marked `"sample": true` are placeholders.
Run `git pull` before editing on your computer, because the action commits new data to this repo.

The 35 birds are the most-reported species in eBird checklists from 2018 to 2026 (via GBIF) for western Montana and
north and central Idaho. Each week's bird is one that is usually around that month.

## Generated files (do not edit)

| File | Source |
|---|---|
| `weather.json` | National Weather Service, for the places listed in `scripts/weather.py`. Turah has no station, so its current conditions are forecast. |
| `snow.json` | [Snowline](https://github.com/MtMalApps/snowline), plus resort reports from Firestore |
| `stocks.json` | Yahoo's unofficial chart endpoint, which could stop working without notice |
| `calendar.json` | Google Calendar, encrypted |
| `photos.json` | iNaturalist, openly licensed photos only, with credits |

## Secrets (GitHub: Settings > Secrets and variables > Actions)

All are optional. The matching feature stays off until they are set.

- `FIREBASE_SERVICE_ACCOUNT`: the full service account JSON, for resort reports
- `ICAL_URL` and `CALENDAR_KEY`: both are needed for the calendar. This repo is public, so events are always
  encrypted before they are saved. Open the page once on the frame with `#k=<CALENDAR_KEY>` at the end of the address.

Make a key with:

```powershell
python -c "import secrets; print(secrets.token_urlsafe(32))"
```

## Run locally

```powershell
pip install -r requirements.txt
python scripts/update_data.py
python scripts/fetch_photos.py
python -m http.server 8770
```

## Setting up the frame again

1. Install Fully Kiosk Browser and set its Start URL to `https://jriddering.github.io/frame-dashboard/`.
2. In Fully: turn on Fullscreen Mode, Keep Screen On and Launch on Boot, and set Screen Orientation to Landscape.
   Allow "Display over other apps" and notifications.
3. Allow Fully in the frame's own background manager, or it will not start after a restart:
   `adb shell am start -n com.softwinner.awmanager/.AwManager`
4. Keep Frameo installed. It manages the Wi-Fi.

To change Fully's settings, swipe in from the left edge of the screen.
