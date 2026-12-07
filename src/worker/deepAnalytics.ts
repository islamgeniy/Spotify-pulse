import type {
  ComparisonSideSummary,
  DeepInsights,
  DiscoveryArtistItem,
  DiscoveryTrackItem,
  DroppedFavoriteItem,
  EntityDetailResponse,
  EntityRef,
  ForgottenGemItem,
  HourlyBucket,
  MarathonSessionItem,
  PeriodComparisonResponse,
  PeriodGranularity,
  RankMoverItem,
  RecentPlayItem,
  SessionOpenerItem,
  TimelineBucket,
  TopAlbumItem,
  TopTrackItem,
  TrackLoyaltyItem,
} from '../shared/types';
import { enrichMissingArtwork } from './spotify';
import { buildPersona, computePeriodWindow, resolveUtcOffsetMinutes } from './stats';

const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH_LONG = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
const DAY_MS = 24 * 60 * 60 * 1000;

function pad2(n: number): string {
  return n < 10 ? `0${n}` : `${n}`;
}

function parseBestMeta<T>(packed: string | null | undefined, fallback: T): T {
  if (!packed) return fallback;
  const sep = packed.indexOf('|');
  if (sep === -1) return fallback;
  try {
    return JSON.parse(packed.slice(sep + 1)) as T;
  } catch {
    return fallback;
  }
}

function parsePackedText(packed: string | null | undefined): string | null {
  if (!packed) return null;
  const sep = packed.indexOf('|');
  return sep === -1 ? null : packed.slice(sep + 1) || null;
}

export function classifySessionVibe(localStartHour: number, minutes: number): string {
  const prefix = minutes >= 120 ? 'Marathon' : 'Session';
  if (localStartHour >= 22 || localStartHour <= 4) return `Late-Night ${prefix}`;
  if (localStartHour >= 5 && localStartHour <= 11) return `Morning ${prefix}`;
  if (localStartHour >= 12 && localStartHour <= 16) return `Afternoon Focus ${prefix}`;
  return `Evening ${prefix}`;
}

export function formatLocalTimeRange(
  startMs: number,
  endMs: number,
  offsetMs: number
): { date: string; windowLabel: string; startHour: number } {
  const s = new Date(startMs + offsetMs);
  const e = new Date(endMs + offsetMs);
  const date = `${s.getUTCFullYear()}-${pad2(s.getUTCMonth() + 1)}-${pad2(s.getUTCDate())}`;
  const startLabel = `${pad2(s.getUTCHours())}:${pad2(s.getUTCMinutes())}`;
  const endLabel = `${pad2(e.getUTCHours())}:${pad2(e.getUTCMinutes())}`;
  return {
    date,
    windowLabel: `${startLabel} – ${endLabel}`,
    startHour: s.getUTCHours(),
  };
}

/**
 * Prepares the 6 D1 statements needed to compute DeepInsights + `isNew` flags
 * inside queryStats's single `db.batch` round-trip.
 */
