import type {
  ComparisonSideSummary,
  DeepInsights,
  DroppedFavoriteItem,
  EntityDetailResponse,
  EntityRef,
  HeatmapDay,
  HourlyBucket,
  ListeningPersona,
  MarathonSessionItem,
  PeriodComparisonResponse,
  PeriodGranularity,
  RankMoverItem,
  RecentPlayItem,
  StatsResponse,
  TimelineBucket,
  TopAlbumItem,
  TopArtistItem,
  TopTrackItem,
  TrackLoyaltyItem,
  WeekdayBucket,
} from '../shared/types';

interface DemoCatalogTrack {
  trackName: string;
  artistName: string;
  albumName: string;
  durationMs: number;
  maxDaysAgo?: number; // Simulates recent discoveries
  minDaysAgo?: number; // Simulates forgotten gems
  skipChance?: number; // Simulates occasional early skips
}

const DEMO_CATALOG: DemoCatalogTrack[] = [
  { trackName: 'Timeless', artistName: 'The Weeknd', albumName: 'Hurry Up Tomorrow', durationMs: 256000 },
  { trackName: 'Luther', artistName: 'Kendrick Lamar', albumName: 'GNX', durationMs: 177000, maxDaysAgo: 24 },
  { trackName: 'BIRDS OF A FEATHER', artistName: 'Billie Eilish', albumName: 'HIT ME HARD AND SOFT', durationMs: 210000 },
  { trackName: 'No Pole', artistName: 'Don Toliver', albumName: 'Hardstone Psycho', durationMs: 187000, maxDaysAgo: 20 },
  { trackName: 'Let It Happen', artistName: 'Tame Impala', albumName: 'Currents', durationMs: 467000 },
  { trackName: 'Nights', artistName: 'Frank Ocean', albumName: 'Blonde', durationMs: 307000 },
  { trackName: '505', artistName: 'Arctic Monkeys', albumName: 'Favourite Worst Nightmare', durationMs: 253000 },
  { trackName: 'After Hours', artistName: 'The Weeknd', albumName: 'After Hours', durationMs: 361000 },
  { trackName: 'TV Off', artistName: 'Kendrick Lamar', albumName: 'GNX', durationMs: 220000, maxDaysAgo: 24 },
  { trackName: 'Veridis Quo', artistName: 'Daft Punk', albumName: 'Discovery', durationMs: 345000 },
  { trackName: 'Midnight City', artistName: 'M83', albumName: "Hurry Up, We're Dreaming", durationMs: 243000, minDaysAgo: 68 },
  { trackName: 'WILDFLOWER', artistName: 'Billie Eilish', albumName: 'HIT ME HARD AND SOFT', durationMs: 261000 },
  { trackName: 'sdp interlude', artistName: 'Travis Scott', albumName: 'Birds in the Trap Sing McKnight', durationMs: 191000, skipChance: 0.34 },
  { trackName: 'Borderline', artistName: 'Tame Impala', albumName: 'The Slow Rush', durationMs: 237000, skipChance: 0.28 },
  { trackName: 'Instant Crush', artistName: 'Daft Punk', albumName: 'Random Access Memories', durationMs: 337000, minDaysAgo: 82 },
  {
    trackName: 'Image',
    artistName: 'Magdalena Bay',
    albumName: 'Imaginal Disk',
    durationMs: 212000,
    maxDaysAgo: Math.max(0, Math.min(4, new Date().getDate() - 1)),
  },
];

const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH_LONG = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DAY_MS = 24 * 60 * 60 * 1000;

function pad2(n: number): string {
  return n < 10 ? `0${n}` : `${n}`;
}

