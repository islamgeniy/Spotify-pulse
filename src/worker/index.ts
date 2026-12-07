import { arePlaysOverlapping, makeTrackArtistKey } from '../shared/dedupe';
import type {
  AccountStatus,
  EntityKind,
  ImportPlayRow,
  PeriodGranularity,
} from '../shared/types';
import { queryEntityDetail, queryPeriodComparison } from './deepAnalytics';
import {
  clearOAuthStateCookie,
  clearSessionCookie,
  createOAuthStateCookie,
  createSessionCookie,
  type Env,
  getAuthenticatedUserId,
  getCanonicalOrigin,
  isLoopbackRequest,
  isSameOriginMutation,
  randomNonce,
  verifyOAuthState,
} from './auth';
import {
  exchangeAuthorizationCode,
  fetchSpotifyProfile,
  getAccountRow,
  isSpotifyConfigured,
  syncRecentlyPlayed,
} from './spotify';
import { queryStats } from './stats';

interface ExistingImportCandidate {
  id: number;
  played_at_ms: number;
  track_name: string;
  artist_name: string;
  album_name: string | null;
  spotify_track_id: string | null;
  ms_played: number;
  consumed?: boolean;
}

function json(data: unknown, status = 200, extraHeaders?: HeadersInit): Response {
  const headers = new Headers(extraHeaders);
  headers.set('Content-Type', 'application/json; charset=utf-8');
  headers.set('Cache-Control', 'no-store');
  return new Response(JSON.stringify(data), { status, headers });
}

function isAssetFilePath(pathname: string): boolean {
  return pathname.startsWith('/assets/') || /\.[a-z0-9]{1,8}$/i.test(pathname);
}

async function isAuthorizedRequest(request: Request, env: Env): Promise<boolean> {
  const account = await getAccountRow(env.DB);
  if (!account) {
    // Allow local setup/import on loopback before OAuth is connected
    return isLoopbackRequest(request);
  }
  const sessionUid = await getAuthenticatedUserId(request, env);
  return sessionUid === account.spotify_user_id;
}

function buildTimeClusters(
  sortedRows: ImportPlayRow[],
  padMs = 90_000,
  maxGapMs = 2 * 86_400_000
): Array<{ minMs: number; maxMs: number }> {
  if (sortedRows.length === 0) return [];
  const clusters: Array<{ minMs: number; maxMs: number }> = [];
  let curMin = sortedRows[0].playedAtMs - padMs;
  let curMax = sortedRows[0].playedAtMs + padMs;

  for (let i = 1; i < sortedRows.length; i++) {
    const t = sortedRows[i].playedAtMs;
    if (t - curMax <= maxGapMs) {
      if (t + padMs > curMax) curMax = t + padMs;
    } else {
      clusters.push({ minMs: curMin, maxMs: curMax });
      curMin = t - padMs;
      curMax = t + padMs;
    }
  }
  clusters.push({ minMs: curMin, maxMs: curMax });
  return clusters;
}

