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

## 2. Cloud Dead Man's Switch (Cloudflare Workers + D1 + Telegram Bot)

AlaToo Guard uses a serverless backend on Cloudflare (**D1 database** + **Worker Cron Trigger** every 2 minutes) so overdue alerts fire even if the hiker's phone loses power or signal.

- Worker source: [`cloudflare/worker.js`](../cloudflare/worker.js)
- D1 SQL schema: [`cloudflare/d1_schema.sql`](../cloudflare/d1_schema.sql)

### Connecting Your Telegram Bot (1 minute)
1. Open `@BotFather` in Telegram, run `/newbot`, and copy the bot token.
2. Open **Cloudflare Dashboard -> Workers & Pages -> `alatoo-guard-api` -> Settings -> Variables and Secrets**.
3. Add an encrypted Secret named `TELEGRAM_BOT_TOKEN` with your bot token and click **Deploy**.
4. Open `https://alatoo-guard-api.hatakasichess.workers.dev/api/telegram/register-webhook` in your browser once to register the webhook and confirm `"webhookSet": true`.

---

## 3. Native Android APK (Capacitor 8 + GitHub Actions)

The `android/` Capacitor project is pre-configured with locked-screen background GPS (`@capacitor-community/background-geolocation`) and hardware camera LED SOS Morse torch (`@capawesome/capacitor-torch`).

### Option A: Automated Cloud Build (No Android Studio Needed)
Every push to `main` triggers [`.github/workflows/build-android-apk.yml`](../.github/workflows/build-android-apk.yml), which compiles `alatoo-guard.apk` on GitHub Actions and publishes it to:
- **GitHub -> Actions -> Build Android APK -> Artifacts (`alatoo-guard-apk`)**
- **GitHub -> Releases -> `latest-apk` -> `alatoo-guard.apk`**

### Option B: Local Build in Android Studio
```bash
npm run cap:sync
cd android
./gradlew assembleDebug
```
The compiled APK will be at `android/app/build/outputs/apk/debug/app-debug.apk`.
