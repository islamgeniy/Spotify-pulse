import { describe, expect, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseSpotifyHistoryJson } from '../src/client/historyParser';
import {
  isCurrentOrFuturePeriod,
  stepAnchorDate,
} from '../src/client/components/PeriodNavigator';
import { mergeAndSortImportRows } from '../src/shared/dedupe';
import { createSessionCookie, parseCookies, signPayload, verifyPayload, type Env } from '../src/worker/auth';
import worker from '../src/worker/index';
import { enrichMissingArtwork } from '../src/worker/spotify';
import { queryStats, resolveUtcOffsetMinutes } from '../src/worker/stats';

/** Minimal D1Database adapter backed by in-memory bun:sqlite for fast SQL verification */
function createSqliteD1(): D1Database {
  const sqlite = new Database(':memory:');
  const initSchema = readFileSync(
    join(import.meta.dir, '..', 'migrations', '0001_init.sql'),
    'utf8'
  );
  const indexSchema = readFileSync(
    join(import.meta.dir, '..', 'migrations', '0002_covering_index.sql'),
    'utf8'
  );
  sqlite.exec(initSchema);
  sqlite.exec(indexSchema);

  const makeStmt = (
    sql: string,
    bound: unknown[] = []
  ): D1PreparedStatement & { __isRead: boolean } => {
    const isRead = /^\s*(SELECT|WITH|PRAGMA)\b/i.test(sql);
    const stmt = {
      __isRead: isRead,
      bind: (...values: unknown[]) => makeStmt(sql, values),
      first: async <T = Record<string, unknown>>(colName?: string): Promise<T | null> => {
        const row = sqlite.query(sql).get(...(bound as never[])) as Record<string, unknown> | null;
        if (!row) return null;
        return (colName ? row[colName] : row) as T;
      },
      run: async <T = Record<string, unknown>>(): Promise<D1Result<T>> => {
        const res = sqlite.query(sql).run(...(bound as never[]));
        return {
          success: true,
          results: [] as T[],
          meta: { changes: res.changes, last_row_id: Number(res.lastInsertRowid) },
        } as unknown as D1Result<T>;
      },
      all: async <T = Record<string, unknown>>(): Promise<D1Result<T>> => {
        const rows = sqlite.query(sql).all(...(bound as never[])) as T[];
        return {
          success: true,
          results: rows,
          meta: {},
        } as unknown as D1Result<T>;
      },
      raw: async () => [],
    };
    return stmt as unknown as D1PreparedStatement & { __isRead: boolean };
  };

  return {
    prepare: (sql: string) => makeStmt(sql),
    batch: async <T = unknown>(stmts: D1PreparedStatement[]) => {
      const out: D1Result<T>[] = [];
      for (const s of stmts) {
        const tagged = s as D1PreparedStatement & { __isRead?: boolean };
        if (tagged.__isRead) {
          out.push(await tagged.all<T>());
        } else {
          out.push(await tagged.run<T>());
        }
      }
      return out;
    },
    exec: async (sql: string) => {
      sqlite.exec(sql);
      return { count: 1, duration: 1 };
    },
    withSession: () => {
      throw new Error('Not needed');
    },
    dump: async () => new ArrayBuffer(0),
  } as unknown as D1Database;
}

const dummyCtx = {
  waitUntil: () => {},
  passThroughOnException: () => {},
} as unknown as ExecutionContext;