export function buildDeepInsightStatements(
  db: D1Database,
  period: PeriodGranularity,
  startMs: number,
  endMs: number,
  nowMs: number
): {
  newArtistsStmt: D1PreparedStatement | null;
  newTracksStmt: D1PreparedStatement | null;
  forgottenStmt: D1PreparedStatement;
  sessionsStmt: D1PreparedStatement;
  openersStmt: D1PreparedStatement;
  loyaltyStmt: D1PreparedStatement;
} {
  const isBoundedPeriod = period !== 'all' && startMs > 0;

  const newArtistsStmt = isBoundedPeriod
    ? db
        .prepare(
          `WITH window_artists AS (
            SELECT
              artist_name,
              MIN(played_at_ms) AS first_ms,
              SUM(ms_played) AS ms,
              SUM(CASE WHEN ms_played >= 30000 THEN 1 ELSE 0 END) AS streams,
              MAX(
                CAST((CASE WHEN album_image_url IS NOT NULL AND album_image_url != '' THEN 1 ELSE 0 END) AS TEXT) ||
                CAST((1000000000000000 + played_at_ms) AS TEXT) || '|' ||
                json_object('img', album_image_url)
              ) AS best_meta,
              MIN(CAST((1000000000000000 + played_at_ms) AS TEXT) || '|' || track_name) AS first_track
            FROM plays
            WHERE played_at_ms >= ? AND played_at_ms < ? AND ms_played >= 30000
            GROUP BY artist_name
          )
          SELECT artist_name, first_ms, ms, streams, best_meta, first_track
          FROM window_artists wa
          WHERE NOT EXISTS (
            SELECT 1 FROM plays p2
            WHERE p2.artist_name = wa.artist_name
              AND p2.played_at_ms < ?
              AND p2.ms_played >= 30000
          )
          ORDER BY ms DESC`
        )
        .bind(startMs, endMs, startMs)
    : null;

  const newTracksStmt = isBoundedPeriod
    ? db
        .prepare(
          `WITH window_tracks AS (
            SELECT
              track_name,
              artist_name,
              MIN(played_at_ms) AS first_ms,
              SUM(ms_played) AS ms,
              SUM(CASE WHEN ms_played >= 30000 THEN 1 ELSE 0 END) AS streams,
              MAX(
                CAST(
                  (CASE WHEN album_image_url IS NOT NULL AND album_image_url != '' THEN 2 ELSE 0 END) +
                  (CASE WHEN spotify_track_id IS NOT NULL AND spotify_track_id != '' THEN 1 ELSE 0 END)
                  AS TEXT
                ) || CAST((1000000000000000 + played_at_ms) AS TEXT) || '|' ||
                json_object('img', album_image_url, 'tid', spotify_track_id)
              ) AS best_meta
            FROM plays
            WHERE played_at_ms >= ? AND played_at_ms < ? AND ms_played >= 30000
            GROUP BY track_name, artist_name
          )
          SELECT track_name, artist_name, first_ms, ms, streams, best_meta
          FROM window_tracks wt
          WHERE NOT EXISTS (
            SELECT 1 FROM plays p2
            WHERE p2.track_name = wt.track_name
              AND p2.artist_name = wt.artist_name
              AND p2.played_at_ms < ?
              AND p2.ms_played >= 30000
          )
          ORDER BY ms DESC`
        )
        .bind(startMs, endMs, startMs)
    : null;

  const forgottenCutoffMs = nowMs - 45 * DAY_MS;
  const forgottenStmt = db
    .prepare(
      `SELECT
        track_name,
        artist_name,
        COUNT(*) AS streams,
        SUM(ms_played) AS ms,
        MAX(played_at_ms) AS last_ms,
        MAX(
          CAST(
            (CASE WHEN album_image_url IS NOT NULL AND album_image_url != '' THEN 4 ELSE 0 END) +
            (CASE WHEN spotify_track_id IS NOT NULL AND spotify_track_id != '' THEN 2 ELSE 0 END) +
            (CASE WHEN album_name IS NOT NULL AND album_name != '' THEN 1 ELSE 0 END)
            AS TEXT
          ) || CAST((1000000000000000 + played_at_ms) AS TEXT) || '|' ||
          json_object('album', album_name, 'img', album_image_url, 'tid', spotify_track_id)
        ) AS best_meta
      FROM plays
      WHERE ms_played >= 30000
      GROUP BY track_name, artist_name
      HAVING COUNT(*) >= 3 AND MAX(played_at_ms) < ?
      ORDER BY streams DESC, ms DESC
      LIMIT 8`
    )
    .bind(forgottenCutoffMs);

  const sessionCteSql = `
    WITH ordered AS (
      SELECT
        id,
        played_at_ms,
        ms_played,
        track_name,
        artist_name,
        album_image_url,
        CASE
          WHEN LAG(played_at_ms) OVER (ORDER BY played_at_ms ASC, id ASC) IS NULL THEN 1
          WHEN (played_at_ms - CASE WHEN ms_played > 0 AND ms_played < 3600000 THEN ms_played ELSE 0 END)
               - LAG(played_at_ms) OVER (ORDER BY played_at_ms ASC, id ASC) > 900000 THEN 1
          ELSE 0
        END AS is_new_session
      FROM plays
      WHERE played_at_ms >= ? AND played_at_ms < ? AND ms_played >= 30000
    ),
    tagged AS (
      SELECT
        id,
        played_at_ms,
        ms_played,
        track_name,
        artist_name,
        album_image_url,
        is_new_session,
        SUM(is_new_session) OVER (ORDER BY played_at_ms ASC, id ASC) AS session_id
      FROM ordered
    ),
    sessions AS (
      SELECT
        session_id,
        MIN(played_at_ms - CASE WHEN ms_played > 0 AND ms_played < 3600000 THEN ms_played ELSE 0 END) AS start_ms,
        MAX(played_at_ms) AS end_ms,
        SUM(ms_played) AS total_ms,
        COUNT(*) AS streams,
        MAX(CASE WHEN is_new_session = 1 THEN track_name END) AS opener_track,
        MAX(CASE WHEN is_new_session = 1 THEN artist_name END) AS opener_artist,
        MAX(CASE WHEN is_new_session = 1 THEN album_image_url END) AS opener_img
      FROM tagged
      GROUP BY session_id
    )`;

  const sessionsStmt = db
    .prepare(
      `${sessionCteSql}
      SELECT
        start_ms,
        end_ms,
        total_ms,
        streams,
        opener_track,
        opener_artist,
        COUNT(*) OVER () AS total_sessions,
        SUM(CASE WHEN streams >= 2 THEN 1 ELSE 0 END) OVER () AS multi_sessions,
        AVG(total_ms) OVER () AS avg_ms,
        AVG(streams) OVER () AS avg_streams
      FROM sessions
      ORDER BY total_ms DESC
      LIMIT 4`
    )
    .bind(startMs, endMs);

  const openersStmt = db
    .prepare(
      `${sessionCteSql}
      SELECT
        opener_track AS track_name,
        opener_artist AS artist_name,
        MAX(opener_img) AS album_image_url,
        COUNT(*) AS opened_count
      FROM sessions
      WHERE streams >= 2 AND opener_track IS NOT NULL
      GROUP BY opener_track, opener_artist
      ORDER BY opened_count DESC, SUM(total_ms) DESC
      LIMIT 4`
    )
    .bind(startMs, endMs);

  const loyaltyStmt = db
    .prepare(
      `SELECT
        track_name,
        artist_name,
        COUNT(*) AS attempts,
        SUM(CASE WHEN ms_played >= 30000 THEN 1 ELSE 0 END) AS full_streams,
        SUM(CASE WHEN ms_played < 30000 THEN 1 ELSE 0 END) AS short_skips,
        SUM(ms_played) AS sum_ms,
        MAX(ms_played) AS max_ms,
        MAX(album_image_url) AS album_image_url
      FROM plays
      WHERE played_at_ms >= ? AND played_at_ms < ?
      GROUP BY track_name, artist_name`
    )
    .bind(startMs, endMs);

  return {
    newArtistsStmt,
    newTracksStmt,
    forgottenStmt,
    sessionsStmt,
    openersStmt,
    loyaltyStmt,
  };
}

