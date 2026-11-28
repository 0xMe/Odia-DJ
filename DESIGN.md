# Design — Listening Room

The complete layout was redesigned in **Stitch** and implemented in the app.
The generated screen is kept at [design-stitch/stitch-screen.html](design-stitch/stitch-screen.html)
and its render at [design-stitch/stitch-screen.png](design-stitch/stitch-screen.png).

- Stitch project: **Odia DJ Music — Complete Layout Redesign** (`projects/11796937758780311001`)
- Design system: **Listening Room** (`assets/11202265607201140939`)
- Generated screen: *Odia DJ Music - Discover*

## Direction

- **Product.** Browse, play and download Odia DJ tracks from eight web sources.
- **Character.** Archival, direct, warm.
- **World.** A record-shop listening booth: paper sleeves, catalogue numbers, direct rips.
- **Moment.** One album sleeve in the hero; the ranked top-download list is the second focal point.
- **Signature.** Large editorial ordinal numbers (`01`, `02`, …) in amber, repeated in the ranking and the browse table.

## Tokens

| Role | Dark | Light |
| --- | --- | --- |
| Surface | `#12110F` | `#F6F1E8` |
| Raised / container | `#1D1B18` / `#26231F` | `#ECE5DA` / `#DED5C7` |
| Text / muted | `#F4EFE6` / `#A8A095` | `#1D1B18` / `#6D6559` |
| Accent | `#F2A93B` | `#9A5C00` |
| Supporting | `#D96846` clay, `#8FAF8B` sage | same roles, darker |

Fonts: **Outfit** for display and headings, **DM Sans** for body, **JetBrains Mono**
for metadata and labels. 12px control radius, 16px panel radius, sharp corners only on
the album sleeve. Text is sentence case, labels are short mono strings. No gradients,
glows, glass blur or emoji icons. The light scheme is a theme toggle in the top bar.

## Layout

1. Fixed 88px navigation rail (Discover / Top DLs / Newest / Settings) on desktop,
   a bottom navigation bar on compact screens.
2. Context strip and a wide search field with source selector, API status and theme toggle.
3. Asymmetric hero: headline and two actions on the left, catalogue sleeve on the right.
4. Horizontally scrolling source chips (eight verified portals).
5. A wide "Most downloaded" ranking beside a narrow "Newest drops" column — deliberately
   unequal, not a uniform card grid.
6. Dense browse table with tabs, filters, columns and pagination; one filled primary
   action, all other actions as quiet icon buttons.
7. Three separate views — Discover, Most downloaded and Newest — switched by the rail,
   bottom bar or tabs; the browse table moves into the active view.
8. Solid bottom player bar with a real Web Audio analyser driving the waveform.

Everything reflows: sleeve and rail hide on small screens, the two feature panels stack,
and the table scrolls horizontally rather than squeezing its columns. The YouTube view is
disabled in the frontend; the API endpoints remain available.
