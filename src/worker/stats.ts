import type {
  HeatmapDay,
  HourlyBucket,
  ListeningPersona,
  PeriodGranularity,
  RecentPlayItem,
  StatsResponse,
  TimelineBucket,
  TopAlbumItem,
  TopArtistItem,
  TopTrackItem,
  WeekdayBucket,
} from '../shared/types';
import { assembleDeepInsights, buildDeepInsightStatements } from './deepAnalytics';
import { enrichMissingArtwork } from './spotify';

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
const WEEKDAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DAY_MS = 24 * 60 * 60 * 1000;

function pad2(n: number): string {
  return n < 10 ? `0${n}` : `${n}`;
}

function clampOffsetMinutes(min: number): number {
  return Math.max(-840, Math.min(840, Math.trunc(Number.isFinite(min) ? min : 0)));
}

/**
 * Resolves the exact UTC offset (in minutes, east positive) for an IANA timeZone
 * at a given UTC timestamp, accounting for historical Daylight Saving Time.
 * Falls back cleanly to fallbackOffsetMin when timeZone is omitted or invalid.
 */
export function resolveUtcOffsetMinutes(
  timeZone: string | null | undefined,
  refUtcMs: number,
  fallbackOffsetMin: number
): number {
  if (!timeZone || typeof timeZone !== 'string') {
    return fallbackOffsetMin;
  }
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(new Date(refUtcMs));

    let y = 0;
    let m = 0;
    let d = 0;
    let hr = 0;
    let min = 0;
    let sec = 0;
    for (const p of parts) {
      if (p.type === 'year') y = Number(p.value);
      else if (p.type === 'month') m = Number(p.value);
      else if (p.type === 'day') d = Number(p.value);
      else if (p.type === 'hour') hr = Number(p.value) % 24;
      else if (p.type === 'minute') min = Number(p.value);
      else if (p.type === 'second') sec = Number(p.value);
    }
    if (!y || !m || !d) return fallbackOffsetMin;
    const asUtcMs = Date.UTC(y, m - 1, d, hr, min, sec);
    const roundedRef = Math.floor(refUtcMs / 1000) * 1000;
    return clampOffsetMinutes(Math.round((asUtcMs - roundedRef) / 60_000));
  } catch {
    return fallbackOffsetMin;
  }
}

function localMidnightToUtcMs(
  y: number,
  m: number,
  d: number,
  fallbackOffsetMin: number,
  timeZone?: string | null
): number {
  const approxNoonUtc = Date.UTC(y, m - 1, d, 12, 0, 0) - fallbackOffsetMin * 60_000;
  const off1 = resolveUtcOffsetMinutes(timeZone, approxNoonUtc, fallbackOffsetMin);
  const guessMidnightUtc = Date.UTC(y, m - 1, d) - off1 * 60_000;
  const off2 = resolveUtcOffsetMinutes(timeZone, guessMidnightUtc, fallbackOffsetMin);
  return Date.UTC(y, m - 1, d) - off2 * 60_000;
}

function parseAnchorYMD(
  anchor: string | null,
  nowOffsetMs: number
): { y: number; m: number; d: number } {
  if (anchor && /^\d{4}-\d{2}-\d{2}$/.test(anchor)) {
    const [ys, ms, ds] = anchor.split('-');
    const y = Number(ys);
    const m = Number(ms);
    const d = Number(ds);
    if (y >= 2000 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return { y, m, d };
    }
  }
  const localNow = new Date(Date.now() + nowOffsetMs);
  return {
    y: localNow.getUTCFullYear(),
    m: localNow.getUTCMonth() + 1,
    d: localNow.getUTCDate(),
  };
}

export interface PeriodWindow {
  startMs: number;
  endMs: number;
  prevStartMs: number | null;
  prevEndMs: number | null;
  rangeLabel: string;
  year: number;
  month: number;
  day: number;
  heatmapYear: number;
  windowOffsetMs: number;
}

export function computePeriodWindow(
  period: PeriodGranularity,
  anchor: string | null,
  fallbackOffsetMin: number,
  timeZone?: string | null
): PeriodWindow {
  return computeWindow(period, anchor, clampOffsetMinutes(fallbackOffsetMin || 0), timeZone);
}