function seededRand(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

let cachedPlays: RecentPlayItem[] | null = null;

function getDemoPlays(): RecentPlayItem[] {
  if (cachedPlays) return cachedPlays;
  const rand = seededRand(20261206);
  const now = Date.now();
  const today = new Date(now);
  const plays: RecentPlayItem[] = [];
  let idCounter = 1;

  const hourWeights = [
    2, 1, 0, 0, 0, 0, 1, 3, 5, 5, 4, 4,
    5, 6, 7, 6, 6, 7, 8, 8, 9, 10, 9, 6,
  ];
  const totalWeight = hourWeights.reduce((a, b) => a + b, 0);

  // Generate 390 days of realistic session-based student listening history
  for (let daysAgo = 390; daysAgo >= 0; daysAgo--) {
    const dayDate = new Date(today.getFullYear(), today.getMonth(), today.getDate() - daysAgo);
    const skipDay = rand() < 0.08 && daysAgo > 4;
    if (skipDay) continue;

    const availableTracks = DEMO_CATALOG.filter(
      (t) =>
        (t.maxDaysAgo === undefined || daysAgo <= t.maxDaysAgo) &&
        (t.minDaysAgo === undefined || daysAgo >= t.minDaysAgo)
    );
    if (availableTracks.length === 0) continue;

    const isWeekend = dayDate.getDay() === 0 || dayDate.getDay() === 6;
    const numSessions = Math.floor(rand() * 3) + (daysAgo === 0 ? 2 : 1);

    for (let sIdx = 0; sIdx < numSessions; sIdx++) {
      let pick = rand() * totalWeight;
      let startHour = 21;
      for (let h = 0; h < 24; h++) {
        pick -= hourWeights[h];
        if (pick <= 0) {
          startHour = h;
          break;
        }
      }

      const startMin = Math.floor(rand() * 50);
      let cursorMs = new Date(
        dayDate.getFullYear(),
        dayDate.getMonth(),
        dayDate.getDate(),
        startHour,
        startMin,
        Math.floor(rand() * 50)
      ).getTime();

      const tracksInSession =
        Math.floor(rand() * (isWeekend ? 14 : 10)) + (sIdx === 0 ? 4 : 2);

      for (let k = 0; k < tracksInSession; k++) {
        const idx = Math.min(
          availableTracks.length - 1,
          Math.floor(Math.pow(rand(), 1.6) * availableTracks.length)
        );
        const track = availableTracks[idx];
        const isSkipped = Boolean(track.skipChance && rand() < track.skipChance);
        const msPlayed = isSkipped
          ? 12_000 + Math.floor(rand() * 16_000)
          : track.durationMs;

        cursorMs += msPlayed + Math.floor(rand() * 45_000);
        if (cursorMs > now) break;

        plays.push({
          id: idCounter++,
          playedAt: new Date(cursorMs).toISOString(),
          playedAtMs: cursorMs,
          trackName: track.trackName,
          artistName: track.artistName,
          albumName: track.albumName,
          albumImageUrl: null,
          spotifyTrackId: null,
          msPlayed,
          source: isSkipped ? 'import' : 'api',
        });
      }
    }
  }

  plays.sort((a, b) => b.playedAtMs - a.playedAtMs);
  cachedPlays = plays;
  return plays;
}

function computeDemoWindow(period: PeriodGranularity, anchorStr: string) {
  const plays = getDemoPlays();
  const [y, m, d] = anchorStr.split('-').map(Number);

  let start = new Date(y, m - 1, d, 0, 0, 0);
  let end = new Date(y, m - 1, d + 1, 0, 0, 0);
  let prevStart: Date | null = new Date(y, m - 1, d - 1, 0, 0, 0);
  let rangeLabel = '';

  if (period === 'day') {
    rangeLabel = `${WEEKDAYS[start.getDay()]}, ${MONTH_SHORT[m - 1]} ${d}, ${y}`;
  } else if (period === 'week') {
    const dow = start.getDay();
    const diffToMon = dow === 0 ? -6 : 1 - dow;
    start = new Date(y, m - 1, d + diffToMon, 0, 0, 0);
    end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 7, 0, 0, 0);
    prevStart = new Date(start.getFullYear(), start.getMonth(), start.getDate() - 7, 0, 0, 0);
    const sun = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6);
    rangeLabel = `${MONTH_SHORT[start.getMonth()]} ${start.getDate()} – ${MONTH_SHORT[sun.getMonth()]} ${sun.getDate()}, ${sun.getFullYear()}`;
  } else if (period === 'month') {
    start = new Date(y, m - 1, 1, 0, 0, 0);
    end = new Date(y, m, 1, 0, 0, 0);
    prevStart = new Date(y, m - 2, 1, 0, 0, 0);
    rangeLabel = `${MONTH_LONG[m - 1]} ${y}`;
  } else if (period === 'year') {
    start = new Date(y, 0, 1, 0, 0, 0);
    end = new Date(y + 1, 0, 1, 0, 0, 0);
    prevStart = new Date(y - 1, 0, 1, 0, 0, 0);
    rangeLabel = `${y}`;
  } else {
    const earliest = plays[plays.length - 1]?.playedAtMs ?? Date.now();
    const latest = plays[0]?.playedAtMs ?? Date.now();
    start = new Date(earliest);
    end = new Date(latest + 1000);
    prevStart = null;
    rangeLabel = 'All Time (Demo)';
  }

  return { y, m, d, start, end, prevStart, rangeLabel };
}

function buildDemoPersona(hourly: HourlyBucket[], totalMinutes: number): ListeningPersona {
  if (totalMinutes < 5) {
    return {
      title: 'Ready to Spin',
      badge: 'Quiet Mode',
      description: 'Play some tracks on Spotify or import your history to unlock your listening persona.',
      peakWindow: '—',
    };
  }
  const peak = hourly.reduce((best, cur) => (cur.minutes > best.minutes ? cur : best), hourly[0]);
  const peakWindow = `${pad2(peak.hour)}:00 – ${pad2((peak.hour + 1) % 24)}:00`;
  let morning = 0;
  let afternoon = 0;
  let evening = 0;
  let night = 0;
  for (const h of hourly) {
    if (h.hour >= 5 && h.hour <= 11) morning += h.minutes;
    else if (h.hour >= 12 && h.hour <= 16) afternoon += h.minutes;
    else if (h.hour >= 17 && h.hour <= 21) evening += h.minutes;
    else night += h.minutes;
  }
  const buckets = [
    { val: night, title: 'Midnight Frequency', badge: 'Night Owl', description: 'Your heaviest listening hits after dark—late-night study sessions, coding marathons, and quiet hours.' },
    { val: morning, title: 'Sunrise Starter', badge: 'Early Riser', description: 'You set the tone early—commutes, coffee, and morning momentum drive most of your streams.' },
    { val: afternoon, title: 'Deep Focus Engine', badge: 'Daytime Locked-In', description: 'Midday is your soundtrack zone—steady afternoon queues powering classes, work, and focus blocks.' },
    { val: evening, title: 'Golden Hour Cruiser', badge: 'Evening Unwinder', description: 'Your listening peaks as the day winds down—walks home, workouts, and evening decompression.' },
  ].sort((a, b) => b.val - a.val);
  return { ...buckets[0], peakWindow };
}

function classifyVibe(hour: number, mins: number): string {
  const suffix = mins >= 120 ? 'Marathon' : 'Session';
  if (hour >= 22 || hour <= 4) return `Late-Night ${suffix}`;
  if (hour >= 5 && hour <= 11) return `Morning ${suffix}`;
  if (hour >= 12 && hour <= 16) return `Afternoon Focus ${suffix}`;
  return `Evening ${suffix}`;
}

