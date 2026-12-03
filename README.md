# AlaToo Guard 🏔️🛡️

**Live PWA (HTTPS):** https://alatoo-guard.pages.dev  
**Telegram Alert & Moderation Bot:** `@AlaTooGuardBot`

**Offline-first mountain safety navigator, Dead Man’s Switch timer, community hazard map, and SOS rescue beacon for hikers, tourists, and guides in Kyrgyzstan.**

Built as an open-source public safety project covering **all 7 regions of Kyrgyzstan** (Chuy, Issyk-Kul, Naryn, Jalal-Abad, Osh / Alay, Talas, Batken).

> ⚠️ **Important Disclaimer:** AlaToo Guard is a supplementary safety tool. It does not replace proper mountain gear, weather checks, rescue registration, common sense, or calling **112 (EMERCOM KG)**. See [`privacy.html`](public/privacy.html).

---

## Why This Exists

Every season in Kyrgyzstan, foreign tourists and local hikers get disoriented or caught by darkness, fog, rockfalls, and freezing temperatures — often just minutes or hours away from help, without cellular data, accurate coordinates, or anyone knowing their planned trail.

AlaToo Guard is engineered around **5 mountain realities**:
1. **No internet, but GPS still works** — satellites reach phones without SIM/data.
2. **Nobody knows where a missing hiker went** — solved by a **Dead Man's Switch** timer synced to Cloudflare D1 + `@AlaTooGuardBot` with dual Local + Bishkek (`UTC+6`) deadlines, pre-deadline check-in reminders, and clothing descriptions/photos.
3. **Cold drains batteries fast** — SOS mode uses pure `#000000` OLED black, eco-interval GPS tracking, and lazy-loaded map bundles for quick 3G loads.
4. **SMS, WhatsApp & 112 outlast mobile data** — generates a single-segment (`<= 160` char) ASCII GSM-7 SOS SMS, standardized EMERCOM KG 112 dispatcher brief, and offline compass bearing to the nearest cell signal spot or shelter.
5. **Fresh hazards shouldn't trap the next group** — hikers and guides can submit signal spots, springs, shelters, and trail hazards even **offline** (auto-synced to `@AlaTooGuardBot` for 1-tap moderation before public visibility).

---

## Key Features

- **15 Real OSM Routes Across All 7 Kyrgyzstan Regions + Custom `.GPX` Import/Export** (Chuy, Issyk-Kul, Naryn with border-permit alerts, Jalal-Abad, Osh/Alay Peak Lenin pass, Talas Besh-Tash, Batken Aigul-Tash; elevation sparklines & >100 m off-trail alerts).
- **Offline Topo Map & Crowdsourced Safety Layers** (MapLibre GL JS + OpenTopoMap Workbox cache, Signal/Shelter/Water/Hazard toggles, tap-on-map point reporting with offline IndexedDB queue, Telegram 1-tap moderation, and deduplicated `👍 +1` confirmations).
- **Elevation-Adjusted Mountain Weather** (Open-Meteo API at summit elevation + sunset-based turn-back deadline + offline IndexedDB weather cache).
- **OLED Black SOS Mode**:
  - 1-tap `112` call button & compact `<= 160` char GSM-7 SOS SMS generator
  - Large DMS & Decimal GPS readout + altitude + battery + nearest non-hazard landmark
  - Offline Rescue Compass pointing to nearest verified Signal Spot & Shelter
  - Hardware **Camera LED SOS Morse Torch**, Web Audio **3kHz SOS Morse Rescue Whistle**, and Screen SOS Strobe
- **Cross-Device Dead Man's Switch Timer** (`TimerView` + live `/#/rescue/:token` + Cloudflare D1 + Cron Worker `*/2 * * * *` + Telegram `@AlaTooGuardBot` + WhatsApp/Email sharing + 30 min / 10 min pre-deadline reminders).
- **Native Android App (Capacitor 8)** with locked-screen background GPS foreground service, Google Play privacy policy, and automated GitHub Actions `.apk` / signed `.aab` builds.
- **Trilingual Interface (`КЫР / РУС / ENG`) + 5 Offline Survival Guides**.

---

## Tech Stack

- **Frontend / PWA:** React 19, TypeScript, Vite (code-split `maplibre-gl` & `vendor` chunks), Tailwind CSS v4, `vite-plugin-pwa` (Workbox)
- **Native Android:** Capacitor 8 (`kg.alatooguard.app`), `@capacitor-community/background-geolocation`, `@capawesome/capacitor-torch`
- **Maps & Offline Storage:** MapLibre GL JS, OpenTopoMap tiles, Dexie.js (IndexedDB v4)
- **Weather & Trails:** Open-Meteo API (forecast + DEM elevations), Valhalla + OSRM trail hydration
- **Cloud Backend:** Cloudflare Workers (`alatoo-guard-api`) + Cloudflare D1 (`alatoo-guard-db`) + Cron Triggers + Telegram Bot API (+ optional Resend email alerts)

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

See [docs/SETUP.md](docs/SETUP.md) for offline testing, Cloudflare Workers + D1 setup, Telegram/Email alerts, and Capacitor Android APK/Release signing instructions, and [docs/CONTRIBUTING_ROUTES.md](docs/CONTRIBUTING_ROUTES.md) to help add verified Kyrgyz trails.

## License

MIT — built to stay free and open for everyone in the mountains.