function computeWindow(
  period: PeriodGranularity,
  anchor: string | null,
  fallbackOffsetMin: number,
  timeZone?: string | null
): PeriodWindow {
  const nowOffsetMin = resolveUtcOffsetMinutes(timeZone, Date.now(), fallbackOffsetMin);
  const nowOffsetMs = nowOffsetMin * 60_000;
  const { y, m, d } = parseAnchorYMD(anchor, nowOffsetMs);
  const currentLocalYear = new Date(Date.now() + nowOffsetMs).getUTCFullYear();

  const anchorMiddayUtc = Date.UTC(y, m - 1, d, 12, 0, 0) - fallbackOffsetMin * 60_000;
  const windowOffsetMin = resolveUtcOffsetMinutes(timeZone, anchorMiddayUtc, fallbackOffsetMin);
  const windowOffsetMs = windowOffsetMin * 60_000;

  if (period === 'day') {
    const startMs = localMidnightToUtcMs(y, m, d, fallbackOffsetMin, timeZone);
    const endMs = localMidnightToUtcMs(y, m, d + 1, fallbackOffsetMin, timeZone);
    const prevStartMs = localMidnightToUtcMs(y, m, d - 1, fallbackOffsetMin, timeZone);
    const dow = WEEKDAY_LABELS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
    return {
      startMs,
      endMs,
      prevStartMs,
      prevEndMs: startMs,
      rangeLabel: `${dow}, ${MONTH_SHORT[m - 1]} ${d}, ${y}`,
      year: y,
      month: m,
      day: d,
      heatmapYear: y,
      windowOffsetMs,
    };
  }

  if (period === 'week') {
    // ISO week starting Monday
    const anchorUtc = new Date(Date.UTC(y, m - 1, d));
    const dow = anchorUtc.getUTCDay(); // 0=Sun..6=Sat
    const diffToMon = dow === 0 ? -6 : 1 - dow;
    const monUtcMs = Date.UTC(y, m - 1, d + diffToMon);
    const sunUtcMs = monUtcMs + 6 * DAY_MS;
    const monDate = new Date(monUtcMs);
    const sunDate = new Date(sunUtcMs);

    const startMs = localMidnightToUtcMs(
      monDate.getUTCFullYear(),
      monDate.getUTCMonth() + 1,
      monDate.getUTCDate(),
      fallbackOffsetMin,
      timeZone
    );
    const endMs = localMidnightToUtcMs(
      monDate.getUTCFullYear(),
      monDate.getUTCMonth() + 1,
      monDate.getUTCDate() + 7,
      fallbackOffsetMin,
      timeZone
    );
    const prevStartMs = localMidnightToUtcMs(
      monDate.getUTCFullYear(),
      monDate.getUTCMonth() + 1,
      monDate.getUTCDate() - 7,
      fallbackOffsetMin,
      timeZone
    );

    const sameMonth = monDate.getUTCMonth() === sunDate.getUTCMonth();
    const sameYear = monDate.getUTCFullYear() === sunDate.getUTCFullYear();
    const rangeLabel = sameMonth
      ? `${MONTH_SHORT[monDate.getUTCMonth()]} ${monDate.getUTCDate()}–${sunDate.getUTCDate()}, ${sunDate.getUTCFullYear()}`
      : sameYear
        ? `${MONTH_SHORT[monDate.getUTCMonth()]} ${monDate.getUTCDate()} – ${MONTH_SHORT[sunDate.getUTCMonth()]} ${sunDate.getUTCDate()}, ${sunDate.getUTCFullYear()}`
        : `${MONTH_SHORT[monDate.getUTCMonth()]} ${monDate.getUTCDate()}, ${monDate.getUTCFullYear()} – ${MONTH_SHORT[sunDate.getUTCMonth()]} ${sunDate.getUTCDate()}, ${sunDate.getUTCFullYear()}`;

    return {
      startMs,
      endMs,
      prevStartMs,
      prevEndMs: startMs,
      rangeLabel,
      year: monDate.getUTCFullYear(),
      month: monDate.getUTCMonth() + 1,
      day: monDate.getUTCDate(),
      heatmapYear: y,
      windowOffsetMs,
    };
  }

  if (period === 'month') {
    const startMs = localMidnightToUtcMs(y, m, 1, fallbackOffsetMin, timeZone);
    const endMs = localMidnightToUtcMs(y, m + 1, 1, fallbackOffsetMin, timeZone);
    const prevStartMs = localMidnightToUtcMs(y, m - 1, 1, fallbackOffsetMin, timeZone);
    return {
      startMs,
      endMs,
      prevStartMs,
      prevEndMs: startMs,
      rangeLabel: `${MONTH_LONG[m - 1]} ${y}`,
      year: y,
      month: m,
      day: 1,
      heatmapYear: y,
      windowOffsetMs,
    };
  }

  if (period === 'year') {
    const startMs = localMidnightToUtcMs(y, 1, 1, fallbackOffsetMin, timeZone);
    const endMs = localMidnightToUtcMs(y + 1, 1, 1, fallbackOffsetMin, timeZone);
    const prevStartMs = localMidnightToUtcMs(y - 1, 1, 1, fallbackOffsetMin, timeZone);
    return {
      startMs,
      endMs,
      prevStartMs,
      prevEndMs: startMs,
      rangeLabel: `${y}`,
      year: y,
      month: 1,
      day: 1,
      heatmapYear: y,
      windowOffsetMs,
    };
  }

  // 'all'
  return {
    startMs: 0,
    endMs: Date.now() + 365 * DAY_MS,
    prevStartMs: null,
    prevEndMs: null,
    rangeLabel: 'All Time',
    year: currentLocalYear,
    month: m,
    day: d,
    heatmapYear: currentLocalYear,
    windowOffsetMs: nowOffsetMs,
  };
}