describe('Spotify History JSON Parser & Cross-Format Deduplication', () => {
  test('parses both Account Data and Extended Streaming History formats and merges overlaps', () => {
    const accountDataJson = JSON.stringify([
      {
        endTime: '2026-12-05 18:40',
        artistName: 'The Weeknd',
        trackName: 'Timeless',
        msPlayed: 256000,
      },
      {
        endTime: '2026-12-05 18:41',
        artistName: 'Skip Artist',
        trackName: 'Accidental Tap',
        msPlayed: 1500, // < 5s should be filtered out
      },
    ]);

    const extendedJson = JSON.stringify([
      {
        ts: '2026-12-05T18:40:37Z',
        ms_played: 256000,
        master_metadata_track_name: 'Timeless',
        master_metadata_album_artist_name: 'The Weeknd',
        master_metadata_album_album_name: 'Hurry Up Tomorrow',
        spotify_track_uri: 'spotify:track:1234567890abcdef',
      },
      {
        ts: '2026-12-06T16:15:00Z',
        ms_played: 210000,
        master_metadata_track_name: 'BIRDS OF A FEATHER',
        master_metadata_album_artist_name: 'Billie Eilish',
        master_metadata_album_album_name: 'HIT ME HARD AND SOFT',
        spotify_track_uri: 'spotify:track:6dOtVTDdiauQNBQEDOtlAB',
      },
    ]);

    const rowsA = parseSpotifyHistoryJson(accountDataJson);
    expect(rowsA).toHaveLength(1);
    expect(rowsA[0].trackName).toBe('Timeless');

    const rowsB = parseSpotifyHistoryJson(extendedJson);
    expect(rowsB).toHaveLength(2);

    // Merging both exports together keeps 2 unique plays and upgrades Timeless with Extended metadata
    const merged = mergeAndSortImportRows([...rowsA, ...rowsB]);
    expect(merged).toHaveLength(2);
    expect(merged[0].albumName).toBe('Hurry Up Tomorrow');
    expect(merged[0].spotifyTrackId).toBe('1234567890abcdef');
    expect(merged[0].playedAt).toBe('2026-12-05T18:40:37.000Z');
  });

  test('/api/import deduplicates sequential Account Data -> Extended History uploads and enriches metadata', async () => {
    const db = createSqliteD1();
    const env: Env = {
      DB: db,
      ASSETS: { fetch: async () => new Response('Not Found', { status: 404 }) } as unknown as Fetcher,
      SESSION_SECRET: 'unit_test_secret_key_for_worker_12345',
    };

    const accountRows = parseSpotifyHistoryJson(
      JSON.stringify([
        {
          endTime: '2026-11-10 21:15',
          artistName: 'Daft Punk',
          trackName: 'Veridis Quo',
          msPlayed: 345000,
        },
      ])
    );

    const res1 = await worker.fetch(
      new Request('http://127.0.0.1:8787/api/import', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'http://127.0.0.1:8787',
        },
        body: JSON.stringify({ rows: accountRows }),
      }),
      env,
      dummyCtx
    );
    const body1 = (await res1.json()) as { inserted: number; skippedOverlap: number };
    expect(body1.inserted).toBe(1);
    expect(body1.skippedOverlap).toBe(0);

    // Later upload of Extended History with exact seconds + album + trackId + 2 back-to-back plays of a 45s skit
    const extendedRows = parseSpotifyHistoryJson(
      JSON.stringify([
        {
          ts: '2026-11-10T21:15:44Z',
          ms_played: 345000,
          master_metadata_track_name: 'Veridis Quo',
          master_metadata_album_artist_name: 'Daft Punk',
          master_metadata_album_album_name: 'Discovery',
          spotify_track_uri: 'spotify:track:2LD2gT7gwAurzdQDQtILds',
        },
        {
          ts: '2026-11-10T22:00:05Z',
          ms_played: 45000,
          master_metadata_track_name: 'Short Interlude',
          master_metadata_album_artist_name: 'Travis Scott',
          master_metadata_album_album_name: 'Astroworld',
          spotify_track_uri: 'spotify:track:shortinterlude1',
        },
        {
          ts: '2026-11-10T22:00:52Z',
          ms_played: 45000,
          master_metadata_track_name: 'Short Interlude',
          master_metadata_album_artist_name: 'Travis Scott',
          master_metadata_album_album_name: 'Astroworld',
          spotify_track_uri: 'spotify:track:shortinterlude1',
        },
      ])
    );

    const res2 = await worker.fetch(
      new Request('http://127.0.0.1:8787/api/import', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'http://127.0.0.1:8787',
        },
        body: JSON.stringify({ rows: extendedRows }),
      }),
      env,
      dummyCtx
    );
    const body2 = (await res2.json()) as { inserted: number; skippedOverlap: number };
    expect(body2.skippedOverlap).toBe(1); // Veridis Quo deduplicated
    expect(body2.inserted).toBe(2); // Both genuine 45s repeat plays preserved

    const stored = await db
      .prepare('SELECT album_name, spotify_track_id FROM plays WHERE track_name = ?')
      .bind('Veridis Quo')
      .first<{ album_name: string | null; spotify_track_id: string | null }>();
    expect(stored?.album_name).toBe('Discovery');
    expect(stored?.spotify_track_id).toBe('2LD2gT7gwAurzdQDQtILds');
  });
});