function buildDemoDeepInsights(
  allPlays: RecentPlayItem[],
  windowPlays: RecentPlayItem[],
  period: PeriodGranularity,
  startMs: number,
  totalWindowMs: number
): {
  insights: DeepInsights;
  newArtistSet: Set<string>;
  newTrackSet: Set<string>;
} {
  const nowMs = Date.now();
  const fullAllPlays = allPlays.filter((p) => p.msPlayed >= 30_000);
  const fullWindowPlays = windowPlays.filter((p) => p.msPlayed >= 30_000);

  // First-ever play across entire history
  const firstArtistMs = new Map<string, { ms: number; track: string }>();
  const firstTrackMs = new Map<string, number>();
  for (let i = fullAllPlays.length - 1; i >= 0; i--) {
    const p = fullAllPlays[i];
    if (!firstArtistMs.has(p.artistName)) {
      firstArtistMs.set(p.artistName, { ms: p.playedAtMs, track: p.trackName });
    }
    const tk = `${p.trackName}|||${p.artistName}`;
    if (!firstTrackMs.has(tk)) {
      firstTrackMs.set(tk, p.playedAtMs);
    }
  }

  const newArtistSet = new Set<string>();
  const newTrackSet = new Set<string>();
  const winArtistAgg = new Map<string, { ms: number; streams: number; firstMs: number; firstTrack: string }>();
  const winTrackAgg = new Map<string, { trackName: string; artistName: string; ms: number; streams: number; firstMs: number }>();

  if (period !== 'all') {
    for (const p of fullWindowPlays) {
      const fa = firstArtistMs.get(p.artistName);
      if (fa && fa.ms >= startMs) {
        newArtistSet.add(p.artistName);
        const cur = winArtistAgg.get(p.artistName) || { ms: 0, streams: 0, firstMs: fa.ms, firstTrack: fa.track };
        cur.ms += p.msPlayed;
        cur.streams += 1;
        winArtistAgg.set(p.artistName, cur);
      }
      const tk = `${p.trackName}|||${p.artistName}`;
      const ft = firstTrackMs.get(tk);
      if (ft !== undefined && ft >= startMs) {
        newTrackSet.add(tk);
        const cur = winTrackAgg.get(tk) || { trackName: p.trackName, artistName: p.artistName, ms: 0, streams: 0, firstMs: ft };
        cur.ms += p.msPlayed;
        cur.streams += 1;
        winTrackAgg.set(tk, cur);
      }
    }
  }

  const newArtistsSorted = Array.from(winArtistAgg.entries()).sort((a, b) => b[1].ms - a[1].ms);
  const newTracksSorted = Array.from(winTrackAgg.values()).sort((a, b) => b.ms - a.ms);
  const newArtistsMs = newArtistsSorted.reduce((acc, [, v]) => acc + v.ms, 0);

  // Forgotten gems (last played > 45 days ago, >= 3 streams)
  const gemAgg = new Map<string, { trackName: string; artistName: string; albumName: string | null; streams: number; ms: number; lastMs: number }>();
  for (const p of fullAllPlays) {
    const tk = `${p.trackName}|||${p.artistName}`;
    const cur = gemAgg.get(tk) || {
      trackName: p.trackName,
      artistName: p.artistName,
      albumName: p.albumName,
      streams: 0,
      ms: 0,
      lastMs: 0,
    };
    cur.streams += 1;
    cur.ms += p.msPlayed;
    if (p.playedAtMs > cur.lastMs) cur.lastMs = p.playedAtMs;
    gemAgg.set(tk, cur);
  }
  const forgottenGems = Array.from(gemAgg.values())
    .filter((g) => g.streams >= 3 && g.lastMs < nowMs - 45 * DAY_MS)
    .sort((a, b) => b.streams - a.streams)
    .slice(0, 8)
    .map((g) => ({
      trackName: g.trackName,
      artistName: g.artistName,
      albumName: g.albumName,
      albumImageUrl: null,
      spotifyTrackId: null,
      totalStreams: g.streams,
      totalMinutes: Math.round(g.ms / 60_000),
      lastPlayedMs: g.lastMs,
      daysSinceLastPlay: Math.max(1, Math.floor((nowMs - g.lastMs) / DAY_MS)),
    }));

  // Sessions (chronological, gap <= 15m)
  const asc = [...fullWindowPlays].sort((a, b) => a.playedAtMs - b.playedAtMs);
  interface RawSess {
    startMs: number;
    endMs: number;
    totalMs: number;
    streams: number;
    openerTrack: string;
    openerArtist: string;
  }
  const sessions: RawSess[] = [];
  for (const p of asc) {
    const pStart = p.playedAtMs - p.msPlayed;
    const prev = sessions[sessions.length - 1];
    if (!prev || pStart - prev.endMs > 15 * 60_000) {
      sessions.push({
        startMs: pStart,
        endMs: p.playedAtMs,
        totalMs: p.msPlayed,
        streams: 1,
        openerTrack: p.trackName,
        openerArtist: p.artistName,
      });
    } else {
      prev.endMs = p.playedAtMs;
      prev.totalMs += p.msPlayed;
      prev.streams += 1;
    }
  }

  const openerCounts = new Map<string, { trackName: string; artistName: string; count: number }>();
  for (const s of sessions) {
    if (s.streams < 2) continue;
    const k = `${s.openerTrack}|||${s.openerArtist}`;
    const cur = openerCounts.get(k) || { trackName: s.openerTrack, artistName: s.openerArtist, count: 0 };
    cur.count += 1;
    openerCounts.set(k, cur);
  }

  const marathons: MarathonSessionItem[] = [...sessions]
    .sort((a, b) => b.totalMs - a.totalMs)
    .slice(0, 4)
    .map((s) => {
      const sd = new Date(s.startMs);
      const ed = new Date(s.endMs);
      const mins = Math.round(s.totalMs / 60_000);
      return {
        date: `${sd.getFullYear()}-${pad2(sd.getMonth() + 1)}-${pad2(sd.getDate())}`,
        startMs: s.startMs,
        endMs: s.endMs,
        windowLabel: `${pad2(sd.getHours())}:${pad2(sd.getMinutes())} – ${pad2(ed.getHours())}:${pad2(ed.getMinutes())}`,
        vibeLabel: classifyVibe(sd.getHours(), mins),
        minutes: mins,
        streams: s.streams,
        openerTrack: s.openerTrack,
        openerArtist: s.openerArtist,
      };
    });

  // Loyalty & skips
  const loyMap = new Map<string, { trackName: string; artistName: string; attempts: number; full: number; skips: number; sumMs: number; maxMs: number }>();
  for (const p of windowPlays) {
    const tk = `${p.trackName}|||${p.artistName}`;
    const cur = loyMap.get(tk) || { trackName: p.trackName, artistName: p.artistName, attempts: 0, full: 0, skips: 0, sumMs: 0, maxMs: 0 };
    cur.attempts += 1;
    if (p.msPlayed >= 30_000) cur.full += 1;
    else cur.skips += 1;
    cur.sumMs += p.msPlayed;
    if (p.msPlayed > cur.maxMs) cur.maxMs = p.msPlayed;
    loyMap.set(tk, cur);
  }

  let totalAttempts = 0;
  let totalSkips = 0;
  let totalFull = 0;
  let repeatFull = 0;
  const loyItems: TrackLoyaltyItem[] = Array.from(loyMap.values()).map((l) => {
    totalAttempts += l.attempts;
    totalSkips += l.skips;
    totalFull += l.full;
    if (l.full >= 2) repeatFull += l.full;
    const completionPct = Math.min(100, Math.round((l.sumMs / (l.attempts * Math.max(1, l.maxMs))) * 100));
    return {
      trackName: l.trackName,
      artistName: l.artistName,
      albumImageUrl: null,
      attempts: l.attempts,
      fullStreams: l.full,
      shortSkips: l.skips,
      completionPct,
      minutes: Math.round(l.sumMs / 60_000),
    };
  });

  return {
    insights: {
      discoveries: {
        newArtistsCount: newArtistsSorted.length,
        newTracksCount: newTracksSorted.length,
        newListeningSharePct: totalWindowMs > 0 ? Math.round((newArtistsMs / totalWindowMs) * 100) : 0,
        topNewArtists: newArtistsSorted.slice(0, 5).map(([artistName, v]) => ({
          artistName,
          sampleImageUrl: null,
          firstPlayedMs: v.firstMs,
          minutes: Math.round(v.ms / 60_000),
          streams: v.streams,
          firstTrackName: v.firstTrack,
        })),
        topNewTracks: newTracksSorted.slice(0, 5).map((t) => ({
          trackName: t.trackName,
          artistName: t.artistName,
          albumImageUrl: null,
          spotifyTrackId: null,
          firstPlayedMs: t.firstMs,
          minutes: Math.round(t.ms / 60_000),
          streams: t.streams,
        })),
      },
      forgottenGems,
      sessions: {
        totalSessions: sessions.length,
        multiTrackSessions: sessions.filter((s) => s.streams >= 2).length,
        avgSessionMinutes:
          sessions.length > 0
            ? Math.round(sessions.reduce((a, s) => a + s.totalMs, 0) / sessions.length / 60_000)
            : 0,
        avgSessionStreams:
          sessions.length > 0
            ? Number((sessions.reduce((a, s) => a + s.streams, 0) / sessions.length).toFixed(1))
            : 0,
        longestSessionMinutes: marathons[0]?.minutes ?? 0,
        marathons,
        topOpeners: Array.from(openerCounts.values())
          .sort((a, b) => b.count - a.count)
          .slice(0, 4)
          .map((o) => ({
            trackName: o.trackName,
            artistName: o.artistName,
            albumImageUrl: null,
            openedCount: o.count,
          })),
      },
      loyalty: {
        windowSkipRatePct: totalAttempts > 0 ? Math.round((totalSkips / totalAttempts) * 100) : 0,
        repeatTrackSharePct: totalFull > 0 ? Math.round((repeatFull / totalFull) * 100) : 0,
        unskippable: loyItems
          .filter((t) => t.fullStreams >= 2 && t.completionPct >= 85)
          .sort((a, b) => b.fullStreams - a.fullStreams || b.completionPct - a.completionPct)
          .slice(0, 5),
        mostSkipped: loyItems
          .filter((t) => t.attempts >= 2 && (t.shortSkips >= 1 || t.completionPct < 75))
          .sort((a, b) => b.shortSkips - a.shortSkips || a.completionPct - b.completionPct)
          .slice(0, 5),
      },
    },
    newArtistSet,
    newTrackSet,
  };
}