export function buildPersona(hourly: HourlyBucket[], totalMinutes: number): ListeningPersona {
  if (totalMinutes < 5) {
    return {
      title: 'Ready to Spin',
      badge: 'Quiet Mode',
      description: 'Play some tracks on Spotify or import your history to unlock your listening persona.',
      peakWindow: '—',
    };
  }

  let morning = 0; // 05..11
  let afternoon = 0; // 12..16
  let evening = 0; // 17..21
  let night = 0; // 22..04

  for (const h of hourly) {
    if (h.hour >= 5 && h.hour <= 11) morning += h.minutes;
    else if (h.hour >= 12 && h.hour <= 16) afternoon += h.minutes;
    else if (h.hour >= 17 && h.hour <= 21) evening += h.minutes;
    else night += h.minutes;
  }

  const peakHour = hourly.reduce((best, cur) => (cur.minutes > best.minutes ? cur : best), hourly[0]);
  const peakWindow = `${pad2(peakHour.hour)}:00 – ${pad2((peakHour.hour + 1) % 24)}:00`;

  const buckets = [
    {
      key: 'night',
      val: night,
      title: 'Midnight Frequency',
      badge: 'Night Owl',
      description: 'Your heaviest listening hits after dark—late-night study sessions, coding marathons, and quiet hours.',
    },
    {
      key: 'morning',
      val: morning,
      title: 'Sunrise Starter',
      badge: 'Early Riser',
      description: 'You set the tone early—commutes, coffee, and morning momentum drive most of your streams.',
    },
    {
      key: 'afternoon',
      val: afternoon,
      title: 'Deep Focus Engine',
      badge: 'Daytime Locked-In',
      description: 'Midday is your soundtrack zone—steady afternoon queues powering classes, work, and focus blocks.',
    },
    {
      key: 'evening',
      val: evening,
      title: 'Golden Hour Cruiser',
      badge: 'Evening Unwinder',
      description: 'Your listening peaks as the day winds down—walks home, workouts, and evening decompression.',
    },
  ];

  buckets.sort((a, b) => b.val - a.val);
  const winner = buckets[0];
  return {
    title: winner.title,
    badge: winner.badge,
    description: winner.description,
    peakWindow,
  };
}