export default {
  async fetch(request: Request, env: Env, _ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);

    // Automatically redirect http://localhost to http://127.0.0.1 so Spotify OAuth works seamlessly
    if (url.hostname === 'localhost') {
      url.hostname = '127.0.0.1';
      return Response.redirect(url.toString(), 302);
    }

    if (!url.pathname.startsWith('/api/')) {
      const assetRes = await env.ASSETS.fetch(request);
      if (assetRes.status !== 404) {
        return assetRes;
      }
      if (
        (request.method !== 'GET' && request.method !== 'HEAD') ||
        isAssetFilePath(url.pathname)
      ) {
        return new Response('Not Found', {
          status: 404,
          headers: { 'Cache-Control': 'no-store' },
        });
      }
      return env.ASSETS.fetch(new Request(new URL('/index.html', request.url), request));
    }

    const isHttps = url.protocol === 'https:';

    if (request.method === 'POST' && !isSameOriginMutation(request)) {
      return json({ error: 'Cross-origin POST request blocked.' }, 403);
    }

    try {
      // 1. Account & Connection Status
      if (url.pathname === '/api/status' && request.method === 'GET') {
        const account = await getAccountRow(env.DB);
        const sessionUid = await getAuthenticatedUserId(request, env);
        const authenticated = account
          ? sessionUid === account.spotify_user_id
          : isLoopbackRequest(request);

        const counts = authenticated
          ? await env.DB.prepare(
              'SELECT COUNT(*) AS cnt, MIN(played_at_ms) AS min_ms, MAX(played_at_ms) AS max_ms FROM plays'
            ).first<{ cnt: number; min_ms: number | null; max_ms: number | null }>()
          : null;

        const status: AccountStatus = {
          configured: isSpotifyConfigured(env),
          connected: Boolean(account),
          authenticated,
          user:
            account && authenticated
              ? {
                  spotifyUserId: account.spotify_user_id,
                  displayName: account.display_name,
                  avatarUrl: account.avatar_url,
                  product: account.product,
                }
              : undefined,
          sync:
            account && authenticated
              ? {
                  lastSyncedAtMs: account.last_synced_at_ms,
                  lastSyncAdded: account.last_sync_added,
                  lastSyncError: account.last_sync_error,
                }
              : undefined,
          totalStoredPlays: authenticated ? (counts?.cnt ?? 0) : 0,
          earliestPlayMs: authenticated ? (counts?.min_ms ?? null) : null,
          latestPlayMs: authenticated ? (counts?.max_ms ?? null) : null,
        };
        return json(status);
      }

      // 2. Start Spotify OAuth Login
      if (url.pathname === '/api/auth/login' && request.method === 'GET') {
        if (!isSpotifyConfigured(env)) {
          return json(
            {
              error:
                'SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET are not configured yet. Follow the Setup Guide on the dashboard.',
            },
            400
          );
        }

        const origin = getCanonicalOrigin(request);
        const redirectUri = `${origin}/api/auth/callback`;
        const nonce = randomNonce();
        const stateCookie = await createOAuthStateCookie(nonce, isHttps, env);

        const scopes = [
          'user-read-recently-played',
          'user-top-read',
          'user-read-currently-playing',
          'user-read-private',
        ].join(' ');

        const authUrl = new URL('https://accounts.spotify.com/authorize');
        authUrl.searchParams.set('client_id', env.SPOTIFY_CLIENT_ID!);
        authUrl.searchParams.set('response_type', 'code');
        authUrl.searchParams.set('redirect_uri', redirectUri);
        authUrl.searchParams.set('scope', scopes);
        authUrl.searchParams.set('state', nonce);

        return new Response(null, {
          status: 302,
          headers: {
            Location: authUrl.toString(),
            'Set-Cookie': stateCookie,
          },
        });
      }

      // 3. Spotify OAuth Callback
      if (url.pathname === '/api/auth/callback' && request.method === 'GET') {
        const oauthError = url.searchParams.get('error');
        if (oauthError) {
          return Response.redirect(
            `${getCanonicalOrigin(request)}/?auth_error=${encodeURIComponent(oauthError)}`,
            302
          );
        }

        const code = url.searchParams.get('code');
        const state = url.searchParams.get('state');
        const stateValid = await verifyOAuthState(request, state, env);
        if (!code || !stateValid) {
          return Response.redirect(
            `${getCanonicalOrigin(request)}/?auth_error=invalid_oauth_state`,
            302
          );
        }

        const redirectUri = `${getCanonicalOrigin(request)}/api/auth/callback`;
        const tokens = await exchangeAuthorizationCode(code, redirectUri, env);
        const profile = await fetchSpotifyProfile(tokens.access_token);

        const existing = await getAccountRow(env.DB);
        const allowedId = env.ALLOWED_SPOTIFY_USER_ID?.trim();
        if (allowedId && profile.id !== allowedId) {
          return Response.redirect(
            `${getCanonicalOrigin(request)}/?auth_error=unauthorized_spotify_account`,
            302
          );
        }
        if (existing && existing.spotify_user_id !== profile.id) {
          return Response.redirect(
            `${getCanonicalOrigin(request)}/?auth_error=locked_to_owner`,
            302
          );
        }

        const refreshToken = tokens.refresh_token || existing?.refresh_token;
        if (!refreshToken) {
          return Response.redirect(
            `${getCanonicalOrigin(request)}/?auth_error=missing_refresh_token`,
            302
          );
        }

        const now = Date.now();
        await env.DB.prepare(
          `INSERT INTO account (
            id, spotify_user_id, display_name, avatar_url, product,
            refresh_token, access_token, expires_at_ms, created_at_ms
          ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET
            display_name = excluded.display_name,
            avatar_url = excluded.avatar_url,
            product = excluded.product,
            refresh_token = excluded.refresh_token,
            access_token = excluded.access_token,
            expires_at_ms = excluded.expires_at_ms`
        )
          .bind(
            profile.id,
            profile.display_name || profile.id,
            profile.images?.[0]?.url || null,
            profile.product || null,
            refreshToken,
            tokens.access_token,
            now + tokens.expires_in * 1000,
            now
          )
          .run();

        // Pull initial 50 recently played tracks right away
        try {
          await syncRecentlyPlayed(env);
        } catch {
          // Non-fatal on callback; error is saved in account.last_sync_error
        }

        const sessionCookie = await createSessionCookie(profile.id, isHttps, env);
        const clearState = clearOAuthStateCookie(isHttps);
        const headers = new Headers();
        headers.set('Location', `${getCanonicalOrigin(request)}/?connected=1`);
        headers.append('Set-Cookie', sessionCookie);
        headers.append('Set-Cookie', clearState);

        return new Response(null, { status: 302, headers });
      }

      // 4. Logout browser session (keeps 24/7 background poller running!)
      if (url.pathname === '/api/auth/logout' && request.method === 'POST') {
        return json({ ok: true }, 200, {
          'Set-Cookie': clearSessionCookie(isHttps),
        });
      }

      // Protected endpoints below require owner session (or local loopback before connect)
      if (!(await isAuthorizedRequest(request, env))) {
        return json({ error: 'Sign in with your owner Spotify account to view stats.' }, 401);
      }

      // 5. Disconnect Spotify account (keeps stored plays intact, allows switching accounts)
      if (url.pathname === '/api/auth/disconnect' && request.method === 'POST') {
        await env.DB.prepare('DELETE FROM account WHERE id = 1').run();
        return json({ ok: true }, 200, {
          'Set-Cookie': clearSessionCookie(isHttps),
        });
      }

      // 6. Manual Sync Now
      if (url.pathname === '/api/sync' && request.method === 'POST') {
        const result = await syncRecentlyPlayed(env);
        return json(result);
      }

      // 7. Query Stats
      if (url.pathname === '/api/stats' && request.method === 'GET') {
        const rawPeriod = url.searchParams.get('period') || 'month';
        const period: PeriodGranularity = ['day', 'week', 'month', 'year', 'all'].includes(rawPeriod)
          ? (rawPeriod as PeriodGranularity)
          : 'month';
        const anchor = url.searchParams.get('anchor');
        const tzOffset = Number(url.searchParams.get('tzOffset') || '0');
        const tz = url.searchParams.get('tz');

        const stats = await queryStats(env.DB, period, anchor, tzOffset, tz);
        return json(stats);
      }

      // 7b. Entity Deep-Dive (Artist, Song, or Album lifetime profile)
      if (url.pathname === '/api/entity' && request.method === 'GET') {
        const rawKind = url.searchParams.get('kind') || 'artist';
        const kind: EntityKind = ['artist', 'track', 'album'].includes(rawKind)
          ? (rawKind as EntityKind)
          : 'artist';
        const name = url.searchParams.get('name')?.trim();
        if (!name) {
          return json({ error: 'Missing entity name parameter.' }, 400);
        }
        const artistName = url.searchParams.get('artist')?.trim() || undefined;
        const tzOffset = Number(url.searchParams.get('tzOffset') || '0');
        const tz = url.searchParams.get('tz');

        const detail = await queryEntityDetail(
          env.DB,
          { kind, name, artistName },
          tzOffset,
          tz
        );
        return json(detail);
      }

      // 7c. Head-to-Head Period Comparison
      if (url.pathname === '/api/compare' && request.method === 'GET') {
        const rawPeriod = url.searchParams.get('period') || 'month';
        const period: Exclude<PeriodGranularity, 'all'> = ['day', 'week', 'month', 'year'].includes(
          rawPeriod
        )
          ? (rawPeriod as Exclude<PeriodGranularity, 'all'>)
          : 'month';
        const anchorA = url.searchParams.get('anchorA')?.trim();
        const anchorB = url.searchParams.get('anchorB')?.trim();
        if (!anchorA || !anchorB) {
          return json({ error: 'Both anchorA and anchorB are required.' }, 400);
        }
        const tzOffset = Number(url.searchParams.get('tzOffset') || '0');
        const tz = url.searchParams.get('tz');

        const comparison = await queryPeriodComparison(
          env.DB,
          period,
          anchorA,
          anchorB,
          tzOffset,
          tz
        );
        return json(comparison);
      }

      // 8. Batch Import Spotify Privacy Streaming History JSON
      if (url.pathname === '/api/import' && request.method === 'POST') {
        const body = (await request.json()) as { rows?: ImportPlayRow[] };
        const rows = Array.isArray(body?.rows) ? body.rows : [];
        if (rows.length === 0) {
          return json({ received: 0, inserted: 0, skippedOverlap: 0 });
        }
        if (rows.length > 500) {
          return json({ error: 'Max 500 rows per batch.' }, 400);
        }

        const validRows = rows
          .filter(
            (r): r is ImportPlayRow =>
              Boolean(
                r &&
                  typeof r.playedAtMs === 'number' &&
                  Number.isFinite(r.playedAtMs) &&
                  typeof r.trackName === 'string' &&
                  r.trackName.trim().length > 0 &&
                  typeof r.artistName === 'string' &&
                  r.artistName.trim().length > 0 &&
                  typeof r.msPlayed === 'number' &&
                  r.msPlayed >= 5000
              )
          )
          .map((r) => ({
            playedAt: new Date(Math.trunc(r.playedAtMs)).toISOString(),
            playedAtMs: Math.trunc(r.playedAtMs),
            trackName: r.trackName.trim().slice(0, 300),
            artistName: r.artistName.trim().slice(0, 300),
            albumName: r.albumName ? r.albumName.trim().slice(0, 300) : null,
            spotifyTrackId: r.spotifyTrackId ? r.spotifyTrackId.trim().slice(0, 64) : null,
            msPlayed: Math.trunc(r.msPlayed),
          }))
          .sort((a, b) => a.playedAtMs - b.playedAtMs);

        if (validRows.length === 0) {
          return json({ received: rows.length, inserted: 0, skippedOverlap: 0 });
        }

        // Check existing plays (both API-tracked AND prior imports) in narrow time clusters
        const clusters = buildTimeClusters(validRows);
        const rangeQueryStmt = env.DB.prepare(
          `SELECT id, played_at_ms, track_name, artist_name, album_name, spotify_track_id, ms_played
           FROM plays
           WHERE played_at_ms >= ? AND played_at_ms <= ?`
        );
        const clusterResults = await env.DB.batch<ExistingImportCandidate>(
          clusters.map((c) => rangeQueryStmt.bind(c.minMs, c.maxMs))
        );

        const existingByKey = new Map<string, ExistingImportCandidate[]>();
        const seenIds = new Set<number>();
        for (const res of clusterResults) {
          for (const e of res.results || []) {
            if (seenIds.has(e.id)) continue;
            seenIds.add(e.id);
            const key = makeTrackArtistKey(e.track_name, e.artist_name);
            const arr = existingByKey.get(key) || [];
            arr.push(e);
            existingByKey.set(key, arr);
          }
        }

        const insertStmt = env.DB.prepare(
          `INSERT OR IGNORE INTO plays (
            played_at, played_at_ms, track_name, artist_name, album_name,
            album_image_url, spotify_track_id, spotify_artist_id, ms_played, source
          ) VALUES (?, ?, ?, ?, ?, NULL, ?, NULL, ?, 'import')`
        );
        const enrichStmt = env.DB.prepare(
          `UPDATE plays
           SET album_name = COALESCE(album_name, ?),
               spotify_track_id = COALESCE(spotify_track_id, ?)
           WHERE id = ?`
        );

        const toInsert: D1PreparedStatement[] = [];
        const toEnrich: D1PreparedStatement[] = [];
        let skippedOverlap = 0;

        for (const r of validRows) {
          const key = makeTrackArtistKey(r.trackName, r.artistName);
          const candidates = existingByKey.get(key);
          const match = candidates?.find(
            (c) =>
              !c.consumed &&
              arePlaysOverlapping(
                { playedAtMs: c.played_at_ms, msPlayed: c.ms_played },
                { playedAtMs: r.playedAtMs, msPlayed: r.msPlayed }
              )
          );

          if (match) {
            match.consumed = true;
            skippedOverlap++;
            if ((!match.album_name && r.albumName) || (!match.spotify_track_id && r.spotifyTrackId)) {
              toEnrich.push(enrichStmt.bind(r.albumName, r.spotifyTrackId, match.id));
            }
            continue;
          }

          toInsert.push(
            insertStmt.bind(
              r.playedAt,
              r.playedAtMs,
              r.trackName,
              r.artistName,
              r.albumName,
              r.spotifyTrackId,
              r.msPlayed
            )
          );
        }

        let inserted = 0;
        const CHUNK = 150;
        for (let i = 0; i < toInsert.length; i += CHUNK) {
          const results = await env.DB.batch(toInsert.slice(i, i + CHUNK));
          for (const res of results) {
            inserted += res.meta?.changes ?? 0;
          }
        }
        for (let i = 0; i < toEnrich.length; i += CHUNK) {
          await env.DB.batch(toEnrich.slice(i, i + CHUNK));
        }

        return json({
          received: rows.length,
          inserted,
          skippedOverlap,
        });
      }

      return json({ error: 'Not found' }, 404);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unexpected server error';
      return json({ error: msg }, 500);
    }
  },

  // 24/7 Scheduled Cron Trigger (every 20 minutes: */20 * * * *)
  async scheduled(_controller: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(
      syncRecentlyPlayed(env).catch((err) => {
        console.error('[Pulse Cron] Sync failed:', err);
      })
    );
  },
};
