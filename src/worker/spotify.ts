import { arePlaysOverlapping, makeTrackArtistKey } from '../shared/dedupe';
import type { Env } from './auth';

export interface AccountRow {
  id: number;
  spotify_user_id: string;
  display_name: string;
  avatar_url: string | null;
  product: string | null;
  refresh_token: string;
  access_token: string | null;
  expires_at_ms: number | null;
  last_synced_at_ms: number | null;
  last_sync_added: number;
  last_sync_error: string | null;
  created_at_ms: number;
}

interface SpotifyTokenResponse {
  access_token: string;
  token_type: string;
  scope: string;
  expires_in: number;
  refresh_token?: string;
}

interface SpotifyMeResponse {
  id: string;
  display_name?: string;
  product?: string;
  images?: Array<{ url: string }>;
}

interface SpotifyRecentlyPlayedResponse {
  items: Array<{
    played_at: string;
    track: {
      id: string | null;
      name: string;
      duration_ms: number;
      artists: Array<{ id: string | null; name: string }>;
      album: {
        id: string | null;
        name: string;
        images?: Array<{ url: string; width?: number; height?: number }>;
      };
    };
  }>;
}

interface ExistingPlayCandidate {
  id: number;
  played_at_ms: number;
  track_name: string;
  artist_name: string;
  album_name: string | null;
  album_image_url: string | null;
  spotify_track_id: string | null;
  spotify_artist_id: string | null;
  ms_played: number;
  consumed?: boolean;
}

const NEGATIVE_ARTWORK_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

export function isSpotifyConfigured(env: Env): boolean {
  return Boolean(
    env.SPOTIFY_CLIENT_ID &&
      env.SPOTIFY_CLIENT_SECRET &&
      env.SPOTIFY_CLIENT_ID !== 'your_spotify_client_id_here' &&
      env.SPOTIFY_CLIENT_SECRET !== 'your_spotify_client_secret_here'
  );
}

function basicAuthHeader(env: Env): string {
  return `Basic ${btoa(`${env.SPOTIFY_CLIENT_ID}:${env.SPOTIFY_CLIENT_SECRET}`)}`;
}

export async function getAccountRow(db: D1Database): Promise<AccountRow | null> {
  return db.prepare('SELECT * FROM account WHERE id = 1').first<AccountRow>();
}

export async function exchangeAuthorizationCode(
  code: string,
  redirectUri: string,
  env: Env
): Promise<SpotifyTokenResponse> {
  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    code,
    redirect_uri: redirectUri,
  });

  const res = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: {
      Authorization: basicAuthHeader(env),
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: body.toString(),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Spotify token exchange failed (${res.status}): ${errText}`);
  }

  return (await res.json()) as SpotifyTokenResponse;
}

export async function fetchSpotifyProfile(accessToken: string): Promise<SpotifyMeResponse> {
  const res = await fetch('https://api.spotify.com/v1/me', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Failed to load Spotify profile (${res.status}): ${errText}`);
  }
  return (await res.json()) as SpotifyMeResponse;
}

