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

Then open Chrome DevTools -> **Application -> Service Workers**, download an offline route pack in the **Routes** tab, toggle **Offline** in Network DevTools, and verify that the map, routes, offline point-reporting queue, SOS mode, compass, rescue whistle, and survival guides all work with zero network.

---

## 2. Cloud Backend (Cloudflare Workers + D1 + Telegram Bot)

AlaToo Guard uses a serverless backend on Cloudflare (**D1 database `alatoo-guard-db`** + **Worker Cron Trigger** every 2 minutes) so overdue Dead Man's Switch alerts fire even if the hiker's phone loses power or signal, and community rescue points are moderated before appearing publicly.

- Worker source: [`cloudflare/worker.js`](../cloudflare/worker.js)
- D1 SQL schema: [`cloudflare/d1_schema.sql`](../cloudflare/d1_schema.sql)

### Secrets & Environment Variables on `alatoo-guard-api`
Configure in **Cloudflare Dashboard -> Workers & Pages -> `alatoo-guard-api` -> Settings -> Variables and Secrets**:
- `TELEGRAM_BOT_TOKEN` (Secret) — Telegram Bot token from `@BotFather`.
- `ADMIN_CHAT_ID` (Text) — Telegram Chat ID receiving 1-tap `✅ / ❌` moderation cards for community reports.
- `APP_BASE_URL` (Text) — Public PWA URL (default `https://alatoo-guard.pages.dev`).
- `ADMIN_API_SECRET` (Secret, optional) — Admin secret accepted by `POST /api/telegram/register-webhook` via `X-Admin-Secret`.
- `RESEND_API_KEY` & `RESEND_FROM_EMAIL` (optional) — Enables automatic email overdue alerts when a hiker's emergency contact channel is an email address.

### Error reports from the app
The app sends crash reports (scrubbed of coordinates, phone numbers, emails and URL tokens) to
`POST /api/client-errors`. The worker logs them and forwards each new kind of error to
`ADMIN_CHAT_ID` in Telegram at most once a day (max 30 a day). No database changes are needed.

### Deploying the worker automatically
`cloudflare/wrangler.toml` describes the worker (D1 binding, the 2-minute cron). The workflow
`.github/workflows/deploy-worker.yml` runs the worker tests and deploys it on every push to `main`
that changes `cloudflare/`, and can be started by hand (**Actions → Deploy Cloudflare Worker →
Run workflow**). One-time setup:

1. Cloudflare Dashboard → **My Profile → API Tokens → Create Token** → template
   **Edit Cloudflare Workers** → limit it to your account → **Create**. Copy the token.
2. Account ID: Cloudflare Dashboard → **Workers & Pages** → right column **Account ID**.
3. GitHub → repository **Settings → Secrets and variables → Actions → New repository secret**:
   `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`.
4. **Actions → Deploy Cloudflare Worker → Run workflow** for the first deploy.

Text variables and secrets set in the dashboard stay as they are (`keep_vars = true`). Without
the two GitHub secrets the workflow only runs the tests. By hand: `cd cloudflare && npx wrangler deploy`.

### Website analytics (optional)
Cloudflare Dashboard → **Workers & Pages → alatoo-guard → Metrics → Web Analytics → Enable**.
Cloudflare then adds its cookieless beacon to the website on the next deploy; the Android app is
not affected. The privacy policy already describes it.

### Registering the Telegram Webhook
The webhook registration endpoint requires `POST` and the `X-Admin-Secret` header (`ADMIN_API_SECRET` or bot token):

```bash
curl -X POST https://alatoo-guard-api.hatakasichess.workers.dev/api/telegram/register-webhook \
  -H "X-Admin-Secret: YOUR_ADMIN_SECRET"
```

---

### Health check and link check

- `GET /api/health` on the worker answers `200` with `"ok": true` when the timer check ran in the
  last 10 minutes, the database answers and the Telegram webhook has had no errors in the last
  30 minutes. Otherwise it answers `503` and `problems` lists what is wrong (for example
  `cron_stale`, `telegram_webhook_errors`).
- `.github/workflows/health.yml` calls it, and opens the site, every 15 minutes. GitHub emails the
  repository owner when a run fails. Scheduled runs pause after 60 days without commits; any push
  turns them back on.
- `.github/workflows/links.yml` runs `node scripts/check-links.mjs` every Monday: the links in the
  README, docs, privacy policy and app must still open.
- Every Monday at 09:00 Bishkek time the worker sends last week's numbers to `ADMIN_CHAT_ID`:
  timers started and checked in, alarms sent and not delivered, weather reminders, new points,
  app crashes. Only daily counts are stored (`daily_counts`), no names, chats or places. Counting
  starts when the worker is deployed; the first summary comes the next Monday.
- The bot command `/reminders` lists a chat's weather reminders with a cancel button for each.
  After changing the bot's commands, refresh its menu once:
  `curl "https://alatoo-guard-api.hatakasichess.workers.dev/api/config?syncBotProfile=1"`.

## 3. Native Android APK / Release AAB (Capacitor 8 + GitHub Actions)

The `android/` Capacitor project is configured with locked-screen background GPS (`@capacitor-community/background-geolocation`), hardware camera LED SOS Morse torch (`@capawesome/capacitor-torch`), and CORS support for `https://localhost`.

### Automated Cloud Build (`.github/workflows/build-android-apk.yml`)
Every push to `main` builds `alatoo-guard.apk` and uploads it to **Actions -> Artifacts** and **Releases -> `latest-apk`**.

Step-by-step guide in Russian (key, secrets, Play Console forms): [docs/GOOGLE_PLAY.md](GOOGLE_PLAY.md).

To automatically produce a **signed Google Play Release APK + `.aab`** instead of a debug `.apk`, add these 4 Repository Secrets on GitHub:
- `ANDROID_KEYSTORE_BASE64` — Base64-encoded `.jks` / `.keystore` signing file
- `ANDROID_KEYSTORE_PASSWORD`
- `ANDROID_KEY_ALIAS`
- `ANDROID_KEY_PASSWORD`

These secrets are set (since December 2026), so every build from `main` is signed with the same
release key and installs over the previous APK, keeping the user's data. The owner keeps an
offline copy of the keystore and its password: without it no update can be signed, in Google
Play either. Builds for pull requests have no access to secrets and stay unsigned debug builds.

The release text of `latest-apk` ends with `Build: <run number>`. The Android app reads it from
the GitHub API once a day and offers the download when its own build number (`VITE_APP_BUILD`,
set by the workflow) is lower. The version is shown at the bottom of the guides tab.

### Local Build in Android Studio
```bash
npm run cap:sync
cd android
./gradlew assembleDebug
```
The compiled APK will be at `android/app/build/outputs/apk/debug/app-debug.apk`.
