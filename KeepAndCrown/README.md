# Keep & Crown

A static, client-side medieval strategy and throne room game inspired by the 1991 and 1992 MS-DOS classics *Castles* and *Castles II: Siege and Conquest*. Runs with zero backend, zero build step, and works over HTTPS, local HTTP servers, or direct `file://` opens.

## Features
- **1990s VGA Pixel-Art Aesthetic:** Shared 32-color earthy palette across the title screen, seasonal throne room, 7-province parchment map, 9 character portraits (including the late-game Hag / Lady of Whispers), and 16-bitmask auto-tiled 32×32 castle masonry.
- **Throne Room & Court Intrigue:** 50+ grounded 13th-century petitions, 9 multi-stage branching chronicle chains, petitioner memory flags, plus 10 optional **Folklore Mode** scenarios inspired by 1991 *Castles*.
- **10×10 Castle Yard Architecture:** Multi-season scaffolding construction, shared Builders/Garrison manpower allocation, BFS flood-fill **Enclosure Bonus** with visual enclosed/breach highlights, Flanking Towers, Gatehouse Sally-Out readiness, exterior anti-sapper Moats, Granary spoilage reduction, and a 3-tier Central Keep.
- **Realm Map, Diplomacy, Debt & Siege Council:** Connected 7-province borderland with seeded terrain specializations (`Farmland`, `Quarry`, `Forest`, `Trade Port`, `Abbey Land`, `Iron Hills`), dynamic rival lords, Papal Favor escalation (Warning, Excommunication, Crusade), Merchant Bank loans, animated Battle Reports, and an interactive 3-beat Siege Council.
- **Two Paths to Victory:** Win as **The Anointed Sovereign** (5+ provinces, Keep Tier III, Papal Favor ≥ 70) or **The Iron Usurper** (5+ provinces, Keep Tier III, survive Excommunication and defeat the Papal Crusade).
- **Audio, Controls & Persistence:** Procedural Web Audio API retro foley (with optional hearth crackle and persistent mute), full desktop/mobile responsive layout, keyboard shortcuts (`1/2/3`, `Q/W/E/R`, `Space/Enter`, `Esc`), `localStorage` auto-save, JSON export/import, and a persistent Hall of Fame with Royal Epithets.

## Running Locally
Open `KeepAndCrown/index.html` directly in a browser, or serve the repository root with any static HTTP server:

```bash
python3 -m http.server 8000
# Then visit http://localhost:8000/KeepAndCrown/
```

## File Layout
```text
KeepAndCrown/
├── index.html
├── style.css
├── README.md
├── assets/
│   ├── title.png
│   ├── throne_room.png
│   ├── realm_map.png
│   ├── portrait_*.png
│   └── tiles/*.png
└── js/
    ├── rng.js
    ├── audio.js
    ├── data_world.js
    ├── data_scenarios.js
    ├── castle.js
    ├── state.js
    ├── game.js
    └── ui.js
```
