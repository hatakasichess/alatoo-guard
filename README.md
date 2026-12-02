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

- **12 Real OSM Kyrgyzstan Routes + Custom `.GPX` Import/Export** (Chuy, Issyk-Kul, Naryn, Jalal-Abad with elevation profiles and off-trail >100m alerts).
- **Offline Topo Map & Backtrack** (MapLibre GL JS + OpenTopoMap Workbox cache, layer toggles for Signal / Shelters / Water / Hazards, indoor GPS simulator).
- **Elevation-Adjusted Mountain Weather** (Open-Meteo API using summit elevation + sunset-based turn-back deadline + offline IndexedDB weather cache).
- **OLED Black SOS Mode**:
  - 1-tap `112` call button
  - Large DMS & Decimal GPS readout + altitude + battery + nearest landmark
  - Compact `<160` char GSM-7 SOS SMS generator
  - Offline Rescue Compass pointing to nearest Signal Spot & Shelter
  - Hardware **Camera LED SOS Morse Torch**, Web Audio **3kHz SOS Morse Rescue Whistle**, and Screen SOS Strobe
- **Dead Man's Switch Safety Timer** (`TimerView` + cross-device `/#/rescue/:token` + Cloudflare D1 + Cron Worker + `@AlaTooGuardBot` Telegram auto-alerts).
- **Native Android APK (Capacitor 8)** with locked-screen background GPS foreground service and automated GitHub Actions `.apk` builds.
- **5 Trilingual Offline Survival Guides** (`КЫР / РУС / ENG`).

---

## Tech Stack

- **Frontend / PWA:** React 19, TypeScript, Vite, Tailwind CSS v4, `vite-plugin-pwa` (Workbox)
- **Native Android:** Capacitor 8, `@capacitor-community/background-geolocation`, `@capawesome/capacitor-torch`
- **Maps & Offline Storage:** MapLibre GL JS, OpenTopoMap tiles, Dexie.js (IndexedDB)
- **Weather:** Open-Meteo API (free, no key required)
- **Cloud Backend:** Cloudflare Workers + Cloudflare D1 + Cron Triggers + Telegram Bot API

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