describe('HMAC Session Signing, CSRF, Static 404s & Disconnect', () => {
  test('signs and verifies session tokens and rejects tampering', async () => {
    const env = { SESSION_SECRET: 'super_secret_unit_test_key_12345' } as Env;
    const token = await signPayload({ uid: 'student_user', exp: Date.now() + 60_000 }, env);
    const verified = await verifyPayload<{ uid: string; exp: number }>(token, env);
    expect(verified?.uid).toBe('student_user');

    const tampered = `${token}x`;
    expect(await verifyPayload(tampered, env)).toBeNull();
  });

  test('returns 404 for missing static assets, blocks cross-origin POSTs, and supports disconnect', async () => {
    const db = createSqliteD1();
    await db
      .prepare(
        `INSERT INTO account (id, spotify_user_id, display_name, refresh_token, created_at_ms)
         VALUES (1, 'owner123', 'Alex', 'refresh_tok', ?)`
      )
      .bind(Date.now())
      .run();

    const env: Env = {
      DB: db,
      ASSETS: {
        fetch: async (req: Request) => {
          const p = new URL(req.url).pathname;
          if (p === '/index.html' || p === '/') {
            return new Response('<!doctype html><html></html>', {
              status: 200,
              headers: { 'Content-Type': 'text/html' },
            });
          }
          return new Response('Not Found', { status: 404 });
        },
      } as unknown as Fetcher,
      SESSION_SECRET: 'super_secret_unit_test_key_12345',
    };

    // Missing JS chunk returns 404 instead of 200 text/html
    const missingAssetRes = await worker.fetch(
      new Request('https://pulse.example.workers.dev/assets/old-bundle.js'),
      env,
      dummyCtx
    );
    expect(missingAssetRes.status).toBe(404);

    // SPA routes (/about and /wrapped) without file extensions return index.html
    const aboutRes = await worker.fetch(
      new Request('https://pulse.example.workers.dev/about'),
      env,
      dummyCtx
    );
    expect(aboutRes.status).toBe(200);

    const spaRes = await worker.fetch(
      new Request('https://pulse.example.workers.dev/wrapped'),
      env,
      dummyCtx
    );
    expect(spaRes.status).toBe(200);

    // Unauthenticated visitor hitting /api/status sees connected=true, authenticated=false, and zero private user/play details
    const visitorStatusRes = await worker.fetch(
      new Request('https://pulse.example.workers.dev/api/status'),
      env,
      dummyCtx
    );
    const visitorStatus = (await visitorStatusRes.json()) as {
      connected: boolean;
      authenticated: boolean;
      user?: unknown;
      totalStoredPlays: number;
    };
    expect(visitorStatus.connected).toBe(true);
    expect(visitorStatus.authenticated).toBe(false);
    expect(visitorStatus.user).toBe(undefined);
    expect(visitorStatus.totalStoredPlays).toBe(0);

    // Cross-origin POST is rejected with 403
    const csrfRes = await worker.fetch(
      new Request('https://pulse.example.workers.dev/api/sync', {
        method: 'POST',
        headers: { Origin: 'https://malicious.example' },
      }),
      env,
      dummyCtx
    );
    expect(csrfRes.status).toBe(403);

    // Authenticated owner can disconnect Spotify account
    const setCookie = await createSessionCookie('owner123', true, env);
    const cookieVal = parseCookies(setCookie.split(';')[0]).pulse_session;
    const discRes = await worker.fetch(
      new Request('https://pulse.example.workers.dev/api/auth/disconnect', {
        method: 'POST',
        headers: {
          Origin: 'https://pulse.example.workers.dev',
          Cookie: `pulse_session=${encodeURIComponent(cookieVal)}`,
        },
      }),
      env,
      dummyCtx
    );
    expect(discRes.status).toBe(200);
    const accAfter = await db.prepare('SELECT * FROM account WHERE id = 1').first();
    expect(accAfter).toBeNull();
  });
});

