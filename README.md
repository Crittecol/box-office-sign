# Box Office Sign

A static 9:16 portrait showtimes board for the box office. It pulls live data
from the [Veezi API](https://api.us.veezi.com) (`/v1/site`, `/v1/screen`,
`/v1/session`, `/v4/film`). Each film gets a row with its poster, title,
rating, runtime, genre, and a grid of the day's showtimes with theater numbers.
It is plain HTML, CSS, and JS with no build step. It is a companion to
`auditorium-sign`.

## URL

```
https://<user>.github.io/box-office-sign/?token=XXXX
https://<user>.github.io/box-office-sign/?demo        ← fake data
```

Optional params: `page=12` (seconds per page), `sort=time` (by next show
instead of A–Z), `keep=10` (minutes a showtime stays listed after it starts),
`refresh=120`, `reload=6`, `private=1`, `tz=America/New_York`.

## Behavior

- Show times are each session's `PreShowStartTime`, always in 12-hour format
  and the theater's time zone (`TIME_ZONE` in `config.js`), whatever the
  player's locale and zone settings say.
- The board lists the current day. A showtime drops off `keep` minutes after it
  starts. When the last show of the day has started, the board switches to
  tomorrow.
- Each film's next show is highlighted. Sold-out shows are struck through, and
  "Few left" appears when Veezi flags it.
- If the films don't fit on one screen, rows are split into pages that fade
  between each other every `page` seconds. Dots at the bottom show which page
  is up.
- Posters come from the public ticketing page, matched by title (the API's
  poster links 404).
- If Veezi is unreachable, the board keeps the last good data with an
  "Offline" note.

## Token

Pass the API token as `?token=` in the sign's URL. Don't put it in
`config.js`, which is public on GitHub Pages. The sign stores it in
localStorage after the first load.

## Deploy

Publish with GitHub Desktop (public repo), then go to Settings → Pages →
Deploy from a branch → `main` / `(root)`.

## Local preview

```
python3 -m http.server 8001
# open http://localhost:8001/?demo
```