export async function getValidAccessToken(env: Env): Promise<string> {
  const account = await getAccountRow(env.DB);
  if (!account) {
    throw new Error('No Spotify account connected yet.');
  }

  if (
    account.access_token &&
    account.expires_at_ms &&
    account.expires_at_ms > Date.now() + 60_000
  ) {
    return account.access_token;
  }

  if (!isSpotifyConfigured(env)) {
    throw new Error('SPOTIFY_CLIENT_ID / SPOTIFY_CLIENT_SECRET missing.');
  }

  const body = new URLSearchParams({
    grant_type: 'refresh_token',
    refresh_token: account.refresh_token,
  });

  const res = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: {
      Authorization: basicAuthHeader(env),
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: body.toString(),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Token refresh failed (${res.status}): ${errText}`);
  }

  const tokens = (await res.json()) as SpotifyTokenResponse;
  const nextRefresh = tokens.refresh_token || account.refresh_token;
  const expiresAtMs = Date.now() + tokens.expires_in * 1000;

  await env.DB.prepare(
    `UPDATE account
     SET access_token = ?, refresh_token = ?, expires_at_ms = ?
     WHERE id = 1`
  )
    .bind(tokens.access_token, nextRefresh, expiresAtMs)
    .run();

  return tokens.access_token;
}

export async function syncRecentlyPlayed(
  env: Env
): Promise<{ fetched: number; added: number; syncedAtMs: number }> {
  const account = await getAccountRow(env.DB);
  if (!account) {
    return { fetched: 0, added: 0, syncedAtMs: Date.now() };
  }

  try {
    const accessToken = await getValidAccessToken(env);
    const res = await fetch(
      'https://api.spotify.com/v1/me/player/recently-played?limit=50',
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Spotify recently-played returned ${res.status}: ${errText}`);
    }

    const data = (await res.json()) as SpotifyRecentlyPlayedResponse;
    const items = data.items || [];
    const syncedAtMs = Date.now();

    const parsedItems = items
      .map((item) => {
        const playedAtMs = Date.parse(item.played_at);
        const trackName = item.track?.name?.trim();
        if (!Number.isFinite(playedAtMs) || !trackName) return null;
        const primaryArtist = item.track.artists?.[0];
        const artistName = primaryArtist?.name?.trim() || 'Unknown Artist';
        const imageUrl = item.track.album?.images?.[0]?.url || null;
        return {
          playedAtIso: new Date(playedAtMs).toISOString(),
          playedAtMs,
          trackName,
          artistName,
          albumName: item.track.album?.name?.trim() || null,
          imageUrl,
          spotifyTrackId: item.track.id || null,
          spotifyArtistId: primaryArtist?.id || null,
          msPlayed: item.track.duration_ms || 0,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .sort((a, b) => a.playedAtMs - b.playedAtMs);

    let added = 0;
    if (parsedItems.length > 0) {
      const minMs = parsedItems[0].playedAtMs;
      const maxMs = parsedItems[parsedItems.length - 1].playedAtMs;

      const existingRows = await env.DB.prepare(
        `SELECT id, played_at_ms, track_name, artist_name, album_name,
                album_image_url, spotify_track_id, spotify_artist_id, ms_played
         FROM plays
         WHERE played_at_ms >= ? AND played_at_ms <= ?`
      )
        .bind(minMs - 90_000, maxMs + 90_000)
        .all<ExistingPlayCandidate>();

      const existingByKey = new Map<string, ExistingPlayCandidate[]>();
      for (const row of existingRows.results || []) {
        const key = makeTrackArtistKey(row.track_name, row.artist_name);
        const list = existingByKey.get(key) || [];
        list.push(row);
        existingByKey.set(key, list);
      }

      const insertStmt = env.DB.prepare(
        `INSERT OR IGNORE INTO plays (
          played_at, played_at_ms, track_name, artist_name, album_name,
          album_image_url, spotify_track_id, spotify_artist_id, ms_played, source
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'api')`
      );

      const enrichStmt = env.DB.prepare(
        `UPDATE plays
         SET album_name = COALESCE(album_name, ?),
             album_image_url = COALESCE(album_image_url, ?),
             spotify_track_id = COALESCE(spotify_track_id, ?),
             spotify_artist_id = COALESCE(spotify_artist_id, ?)
         WHERE id = ?`
      );

      const insertBatch: D1PreparedStatement[] = [];
      const enrichBatch: D1PreparedStatement[] = [];

      for (const item of parsedItems) {
        const key = makeTrackArtistKey(item.trackName, item.artistName);
        const candidates = existingByKey.get(key);
        const match = candidates?.find(
          (c) =>
            !c.consumed &&
            arePlaysOverlapping(
              { playedAtMs: c.played_at_ms, msPlayed: c.ms_played },
              { playedAtMs: item.playedAtMs, msPlayed: item.msPlayed }
            )
        );

        if (match) {
          match.consumed = true;
          const needsEnrich =
            (!match.album_name && item.albumName) ||
            (!match.album_image_url && item.imageUrl) ||
            (!match.spotify_track_id && item.spotifyTrackId) ||
            (!match.spotify_artist_id && item.spotifyArtistId);
          if (needsEnrich) {
            enrichBatch.push(
              enrichStmt.bind(
                item.albumName,
                item.imageUrl,
                item.spotifyTrackId,
                item.spotifyArtistId,
                match.id
              )
            );
          }
          continue;
        }

        insertBatch.push(
          insertStmt.bind(
            item.playedAtIso,
            item.playedAtMs,
            item.trackName,
            item.artistName,
            item.albumName,
            item.imageUrl,
            item.spotifyTrackId,
            item.spotifyArtistId,
            item.msPlayed
          )
        );
      }

      if (insertBatch.length > 0) {
        const results = await env.DB.batch(insertBatch);
        for (const r of results) {
          added += r.meta?.changes ?? 0;
        }
      }
      if (enrichBatch.length > 0) {
        await env.DB.batch(enrichBatch);
      }
    }

    await env.DB.prepare(
      `UPDATE account
       SET last_synced_at_ms = ?, last_sync_added = ?, last_sync_error = NULL
       WHERE id = 1`
    )
      .bind(syncedAtMs, added)
      .run();

    return { fetched: items.length, added, syncedAtMs };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await env.DB.prepare(
      `UPDATE account SET last_sync_error = ? WHERE id = 1`
    )
      .bind(message.slice(0, 500))
      .run();
    throw err;
  }
}

/**
 * Uses Spotify's public oEmbed endpoint (no API quota, works in Dev Mode)
 * to backfill album cover art for top imported tracks that only had spotify_track_id.
 * Includes batched D1 lookups and 7-day negative caching (empty image_url) so 404s
 * do not trigger external fetches on subsequent requests.
 */
export async function enrichMissingArtwork(
  db: D1Database,
  trackIds: string[]
): Promise<Record<string, string>> {
  const unique = Array.from(new Set(trackIds.filter(Boolean))).slice(0, 8);
  if (unique.length === 0) return {};

  const resolved: Record<string, string> = {};
  const now = Date.now();

  const placeholders = unique.map(() => '?').join(', ');
  const cachedRows = await db
    .prepare(
      `SELECT spotify_track_id, image_url, updated_at_ms
       FROM track_artwork
       WHERE spotify_track_id IN (${placeholders})`
    )
    .bind(...unique)
    .all<{ spotify_track_id: string; image_url: string; updated_at_ms: number }>();

  const cacheMap = new Map((cachedRows.results || []).map((r) => [r.spotify_track_id, r]));
  const writeStmts: D1PreparedStatement[] = [];
  const toFetch: string[] = [];

  for (const trackId of unique) {
    const cached = cacheMap.get(trackId);
    if (cached) {
      if (cached.image_url) {
        resolved[trackId] = cached.image_url;
        writeStmts.push(
          db
            .prepare(
              'UPDATE plays SET album_image_url = ? WHERE spotify_track_id = ? AND album_image_url IS NULL'
            )
            .bind(cached.image_url, trackId)
        );
        continue;
      }
      // Negative cache entry (image_url === '') still fresh
      if (now - cached.updated_at_ms < NEGATIVE_ARTWORK_TTL_MS) {
        continue;
      }
    }
    toFetch.push(trackId);
  }

  if (toFetch.length > 0) {
    await Promise.all(
      toFetch.map(async (trackId) => {
        try {
          const res = await fetch(
            `https://open.spotify.com/oembed?url=${encodeURIComponent(`spotify:track:${trackId}`)}`,
            { signal: AbortSignal.timeout(2500) }
          );
          if (!res.ok) {
            if (res.status === 400 || res.status === 404) {
              writeStmts.push(
                db
                  .prepare(
                    'INSERT OR REPLACE INTO track_artwork (spotify_track_id, image_url, updated_at_ms) VALUES (?, ?, ?)'
                  )
                  .bind(trackId, '', now)
              );
            }
            return;
          }
          const json = (await res.json()) as { thumbnail_url?: string };
          const thumb = json.thumbnail_url?.trim() || '';
          writeStmts.push(
            db
              .prepare(
                'INSERT OR REPLACE INTO track_artwork (spotify_track_id, image_url, updated_at_ms) VALUES (?, ?, ?)'
              )
              .bind(trackId, thumb, now)
          );
          if (thumb) {
            resolved[trackId] = thumb;
            writeStmts.push(
              db
                .prepare(
                  'UPDATE plays SET album_image_url = ? WHERE spotify_track_id = ? AND album_image_url IS NULL'
                )
                .bind(thumb, trackId)
            );
          }
        } catch {
          // Best-effort cover art enrichment (timeouts/network blips are retried later)
        }
      })
    );
  }

  if (writeStmts.length > 0) {
    try {
      await db.batch(writeStmts);
    } catch {
      // Non-fatal cache write
    }
  }

  return resolved;
}