function computeStreaksFromDayNums(
  sortedDayNums: number[],
  todayDayNum: number
): {
  currentStreakDays: number;
  longestStreakDays: number;
} {
  if (sortedDayNums.length === 0) {
    return { currentStreakDays: 0, longestStreakDays: 0 };
  }

  let longest = 1;
  let run = 1;
  for (let i = 1; i < sortedDayNums.length; i++) {
    if (sortedDayNums[i] === sortedDayNums[i - 1] + 1) {
      run++;
      if (run > longest) longest = run;
    } else if (sortedDayNums[i] > sortedDayNums[i - 1] + 1) {
      run = 1;
    }
  }

  const numSet = new Set(sortedDayNums);
  let cursor: number | null = numSet.has(todayDayNum)
    ? todayDayNum
    : numSet.has(todayDayNum - 1)
      ? todayDayNum - 1
      : null;

  let current = 0;
  while (cursor !== null && numSet.has(cursor)) {
    current++;
    cursor--;
  }

  return { currentStreakDays: current, longestStreakDays: longest };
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

export async function queryStats(
  db: D1Database,
  period: PeriodGranularity,
  anchor: string | null,
  tzOffsetMinutes: number,
  timeZone?: string | null
): Promise<StatsResponse> {
  const fallbackOffsetMin = clampOffsetMinutes(tzOffsetMinutes || 0);
  const win = computeWindow(period, anchor, fallbackOffsetMin, timeZone);
  const offsetMs = win.windowOffsetMs;
  const nowMs = Date.now();
  const nowOffsetMs = resolveUtcOffsetMinutes(timeZone, nowMs, fallbackOffsetMin) * 60_000;

  let startMs = win.startMs;
  let endMs = win.endMs;
  let rangeLabel = win.rangeLabel;
  const heatmapYear = win.heatmapYear;

  const heatStartMs = localMidnightToUtcMs(heatmapYear, 1, 1, fallbackOffsetMin, timeZone);
  const heatEndMs = localMidnightToUtcMs(heatmapYear + 1, 1, 1, fallbackOffsetMin, timeZone);
  const heatMidOffsetMs =
    resolveUtcOffsetMinutes(timeZone, Date.UTC(heatmapYear, 6, 1), fallbackOffsetMin) * 60_000;

  // Apples-to-apples pace comparison when viewing an in-progress period
  let effectivePrevEndMs = win.prevEndMs;
  if (win.prevStartMs !== null && win.prevEndMs !== null && startMs < nowMs && nowMs < endMs) {
    effectivePrevEndMs = Math.min(win.prevEndMs, win.prevStartMs + (nowMs - startMs));
  }

  // Build all read statements to run in a single D1 batch round-trip
  const summaryStmt = db
    .prepare(
      `SELECT
        COALESCE(SUM(ms_played), 0) AS total_ms,
        COALESCE(SUM(CASE WHEN ms_played >= 30000 THEN 1 ELSE 0 END), 0) AS total_streams,
        COUNT(DISTINCT artist_name) AS unique_artists,
        COUNT(DISTINCT track_name || ':::' || artist_name) AS unique_tracks,
        COUNT(DISTINCT CASE WHEN album_name IS NOT NULL AND album_name != '' THEN album_name || ':::' || artist_name END) AS unique_albums,
        COUNT(DISTINCT strftime('%Y-%m-%d', (played_at_ms + ?) / 1000, 'unixepoch')) AS active_days,
        MIN(played_at_ms) AS min_ms,
        MAX(played_at_ms) AS max_ms
      FROM plays
      WHERE played_at_ms >= ? AND played_at_ms < ?`
    )
    .bind(offsetMs, startMs, endMs);

  const hourlyStmt = db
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

  const weekdayStmt = db
    .prepare(
      `SELECT
        CAST(strftime('%w', (played_at_ms + ?) / 1000, 'unixepoch') AS INTEGER) AS wd,
        SUM(ms_played) AS ms,
        SUM(CASE WHEN ms_played >= 30000 THEN 1 ELSE 0 END) AS streams
      FROM plays
      WHERE played_at_ms >= ? AND played_at_ms < ?
      GROUP BY wd`
    )
    .bind(offsetMs, startMs, endMs);

  const heatStmt = db
    .prepare(
      `SELECT
        strftime('%Y-%m-%d', (played_at_ms + ?) / 1000, 'unixepoch') AS dt,
        SUM(ms_played) AS ms,
        SUM(CASE WHEN ms_played >= 30000 THEN 1 ELSE 0 END) AS streams
      FROM plays
      WHERE played_at_ms >= ? AND played_at_ms < ?
      GROUP BY dt
      ORDER BY dt ASC`
    )
    .bind(heatMidOffsetMs, heatStartMs, heatEndMs);

  // Covering-index friendly integer day scan (avoids full row fetch + strftime on every row)
  const streakStmt = db
    .prepare(
      `SELECT DISTINCT CAST((played_at_ms + ?) / 86400000 AS INTEGER) AS day_num
       FROM plays
       WHERE played_at_ms >= 0 AND ms_played >= 30000
       ORDER BY day_num ASC`
    )
    .bind(nowOffsetMs);

  // Correlated metadata ranking ensures album_name, album_image_url, and spotify_track_id come from the same row
  const topTracksStmt = db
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
      WHERE played_at_ms >= ? AND played_at_ms < ?
      GROUP BY track_name, artist_name
      ORDER BY ms DESC
      LIMIT 15`
    )
    .bind(startMs, endMs);

  const topArtistsStmt = db
    .prepare(
      `SELECT
        artist_name,
        MAX(
          CAST(
            (CASE WHEN album_image_url IS NOT NULL AND album_image_url != '' THEN 2 ELSE 0 END) +
            (CASE WHEN spotify_artist_id IS NOT NULL AND spotify_artist_id != '' THEN 1 ELSE 0 END)
            AS TEXT
          ) || CAST((1000000000000000 + played_at_ms) AS TEXT) || '|' ||
          json_object('aid', spotify_artist_id, 'img', album_image_url)
        ) AS best_meta,
        SUM(ms_played) AS ms,
        SUM(CASE WHEN ms_played >= 30000 THEN 1 ELSE 0 END) AS streams,
        COUNT(DISTINCT track_name) AS unique_tracks
      FROM plays
      WHERE played_at_ms >= ? AND played_at_ms < ?
      GROUP BY artist_name
      ORDER BY ms DESC
      LIMIT 15`
    )
    .bind(startMs, endMs);

  const topAlbumsStmt = db
    .prepare(
      `SELECT
        album_name,
        artist_name,
        MAX(
          CAST(
            (CASE WHEN album_image_url IS NOT NULL AND album_image_url != '' THEN 1 ELSE 0 END)
            AS TEXT
          ) || CAST((1000000000000000 + played_at_ms) AS TEXT) || '|' ||
          json_object('img', album_image_url)
        ) AS best_meta,
        SUM(ms_played) AS ms,
        SUM(CASE WHEN ms_played >= 30000 THEN 1 ELSE 0 END) AS streams
      FROM plays
      WHERE played_at_ms >= ? AND played_at_ms < ?
        AND album_name IS NOT NULL AND album_name != ''
      GROUP BY album_name, artist_name
      ORDER BY ms DESC
      LIMIT 10`
    )
    .bind(startMs, endMs);

  const recentStmt = db
    .prepare(
      `SELECT
        id, played_at, played_at_ms, track_name, artist_name,
        album_name, album_image_url, spotify_track_id, ms_played, source
      FROM plays
      WHERE played_at_ms >= ? AND played_at_ms < ?
      ORDER BY played_at_ms DESC
      LIMIT 30`
    )
    .bind(startMs, endMs);

  const firstPlayStmt = db
    .prepare(
      `SELECT
        id, played_at, played_at_ms, track_name, artist_name,
        album_name, album_image_url, spotify_track_id, ms_played, source
      FROM plays
      WHERE played_at_ms >= ? AND played_at_ms < ? AND ms_played >= 30000
      ORDER BY played_at_ms ASC
      LIMIT 1`
    )
    .bind(startMs, endMs);

  let timelineStmt: D1PreparedStatement | null = null;
  if (period === 'week') {
    timelineStmt = db
      .prepare(
        `SELECT
          strftime('%Y-%m-%d', (played_at_ms + ?) / 1000, 'unixepoch') AS dt,
          SUM(ms_played) AS ms,
          SUM(CASE WHEN ms_played >= 30000 THEN 1 ELSE 0 END) AS streams
        FROM plays
        WHERE played_at_ms >= ? AND played_at_ms < ?
        GROUP BY dt`
      )
      .bind(offsetMs, startMs, endMs);
  } else if (period === 'month') {
    timelineStmt = db
      .prepare(
        `SELECT
          CAST(strftime('%d', (played_at_ms + ?) / 1000, 'unixepoch') AS INTEGER) AS dom,
          SUM(ms_played) AS ms,
          SUM(CASE WHEN ms_played >= 30000 THEN 1 ELSE 0 END) AS streams
        FROM plays
        WHERE played_at_ms >= ? AND played_at_ms < ?
        GROUP BY dom`
      )
      .bind(offsetMs, startMs, endMs);
  } else if (period === 'year') {
    timelineStmt = db
      .prepare(
        `SELECT
          CAST(strftime('%m', (played_at_ms + ?) / 1000, 'unixepoch') AS INTEGER) AS mo,
          SUM(ms_played) AS ms,
          SUM(CASE WHEN ms_played >= 30000 THEN 1 ELSE 0 END) AS streams
        FROM plays
        WHERE played_at_ms >= ? AND played_at_ms < ?
        GROUP BY mo`
      )
      .bind(offsetMs, startMs, endMs);
  } else if (period === 'all') {
    timelineStmt = db
      .prepare(
        `SELECT
          strftime('%Y-%m', (played_at_ms + ?) / 1000, 'unixepoch') AS ym,
          SUM(ms_played) AS ms,
          SUM(CASE WHEN ms_played >= 30000 THEN 1 ELSE 0 END) AS streams
        FROM plays
        GROUP BY ym
        ORDER BY ym ASC`
      )
      .bind(offsetMs);
  }

  const prevStmt =
    win.prevStartMs !== null && effectivePrevEndMs !== null
      ? db
          .prepare(
            `SELECT COALESCE(SUM(ms_played), 0) AS prev_ms
             FROM plays WHERE played_at_ms >= ? AND played_at_ms < ?`
          )
          .bind(win.prevStartMs, effectivePrevEndMs)
      : null;

  const batchStmts: D1PreparedStatement[] = [
    summaryStmt,
    hourlyStmt,
    weekdayStmt,
    heatStmt,
    streakStmt,
    topTracksStmt,
    topArtistsStmt,
    topAlbumsStmt,
    recentStmt,
  ];
  const timelineBatchIdx = timelineStmt ? batchStmts.push(timelineStmt) - 1 : -1;
  const prevBatchIdx = prevStmt ? batchStmts.push(prevStmt) - 1 : -1;

  const deepStmts = buildDeepInsightStatements(db, period, startMs, endMs, nowMs);
  const newArtistsIdx = deepStmts.newArtistsStmt ? batchStmts.push(deepStmts.newArtistsStmt) - 1 : -1;
  const newTracksIdx = deepStmts.newTracksStmt ? batchStmts.push(deepStmts.newTracksStmt) - 1 : -1;
  const forgottenIdx = batchStmts.push(deepStmts.forgottenStmt) - 1;
  const sessionsIdx = batchStmts.push(deepStmts.sessionsStmt) - 1;
  const openersIdx = batchStmts.push(deepStmts.openersStmt) - 1;
  const loyaltyIdx = batchStmts.push(deepStmts.loyaltyStmt) - 1;
  const firstPlayIdx = batchStmts.push(firstPlayStmt) - 1;

  const batchResults = await db.batch<Record<string, unknown>>(batchStmts);

  const summaryRow = (batchResults[0].results?.[0] || null) as {
    total_ms: number;
    total_streams: number;
    unique_artists: number;
    unique_tracks: number;
    unique_albums: number;
    active_days: number;
    min_ms: number | null;
    max_ms: number | null;
  } | null;

  if (period === 'all' && summaryRow?.min_ms && summaryRow?.max_ms) {
    startMs = summaryRow.min_ms;
    endMs = summaryRow.max_ms + 1;
    const d1 = new Date(summaryRow.min_ms + offsetMs);
    const d2 = new Date(summaryRow.max_ms + offsetMs);
    rangeLabel = `${MONTH_SHORT[d1.getUTCMonth()]} ${d1.getUTCFullYear()} – ${MONTH_SHORT[d2.getUTCMonth()]} ${d2.getUTCFullYear()}`;
  }

  const totalMs = summaryRow?.total_ms ?? 0;
  const totalMinutes = Math.round(totalMs / 60_000);
  const totalHours = Number((totalMs / 3_600_000).toFixed(1));
  const totalStreams = summaryRow?.total_streams ?? 0;
  const activeDays = summaryRow?.active_days ?? 0;

  let prevPeriodMs: number | null = null;
  let deltaPct: number | null = null;
  if (prevBatchIdx !== -1) {
    const prevRow = (batchResults[prevBatchIdx].results?.[0] || null) as { prev_ms: number } | null;
    prevPeriodMs = prevRow?.prev_ms ?? 0;
    if (prevPeriodMs > 0) {
      deltaPct = Math.round(((totalMs - prevPeriodMs) / prevPeriodMs) * 100);
    }
  }

  // Hourly & Weekday distributions
  const hourlyRaw = (batchResults[1].results || []) as Array<{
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

  const weekdayRaw = (batchResults[2].results || []) as Array<{
    wd: number;
    ms: number;
    streams: number;
  }>;
  const wdMap = new Map(weekdayRaw.map((r) => [r.wd, r]));
  const wdOrder = [1, 2, 3, 4, 5, 6, 0];
  const weekdays: WeekdayBucket[] = wdOrder.map((wd) => {
    const r = wdMap.get(wd);
    return {
      weekday: wd,
      label: WEEKDAY_LABELS[wd],
      minutes: Math.round((r?.ms ?? 0) / 60_000),
      streams: r?.streams ?? 0,
    };
  });

  // Timeline buckets
  const timeline: TimelineBucket[] = [];
  if (period === 'day') {
    for (let h = 0; h < 24; h++) {
      const r = hrMap.get(h);
      const ms = r?.ms ?? 0;
      timeline.push({
        key: `${pad2(h)}:00`,
        label: `${pad2(h)}:00`,
        minutes: Math.round(ms / 60_000),
        msPlayed: ms,
        streams: r?.streams ?? 0,
      });
    }
  } else if (period === 'week') {
    const rows = (batchResults[timelineBatchIdx].results || []) as Array<{
      dt: string;
      ms: number;
      streams: number;
    }>;
    const map = new Map(rows.map((r) => [r.dt, r]));
    for (let i = 0; i < 7; i++) {
      const dUtc = new Date(Date.UTC(win.year, win.month - 1, win.day + i));
      const key = `${dUtc.getUTCFullYear()}-${pad2(dUtc.getUTCMonth() + 1)}-${pad2(dUtc.getUTCDate())}`;
      const r = map.get(key);
      const ms = r?.ms ?? 0;
      timeline.push({
        key,
        label: WEEKDAY_LABELS[dUtc.getUTCDay()],
        sublabel: `${MONTH_SHORT[dUtc.getUTCMonth()]} ${dUtc.getUTCDate()}`,
        minutes: Math.round(ms / 60_000),
        msPlayed: ms,
        streams: r?.streams ?? 0,
      });
    }
  } else if (period === 'month') {
    const rows = (batchResults[timelineBatchIdx].results || []) as Array<{
      dom: number;
      ms: number;
      streams: number;
    }>;
    const map = new Map(rows.map((r) => [r.dom, r]));
    const daysInMonth = new Date(Date.UTC(win.year, win.month, 0)).getUTCDate();
    for (let dom = 1; dom <= daysInMonth; dom++) {
      const r = map.get(dom);
      const ms = r?.ms ?? 0;
      const dow = WEEKDAY_LABELS[new Date(Date.UTC(win.year, win.month - 1, dom)).getUTCDay()];
      timeline.push({
        key: `${win.year}-${pad2(win.month)}-${pad2(dom)}`,
        label: `${dom}`,
        sublabel: `${dow}, ${MONTH_SHORT[win.month - 1]} ${dom}`,
        minutes: Math.round(ms / 60_000),
        msPlayed: ms,
        streams: r?.streams ?? 0,
      });
    }
  } else if (period === 'year') {
    const rows = (batchResults[timelineBatchIdx].results || []) as Array<{
      mo: number;
      ms: number;
      streams: number;
    }>;
    const map = new Map(rows.map((r) => [r.mo, r]));
    for (let mo = 1; mo <= 12; mo++) {
      const r = map.get(mo);
      const ms = r?.ms ?? 0;
      timeline.push({
        key: `${win.year}-${pad2(mo)}`,
        label: MONTH_SHORT[mo - 1],
        sublabel: `${MONTH_LONG[mo - 1]} ${win.year}`,
        minutes: Math.round(ms / 60_000),
        msPlayed: ms,
        streams: r?.streams ?? 0,
      });
    }
  } else {
    const rows = (batchResults[timelineBatchIdx].results || []) as Array<{
      ym: string;
      ms: number;
      streams: number;
    }>;
    for (const r of rows) {
      const [ys, msStr] = r.ym.split('-');
      const moIdx = Number(msStr) - 1;
      timeline.push({
        key: r.ym,
        label: `${MONTH_SHORT[moIdx]} '${ys.slice(2)}`,
        sublabel: `${MONTH_LONG[moIdx]} ${ys}`,
        minutes: Math.round(r.ms / 60_000),
        msPlayed: r.ms,
        streams: r.streams,
      });
    }
  }

  let peakBucketLabel: string | null = null;
  let peakBucketMinutes = 0;
  for (const b of timeline) {
    if (b.minutes > peakBucketMinutes) {
      peakBucketMinutes = b.minutes;
      peakBucketLabel = b.sublabel || b.label;
    }
  }

  // Activity heatmap
  const heatRaw = (batchResults[3].results || []) as Array<{
    dt: string;
    ms: number;
    streams: number;
  }>;
  const heatmap: HeatmapDay[] = heatRaw
    .filter((r) => r.dt.startsWith(`${heatmapYear}-`))
    .map((r) => ({
      date: r.dt,
      minutes: Math.round(r.ms / 60_000),
      streams: r.streams,
    }));

  // Streaks
  const streakRaw = (batchResults[4].results || []) as Array<{ day_num: number }>;
  const todayDayNum = Math.floor((nowMs + nowOffsetMs) / DAY_MS);
  const { currentStreakDays, longestStreakDays } = computeStreaksFromDayNums(
    streakRaw.map((r) => r.day_num),
    todayDayNum
  );

  const { insights, newArtistNames, newTrackKeys } = assembleDeepInsights({
    totalWindowMs: totalMs,
    offsetMs,
    nowMs,
    newArtistsRaw:
      newArtistsIdx !== -1
        ? ((batchResults[newArtistsIdx].results || []) as Parameters<
            typeof assembleDeepInsights
          >[0]['newArtistsRaw'])
        : [],
    newTracksRaw:
      newTracksIdx !== -1
        ? ((batchResults[newTracksIdx].results || []) as Parameters<
            typeof assembleDeepInsights
          >[0]['newTracksRaw'])
        : [],
    forgottenRaw: (batchResults[forgottenIdx].results || []) as Parameters<
      typeof assembleDeepInsights
    >[0]['forgottenRaw'],
    sessionsRaw: (batchResults[sessionsIdx].results || []) as Parameters<
      typeof assembleDeepInsights
    >[0]['sessionsRaw'],
    openersRaw: (batchResults[openersIdx].results || []) as Parameters<
      typeof assembleDeepInsights
    >[0]['openersRaw'],
    loyaltyRaw: (batchResults[loyaltyIdx].results || []) as Parameters<
      typeof assembleDeepInsights
    >[0]['loyaltyRaw'],
  });

  // Top Tracks + Cover Art Enrichment
  const topTracksRows = (batchResults[5].results || []) as Array<{
    track_name: string;
    artist_name: string;
    best_meta: string | null;
    ms: number;
    streams: number;
  }>;

  const parsedTracks = topTracksRows.map((t) => {
    const meta = parseBestMeta<{
      album: string | null;
      img: string | null;
      tid: string | null;
    }>(t.best_meta, { album: null, img: null, tid: null });
    return {
      ...t,
      album_name: meta.album,
      album_image_url: meta.img,
      spotify_track_id: meta.tid,
    };
  });

  const firstPlayRow = ((batchResults[firstPlayIdx]?.results || [])[0] || null) as {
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
  } | null;

  const missingArtIds = parsedTracks
    .filter((t) => !t.album_image_url && t.spotify_track_id)
    .map((t) => t.spotify_track_id as string);
  if (
    firstPlayRow &&
    !firstPlayRow.album_image_url &&
    firstPlayRow.spotify_track_id &&
    !missingArtIds.includes(firstPlayRow.spotify_track_id)
  ) {
    missingArtIds.push(firstPlayRow.spotify_track_id);
  }

  const enrichedArt =
    missingArtIds.length > 0 ? await enrichMissingArtwork(db, missingArtIds) : {};

  const enrichedByArtist = new Map<string, string>();
  const enrichedByAlbum = new Map<string, string>();

  const topTracks: TopTrackItem[] = parsedTracks.map((t, idx) => {
    const resolvedImg =
      t.album_image_url || (t.spotify_track_id ? enrichedArt[t.spotify_track_id] || null : null);
    if (resolvedImg) {
      if (!enrichedByArtist.has(t.artist_name)) {
        enrichedByArtist.set(t.artist_name, resolvedImg);
      }
      if (t.album_name) {
        const albKey = `${t.album_name}|||${t.artist_name}`;
        if (!enrichedByAlbum.has(albKey)) {
          enrichedByAlbum.set(albKey, resolvedImg);
        }
      }
    }
    return {
      rank: idx + 1,
      trackName: t.track_name,
      artistName: t.artist_name,
      albumName: t.album_name,
      albumImageUrl: resolvedImg,
      spotifyTrackId: t.spotify_track_id,
      msPlayed: t.ms,
      minutes: Math.round(t.ms / 60_000),
      streams: t.streams,
      sharePct: totalMs > 0 ? Number(((t.ms / totalMs) * 100).toFixed(1)) : 0,
      isNew: newTrackKeys.has(`${t.track_name}|||${t.artist_name}`),
    };
  });

  const topArtistsRows = (batchResults[6].results || []) as Array<{
    artist_name: string;
    best_meta: string | null;
    ms: number;
    streams: number;
    unique_tracks: number;
  }>;

  const topArtists: TopArtistItem[] = topArtistsRows.map((a, idx) => {
    const meta = parseBestMeta<{ aid: string | null; img: string | null }>(a.best_meta, {
      aid: null,
      img: null,
    });
    return {
      rank: idx + 1,
      artistName: a.artist_name,
      spotifyArtistId: meta.aid,
      sampleImageUrl: meta.img || enrichedByArtist.get(a.artist_name) || null,
      msPlayed: a.ms,
      minutes: Math.round(a.ms / 60_000),
      streams: a.streams,
      uniqueTracks: a.unique_tracks,
      sharePct: totalMs > 0 ? Number(((a.ms / totalMs) * 100).toFixed(1)) : 0,
      isNew: newArtistNames.has(a.artist_name),
    };
  });

  const topAlbumsRows = (batchResults[7].results || []) as Array<{
    album_name: string;
    artist_name: string;
    best_meta: string | null;
    ms: number;
    streams: number;
  }>;

  const topAlbums: TopAlbumItem[] = topAlbumsRows.map((al, idx) => {
    const meta = parseBestMeta<{ img: string | null }>(al.best_meta, { img: null });
    return {
      rank: idx + 1,
      albumName: al.album_name,
      artistName: al.artist_name,
      albumImageUrl:
        meta.img || enrichedByAlbum.get(`${al.album_name}|||${al.artist_name}`) || null,
      msPlayed: al.ms,
      minutes: Math.round(al.ms / 60_000),
      streams: al.streams,
      sharePct: totalMs > 0 ? Number(((al.ms / totalMs) * 100).toFixed(1)) : 0,
    };
  });

  const recentRows = (batchResults[8].results || []) as Array<{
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

  const recentPlays: RecentPlayItem[] = recentRows.map((r) => ({
    id: r.id,
    playedAt: r.played_at,
    playedAtMs: r.played_at_ms,
    trackName: r.track_name,
    artistName: r.artist_name,
    albumName: r.album_name,
    albumImageUrl:
      r.album_image_url || (r.spotify_track_id ? enrichedArt[r.spotify_track_id] || null : null),
    spotifyTrackId: r.spotify_track_id,
    msPlayed: r.ms_played,
    source: r.source,
  }));

  const firstPlay: RecentPlayItem | null = firstPlayRow
    ? {
        id: firstPlayRow.id,
        playedAt: firstPlayRow.played_at,
        playedAtMs: firstPlayRow.played_at_ms,
        trackName: firstPlayRow.track_name,
        artistName: firstPlayRow.artist_name,
        albumName: firstPlayRow.album_name,
        albumImageUrl:
          firstPlayRow.album_image_url ||
          (firstPlayRow.spotify_track_id ? enrichedArt[firstPlayRow.spotify_track_id] || null : null),
        spotifyTrackId: firstPlayRow.spotify_track_id,
        msPlayed: firstPlayRow.ms_played,
        source: firstPlayRow.source,
      }
    : null;

  const avgDailyMinutes = activeDays > 0 ? Math.round(totalMinutes / activeDays) : 0;

  return {
    period,
    rangeLabel,
    startMs,
    endMs,
    heatmapYear,
    summary: {
      totalMs,
      totalMinutes,
      totalHours,
      totalStreams,
      uniqueArtists: summaryRow?.unique_artists ?? 0,
      uniqueTracks: summaryRow?.unique_tracks ?? 0,
      uniqueAlbums: summaryRow?.unique_albums ?? 0,
      activeDays,
      avgDailyMinutes,
      prevPeriodMs,
      deltaPct,
      currentStreakDays,
      longestStreakDays,
      peakBucketLabel,
      peakBucketMinutes,
    },
    persona: buildPersona(hourly, totalMinutes),
    timeline,
    hourly,
    weekdays,
    heatmap,
    topTracks,
    topArtists,
    topAlbums,
    recentPlays,
    firstPlay,
    insights,
  };
}