export function assembleDeepInsights(opts: {
  totalWindowMs: number;
  offsetMs: number;
  nowMs: number;
  newArtistsRaw: Array<{
    artist_name: string;
    first_ms: number;
    ms: number;
    streams: number;
    best_meta: string | null;
    first_track: string | null;
  }>;
  newTracksRaw: Array<{
    track_name: string;
    artist_name: string;
    first_ms: number;
    ms: number;
    streams: number;
    best_meta: string | null;
  }>;
  forgottenRaw: Array<{
    track_name: string;
    artist_name: string;
    streams: number;
    ms: number;
    last_ms: number;
    best_meta: string | null;
  }>;
  sessionsRaw: Array<{
    start_ms: number;
    end_ms: number;
    total_ms: number;
    streams: number;
    opener_track: string | null;
    opener_artist: string | null;
    total_sessions: number;
    multi_sessions: number;
    avg_ms: number;
    avg_streams: number;
  }>;
  openersRaw: Array<{
    track_name: string;
    artist_name: string;
    album_image_url: string | null;
    opened_count: number;
  }>;
  loyaltyRaw: Array<{
    track_name: string;
    artist_name: string;
    attempts: number;
    full_streams: number;
    short_skips: number;
    sum_ms: number;
    max_ms: number;
    album_image_url: string | null;
  }>;
}): {
  insights: DeepInsights;
  newArtistNames: Set<string>;
  newTrackKeys: Set<string>;
} {
  const newArtistNames = new Set(opts.newArtistsRaw.map((a) => a.artist_name));
  const newTrackKeys = new Set(
    opts.newTracksRaw.map((t) => `${t.track_name}|||${t.artist_name}`)
  );

  const newArtistsMs = opts.newArtistsRaw.reduce((acc, a) => acc + a.ms, 0);
  const newListeningSharePct =
    opts.totalWindowMs > 0 ? Math.min(100, Math.round((newArtistsMs / opts.totalWindowMs) * 100)) : 0;

  const topNewArtists: DiscoveryArtistItem[] = opts.newArtistsRaw.slice(0, 5).map((a) => {
    const meta = parseBestMeta<{ img: string | null }>(a.best_meta, { img: null });
    return {
      artistName: a.artist_name,
      sampleImageUrl: meta.img,
      firstPlayedMs: a.first_ms,
      minutes: Math.round(a.ms / 60_000),
      streams: a.streams,
      firstTrackName: parsePackedText(a.first_track),
    };
  });

  const topNewTracks: DiscoveryTrackItem[] = opts.newTracksRaw.slice(0, 5).map((t) => {
    const meta = parseBestMeta<{ img: string | null; tid: string | null }>(t.best_meta, {
      img: null,
      tid: null,
    });
    return {
      trackName: t.track_name,
      artistName: t.artist_name,
      albumImageUrl: meta.img,
      spotifyTrackId: meta.tid,
      firstPlayedMs: t.first_ms,
      minutes: Math.round(t.ms / 60_000),
      streams: t.streams,
    };
  });

  const forgottenGems: ForgottenGemItem[] = opts.forgottenRaw.map((f) => {
    const meta = parseBestMeta<{
      album: string | null;
      img: string | null;
      tid: string | null;
    }>(f.best_meta, { album: null, img: null, tid: null });
    return {
      trackName: f.track_name,
      artistName: f.artist_name,
      albumName: meta.album,
      albumImageUrl: meta.img,
      spotifyTrackId: meta.tid,
      totalStreams: f.streams,
      totalMinutes: Math.round(f.ms / 60_000),
      lastPlayedMs: f.last_ms,
      daysSinceLastPlay: Math.max(1, Math.floor((opts.nowMs - f.last_ms) / DAY_MS)),
    };
  });

  // Sessions & Marathons
  const firstSession = opts.sessionsRaw[0];
  const totalSessions = firstSession?.total_sessions ?? 0;
  const multiTrackSessions = firstSession?.multi_sessions ?? 0;
  const avgSessionMinutes = firstSession ? Math.round((firstSession.avg_ms || 0) / 60_000) : 0;
  const avgSessionStreams = firstSession ? Number((firstSession.avg_streams || 0).toFixed(1)) : 0;
  const longestSessionMinutes = firstSession ? Math.round((firstSession.total_ms || 0) / 60_000) : 0;

  const marathons: MarathonSessionItem[] = opts.sessionsRaw
    .filter((s) => s.total_ms >= 60_000)
    .map((s) => {
      const mins = Math.round(s.total_ms / 60_000);
      const { date, windowLabel, startHour } = formatLocalTimeRange(
        s.start_ms,
        s.end_ms,
        opts.offsetMs
      );
      return {
        date,
        startMs: s.start_ms,
        endMs: s.end_ms,
        windowLabel,
        vibeLabel: classifySessionVibe(startHour, mins),
        minutes: mins,
        streams: s.streams,
        openerTrack: s.opener_track || 'Unknown Track',
        openerArtist: s.opener_artist || 'Unknown Artist',
      };
    });

  const topOpeners: SessionOpenerItem[] = opts.openersRaw.map((o) => ({
    trackName: o.track_name,
    artistName: o.artist_name,
    albumImageUrl: o.album_image_url,
    openedCount: o.opened_count,
  }));

  // Loyalty & Skip analysis
  let totalAttempts = 0;
  let totalShortSkips = 0;
  let totalFullStreams = 0;
  let repeatFullStreams = 0;

  const loyaltyScored: TrackLoyaltyItem[] = opts.loyaltyRaw.map((l) => {
    totalAttempts += l.attempts;
    totalShortSkips += l.short_skips;
    totalFullStreams += l.full_streams;
    if (l.full_streams >= 2) {
      repeatFullStreams += l.full_streams;
    }
    const denom = l.attempts * Math.max(1, l.max_ms);
    const completionPct = Math.min(100, Math.max(0, Math.round((l.sum_ms / denom) * 100)));
    return {
      trackName: l.track_name,
      artistName: l.artist_name,
      albumImageUrl: l.album_image_url,
      attempts: l.attempts,
      fullStreams: l.full_streams,
      shortSkips: l.short_skips,
      completionPct,
      minutes: Math.round(l.sum_ms / 60_000),
    };
  });

  const windowSkipRatePct =
    totalAttempts > 0 ? Math.round((totalShortSkips / totalAttempts) * 100) : 0;
  const repeatTrackSharePct =
    totalFullStreams > 0 ? Math.round((repeatFullStreams / totalFullStreams) * 100) : 0;

  const unskippable = loyaltyScored
    .filter((t) => t.fullStreams >= 2 && t.completionPct >= 80)
    .sort(
      (a, b) =>
        b.fullStreams - a.fullStreams ||
        b.completionPct - a.completionPct ||
        b.minutes - a.minutes
    )
    .slice(0, 5);

  const mostSkipped = loyaltyScored
    .filter((t) => t.attempts >= 2 && (t.shortSkips >= 1 || t.completionPct < 75))
    .sort(
      (a, b) =>
        b.shortSkips - a.shortSkips ||
        a.completionPct - b.completionPct ||
        b.attempts - a.attempts
    )
    .slice(0, 5);

  return {
    insights: {
      discoveries: {
        newArtistsCount: opts.newArtistsRaw.length,
        newTracksCount: opts.newTracksRaw.length,
        newListeningSharePct,
        topNewArtists,
        topNewTracks,
      },
      forgottenGems,
      sessions: {
        totalSessions,
        multiTrackSessions,
        avgSessionMinutes,
        avgSessionStreams,
        longestSessionMinutes,
        marathons,
        topOpeners,
      },
      loyalty: {
        windowSkipRatePct,
        repeatTrackSharePct,
        unskippable,
        mostSkipped,
      },
    },
    newArtistNames,
    newTrackKeys,
  };
}