describe('Stats Engine, Past-Year Heatmap, Correlated Metadata & DST', () => {
  test('aggregates stats, aligns past-year heatmap in month view, and correlates row metadata', async () => {
    const db = createSqliteD1();

    // Play at 2026-12-05T20:30:00Z -> in UTC+5 (+300 min), this is 2026-12-06 01:30 local
    const play1Ms = Date.parse('2026-12-05T20:30:00Z');
    // Play at 2026-12-06T14:00:00Z -> in UTC+5 (+300 min), this is 2026-12-06 19:00 local
    const play2Ms = Date.parse('2026-12-06T14:00:00Z');
    // Past-year play in Nov 2025
    const play2025Ms = Date.parse('2025-11-15T10:00:00Z');

    const insert = db.prepare(
      `INSERT INTO plays (
        played_at, played_at_ms, track_name, artist_name, album_name,
        album_image_url, spotify_track_id, ms_played, source
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'api')`
    );

    await db.batch([
      // Row 1: Single with alphabetically larger album_name ('Z Single') but NO image
      insert.bind(
        '2026-12-05T20:30:00.000Z',
        play1Ms,
        'Timeless',
        'The Weeknd',
        'Z Single',
        null,
        null,
        120_000
      ),
      // Row 2: Album with image + trackId ('A Hurry Up Tomorrow')
      insert.bind(
        '2026-12-05T20:35:00.000Z',
        play1Ms + 300_000,
        'Timeless',
        'The Weeknd',
        'A Hurry Up Tomorrow',
        'https://i.scdn.co/image/hurryup',
        'track_hurry_1',
        120_000
      ),
      insert.bind(
        '2026-12-06T14:00:00.000Z',
        play2Ms,
        'Luther',
        'Kendrick Lamar',
        'GNX',
        'https://i.scdn.co/image/gnx',
        'track_luther_1',
        180_000
      ),
      insert.bind(
        '2025-11-15T10:00:00.000Z',
        play2025Ms,
        'Veridis Quo',
        'Daft Punk',
        'Discovery',
        null,
        null,
        300_000
      ),
    ]);

    const dayStats = await queryStats(db, 'day', '2026-12-06', 300);
    expect(dayStats.summary.totalMinutes).toBe(7); // (120k + 120k + 180k) / 60k = 7 min
    expect(dayStats.summary.totalStreams).toBe(3);
    expect(dayStats.firstPlay?.trackName).toBe('Timeless');
    expect(dayStats.firstPlay?.playedAtMs).toBe(play1Ms);
    expect(dayStats.timeline).toHaveLength(24);
    expect(dayStats.timeline[1].minutes).toBe(4);
    expect(dayStats.timeline[19].minutes).toBe(3);

    // Correlated metadata picks 'A Hurry Up Tomorrow' (the row with artwork + trackId) instead of decoupled MAX('Z Single')
    expect(dayStats.topTracks[0].albumName).toBe('A Hurry Up Tomorrow');
    expect(dayStats.topTracks[0].albumImageUrl).toBe('https://i.scdn.co/image/hurryup');
    expect(dayStats.topTracks[0].spotifyTrackId).toBe('track_hurry_1');

    // Past-year month view (Nov 2025) returns 2025 heatmapYear and 2025 heatmap days
    const pastMonthStats = await queryStats(db, 'month', '2025-11-15', 300);
    expect(pastMonthStats.heatmapYear).toBe(2025);
    expect(pastMonthStats.heatmap).toHaveLength(1);
    expect(pastMonthStats.heatmap[0].date).toBe('2025-11-15');

    // DST IANA timezone resolution (America/New_York: -240 in July EDT, -300 in Dec EST)
    expect(resolveUtcOffsetMinutes('America/New_York', Date.UTC(2026, 6, 15, 12), 0)).toBe(-240);
    expect(resolveUtcOffsetMinutes('America/New_York', Date.UTC(2026, 11, 15, 12), 0)).toBe(-300);
  });

  test('negatively caches 404 oEmbed responses so missing artwork is not refetched', async () => {
    const db = createSqliteD1();
    const originalFetch = globalThis.fetch;
    let fetchCalls = 0;
    globalThis.fetch = (async () => {
      fetchCalls++;
      return new Response('Not Found', { status: 404 });
    }) as unknown as typeof fetch;

    try {
      const res1 = await enrichMissingArtwork(db, ['deleted_track_id']);
      expect(res1).toEqual({});
      expect(fetchCalls).toBe(1);

      // Second call hits 7-day negative cache in track_artwork (0 network fetches!)
      const res2 = await enrichMissingArtwork(db, ['deleted_track_id']);
      expect(res2).toEqual({});
      expect(fetchCalls).toBe(1);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});

describe('Period Navigator Stepping & Current-Period Detection', () => {
  test('treats YYYY-MM-01 as current month/year and snaps forward steps to todayStr', () => {
    const today = '2026-12-07';
    expect(isCurrentOrFuturePeriod('month', '2026-12-01', today)).toBe(true);
    expect(isCurrentOrFuturePeriod('month', '2026-11-01', today)).toBe(false);
    expect(isCurrentOrFuturePeriod('year', '2026-01-01', today)).toBe(true);
    expect(isCurrentOrFuturePeriod('year', '2025-12-01', today)).toBe(false);
    expect(isCurrentOrFuturePeriod('week', '2026-12-07', '2026-12-10')).toBe(true);

    const prevMonth = stepAnchorDate(today, 'month', -1, today);
    expect(prevMonth).toBe('2026-11-01');
    const backToCurrentMonth = stepAnchorDate(prevMonth, 'month', 1, today);
    expect(backToCurrentMonth).toBe(today);
  });
});

import {
  buildDemoComparison,
  buildDemoEntityDetail,
  buildDemoStats,
} from '../src/client/demoData';
import type { EntityDetailResponse, PeriodComparisonResponse } from '../src/shared/types';
import {
  WRAPPED_THEMES,
  buildFunTimeEquivalent,
  buildWrappedShareText,
  buildWrappedStory,
  formatSpacedNumber,
} from '../src/shared/wrapped';

describe('Deep Personal Analytics: Discoveries, Gems, Sessions, Entity Drawer & Compare', () => {
  test('computes NEW discovery badges, forgotten gems, listening sessions, and skip loyalty', async () => {
    const db = createSqliteD1();
    const insert = db.prepare(
      `INSERT INTO plays (
        played_at, played_at_ms, track_name, artist_name, album_name, ms_played, source
      ) VALUES (?, ?, ?, ?, ?, ?, 'import')`
    );

    const augMs = Date.parse('2026-08-10T18:00:00Z'); // > 90 days ago -> Forgotten Gem!
    const novMs = Date.parse('2026-11-12T18:00:00Z'); // Prior month play for The Weeknd
    const decSession1Start = Date.parse('2026-12-05T19:00:00Z'); // Continuous 3-track session in Dec
    const decSession2Start = Date.parse('2026-12-05T22:30:00Z'); // Separate session > 15m later

    await db.batch([
      // 4 plays of Instant Crush back in August 2026 (dormant > 45 days)
      insert.bind('2026-08-10T18:00:00Z', augMs, 'Instant Crush', 'Daft Punk', 'RAM', 330_000),
      insert.bind('2026-08-10T18:06:00Z', augMs + 360_000, 'Instant Crush', 'Daft Punk', 'RAM', 330_000),
      insert.bind('2026-08-11T18:00:00Z', augMs + 86_400_000, 'Instant Crush', 'Daft Punk', 'RAM', 330_000),
      insert.bind('2026-08-12T18:00:00Z', augMs + 172_800_000, 'Instant Crush', 'Daft Punk', 'RAM', 330_000),

      // Familiar artist played in November
      insert.bind('2026-11-12T18:00:00Z', novMs, 'After Hours', 'The Weeknd', 'After Hours', 360_000),
      insert.bind('2026-11-13T18:00:00Z', novMs + 86_400_000, '505', 'Arctic Monkeys', 'FWN', 250_000),

      // December Session 1: 3 consecutive songs (gaps < 15m) + 1 brand-new artist (Magdalena Bay)
      insert.bind('2026-12-05T19:00:00Z', decSession1Start, 'After Hours', 'The Weeknd', 'After Hours', 360_000),
      insert.bind('2026-12-05T19:04:00Z', decSession1Start + 240_000, 'Image', 'Magdalena Bay', 'Imaginal Disk', 212_000),
      insert.bind('2026-12-05T19:08:00Z', decSession1Start + 480_000, 'Image', 'Magdalena Bay', 'Imaginal Disk', 212_000),

      // December Session 2 (3.5 hours later): 1 full play + 2 short skips (<30s)
      insert.bind('2026-12-05T22:30:00Z', decSession2Start, 'After Hours', 'The Weeknd', 'After Hours', 360_000),
      insert.bind('2026-12-05T22:31:00Z', decSession2Start + 60_000, 'Skip Tune', 'Skipper', 'Album X', 12_000),
      insert.bind('2026-12-05T22:31:30Z', decSession2Start + 90_000, 'Skip Tune', 'Skipper', 'Album X', 14_000),
    ]);

    const decStats = await queryStats(db, 'month', '2026-12-06', 300);

    // 1. NEW badges & Discoveries
    const weekndArtist = decStats.topArtists.find((a) => a.artistName === 'The Weeknd');
    const magBayArtist = decStats.topArtists.find((a) => a.artistName === 'Magdalena Bay');
    expect(weekndArtist?.isNew).toBe(false); // Played in Nov
    expect(magBayArtist?.isNew).toBe(true); // First heard in Dec!
    expect(decStats.insights.discoveries.newArtistsCount).toBe(1);
    expect(decStats.insights.discoveries.topNewArtists[0].artistName).toBe('Magdalena Bay');
    expect(decStats.insights.discoveries.topNewArtists[0].firstTrackName).toBe('Image');

    // 2. Forgotten Gems
    expect(decStats.insights.forgottenGems.length).toBeGreaterThanOrEqual(1);
    expect(decStats.insights.forgottenGems[0].trackName).toBe('Instant Crush');
    expect(decStats.insights.forgottenGems[0].totalStreams).toBe(4);

    // 3. Sessions & Marathons
    expect(decStats.insights.sessions.totalSessions).toBe(2);
    expect(decStats.insights.sessions.multiTrackSessions).toBe(1);
    expect(decStats.insights.sessions.marathons[0].streams).toBe(3);
    expect(decStats.insights.sessions.marathons[0].openerTrack).toBe('After Hours');

    // 4. Loyalty & Skips
    expect(decStats.insights.loyalty.windowSkipRatePct).toBeGreaterThan(0);
    expect(decStats.insights.loyalty.unskippable[0].trackName).toBe('After Hours');
    expect(decStats.insights.loyalty.mostSkipped[0].trackName).toBe('Skip Tune');

    // 5. /api/entity Deep-Dive endpoint
    const env: Env = {
      DB: db,
      ASSETS: { fetch: async () => new Response('Not Found', { status: 404 }) } as unknown as Fetcher,
      SESSION_SECRET: 'deep_analytics_test_secret_12345',
    };

    const entityRes = await worker.fetch(
      new Request('http://127.0.0.1:8787/api/entity?kind=artist&name=The%20Weeknd&tzOffset=300'),
      env,
      dummyCtx
    );
    expect(entityRes.status).toBe(200);
    const entity = (await entityRes.json()) as EntityDetailResponse;
    expect(entity.name).toBe('The Weeknd');
    expect(entity.summary.totalStreams).toBe(3); // 1 in Nov + 2 in Dec
    expect(entity.summary.firstTrackName).toBe('After Hours');
    expect(entity.monthlyTimeline).toHaveLength(2); // Nov & Dec 2026
    expect(entity.relatedTracks[0].trackName).toBe('After Hours');
    expect(entity.relatedAlbums[0].albumName).toBe('After Hours');

    // 6. /api/compare Head-to-Head Period Comparison endpoint
    const cmpRes = await worker.fetch(
      new Request(
        'http://127.0.0.1:8787/api/compare?period=month&anchorA=2026-11-15&anchorB=2026-12-06&tzOffset=300'
      ),
      env,
      dummyCtx
    );
    expect(cmpRes.status).toBe(200);
    const cmp = (await cmpRes.json()) as PeriodComparisonResponse;
    expect(cmp.sideA.rangeLabel).toBe('November 2026');
    expect(cmp.sideB.rangeLabel).toBe('December 2026');
    expect(cmp.overlap.sharedArtists).toBe(1); // The Weeknd
    expect(cmp.overlap.newArtistsInB).toBe(1); // Magdalena Bay
    expect(cmp.overlap.droppedArtistsFromA).toBe(1); // Arctic Monkeys
    const magMover = cmp.artistMovers.find((m) => m.name === 'Magdalena Bay');
    expect(magMover?.rankA).toBeNull(); // NEW in December
    expect(cmp.droppedArtists[0].name).toBe('Arctic Monkeys');
  });

  test('Demo Mode supports deep insights, entity drawer, and period comparison', () => {
    const today = new Date().toISOString().slice(0, 10);
    const demoStats = buildDemoStats('month', today);
    expect(demoStats.insights.sessions.totalSessions).toBeGreaterThan(0);
    expect(demoStats.insights.forgottenGems.length).toBeGreaterThan(0);

    const demoArtist = buildDemoEntityDetail({ kind: 'artist', name: 'The Weeknd' });
    expect(demoArtist.summary.totalStreams).toBeGreaterThan(0);
    expect(demoArtist.monthlyTimeline.length).toBeGreaterThan(1);

    const prevMonth = stepAnchorDate(today, 'month', -1, today);
    const demoCmp = buildDemoComparison('month', prevMonth, today);
    expect(demoCmp.artistMovers.length).toBeGreaterThan(0);
    expect(demoCmp.hourlyA).toHaveLength(24);
    expect(demoCmp.hourlyB).toHaveLength(24);
  });
});

describe('Chromatic Editorial Wrapped Hub, Story Engine & Share Text', () => {
  test('builds chromatic hub chapters, first-track chapter, and prunes unsupported slides', () => {
    const today = new Date().toISOString().slice(0, 10);
    const monthStats = buildDemoStats('month', today);
    const monthStory = buildWrappedStory(monthStats);

    expect(monthStory.slides.map((s) => s.id)).toEqual([
      'firstTrack',
      'minutes',
      'status',
      'momentum',
      'tracks',
      'discoveries',
      'albums',
      'zone',
      'artists',
      'share',
    ]);
    expect(monthStory.hubChapters).toHaveLength(9);
    expect(monthStory.firstTrackPlay).not.toBeNull();
    expect(monthStory.dayparts).toHaveLength(4);
    expect(monthStory.peakWeekday).not.toBeNull();
    expect(monthStory.completionRatePct).toBeGreaterThan(0);
    expect(monthStory.completionRatePct).toBeLessThanOrEqual(100);
    expect(Object.keys(WRAPPED_THEMES)).toEqual(['coral', 'lime', 'periwinkle', 'cyan']);
    expect(formatSpacedNumber(7021)).toBe('7 021');

    // All-Time mode automatically omits the bounded-window 'discoveries' slide
    const allStats = buildDemoStats('all', today);
    const allStory = buildWrappedStory(allStats);
    expect(allStory.slides.some((s) => s.id === 'discoveries')).toBe(false);
    expect(allStory.slides[allStory.slides.length - 1].id).toBe('share');

    // Sparse dataset without album metadata omits the 'albums' slide cleanly
    const noAlbumStats = {
      ...monthStats,
      topAlbums: [],
    };
    const noAlbumStory = buildWrappedStory(noAlbumStats);
    expect(noAlbumStory.slides.some((s) => s.id === 'albums')).toBe(false);
  });

  test('formats human-scale time equivalents and rich Wrapped text summary', () => {
    expect(buildFunTimeEquivalent(0)).toContain('Hit play');
    expect(buildFunTimeEquivalent(25)).toContain('vinyl LP');
    expect(buildFunTimeEquivalent(180)).toContain('studio albums');
    expect(buildFunTimeEquivalent(1200)).toContain('feature films');
    expect(buildFunTimeEquivalent(5000)).toContain('flights');
    expect(buildFunTimeEquivalent(30000)).toContain('circle the globe');

    const today = new Date().toISOString().slice(0, 10);
    const stats = buildDemoStats('month', today);
    const shareText = buildWrappedShareText(stats, 'Islam');
    expect(shareText).toContain("Islam's Spotify Pulse Wrapped");
    expect(shareText).toContain('#1 Artist:');
    expect(shareText).toContain('#1 Song:');
    expect(shareText).toContain('#1 Album:');
    expect(shareText).toContain('Aura:');
  });
});
