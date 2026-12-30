# Frame Dashboard

A touch dashboard for a wall-mounted 10.1" Onn photo frame (1280x800, Android 13, WebView 106).
It is a static page on GitHub Pages. A GitHub Action refreshes the data. cron-job.org starts it every 10 minutes, because GitHub's own schedule skips most runs, sometimes for hours; that schedule stays as a backup. Where it can, the frame skips GitHub altogether. It loads weather and alerts itself from the National Weather Service (`js/nws.js`), weather every 15 minutes and alerts every 3. The calendar and to-do list come straight from Google (`js/google.js`). `data/weather.json` is the fallback, and holds a spare copy of Missoula's forecast discussion. Prices come straight from CNBC every 2 minutes (`cnbc` in `data/watchlist.json` is each symbol's name there); Yahoo's saved files are the fallback and supply the charts. If you change a place, change it in both `js/nws.js` and `scripts/weather.py`.

## Files you can edit

| File | What it holds |
|---|---|
| `data/birds.json`, `data/trees.json` | Species cards. Photos for new species are found automatically. |
| `data/bird_days.json` | Which bird shows on each date |
| `data/birds_later.json` | Bird cards set aside for a later set; not shown |
| `data/watchlist.json` | Symbols offered on the Markets screen. `"show": true` puts one on Home until someone chooses on the frame. More than five take turns, five at a time. `unit` is `%` for a yield or empty for an index; `note` is shown above the chart. `daily` marks a mutual fund, which gets one price a day. Holding and dragging a name on the frame changes the order there and on Home (`js/reorder.js`, saved on the frame). `mood` marks the gauge that stays put on the strip, with the levels where calm turns nervous and nervous turns stressed. |

Run `git pull` before editing on your computer, because the action commits new data to this repo.

The 50 birds are the most-reported species in eBird data from 2018 to 2026 (via GBIF) within about 40 miles of Missoula.
`ranks` in `birds.json` is each bird's place in January through December. A date only gets a bird common that month.

## Naturalist notes

The notes come from a printed calendar, so they are never published. They stay in `private/phenology.json`, which git
ignores, and on the frame itself. To send them, connect the frame with adb, leave the dashboard on Home, and run
`python scripts/send_notes.py` (add the device name if more than one is connected).
The same command sends calendar colors from `private/event_colors.json`, a list like
`[{"match": "dentist", "color": "#f6bf26"}]` that colors any event with that text in its title when the fallback calendar is showing. The first match wins.
Run it again if Fully's data is cleared. A date with no note shows the most recent earlier one and its date.

## Google calendar and to-do list

The frame asks Google itself: the calendar every 2 minutes, with the event colors you chose, and the To-do tab every minute while it is open.
The key can read and change Google Tasks and read calendar events, and nothing else in the account. It is kept only on the frame.
Neither tasks nor events are saved by the frame. `data/calendar.json` (encrypted) is the calendar's fallback.
To set it up, or again if Fully's data is cleared:

1. Open Google's [Personal setup](https://console.cloud.google.com/auth/overview/personal). Choose "Create a new project" and the application type
   "Desktop app", then Continue. Personal apps do not have to sign in again every week. An existing project cannot be made Personal.
2. Click Download JSON before closing the box that appears. Google does not offer the file again.
3. With that project selected, turn on the [Google Tasks API](https://console.cloud.google.com/apis/library/tasks.googleapis.com)
   and the [Google Calendar API](https://console.cloud.google.com/apis/library/calendar-json.googleapis.com).
4. Connect the frame with adb, leave the dashboard on Home, and run `python scripts/setup_google.py`. Then delete the JSON file.

Google shares a task's planned date ("Planned for") and its deadline ("Due"), but not its time of day or its star.

## Extra towns

Weather, Towns, Add a town. They are kept on the frame, up to eight, and show only there. US towns only, because the forecast is the National Weather Service's.
Town search is by [Open-Meteo](https://open-meteo.com/) (GeoNames data).

## Starting the updates on time

cron-job.org sends a POST to `https://api.github.com/repos/jriddering/frame-dashboard/actions/workflows/update.yml/dispatches` with the body
`{"ref":"main"}` every 10 minutes, the same way it starts the snow report scraper. Its GitHub token needs Actions write access to this repo.

## When something stops updating

Home shows one notice when a source has been failing for a while, and tapping it says what, since when and what to check (`js/health.js`, limits at the top). A short hiccup does not show.

## Dark hours

The screen goes dark at 6:30 PM until someone taps it. The times are at the top of `js/night.js`.

## Generated files (do not edit)

| File | Source |
|---|---|
| `weather.json` | National Weather Service, for the places listed in `scripts/weather.py`. Turah has no station, so its current conditions are forecast. Also the Missoula office's forecast discussion. The Weather page loads each town's discussion itself (`js/talk.js`). |
| `snow.json` | [Snowline](https://github.com/MtMalApps/snowline), rebuilt here when its published copy is over an hour old (`scripts/forecast.py`), plus resort reports from Firestore |
| `areas.json` | Each mountain area's places, warnings and avalanche danger from Snowline, plus the full forecast discussion from each NWS office that covers them |
| `season.json` | Snow water this season, last season and the median at each resort's SNOTEL station (USDA NRCS), refreshed every 12 hours |
| `stocks.json`, `history.json` | Prices and a year of daily closes from Yahoo's unofficial chart endpoint, which could stop working without notice |
| `calendar.json` | Google Calendar, last month through six months ahead, encrypted |
| `photos.json` | iNaturalist, openly licensed photos only, with credits |
| `maps.json` | Range maps from Wikimedia Commons, with credits. Made by hand with `scripts/fetch_maps.py`. |

Calendar events with "birthday" or "bday" in the title are grouped, one row for each day.

Sunrise, sunset and moon phase are calculated on the page (`js/sky.js`).

## Secrets (GitHub: Settings > Secrets and variables > Actions)

All are optional. The matching feature stays off until they are set.

- `FIREBASE_SERVICE_ACCOUNT`: the full service account JSON, for resort reports
- `ICAL_URL` and `CALENDAR_KEY`: both are needed for the calendar. This repo is public, so events are always
  encrypted before they are saved. Set `ICAL_URL` first, then run the command below with the frame connected with adb. It makes the
  key, saves it to GitHub and gives it to the frame without showing it.

Calendar key:

```powershell
python scripts/setup_calendar_key.py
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
3. In Frameo, open Settings, Display, Sleep mode and turn the schedule off. It powers the screen down, and a tap cannot wake it.
4. Allow Fully in the frame's own background manager, or it will not start after a restart:
   `adb shell am start -n com.softwinner.awmanager/.AwManager`
5. Keep Frameo installed. It manages the Wi-Fi.

To change Fully's settings, swipe in from the left edge of the screen.

The Snow page opens on the 5-day new snow chart. Tapping a resort opens the scraper's card (Conditions, SNOTEL, Forecast). `NOT_OPENING` in `js/snow.js` lists resorts closed for the season; check it each fall.

Resorts are listed by driving miles from Missoula, a fixed table (`DRIVING_MILES`) in `scripts/snow.py`. Route data © OpenStreetMap contributors.

## The light on the back
`light-off/` is a tiny Android app that turns off the frame's power-button light each time the frame starts, or when its icon is tapped. `build.sh` makes `private/light-off.apk`. The frame only lets an app start itself if it is allowed in the frame's own Background Manage screen (`adb shell am start -n com.softwinner.awmanager/.AwManager`), as Fully is too.
