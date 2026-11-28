# Odia DJ Music

A modern music-discovery frontend for Odia DJ tracks. Live at
<https://0xme.github.io/Odia-DJ/>. Visual design: [DESIGN.md](DESIGN.md).

## API source

The API implementation lives in a **private** repository, `0xMe/Odia-Dj-music`, so its
source and commits are not publicly readable. You do not need access to it to use this
frontend: the app talks only to the deployed Cloudflare Worker at
`odia-dj-music.priyabrataghadai66.workers.dev`.

## Run locally

```bash
python3 -m http.server 8000
# open http://localhost:8000
```

## Project tree

```
index.html              page shell and view containers
assets/css/main.css     Listening Room styles and design tokens
assets/js/api.js        API client, preferences, status, shared helpers
assets/js/player.js     audio playback, waveform analyser, playlist
assets/js/app.js        data loading, result rendering, view/events
DESIGN.md               design direction and tokens
```

The app calls the Cloudflare Worker at `odia-dj-music.priyabrataghadai66.workers.dev`
(the only configured API). Source, page size and minimum match score are saved in
`localStorage`.

Keyboard: `/` focuses search, `Esc` leaves it. The top-bar icon button switches between
the dark and light schemes; the choice is saved locally. Discover, Most downloaded,
Newest are separate views via the rail/tabs. The layout is a Stitch-designed
"Listening Room" — see [DESIGN.md](DESIGN.md).

## Features

- Browse and fuzzy-search tracks across 8 live sources
- **Most Downloaded** — read directly from each source's top-download chart
- **Newest Drops** — ranked by the sitemap's `lastmod` date across all sources
- Source chips, instant play, download/copy links, persistent player with playlist
- Graceful fallbacks when running against an older API deployment

Tested sources (27 Nov 2026): `odishadjs.net`, `remixodia.net`, `shareclub.in`,
`odiabazar.in`, `odisharemix.com`, `mixdunia.in`, `djliku.com`, `djgita.com`.

The API still exposes YouTube endpoints, but the frontend YouTube view is disabled because
YouTube intermittently blocks the Worker's egress IP.

Removed sources: `jbclub.in`, `swagatamobile.in` (DNS dead), `odiasongz.com` (now
serves unrelated content).

## API contract

- `GET /api/sites` → `{ success, supported_sites: [{ domain, name, flag }] }`
- `GET /api/health` → health, version, supported domains and features
- `GET /api/browse?site=&page=&limit=`
- `GET /api/search?q=&site=&page=&limit=&min_score=`
- `GET /api/top-downloads?site=&limit=` → source's own all-time chart
- `GET /api/newest?site=&limit=` → newest uploads across sources
- `GET /api/youtube/channels` → channel handles and IDs
- `GET /api/youtube/videos?channel=&limit=` → latest uploads (one channel or all)
- `GET /api/youtube/audio?video=<id>` → direct audio stream URL for a video

Browse/search items contain `url`, `last_modified`, `filename` and `domain`.
All endpoints above are served by the public Cloudflare Worker; no backend repo access
is needed. Charts come from each source's own top-download page, and the newest feed is
built from sitemap publish dates.

All music rights belong to their respective owners.
