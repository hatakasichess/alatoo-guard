# Contributing Verified Routes & Rescue Points (Kyrgyzstan)

> **Zero-Hallucination Rule:** Never invent or guess shelter coordinates, cell coverage spots, or emergency phone numbers. Only submit points verified on the ground by mountaineers, guides, or park rangers.

## Fast Way: Report Directly Inside the App

You can report verified **Signal Spots (`O! / Beeline / Mega`)**, **Shelters**, **Water Sources**, and **Trail Hazards** directly from the **Map** tab (`+ Signal / Hazard`) — even **offline** in the mountains. Submissions queue locally and go to `@AlaTooGuardBot` moderation before becoming visible to all hikers.

## Guides: Check a Route Inside the App

Every route card has an **"I'm a guide — check this route"** button. Say whether the line matches the real trail, add a note, and attach the GPS track you recorded on the **Map** tab (**Record Trail**). The check goes to `@AlaTooGuardBot` moderation; once approved, the route shows **"Checked by a guide"** with your name and the date. Your phone or Telegram is only for the moderator and is erased after the decision.

**For the moderator: putting the guide's track into the route.** The bot sends the track as `<route-id>-<date>.gpx`, with the route, guide and date inside the file. After approving the check and talking to the guide:

```
node scripts/apply-guide-track.mjs ala-archa-aksai-2026-12-10.gpx --dry-run   # look at the numbers
node scripts/apply-guide-track.mjs ala-archa-aksai-2026-12-10.gpx             # write it
```

The script cleans GPS spikes, compacts the line to 65 points, takes 16 elevations from the Open-Meteo DEM and writes `src/data/guideTracks.json`. The route then uses the guide's line, distance and time, and is labelled **"Guide's track"** with the guide's name and date; an older "differs from the trail" report on it is hidden. It warns when the track is far from the old line. A GPX from another app works too with `--route <id> --guide "Name" [--org "Org"] --date YYYY-MM-DD`. To undo: `--remove <route-id>`. Then `npm test` and commit. A route hidden after the audit (`src/data/hiddenRoutes.ts`) comes back once it has a guide's track.

## Guides: Suggest a New Route

Under the route list, **"I'm a guide — suggest a new route"** opens a form: route name, difficulty, description, your name, organisation and contact, the date, and the GPS track you recorded (required: it becomes the route line). The bot sends it to the moderator with **Accept / Reject** buttons, the track as `new-route-<date>-<id>.gpx` and a picture of the track on an OpenTopoMap map (green dot: start, dark dot: finish; checks with a track get the same picture). `node scripts/apply-guide-track.mjs <file>.gpx` adds it to `src/data/guideRoutes.json` as `guide-<id>`: region from the nearest route, kinds (lake, waterfall, pass…) from the name, an English name transliterated until someone translates it. It warns when most of the track runs along an existing route — then it is better as a guide track for that route.

## Automatic Pull Requests

The **Guide tracks** workflow (`.github/workflows/guide-tracks.yml`) runs every three hours. For every check approved in the bot that carries a track, and every accepted new route, it runs the script and opens a pull request with the numbers, a map of the new line (and the old one, grey) drawn by GitHub from a `geojson` block, and a checklist. It also approves the pull request's CI run, which GitHub otherwise holds as "waiting for approval" because the workflow bot is a new contributor. Merge it to publish; close it to turn the track down for good. One-time setup:

1. Add a repository secret `GUIDE_TRACKS_TOKEN`: any random string of 32+ characters. The deploy-worker workflow copies it to the worker on its next run (run it by hand once).
2. Settings → Actions → General → Workflow permissions: tick **Allow GitHub Actions to create and approve pull requests**.

Without the secret the workflow does nothing and the bot shows the manual command instead.

## Submitting Full Routes (Pull Request / Issue)

1. Open an Issue or Pull Request in `hatakasichess/alatoo-guard`.
2. Provide:
   - **Region & Route Name** (in Kyrgyz, Russian, and English if possible)
   - **GPX track or verified `[lon, lat]` polyline**
   - **Elevation range (min/max in meters)** and realistic round-trip duration
   - **Rescue Points** (`signal`, `shelter`, `water`, `hazard`) with exact WGS84 coordinates (`lat`, `lon`), operator info if it's a signal spot (`O!`, `Beeline`, `Mega`), and season/border-permit notes.

## Current Coverage (All 7 Regions of Kyrgyzstan)
- **Chuy:** Ala-Archa (Ak-Sai Waterfall, Ratsek Hut, Peak Uchitel), Alamedin Waterfall, Issyk-Ata, Kegeti (Kol-Tor)
- **Issyk-Kul:** Karakol -> Ala-Kul, Jeti-Oguz -> Kok-Zhaiyk
- **Naryn:** Kyzart -> Son-Kul, Kok-Kiya -> Kel-Suu (border permit notice)
- **Jalal-Abad:** Sary-Chelek Biosphere Reserve, Arslanbob Waterfall & Walnut Forest
- **Osh / Alay:** Tulpar-Kol -> Travellers Pass (Peak Lenin Base, border permit notice)
- **Talas:** Besh-Tash National Park Gorge
- **Batken:** Kara-Bulak -> Aigul-Tash Reserve

## Priority Routes Needed Next
- Chong-Kemin Valley Trails
- Sary-Chet-Ertash / Ak-Shyirak Alpine Approaches
- Ak-Suu Traverse (Issyk-Kul)
- Sarkent National Park (Batken / Leilek)
