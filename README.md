# AlaToo Guard 🏔️🛡️

**Live PWA (HTTPS):** https://alatoo-guard.pages.dev

**Offline-first mountain safety navigator, Dead Man’s Switch timer, and SOS beacon for hikers, tourists, and locals in Kyrgyzstan.**

Built as an open-source public safety project for the mountains of Kyrgyzstan (Ala-Archa, Alamedin, Kegeti, Karakol / Ala-Kul, and beyond).

> ⚠️ **Important Disclaimer:** AlaToo Guard is a supplementary safety tool. It does not replace proper mountain gear, weather checks, rescue registration, common sense, or calling **112 (EMERCOM KG)**.

---

## Why This Exists

Every season in Kyrgyzstan, both foreign tourists and local youths get lost or trapped by darkness, fog, and freezing temperatures in places like Ala-Archa or Ala-Kul — often just minutes or hours away from help, but without internet access, accurate coordinates, or anyone knowing where they went.

AlaToo Guard is engineered around **5 mountain realities**:
1. **No internet, but GPS still works** — satellites reach phones without SIM/data.
2. **Nobody knows where a missing hiker went** — solved by a **Dead Man's Switch** timer with clothing description/photo.
3. **Cold drains batteries fast** — SOS mode uses pure `#000000` OLED black and eco-interval GPS tracking.
4. **SMS & 112 outlast mobile data** — generates a single-segment (`<= 160` char) SOS SMS and offline compass bearing to the nearest cell signal spot.
5. **Panic destroys complex UX** — trilingual (`Кыргызча / Русский / English`), zero login required, 2-second hold SOS button.

---

## Key Features (Phase 1 MVP)

- **5 Verified Baseline Routes** (`Ala-Archa Ak-Sai`, `Ala-Archa Ratsek Hut`, `Alamedin Waterfall`, `Kegeti Kol-Tor Lake`, `Karakol Ala-Kul Pass`).
- **Offline Topo Map & Backtrack** (MapLibre GL JS + OpenTopoMap Workbox cache, layer toggles for Signal / Shelters / Water / Hazards, off-trail >100m alert, indoor GPS simulator for testing).
- **Elevation-Adjusted Mountain Weather** (Open-Meteo API using summit elevation + sunset-based turn-back deadline + offline IndexedDB weather cache).
- **OLED Black SOS Mode**:
  - 1-tap `112` call button
  - Large DMS & Decimal GPS readout + altitude + battery + nearest landmark
  - Compact `<160` char GSM-7 SOS SMS generator
  - Offline Rescue Compass pointing to nearest Signal Spot & Shelter
  - Web Audio **3kHz SOS Morse Rescue Whistle** + Screen SOS Strobe
- **Dead Man's Switch Safety Timer** (`TimerView` + `/#/rescue/:token` page for family/rescuers + Supabase Edge Function blueprint for Telegram auto-alerts).
- **5 Trilingual Offline Survival Guides** (`КЫР / РУС / ENG`).

---

## Tech Stack

- **Frontend / PWA:** React 19, TypeScript, Vite, Tailwind CSS v4, `vite-plugin-pwa` (Workbox)
- **Maps & Offline Storage:** MapLibre GL JS, OpenTopoMap tiles, Dexie.js (IndexedDB)
- **Weather:** Open-Meteo API (free, no key required)
- **Backend Blueprint:** Supabase (PostgreSQL + RLS + Deno Edge Function + Telegram Bot API)
- **Phase 2 Mobile Target:** Capacitor Android APK for locked-screen background GPS

---

## Quickstart

```bash
npm install
npm run dev
```

Run tests and production PWA build:

```bash
npm test
npm run build
```

See [docs/SETUP.md](docs/SETUP.md) for offline testing, Supabase setup, and Capacitor Android APK instructions, and [docs/CONTRIBUTING_ROUTES.md](docs/CONTRIBUTING_ROUTES.md) to help add verified Kyrgyz trails.

## License

MIT — built to stay free and open for everyone in the mountains.