export function buildDemoStats(
  period: PeriodGranularity,
  anchorStr: string
): StatsResponse {
  const plays = getDemoPlays();
  const { y, m, start, end, prevStart, rangeLabel } = computeDemoWindow(period, anchorStr);

  const startMs = start.getTime();
  const endMs = end.getTime();
  const nowMs = Date.now();
  const windowPlays = plays.filter((p) => p.playedAtMs >= startMs && p.playedAtMs < endMs);
  const fullWindowPlays = windowPlays.filter((p) => p.msPlayed >= 30_000);
  const effectivePrevEndMs =
    prevStart && startMs < nowMs && nowMs < endMs
      ? Math.min(startMs, prevStart.getTime() + (nowMs - startMs))
      : startMs;
  const prevMs = prevStart
    ? plays
        .filter((p) => p.playedAtMs >= prevStart!.getTime() && p.playedAtMs < effectivePrevEndMs)
        .reduce((acc, p) => acc + p.msPlayed, 0)
    : null;

  const totalMs = windowPlays.reduce((acc, p) => acc + p.msPlayed, 0);
  const totalMinutes = Math.round(totalMs / 60_000);
  const totalStreams = fullWindowPlays.length;

  const artistsSet = new Set(windowPlays.map((p) => p.artistName));
  const tracksSet = new Set(windowPlays.map((p) => `${p.trackName}:::${p.artistName}`));
  const albumsSet = new Set(windowPlays.map((p) => `${p.albumName}:::${p.artistName}`));
  const activeDaySet = new Set(
    windowPlays.map((p) => {
      const dt = new Date(p.playedAtMs);
      return `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}-${pad2(dt.getDate())}`;
    })
  );

  // Build timeline
  const timeline: TimelineBucket[] = [];
  if (period === 'day') {
    for (let h = 0; h < 24; h++) {
      const bucketPlays = windowPlays.filter((p) => new Date(p.playedAtMs).getHours() === h);
      const ms = bucketPlays.reduce((a, b) => a + b.msPlayed, 0);
      timeline.push({
        key: `${pad2(h)}:00`,
        label: `${pad2(h)}:00`,
        minutes: Math.round(ms / 60_000),
        msPlayed: ms,
        streams: bucketPlays.filter((p) => p.msPlayed >= 30_000).length,
      });
    }
  } else if (period === 'week') {
    for (let i = 0; i < 7; i++) {
      const dt = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
      const key = `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}-${pad2(dt.getDate())}`;
      const bucketPlays = windowPlays.filter((p) => {
        const pd = new Date(p.playedAtMs);
        return pd.getFullYear() === dt.getFullYear() && pd.getMonth() === dt.getMonth() && pd.getDate() === dt.getDate();
      });
      const ms = bucketPlays.reduce((a, b) => a + b.msPlayed, 0);
      timeline.push({
        key,
        label: WEEKDAYS[dt.getDay()],
        sublabel: `${MONTH_SHORT[dt.getMonth()]} ${dt.getDate()}`,
        minutes: Math.round(ms / 60_000),
        msPlayed: ms,
        streams: bucketPlays.filter((p) => p.msPlayed >= 30_000).length,
      });
    }
  } else if (period === 'month') {
    const dim = new Date(y, m, 0).getDate();
    for (let dom = 1; dom <= dim; dom++) {
      const dt = new Date(y, m - 1, dom);
      const key = `${y}-${pad2(m)}-${pad2(dom)}`;
      const bucketPlays = windowPlays.filter((p) => new Date(p.playedAtMs).getDate() === dom);
      const ms = bucketPlays.reduce((a, b) => a + b.msPlayed, 0);
      timeline.push({
        key,
        label: `${dom}`,
        sublabel: `${WEEKDAYS[dt.getDay()]}, ${MONTH_SHORT[m - 1]} ${dom}`,
        minutes: Math.round(ms / 60_000),
        msPlayed: ms,
        streams: bucketPlays.filter((p) => p.msPlayed >= 30_000).length,
      });
    }
  } else if (period === 'year') {
    for (let mo = 0; mo < 12; mo++) {
      const bucketPlays = windowPlays.filter((p) => new Date(p.playedAtMs).getMonth() === mo);
      const ms = bucketPlays.reduce((a, b) => a + b.msPlayed, 0);
      timeline.push({
        key: `${y}-${pad2(mo + 1)}`,
        label: MONTH_SHORT[mo],
        sublabel: `${MONTH_LONG[mo]} ${y}`,
        minutes: Math.round(ms / 60_000),
        msPlayed: ms,
        streams: bucketPlays.filter((p) => p.msPlayed >= 30_000).length,
      });
    }
  } else {
    const byYm = new Map<string, { ms: number; streams: number }>();
    for (const p of windowPlays) {
      const dt = new Date(p.playedAtMs);
      const ym = `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}`;
      const cur = byYm.get(ym) || { ms: 0, streams: 0 };
      cur.ms += p.msPlayed;
      if (p.msPlayed >= 30_000) cur.streams += 1;
      byYm.set(ym, cur);
    }
    for (const [ym, val] of Array.from(byYm.entries()).sort()) {
      const [ys, msStr] = ym.split('-');
      const moIdx = Number(msStr) - 1;
      timeline.push({
        key: ym,
        label: `${MONTH_SHORT[moIdx]} '${ys.slice(2)}`,
        sublabel: `${MONTH_LONG[moIdx]} ${ys}`,
        minutes: Math.round(val.ms / 60_000),
        msPlayed: val.ms,
        streams: val.streams,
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

  const hourly: HourlyBucket[] = Array.from({ length: 24 }, (_, h) => {
    const hp = windowPlays.filter((p) => new Date(p.playedAtMs).getHours() === h);
    return {
      hour: h,
      minutes: Math.round(hp.reduce((a, b) => a + b.msPlayed, 0) / 60_000),
      streams: hp.filter((p) => p.msPlayed >= 30_000).length,
    };
  });

  const wdOrder = [1, 2, 3, 4, 5, 6, 0];
  const weekdays: WeekdayBucket[] = wdOrder.map((wd) => {
    const wp = windowPlays.filter((p) => new Date(p.playedAtMs).getDay() === wd);
    return {
      weekday: wd,
      label: WEEKDAYS[wd],
      minutes: Math.round(wp.reduce((a, b) => a + b.msPlayed, 0) / 60_000),
      streams: wp.filter((p) => p.msPlayed >= 30_000).length,
    };
  });

  const heatYear = period === 'all' ? new Date().getFullYear() : y;
  const heatMapAgg = new Map<string, { ms: number; streams: number }>();
  for (const p of plays) {
    const dt = new Date(p.playedAtMs);
    if (dt.getFullYear() !== heatYear) continue;
    const key = `${heatYear}-${pad2(dt.getMonth() + 1)}-${pad2(dt.getDate())}`;
    const cur = heatMapAgg.get(key) || { ms: 0, streams: 0 };
    cur.ms += p.msPlayed;
    if (p.msPlayed >= 30_000) cur.streams += 1;
    heatMapAgg.set(key, cur);
  }
  const heatmap: HeatmapDay[] = Array.from(heatMapAgg.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, val]) => ({
      date,
      minutes: Math.round(val.ms / 60_000),
      streams: val.streams,
    }));

  const { insights, newArtistSet, newTrackSet } = buildDemoDeepInsights(
    plays,
    windowPlays,
    period,
    startMs,
    totalMs
  );

  // Top tracks, artists, albums
  const trackAgg = new Map<string, { trackName: string; artistName: string; albumName: string | null; ms: number; streams: number }>();
  const artistAgg = new Map<string, { artistName: string; ms: number; streams: number; tracks: Set<string> }>();
  const albumAgg = new Map<string, { albumName: string; artistName: string; ms: number; streams: number }>();

  for (const p of windowPlays) {
    const isFull = p.msPlayed >= 30_000 ? 1 : 0;
    const tk = `${p.trackName}|||${p.artistName}`;
    const tCur = trackAgg.get(tk) || { trackName: p.trackName, artistName: p.artistName, albumName: p.albumName, ms: 0, streams: 0 };
    tCur.ms += p.msPlayed;
    tCur.streams += isFull;
    trackAgg.set(tk, tCur);

    const aCur = artistAgg.get(p.artistName) || { artistName: p.artistName, ms: 0, streams: 0, tracks: new Set() };
    aCur.ms += p.msPlayed;
    aCur.streams += isFull;
    aCur.tracks.add(p.trackName);
    artistAgg.set(p.artistName, aCur);

    if (p.albumName) {
      const alk = `${p.albumName}|||${p.artistName}`;
      const alCur = albumAgg.get(alk) || { albumName: p.albumName, artistName: p.artistName, ms: 0, streams: 0 };
      alCur.ms += p.msPlayed;
      alCur.streams += isFull;
      albumAgg.set(alk, alCur);
    }
  }

  const topTracks: TopTrackItem[] = Array.from(trackAgg.values())
    .sort((a, b) => b.ms - a.ms)
    .slice(0, 15)
    .map((t, i) => ({
      rank: i + 1,
      trackName: t.trackName,
      artistName: t.artistName,
      albumName: t.albumName,
      albumImageUrl: null,
      spotifyTrackId: null,
      msPlayed: t.ms,
      minutes: Math.round(t.ms / 60_000),
      streams: t.streams,
      sharePct: totalMs > 0 ? Number(((t.ms / totalMs) * 100).toFixed(1)) : 0,
      isNew: newTrackSet.has(`${t.trackName}|||${t.artistName}`),
    }));

  const topArtists: TopArtistItem[] = Array.from(artistAgg.values())
    .sort((a, b) => b.ms - a.ms)
    .slice(0, 15)
    .map((a, i) => ({
      rank: i + 1,
      artistName: a.artistName,
      spotifyArtistId: null,
      sampleImageUrl: null,
      msPlayed: a.ms,
      minutes: Math.round(a.ms / 60_000),
      streams: a.streams,
      uniqueTracks: a.tracks.size,
      sharePct: totalMs > 0 ? Number(((a.ms / totalMs) * 100).toFixed(1)) : 0,
      isNew: newArtistSet.has(a.artistName),
    }));

  const topAlbums: TopAlbumItem[] = Array.from(albumAgg.values())
    .sort((a, b) => b.ms - a.ms)
    .slice(0, 10)
    .map((al, i) => ({
      rank: i + 1,
      albumName: al.albumName,
      artistName: al.artistName,
      albumImageUrl: null,
      msPlayed: al.ms,
      minutes: Math.round(al.ms / 60_000),
      streams: al.streams,
      sharePct: totalMs > 0 ? Number(((al.ms / totalMs) * 100).toFixed(1)) : 0,
    }));

  const earliestFullPlay = windowPlays.reduce<RecentPlayItem | null>((earliest, p) => {
    if (p.msPlayed < 30_000) return earliest;
    if (!earliest || p.playedAtMs < earliest.playedAtMs) return p;
    return earliest;
  }, null);

  return {
    period,
    rangeLabel,
    startMs,
    endMs,
    heatmapYear: heatYear,
    summary: {
      totalMs,
      totalMinutes,
      totalHours: Number((totalMs / 3_600_000).toFixed(1)),
      totalStreams,
      uniqueArtists: artistsSet.size,
      uniqueTracks: tracksSet.size,
      uniqueAlbums: albumsSet.size,
      activeDays: activeDaySet.size,
      avgDailyMinutes: activeDaySet.size > 0 ? Math.round(totalMinutes / activeDaySet.size) : 0,
      prevPeriodMs: prevMs,
      deltaPct: prevMs && prevMs > 0 ? Math.round(((totalMs - prevMs) / prevMs) * 100) : null,
      currentStreakDays: 11,
      longestStreakDays: 29,
      peakBucketLabel,
      peakBucketMinutes,
    },
    persona: buildDemoPersona(hourly, totalMinutes),
    timeline,
    hourly,
    weekdays,
    heatmap,
    topTracks,
    topArtists,
    topAlbums,
    recentPlays: windowPlays.slice(0, 25),
    firstPlay: earliestFullPlay,
    insights,
  };
}

export function buildDemoEntityDetail(ref: EntityRef): EntityDetailResponse {
  const plays = getDemoPlays();
  const globalMs = plays.reduce((a, p) => a + p.msPlayed, 0);

  const matching = plays.filter((p) => {
    if (ref.kind === 'artist') return p.artistName === ref.name;
    if (ref.kind === 'track') {
      return p.trackName === ref.name && (!ref.artistName || p.artistName === ref.artistName);
    }
    return p.albumName === ref.name && (!ref.artistName || p.artistName === ref.artistName);
  });

  const totalMs = matching.reduce((a, p) => a + p.msPlayed, 0);
  const totalMinutes = Math.round(totalMs / 60_000);
  const fullStreams = matching.filter((p) => p.msPlayed >= 30_000).length;
  const shortSkips = matching.length - fullStreams;
  const maxMs = matching.reduce((m, p) => Math.max(m, p.msPlayed), 0);
  const completionPct =
    matching.length > 0 && maxMs > 0
      ? Math.min(100, Math.round((totalMs / (matching.length * maxMs)) * 100))
      : 0;

  const byDay = new Map<string, { ms: number; streams: number }>();
  const byYm = new Map<string, { ms: number; streams: number }>();
  const hourly: HourlyBucket[] = Array.from({ length: 24 }, (_, hour) => ({
    hour,
    minutes: 0,
    streams: 0,
  }));
  const hrMs = new Array<number>(24).fill(0);

  for (const p of matching) {
    const dt = new Date(p.playedAtMs);
    const ymd = `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}-${pad2(dt.getDate())}`;
    const ym = ymd.slice(0, 7);
    const dCur = byDay.get(ymd) || { ms: 0, streams: 0 };
    dCur.ms += p.msPlayed;
    if (p.msPlayed >= 30_000) dCur.streams += 1;
    byDay.set(ymd, dCur);

    const mCur = byYm.get(ym) || { ms: 0, streams: 0 };
    mCur.ms += p.msPlayed;
    if (p.msPlayed >= 30_000) mCur.streams += 1;
    byYm.set(ym, mCur);

    const hr = dt.getHours();
    hrMs[hr] += p.msPlayed;
    if (p.msPlayed >= 30_000) hourly[hr].streams += 1;
  }
  for (let h = 0; h < 24; h++) {
    hourly[h].minutes = Math.round(hrMs[h] / 60_000);
  }

  let peakDay: { date: string; minutes: number; streams: number } | null = null;
  for (const [date, val] of byDay.entries()) {
    const mins = Math.round(val.ms / 60_000);
    if (!peakDay || mins > peakDay.minutes) {
      peakDay = { date, minutes: mins, streams: val.streams };
    }
  }

  const ymKeys = Array.from(byYm.keys()).sort();
  const monthlyTimeline: TimelineBucket[] = [];
  if (ymKeys.length > 0) {
    let [cy, cm] = ymKeys[0].split('-').map(Number);
    const [ey, em] = ymKeys[ymKeys.length - 1].split('-').map(Number);
    while (cy < ey || (cy === ey && cm <= em)) {
      const ym = `${cy}-${pad2(cm)}`;
      const hit = byYm.get(ym);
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

  const peakHour = hourly.reduce((best, cur) => (cur.minutes > best.minutes ? cur : best), hourly[0]);
  const peakHourWindow =
    peakHour.minutes > 0 ? `${pad2(peakHour.hour)}:00 – ${pad2((peakHour.hour + 1) % 24)}:00` : '—';

  const earliest = matching[matching.length - 1] || null;
  const latest = matching[0] || null;

  const trackAgg = new Map<string, { trackName: string; artistName: string; albumName: string | null; ms: number; streams: number }>();
  const albumAgg = new Map<string, { albumName: string; artistName: string; ms: number; streams: number }>();
  if (ref.kind !== 'track') {
    for (const p of matching) {
      const tk = `${p.trackName}|||${p.artistName}`;
      const tc = trackAgg.get(tk) || { trackName: p.trackName, artistName: p.artistName, albumName: p.albumName, ms: 0, streams: 0 };
      tc.ms += p.msPlayed;
      if (p.msPlayed >= 30_000) tc.streams += 1;
      trackAgg.set(tk, tc);

      if (ref.kind === 'artist' && p.albumName) {
        const ak = `${p.albumName}|||${p.artistName}`;
        const ac = albumAgg.get(ak) || { albumName: p.albumName, artistName: p.artistName, ms: 0, streams: 0 };
        ac.ms += p.msPlayed;
        if (p.msPlayed >= 30_000) ac.streams += 1;
        albumAgg.set(ak, ac);
      }
    }
  }

  return {
    kind: ref.kind,
    name: ref.name,
    subtitle: ref.kind === 'artist' ? 'Artist Profile' : ref.artistName || latest?.artistName || null,
    albumName: ref.kind === 'album' ? ref.name : latest?.albumName || null,
    imageUrl: null,
    spotifyUrl: null,
    summary: {
      totalMs,
      totalMinutes,
      totalHours: Number((totalMs / 3_600_000).toFixed(1)),
      totalStreams: fullStreams,
      shortSkips,
      completionPct,
      activeDays: byDay.size,
      allTimeSharePct: globalMs > 0 ? Number(((totalMs / globalMs) * 100).toFixed(1)) : 0,
      allTimeRank: null,
      firstPlayedMs: earliest?.playedAtMs ?? null,
      firstTrackName: earliest?.trackName ?? null,
      lastPlayedMs: latest?.playedAtMs ?? null,
      peakDay,
      peakHourWindow,
    },
    monthlyTimeline,
    hourly,
    relatedTracks: Array.from(trackAgg.values())
      .sort((a, b) => b.ms - a.ms)
      .slice(0, 15)
      .map((t, i) => ({
        rank: i + 1,
        trackName: t.trackName,
        artistName: t.artistName,
        albumName: t.albumName,
        albumImageUrl: null,
        spotifyTrackId: null,
        msPlayed: t.ms,
        minutes: Math.round(t.ms / 60_000),
        streams: t.streams,
        sharePct: totalMs > 0 ? Number(((t.ms / totalMs) * 100).toFixed(1)) : 0,
      })),
    relatedAlbums: Array.from(albumAgg.values())
      .sort((a, b) => b.ms - a.ms)
      .slice(0, 10)
      .map((al, i) => ({
        rank: i + 1,
        albumName: al.albumName,
        artistName: al.artistName,
        albumImageUrl: null,
        msPlayed: al.ms,
        minutes: Math.round(al.ms / 60_000),
        streams: al.streams,
        sharePct: totalMs > 0 ? Number(((al.ms / totalMs) * 100).toFixed(1)) : 0,
      })),
    recentPlays: matching.slice(0, 15),
  };
}

export function buildDemoComparison(
  period: Exclude<PeriodGranularity, 'all'>,
  anchorA: string,
  anchorB: string
): PeriodComparisonResponse {
  const statsA = buildDemoStats(period, anchorA);
  const statsB = buildDemoStats(period, anchorB);
  const plays = getDemoPlays();

  const winPlaysA = plays.filter(
    (p) => p.playedAtMs >= statsA.startMs && p.playedAtMs < statsA.endMs && p.msPlayed >= 30_000
  );
  const winPlaysB = plays.filter(
    (p) => p.playedAtMs >= statsB.startMs && p.playedAtMs < statsB.endMs && p.msPlayed >= 30_000
  );

  const aggArtists = (arr: RecentPlayItem[]) => {
    const m = new Map<string, { ms: number; streams: number }>();
    for (const p of arr) {
      const c = m.get(p.artistName) || { ms: 0, streams: 0 };
      c.ms += p.msPlayed;
      c.streams += 1;
      m.set(p.artistName, c);
    }
    return Array.from(m.entries())
      .sort((a, b) => b[1].ms - a[1].ms)
      .map(([name, val], idx) => ({ name, ...val, rank: idx + 1 }));
  };

  const aggTracks = (arr: RecentPlayItem[]) => {
    const m = new Map<string, { trackName: string; artistName: string; ms: number; streams: number }>();
    for (const p of arr) {
      const k = `${p.trackName}|||${p.artistName}`;
      const c = m.get(k) || { trackName: p.trackName, artistName: p.artistName, ms: 0, streams: 0 };
      c.ms += p.msPlayed;
      c.streams += 1;
      m.set(k, c);
    }
    return Array.from(m.entries())
      .sort((a, b) => b[1].ms - a[1].ms)
      .map(([key, val], idx) => ({ key, ...val, rank: idx + 1 }));
  };

  const artistsA = aggArtists(winPlaysA);
  const artistsB = aggArtists(winPlaysB);
  const mapA = new Map(artistsA.map((a) => [a.name, a]));
  const mapB = new Map(artistsB.map((b) => [b.name, b]));

  let sharedArtists = 0;
  for (const k of mapB.keys()) {
    if (mapA.has(k)) sharedArtists++;
  }
  const unionArtists = mapA.size + mapB.size - sharedArtists;

  const artistMovers: RankMoverItem[] = artistsB.slice(0, 10).map((b) => {
    const prev = mapA.get(b.name);
    return {
      name: b.name,
      imageUrl: null,
      rankB: b.rank,
      rankA: prev ? prev.rank : null,
      rankDelta: prev ? prev.rank - b.rank : null,
      minutesB: Math.round(b.ms / 60_000),
      minutesA: prev ? Math.round(prev.ms / 60_000) : 0,
      streamsB: b.streams,
      streamsA: prev?.streams ?? 0,
    };
  });

  const droppedArtists: DroppedFavoriteItem[] = artistsA
    .slice(0, 12)
    .filter((a) => {
      const nxt = mapB.get(a.name);
      return !nxt || nxt.rank - a.rank >= 4;
    })
    .slice(0, 5)
    .map((a) => {
      const nxt = mapB.get(a.name);
      return {
        name: a.name,
        imageUrl: null,
        rankA: a.rank,
        rankB: nxt ? nxt.rank : null,
        minutesA: Math.round(a.ms / 60_000),
        minutesB: nxt ? Math.round(nxt.ms / 60_000) : 0,
        streamsA: a.streams,
      };
    });

  const tracksA = aggTracks(winPlaysA);
  const tracksB = aggTracks(winPlaysB);
  const tMapA = new Map(tracksA.map((t) => [t.key, t]));
  const trackMovers: RankMoverItem[] = tracksB.slice(0, 10).map((b) => {
    const prev = tMapA.get(b.key);
    return {
      name: b.trackName,
      subtitle: b.artistName,
      imageUrl: null,
      rankB: b.rank,
      rankA: prev ? prev.rank : null,
      rankDelta: prev ? prev.rank - b.rank : null,
      minutesB: Math.round(b.ms / 60_000),
      minutesA: prev ? Math.round(prev.ms / 60_000) : 0,
      streamsB: b.streams,
      streamsA: prev?.streams ?? 0,
    };
  });

  const toSide = (anchor: string, s: StatsResponse): ComparisonSideSummary => ({
    anchor,
    rangeLabel: s.rangeLabel,
    totalMinutes: s.summary.totalMinutes,
    totalHours: s.summary.totalHours,
    totalStreams: s.summary.totalStreams,
    uniqueArtists: s.summary.uniqueArtists,
    uniqueTracks: s.summary.uniqueTracks,
    activeDays: s.summary.activeDays,
    avgDailyMinutes: s.summary.avgDailyMinutes,
    personaTitle: s.persona.title,
    personaBadge: s.persona.badge,
    peakWindow: s.persona.peakWindow,
  });

  const pct = (a: number, b: number) => (a > 0 ? Math.round(((b - a) / a) * 100) : null);

  return {
    period,
    sideA: toSide(anchorA, statsA),
    sideB: toSide(anchorB, statsB),
    deltas: {
      minutesPct: pct(statsA.summary.totalMinutes, statsB.summary.totalMinutes),
      streamsPct: pct(statsA.summary.totalStreams, statsB.summary.totalStreams),
      artistsPct: pct(statsA.summary.uniqueArtists, statsB.summary.uniqueArtists),
      avgDailyPct: pct(statsA.summary.avgDailyMinutes, statsB.summary.avgDailyMinutes),
    },
    overlap: {
      sharedArtists,
      newArtistsInB: Math.max(0, mapB.size - sharedArtists),
      droppedArtistsFromA: Math.max(0, mapA.size - sharedArtists),
      artistOverlapPct: unionArtists > 0 ? Math.round((sharedArtists / unionArtists) * 100) : 0,
    },
    hourlyA: statsA.hourly,
    hourlyB: statsB.hourly,
    artistMovers,
    trackMovers,
    droppedArtists,
  };
}