/**
 * Queries lifetime Deep-Dive analytics for a specific Artist, Track, or Album
 * in a single batched D1 round-trip.
 */
export async function queryEntityDetail(
  db: D1Database,
  ref: EntityRef,
  tzOffsetMinutes: number,
  timeZone?: string | null
): Promise<EntityDetailResponse> {
  const offsetMin = resolveUtcOffsetMinutes(timeZone, Date.now(), tzOffsetMinutes || 0);
  const offsetMs = offsetMin * 60_000;

  const whereClause =
    ref.kind === 'artist'
      ? 'artist_name = ?'
      : ref.kind === 'track'
        ? ref.artistName
          ? 'track_name = ? AND artist_name = ?'
          : 'track_name = ?'
        : ref.artistName
          ? 'album_name = ? AND artist_name = ?'
          : 'album_name = ?';

  const whereArgs =
    ref.kind === 'artist' || !ref.artistName ? [ref.name] : [ref.name, ref.artistName];

  const summaryStmt = db
    .prepare(
      `SELECT
        COALESCE(SUM(ms_played), 0) AS total_ms,
        COUNT(*) AS attempts,
        COALESCE(SUM(CASE WHEN ms_played >= 30000 THEN 1 ELSE 0 END), 0) AS total_streams,
        COALESCE(SUM(CASE WHEN ms_played < 30000 THEN 1 ELSE 0 END), 0) AS short_skips,
        COALESCE(MAX(ms_played), 0) AS max_ms,
        COUNT(DISTINCT strftime('%Y-%m-%d', (played_at_ms + ?) / 1000, 'unixepoch')) AS active_days,
        MIN(played_at_ms) AS first_ms,
        MAX(played_at_ms) AS last_ms,
        MIN(CAST((1000000000000000 + played_at_ms) AS TEXT) || '|' || track_name) AS first_track,
        MAX(
          CAST(
            (CASE WHEN album_image_url IS NOT NULL AND album_image_url != '' THEN 4 ELSE 0 END) +
            (CASE WHEN spotify_track_id IS NOT NULL AND spotify_track_id != '' THEN 2 ELSE 0 END) +
            (CASE WHEN album_name IS NOT NULL AND album_name != '' THEN 1 ELSE 0 END)
            AS TEXT
          ) || CAST((1000000000000000 + played_at_ms) AS TEXT) || '|' ||
          json_object(
            'artist', artist_name,
            'album', album_name,
            'img', album_image_url,
            'tid', spotify_track_id,
            'aid', spotify_artist_id
          )
        ) AS best_meta
      FROM plays
      WHERE ${whereClause}`
    )
    .bind(offsetMs, ...whereArgs);

  const globalTotalStmt = db.prepare('SELECT COALESCE(SUM(ms_played), 0) AS global_ms FROM plays');

  const rankStmt =
    ref.kind === 'artist'
      ? db
          .prepare(
            `WITH totals AS (
              SELECT artist_name, SUM(ms_played) AS ms FROM plays GROUP BY artist_name
            )
            SELECT 1 + COUNT(*) AS rnk
            FROM totals
            WHERE ms > COALESCE((SELECT ms FROM totals WHERE artist_name = ?), 0)`
          )
          .bind(ref.name)
      : ref.kind === 'track' && ref.artistName
        ? db
            .prepare(
              `WITH totals AS (
                SELECT track_name, artist_name, SUM(ms_played) AS ms
                FROM plays GROUP BY track_name, artist_name
              )
              SELECT 1 + COUNT(*) AS rnk
              FROM totals
              WHERE ms > COALESCE((SELECT ms FROM totals WHERE track_name = ? AND artist_name = ?), 0)`
            )
            .bind(ref.name, ref.artistName)
        : db.prepare('SELECT NULL AS rnk');

  const peakDayStmt = db
    .prepare(
      `SELECT
        strftime('%Y-%m-%d', (played_at_ms + ?) / 1000, 'unixepoch') AS dt,
        SUM(ms_played) AS ms,
        SUM(CASE WHEN ms_played >= 30000 THEN 1 ELSE 0 END) AS streams
      FROM plays
      WHERE ${whereClause}
      GROUP BY dt
      ORDER BY ms DESC
      LIMIT 1`
    )
    .bind(offsetMs, ...whereArgs);

  const monthlyStmt = db
    .prepare(
      `SELECT
        strftime('%Y-%m', (played_at_ms + ?) / 1000, 'unixepoch') AS ym,
        SUM(ms_played) AS ms,
        SUM(CASE WHEN ms_played >= 30000 THEN 1 ELSE 0 END) AS streams
      FROM plays
      WHERE ${whereClause}
      GROUP BY ym
      ORDER BY ym ASC`
    )
    .bind(offsetMs, ...whereArgs);

  const hourlyStmt = db
    .prepare(
      `SELECT
        CAST(strftime('%H', (played_at_ms + ?) / 1000, 'unixepoch') AS INTEGER) AS hr,
        SUM(ms_played) AS ms,
        SUM(CASE WHEN ms_played >= 30000 THEN 1 ELSE 0 END) AS streams
      FROM plays
      WHERE ${whereClause}
      GROUP BY hr`
    )
    .bind(offsetMs, ...whereArgs);

  const relatedTracksStmt =
    ref.kind !== 'track'
      ? db
          .prepare(
            `SELECT
              track_name,
              artist_name,
              MAX(
                CAST(
                  (CASE WHEN album_image_url IS NOT NULL AND album_image_url != '' THEN 4 ELSE 0 END) +
                  (CASE WHEN spotify_track_id IS NOT NULL AND spotify_track_id != '' THEN 2 ELSE 0 END) +
                  (CASE WHEN album_name IS NOT NULL AND album_name != '' THEN 1 ELSE 0 END)
                  AS TEXT
                ) || CAST((1000000000000000 + played_at_ms) AS TEXT) || '|' ||
                json_object('album', album_name, 'img', album_image_url, 'tid', spotify_track_id)
              ) AS best_meta,
              SUM(ms_played) AS ms,
              SUM(CASE WHEN ms_played >= 30000 THEN 1 ELSE 0 END) AS streams
            FROM plays
            WHERE ${whereClause}
            GROUP BY track_name, artist_name
            ORDER BY ms DESC
            LIMIT 15`
          )
          .bind(...whereArgs)
      : db.prepare('SELECT NULL WHERE 0');

  const relatedAlbumsStmt =
    ref.kind === 'artist'
      ? db
          .prepare(
            `SELECT
              album_name,
              artist_name,
              MAX(
                CAST((CASE WHEN album_image_url IS NOT NULL AND album_image_url != '' THEN 1 ELSE 0 END) AS TEXT) ||
                CAST((1000000000000000 + played_at_ms) AS TEXT) || '|' ||
                json_object('img', album_image_url)
              ) AS best_meta,
              SUM(ms_played) AS ms,
              SUM(CASE WHEN ms_played >= 30000 THEN 1 ELSE 0 END) AS streams
            FROM plays
            WHERE artist_name = ? AND album_name IS NOT NULL AND album_name != ''
            GROUP BY album_name, artist_name
            ORDER BY ms DESC
            LIMIT 10`
          )
          .bind(ref.name)
      : db.prepare('SELECT NULL WHERE 0');

  const recentStmt = db
    .prepare(
      `SELECT
        id, played_at, played_at_ms, track_name, artist_name,
        album_name, album_image_url, spotify_track_id, ms_played, source
      FROM plays
      WHERE ${whereClause}
      ORDER BY played_at_ms DESC
      LIMIT 15`
    )
    .bind(...whereArgs);

  const results = await db.batch<Record<string, unknown>>([
    summaryStmt,
    globalTotalStmt,
    rankStmt,
    peakDayStmt,
    monthlyStmt,
    hourlyStmt,
    relatedTracksStmt,
    relatedAlbumsStmt,
    recentStmt,
  ]);

  const sumRow = (results[0].results?.[0] || null) as {
    total_ms: number;
    attempts: number;
    total_streams: number;
    short_skips: number;
    max_ms: number;
    active_days: number;
    first_ms: number | null;
    last_ms: number | null;
    first_track: string | null;
    best_meta: string | null;
  } | null;

  const globalMs =
    ((results[1].results?.[0] as { global_ms?: number } | undefined)?.global_ms ?? 0);
  const rankVal = ((results[2].results?.[0] as { rnk?: number | null } | undefined)?.rnk ?? null);
  const peakRow = (results[3].results?.[0] || null) as {
    dt: string;
    ms: number;
    streams: number;
  } | null;

  const meta = parseBestMeta<{
    artist: string | null;
    album: string | null;
    img: string | null;
    tid: string | null;
    aid: string | null;
  }>(sumRow?.best_meta, {
    artist: ref.artistName || null,
    album: null,
    img: null,
    tid: null,
    aid: null,
  });

  let resolvedImage = meta.img;
  if (!resolvedImage && meta.tid) {
    const art = await enrichMissingArtwork(db, [meta.tid]);
    resolvedImage = art[meta.tid] || null;
  }

  const totalMs = sumRow?.total_ms ?? 0;
  const totalMinutes = Math.round(totalMs / 60_000);
  const attempts = sumRow?.attempts ?? 0;
  const completionPct =
    ref.kind === 'track' && attempts > 0 && (sumRow?.max_ms ?? 0) > 0
      ? Math.min(100, Math.round((totalMs / (attempts * (sumRow?.max_ms ?? 1))) * 100))
      : attempts > 0
        ? Math.round(((sumRow?.total_streams ?? 0) / attempts) * 100)
        : 0;

  // Fill continuous monthly sparkline between first and last active month
  const monthlyRaw = (results[4].results || []) as Array<{
    ym: string;
    ms: number;
    streams: number;
  }>;
  const monthlyTimeline: TimelineBucket[] = [];
  if (monthlyRaw.length > 0) {
    const ymMap = new Map(monthlyRaw.map((r) => [r.ym, r]));
    const [startY, startM] = monthlyRaw[0].ym.split('-').map(Number);
    const [endY, endM] = monthlyRaw[monthlyRaw.length - 1].ym.split('-').map(Number);
    let cy = startY;
    let cm = startM;
    while (cy < endY || (cy === endY && cm <= endM)) {
      const ym = `${cy}-${pad2(cm)}`;
      const hit = ymMap.get(ym);
      const ms = hit?.ms ?? 0;
      monthlyTimeline.push({
        key: ym,
        label: `${MONTH_SHORT[cm - 1]} '${String(cy).slice(2)}`,
        sublabel: `${MONTH_LONG[cm - 1]} ${cy}`,
        minutes: Math.round(ms / 60_000),
        msPlayed: ms,
        streams: hit?.streams ?? 0,
      });
      cm++;
      if (cm > 12) {
        cm = 1;
        cy++;
      }
    }
  }

  const hourlyRaw = (results[5].results || []) as Array<{
    hr: number;
    ms: number;
    streams: number;
  }>;
  const hrMap = new Map(hourlyRaw.map((r) => [r.hr, r]));
  const hourly: HourlyBucket[] = Array.from({ length: 24 }, (_, h) => {
    const r = hrMap.get(h);
    return {
      hour: h,
      minutes: Math.round((r?.ms ?? 0) / 60_000),
      streams: r?.streams ?? 0,
    };
  });

  const peakHour = hourly.reduce((best, cur) => (cur.minutes > best.minutes ? cur : best), hourly[0]);
  const peakHourWindow =
    peakHour && peakHour.minutes > 0
      ? `${pad2(peakHour.hour)}:00 – ${pad2((peakHour.hour + 1) % 24)}:00`
      : '—';

  const relTracksRaw = (results[6].results || []) as Array<{
    track_name: string;
    artist_name: string;
    best_meta: string | null;
    ms: number;
    streams: number;
  }>;
  const relatedTracks: TopTrackItem[] = relTracksRaw.map((t, i) => {
    const tm = parseBestMeta<{ album: string | null; img: string | null; tid: string | null }>(
      t.best_meta,
      { album: null, img: null, tid: null }
    );
    return {
      rank: i + 1,
      trackName: t.track_name,
      artistName: t.artist_name,
      albumName: tm.album,
      albumImageUrl: tm.img || resolvedImage,
      spotifyTrackId: tm.tid,
      msPlayed: t.ms,
      minutes: Math.round(t.ms / 60_000),
      streams: t.streams,
      sharePct: totalMs > 0 ? Number(((t.ms / totalMs) * 100).toFixed(1)) : 0,
    };
  });

  const relAlbumsRaw = (results[7].results || []) as Array<{
    album_name: string;
    artist_name: string;
    best_meta: string | null;
    ms: number;
    streams: number;
  }>;
  const relatedAlbums: TopAlbumItem[] = relAlbumsRaw.map((al, i) => {
    const am = parseBestMeta<{ img: string | null }>(al.best_meta, { img: null });
    return {
      rank: i + 1,
      albumName: al.album_name,
      artistName: al.artist_name,
      albumImageUrl: am.img,
      msPlayed: al.ms,
      minutes: Math.round(al.ms / 60_000),
      streams: al.streams,
      sharePct: totalMs > 0 ? Number(((al.ms / totalMs) * 100).toFixed(1)) : 0,
    };
  });

  const recentRaw = (results[8].results || []) as Array<{
    id: number;
    played_at: string;
    played_at_ms: number;
    track_name: string;
    artist_name: string;
    album_name: string | null;
    album_image_url: string | null;
    spotify_track_id: string | null;
    ms_played: number;
    source: 'api' | 'import';
  }>;
  const recentPlays: RecentPlayItem[] = recentRaw.map((r) => ({
    id: r.id,
    playedAt: r.played_at,
    playedAtMs: r.played_at_ms,
    trackName: r.track_name,
    artistName: r.artist_name,
    albumName: r.album_name,
    albumImageUrl: r.album_image_url || resolvedImage,
    spotifyTrackId: r.spotify_track_id,
    msPlayed: r.ms_played,
    source: r.source,
  }));

  const spotifyUrl =
    ref.kind === 'artist' && meta.aid
      ? `https://open.spotify.com/artist/${meta.aid}`
      : ref.kind === 'track' && meta.tid
        ? `https://open.spotify.com/track/${meta.tid}`
        : null;

  return {
    kind: ref.kind,
    name: ref.name,
    subtitle: ref.kind === 'artist' ? 'Artist Profile' : ref.artistName || meta.artist || null,
    albumName: ref.kind === 'album' ? ref.name : meta.album,
    imageUrl: resolvedImage,
    spotifyUrl,
    summary: {
      totalMs,
      totalMinutes,
      totalHours: Number((totalMs / 3_600_000).toFixed(1)),
      totalStreams: sumRow?.total_streams ?? 0,
      shortSkips: sumRow?.short_skips ?? 0,
      completionPct,
      activeDays: sumRow?.active_days ?? 0,
      allTimeSharePct: globalMs > 0 ? Number(((totalMs / globalMs) * 100).toFixed(1)) : 0,
      allTimeRank: totalMs > 0 ? rankVal : null,
      firstPlayedMs: sumRow?.first_ms ?? null,
      firstTrackName: parsePackedText(sumRow?.first_track),
      lastPlayedMs: sumRow?.last_ms ?? null,
      peakDay: peakRow
        ? {
            date: peakRow.dt,
            minutes: Math.round(peakRow.ms / 60_000),
            streams: peakRow.streams,
          }
        : null,
      peakHourWindow,
    },
    monthlyTimeline,
    hourly,
    relatedTracks,
    relatedAlbums,
    recentPlays,
  };
}

