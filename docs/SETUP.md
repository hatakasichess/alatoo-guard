# Setup & Deployment Guide — AlaToo Guard

## 1. Local Development (PWA)

```bash
npm install
npm run dev
```

To test full offline behavior (Service Worker + Workbox tile cache):

```bash
npm run build
npm run preview
```

Then open Chrome DevTools -> **Application -> Service Workers**, download an offline route pack in the **Routes** tab, toggle **Offline** in Network DevTools, and verify that the map, routes, SOS mode, compass, rescue whistle, and survival guides all work with zero network.

---

## 2. Optional Cloud Dead Man's Switch (Supabase + Telegram Bot)

The app works locally out of the box without any backend keys. To enable automatic cloud overdue notifications via Telegram:

1. Create a free project at [supabase.com](https://supabase.com).
2. Run [`supabase/migrations/001_init.sql`](../supabase/migrations/001_init.sql) in the Supabase SQL Editor.
3. Create a Telegram bot via `@BotFather` and copy the `TELEGRAM_BOT_TOKEN`.
4. Deploy the Edge Function:
   ```bash
   supabase functions deploy check-overdue-timers
   supabase secrets set TELEGRAM_BOT_TOKEN=... APP_BASE_URL=https://your-domain.com
   ```
5. Schedule `check-overdue-timers` to run every 5 minutes using Supabase Cron (`pg_cron` + `pg_net`).
6. Copy `.env.example` to `.env` and fill in `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.

---

## 3. Building Native Android APK (Phase 2 — Capacitor)

For background GPS tracking when the phone screen is locked in cold weather:

```bash
npm install @capacitor/core @capacitor/cli @capacitor/android
npx cap init "AlaToo Guard" "kg.alatooguard.app" --web-dir dist
npm run build
npx cap add android
npx cap sync android
```

Open `android/` in Android Studio to build the `.apk` or `.aab` and add `@capacitor-community/background-geolocation`.
