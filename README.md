# Spotify Pulse — 24/7 Listening Tracker & Year-Round Wrapped

Self-hosted personal Spotify analytics dashboard, 24/7 cloud stream logger, and year-round Chromatic Wrapped studio built with **TypeScript**, **React 19 + Vite**, **Cloudflare Workers Cron Triggers**, and **Cloudflare D1 (SQLite)** — running **$0/month** on Cloudflare's Free Tier.

## Highlights

- **24/7 Cloud Stream Logger (`*/20 * * * *`)**: Polls Spotify's `recently-played` endpoint every 20 minutes on Cloudflare's edge, refreshing OAuth tokens automatically so streams from your phone, desktop, or speaker are captured even while your laptop is asleep.
- **Day / Week / Month / Year / All-Time Analytics**: Exact minutes & hours listened, full stream counts (`>= 30s`), unique artists/songs/albums, daily averages, active streaks, 24-hour sonic clock, 365-day consistency heatmap, and apples-to-apples pace `%` deltas.
- **Chromatic Editorial Wrapped Hub & PNG Poster Studio**:
  - Horizontal **Wrapped Hub** with a framed Summary Poster card and a 2-row grid of chromatic dispersion chapter tiles (*First Track*, *Minutes Listened*, *Listening Status*, *Path to #1*, *Top Songs*, *Fresh Obsessions*, *Top Albums*, *Ideal Listening Zone*, *Favorite Artist Cards*).
  - Full-screen auto-advancing story player with touch swipe, edge tap, hold-to-pause, and in-modal period switching (`/wrapped`).
  - Local HTML5 Canvas poster exporter (`1080×1920` `9:16` Story & `1080×1350` `4:5` Card) with Coral, Acid Lime, Indigo Periwinkle, and Holo Cyan inks, slate-monochrome `#1` square portrait, and analog film grain (**Download PNG**, **Copy Image**, **Native Share**, **Copy Text**).
- **Deep Personal Listening Intelligence**:
  - **Lifetime Entity Profiles**: Click any artist, song, or album to inspect first-ever stream date & introductory song, peak day, monthly trajectory, completion rate, and related catalog.
  - **Discoveries, Marathons & Forgotten Gems**: `NEW` badges for artists/songs first discovered in the selected window, continuous multi-track marathon sessions (`<= 15m` gap), unskippable loyalty rankings, and dormant favorites (`45+` days unplayed).
  - **Head-to-Head Period Comparison**: Compare any two weeks, months, or years for taste overlap `%`, rank climbers, clock shift, and dropped favorites.
- **Cross-Format Spotify Privacy JSON Importer**: Drag-and-drop both 1-year Account Data (`StreamingHistory_music_*.json`) and lifetime Extended Streaming History (`Streaming_History_Audio_*.json`) with fuzzy overlap deduplication and metadata enrichment.
- **Single-Owner Privacy by Design**: Locks automatically to your Spotify account (`account.id = 1`) via WebCrypto HMAC-SHA256 `HttpOnly` session cookies. Public visitors see the project landing page (`/about`) and synthetic **Demo Mode** — zero private listening data is exposed.

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| Frontend | React 19, TypeScript, Vite 6, Lucide Icons, HTML5 Canvas |
| Edge Runtime | Cloudflare Workers (Static Assets + REST API + Cron Trigger) |
| Database | Cloudflare D1 (Serverless SQLite with covering indexes & batched reads) |
| Auth & Security | Spotify OAuth 2.0, WebCrypto HMAC-SHA256 `HttpOnly` cookies, CSRF Origin guard |
| Testing | Bun Test + `bun:sqlite` in-memory D1 harness |

---

## Quick Start (Local Development)

### 1. Clone & Install

```bash
git clone https://github.com/islamgeniy/Spotify-pulse.git
cd Spotify-pulse
npm install   # or: bun install
```

### 2. Create Your Spotify Developer App (2 Minutes)

> **Spotify OAuth note:** Development Mode Web API apps require an active Spotify Premium plan (Individual, Student, Duo, or Family). Spotify also requires explicit `http://127.0.0.1` loopback URIs instead of `http://localhost`.

1. Open [developer.spotify.com/dashboard](https://developer.spotify.com/dashboard) and click **Create app**.
2. Configure:
   - **App name**: `Spotify Pulse`
   - **Redirect URIs**:
     - Local: `http://127.0.0.1:8787/api/auth/callback`
     - Cloud (add after deploying): `https://spotify-pulse.<your-subdomain>.workers.dev/api/auth/callback`
   - **APIs used**: check **Web API**
3. Save and copy your **Client ID** and **Client Secret** from **Settings**.

### 3. Configure `.dev.vars` & Start

```bash
cp .dev.vars.example .dev.vars
```

Fill in `.dev.vars`:

```env
SPOTIFY_CLIENT_ID=your_spotify_client_id_here
SPOTIFY_CLIENT_SECRET=your_spotify_client_secret_here
SESSION_SECRET=replace_with_any_long_random_secret_string
```

Run locally (builds client, applies local D1 migrations, and starts Worker on `http://127.0.0.1:8787`):

```bash
npm run dev
```

Open **[http://127.0.0.1:8787](http://127.0.0.1:8787)** and click **Connect Spotify** — or click **Try Demo Mode** to explore 390 days of sample analytics immediately without keys.

---

## Deploy 24/7 Cloud Tracker (Cloudflare Free Tier)

Cloudflare's Free Plan includes 100,000 Worker requests/day, 5 GB D1 SQLite storage (never auto-pauses), and Cron Triggers (`72` polls/day at `*/20 * * * *`).

1. **Authenticate Wrangler & create your D1 database:**
   ```bash
   npx wrangler login
   npx wrangler d1 create spotify-pulse-db
   ```
   Paste your printed `database_id` into `wrangler.jsonc` (see `wrangler.example.jsonc`).

2. **Apply SQLite migrations to remote D1:**
   ```bash
   npm run db:migrate:remote
   ```

3. **Upload encrypted Worker secrets:**
   ```bash
   npx wrangler secret put SPOTIFY_CLIENT_ID
   npx wrangler secret put SPOTIFY_CLIENT_SECRET
   npx wrangler secret put SESSION_SECRET
   ```

4. **Build & deploy:**
   ```bash
   npm run deploy
   ```

5. Add `https://spotify-pulse.<your-subdomain>.workers.dev/api/auth/callback` to your Spotify Developer App's **Redirect URIs**, visit your deployed Worker URL, and click **Connect Spotify** once to lock the instance to your account and activate 24/7 tracking.

---

## Backfill Past Years (Spotify Privacy JSON)

1. Request **Account data** and/or **Extended streaming history** at [spotify.com/account/privacy](https://www.spotify.com/account/privacy/).
2. Unzip the archive, click **Import JSON** in Pulse, and drop all `StreamingHistory_music_*.json` or `Streaming_History_Audio_*.json` files at once.

---

## Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Build client, apply local D1 migrations, and run Worker at `127.0.0.1:8787` |
| `npm run build` | Build production React bundle into `dist/client` |
| `npm run deploy` | Build client and deploy Worker + Cron Trigger to Cloudflare |
| `npm run db:migrate:local` | Apply D1 SQL migrations locally |
| `npm run db:migrate:remote` | Apply D1 SQL migrations to remote Cloudflare D1 |
| `bun test` | Run unit & integration test suite |
| `npm run typecheck` | Run strict TypeScript typecheck (`tsc --noEmit`) |

---

*Self-hosted personal analytics project. Not affiliated with or endorsed by Spotify AB.*