function pctChange(prev: number, next: number): number | null {
  if (prev <= 0) return null;
  return Math.round(((next - prev) / prev) * 100);
}

/**
 * Head-to-Head Period Comparison (e.g. Nov 2026 vs Dec 2026, or 2025 vs 2026)
 * executed in a single D1 `db.batch` round-trip.
 */
export async function queryPeriodComparison(
  db: D1Database,
  period: Exclude<PeriodGranularity, 'all'>,
  anchorA: string,
  anchorB: string,
  tzOffsetMinutes: number,
  timeZone?: string | null
): Promise<PeriodComparisonResponse> {
  const winA = computePeriodWindow(period, anchorA, tzOffsetMinutes, timeZone);
  const winB = computePeriodWindow(period, anchorB, tzOffsetMinutes, timeZone);

  const buildSideStmts = (startMs: number, endMs: number, offsetMs: number) => {
    const sumStmt = db
      .prepare(
        `SELECT
          COALESCE(SUM(ms_played), 0) AS total_ms,
          COALESCE(SUM(CASE WHEN ms_played >= 30000 THEN 1 ELSE 0 END), 0) AS total_streams,
          COUNT(DISTINCT artist_name) AS unique_artists,
          COUNT(DISTINCT track_name || ':::' || artist_name) AS unique_tracks,
          COUNT(DISTINCT strftime('%Y-%m-%d', (played_at_ms + ?) / 1000, 'unixepoch')) AS active_days
        FROM plays
        WHERE played_at_ms >= ? AND played_at_ms < ?`
      )
      .bind(offsetMs, startMs, endMs);

    const hrStmt = db
      .prepare(
        `SELECT
          CAST(strftime('%H', (played_at_ms + ?) / 1000, 'unixepoch') AS INTEGER) AS hr,
          SUM(ms_played) AS ms,
          SUM(CASE WHEN ms_played >= 30000 THEN 1 ELSE 0 END) AS streams
        FROM plays
        WHERE played_at_ms >= ? AND played_at_ms < ?
        GROUP BY hr`
      )
      .bind(offsetMs, startMs, endMs);

    const artistsStmt = db
      .prepare(
        `SELECT
          artist_name,
          SUM(ms_played) AS ms,
          SUM(CASE WHEN ms_played >= 30000 THEN 1 ELSE 0 END) AS streams,
          MAX(album_image_url) AS img
        FROM plays
        WHERE played_at_ms >= ? AND played_at_ms < ? AND ms_played >= 30000
        GROUP BY artist_name
        ORDER BY ms DESC`
      )
      .bind(startMs, endMs);

    const tracksStmt = db
      .prepare(
        `SELECT
          track_name,
          artist_name,
          SUM(ms_played) AS ms,
          SUM(CASE WHEN ms_played >= 30000 THEN 1 ELSE 0 END) AS streams,
          MAX(album_image_url) AS img
        FROM plays
        WHERE played_at_ms >= ? AND played_at_ms < ? AND ms_played >= 30000
        GROUP BY track_name, artist_name
        ORDER BY ms DESC
        LIMIT 60`
      )
      .bind(startMs, endMs);

    return [sumStmt, hrStmt, artistsStmt, tracksStmt];
  };

  const stmtsA = buildSideStmts(winA.startMs, winA.endMs, winA.windowOffsetMs);
  const stmtsB = buildSideStmts(winB.startMs, winB.endMs, winB.windowOffsetMs);
  const results = await db.batch<Record<string, unknown>>([...stmtsA, ...stmtsB]);

  const toHourly = (rows: Array<{ hr: number; ms: number; streams: number }>): HourlyBucket[] => {
    const m = new Map(rows.map((r) => [r.hr, r]));
    return Array.from({ length: 24 }, (_, h) => {
      const r = m.get(h);
      return {
        hour: h,
        minutes: Math.round((r?.ms ?? 0) / 60_000),
        streams: r?.streams ?? 0,
      };
    });
  };

  const sumA = (results[0].results?.[0] || {}) as {
    total_ms?: number;
    total_streams?: number;
    unique_artists?: number;
    unique_tracks?: number;
    active_days?: number;
  };
  const sumB = (results[4].results?.[0] || {}) as {
    total_ms?: number;
    total_streams?: number;
    unique_artists?: number;
    unique_tracks?: number;
    active_days?: number;
  };

  const hourlyA = toHourly(
    (results[1].results || []) as Array<{ hr: number; ms: number; streams: number }>
  );
  const hourlyB = toHourly(
    (results[5].results || []) as Array<{ hr: number; ms: number; streams: number }>
  );

  const minA = Math.round((sumA.total_ms ?? 0) / 60_000);
  const minB = Math.round((sumB.total_ms ?? 0) / 60_000);
  const personaA = buildPersona(hourlyA, minA);
  const personaB = buildPersona(hourlyB, minB);

  const sideA: ComparisonSideSummary = {
    anchor: anchorA,
    rangeLabel: winA.rangeLabel,
    totalMinutes: minA,
    totalHours: Number(((sumA.total_ms ?? 0) / 3_600_000).toFixed(1)),
    totalStreams: sumA.total_streams ?? 0,
    uniqueArtists: sumA.unique_artists ?? 0,
    uniqueTracks: sumA.unique_tracks ?? 0,
    activeDays: sumA.active_days ?? 0,
    avgDailyMinutes: (sumA.active_days ?? 0) > 0 ? Math.round(minA / (sumA.active_days ?? 1)) : 0,
    personaTitle: personaA.title,
    personaBadge: personaA.badge,
    peakWindow: personaA.peakWindow,
  };

  const sideB: ComparisonSideSummary = {
    anchor: anchorB,
    rangeLabel: winB.rangeLabel,
    totalMinutes: minB,
    totalHours: Number(((sumB.total_ms ?? 0) / 3_600_000).toFixed(1)),
    totalStreams: sumB.total_streams ?? 0,
    uniqueArtists: sumB.unique_artists ?? 0,
    uniqueTracks: sumB.unique_tracks ?? 0,
    activeDays: sumB.active_days ?? 0,
    avgDailyMinutes: (sumB.active_days ?? 0) > 0 ? Math.round(minB / (sumB.active_days ?? 1)) : 0,
    personaTitle: personaB.title,
    personaBadge: personaB.badge,
    peakWindow: personaB.peakWindow,
  };

  const artistsA = (results[2].results || []) as Array<{
    artist_name: string;
    ms: number;
    streams: number;
    img: string | null;
  }>;
  const artistsB = (results[6].results || []) as Array<{
    artist_name: string;
    ms: number;
    streams: number;
    img: string | null;
  }>;

  const artistMapA = new Map(artistsA.map((a, idx) => [a.artist_name, { ...a, rank: idx + 1 }]));
  const artistMapB = new Map(artistsB.map((a, idx) => [a.artist_name, { ...a, rank: idx + 1 }]));

  let sharedArtists = 0;
  for (const name of artistMapB.keys()) {
    if (artistMapA.has(name)) sharedArtists++;
  }
  const newArtistsInB = Math.max(0, artistMapB.size - sharedArtists);
  const droppedArtistsFromA = Math.max(0, artistMapA.size - sharedArtists);
  const unionArtists = artistMapA.size + artistMapB.size - sharedArtists;
  const artistOverlapPct = unionArtists > 0 ? Math.round((sharedArtists / unionArtists) * 100) : 0;

  const artistMovers: RankMoverItem[] = artistsB.slice(0, 10).map((b, idx) => {
    const prev = artistMapA.get(b.artist_name);
    const rankB = idx + 1;
    const rankA = prev ? prev.rank : null;
    return {
      name: b.artist_name,
      imageUrl: b.img || prev?.img || null,
      rankB,
      rankA,
      rankDelta: rankA !== null ? rankA - rankB : null,
      minutesB: Math.round(b.ms / 60_000),
      minutesA: prev ? Math.round(prev.ms / 60_000) : 0,
      streamsB: b.streams,
      streamsA: prev?.streams ?? 0,
    };
  });

  const droppedArtists: DroppedFavoriteItem[] = artistsA
    .slice(0, 15)
    .filter((a, idx) => {
      const next = artistMapB.get(a.artist_name);
      return !next || next.rank - (idx + 1) >= 4;
    })
    .slice(0, 5)
    .map((a) => {
      const rankA = artistMapA.get(a.artist_name)!.rank;
      const next = artistMapB.get(a.artist_name);
      return {
        name: a.artist_name,
        imageUrl: a.img || next?.img || null,
        rankA,
        rankB: next ? next.rank : null,
        minutesA: Math.round(a.ms / 60_000),
        minutesB: next ? Math.round(next.ms / 60_000) : 0,
        streamsA: a.streams,
      };
    });

  const tracksA = (results[3].results || []) as Array<{
    track_name: string;
    artist_name: string;
    ms: number;
    streams: number;
    img: string | null;
  }>;
  const tracksB = (results[7].results || []) as Array<{
    track_name: string;
    artist_name: string;
    ms: number;
    streams: number;
    img: string | null;
  }>;

  const trackMapA = new Map(
    tracksA.map((t, idx) => [`${t.track_name}|||${t.artist_name}`, { ...t, rank: idx + 1 }])
  );

  const trackMovers: RankMoverItem[] = tracksB.slice(0, 10).map((b, idx) => {
    const key = `${b.track_name}|||${b.artist_name}`;
    const prev = trackMapA.get(key);
    const rankB = idx + 1;
    const rankA = prev ? prev.rank : null;
    return {
      name: b.track_name,
      subtitle: b.artist_name,
      imageUrl: b.img || prev?.img || null,
      rankB,
      rankA,
      rankDelta: rankA !== null ? rankA - rankB : null,
      minutesB: Math.round(b.ms / 60_000),
      minutesA: prev ? Math.round(prev.ms / 60_000) : 0,
      streamsB: b.streams,
      streamsA: prev?.streams ?? 0,
    };
  });

  return {
    period,
    sideA,
    sideB,
    deltas: {
      minutesPct: pctChange(sideA.totalMinutes, sideB.totalMinutes),
      streamsPct: pctChange(sideA.totalStreams, sideB.totalStreams),
      artistsPct: pctChange(sideA.uniqueArtists, sideB.uniqueArtists),
      avgDailyPct: pctChange(sideA.avgDailyMinutes, sideB.avgDailyMinutes),
    },
    overlap: {
      sharedArtists,
      newArtistsInB,
      droppedArtistsFromA,
      artistOverlapPct,
    },
    hourlyA,
    hourlyB,
    artistMovers,
    trackMovers,
    droppedArtists,
  };
}
