import type { PeriodGranularity, RecentPlayItem, StatsResponse, WeekdayBucket } from './types';

export type WrappedSlideId =
  | 'firstTrack'
  | 'minutes'
  | 'status'
  | 'momentum'
  | 'tracks'
  | 'discoveries'
  | 'albums'
  | 'zone'
  | 'artists'
  | 'share';

export type ChromaticInkId = 'coral' | 'lime' | 'periwinkle' | 'cyan';

export type WrappedThemeId = ChromaticInkId;

export type PosterAspect = 'story' | 'card';

export type ChromaticMotif =
  | 'summary-waves'
  | 'cellular-top'
  | 'dual-lobes'
  | 'indigo-emerald-orb'
  | 'cascade-ovals'
  | 'prism-sweep'
  | 'ribbon-corner'
  | 'indigo-halo'
  | 'eclipse-ring'
  | 'holo-foil';

export interface WrappedThemePalette {
  id: WrappedThemeId;
  label: string;
  ink: string;
  inkMuted: string;
  bgBase: string;
  bgSecondary: string;
  frameBg: string;
  surface: 'obsidian' | 'indigo';
  waveOuter: string;
  waveMidA: string;
  waveMidB: string;
  waveCore: string;
  swatchCss: string;
}

export const WRAPPED_THEMES: Record<WrappedThemeId, WrappedThemePalette> = {
  coral: {
    id: 'coral',
    label: 'Coral Prism',
    ink: '#f49080',
    inkMuted: 'rgba(244, 144, 128, 0.72)',
    bgBase: '#121213',
    bgSecondary: '#171516',
    frameBg: '#1e1e20',
    surface: 'obsidian',
    waveOuter: '#e0482d',
    waveMidA: '#23e066',
    waveMidB: '#26d9f7',
    waveCore: '#3b4bf2',
    swatchCss: 'linear-gradient(135deg, #f49080 0%, #23e066 55%, #3b4bf2 100%)',
  },
  lime: {
    id: 'lime',
    label: 'Acid Lime',
    ink: '#d7f270',
    inkMuted: 'rgba(215, 242, 112, 0.72)',
    bgBase: '#121312',
    bgSecondary: '#161914',
    frameBg: '#1e1f1d',
    surface: 'obsidian',
    waveOuter: '#ea4c36',
    waveMidA: '#d7f270',
    waveMidB: '#1ed760',
    waveCore: '#6d4aff',
    swatchCss: 'linear-gradient(135deg, #d7f270 0%, #1ed760 52%, #ea4c36 100%)',
  },
  periwinkle: {
    id: 'periwinkle',
    label: 'Indigo Aura',
    ink: '#a7a5f8',
    inkMuted: 'rgba(167, 165, 248, 0.74)',
    bgBase: '#131222',
    bgSecondary: '#1f1b44',
    frameBg: '#1d1c29',
    surface: 'indigo',
    waveOuter: '#f05642',
    waveMidA: '#28d87b',
    waveMidB: '#3ad9ff',
    waveCore: '#5c4df5',
    swatchCss: 'linear-gradient(135deg, #a7a5f8 0%, #4338ca 52%, #28d87b 100%)',
  },
  cyan: {
    id: 'cyan',
    label: 'Holo Cyan',
    ink: '#8ee8f8',
    inkMuted: 'rgba(142, 232, 248, 0.72)',
    bgBase: '#111316',
    bgSecondary: '#151b24',
    frameBg: '#1c1f24',
    surface: 'obsidian',
    waveOuter: '#ec4899',
    waveMidA: '#22e568',
    waveMidB: '#22d3ee',
    waveCore: '#4f46e5',
    swatchCss: 'linear-gradient(135deg, #8ee8f8 0%, #ec4899 52%, #22e568 100%)',
  },
};

export interface WrappedSlideMeta {
  id: WrappedSlideId;
  kicker: string;
  hubTitle: string;
  shortTitle: string;
  inkId: ChromaticInkId;
  inkHex: string;
  surface: 'obsidian' | 'indigo';
  motif: ChromaticMotif;
  teaser: string;
}

export interface DaypartBreakdown {
  key: 'morning' | 'afternoon' | 'evening' | 'night';
  label: string;
  hoursLabel: string;
  minutes: number;
  pct: number;
}

export interface PeakWeekdayInsight {
  label: string;
  fullName: string;
  minutes: number;
  streams: number;
  sharePct: number;
}

export interface WrappedStoryModel {
  slides: WrappedSlideMeta[];
  hubChapters: WrappedSlideMeta[];
  firstTrackPlay: RecentPlayItem | null;
  periodTitle: string;
  funEquivalent: string;
  fullDaysEquivalent: string;
  dayparts: DaypartBreakdown[];
  dominantDaypart: DaypartBreakdown;
  peakWeekday: PeakWeekdayInsight | null;
  completionRatePct: number;
  explorerBadge: string;
  explorerSummary: string;
}

const WEEKDAY_FULL_NAMES: Record<string, string> = {
  Mon: 'Mondays',
  Tue: 'Tuesdays',
  Wed: 'Wednesdays',
  Thu: 'Thursdays',
  Fri: 'Fridays',
  Sat: 'Saturdays',
  Sun: 'Sundays',
};

/** Formats numbers in Spotify Wrapped editorial style with space grouping (e.g. "7 021"). */
export function formatSpacedNumber(value: number): string {
  const rounded = Math.round(Number.isFinite(value) ? value : 0);
  return rounded.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

export function formatWrappedPeriodTitle(period: PeriodGranularity, rangeLabel: string): string {
  if (period === 'day') return `Daily Recap · ${rangeLabel}`;
  if (period === 'week') return `Weekly Wrapped · ${rangeLabel}`;
  if (period === 'month') return `${rangeLabel} Wrapped`;
  if (period === 'year') return `${rangeLabel} Wrapped`;
  return 'All-Time Wrapped';
}

export function buildFunTimeEquivalent(totalMinutes: number): string {
  if (totalMinutes <= 0) {
    return 'Hit play to begin your soundtrack';
  }
  if (totalMinutes < 45) {
    const vinylSides = Math.max(1, Math.round(totalMinutes / 22));
    return `Enough to spin ${vinylSides} classic vinyl LP ${vinylSides === 1 ? 'side' : 'sides'}`;
  }
  if (totalMinutes < 360) {
    const albums = (totalMinutes / 44).toFixed(1).replace(/\.0$/, '');
    return `Equivalent to ${albums} full studio albums back-to-back`;
  }
  if (totalMinutes < 2880) {
    const films = Math.max(2, Math.round(totalMinutes / 115));
    return `Enough soundtrack for ${films} feature films back-to-back`;
  }
  if (totalMinutes < 14400) {
    const flights = (totalMinutes / 720).toFixed(1).replace(/\.0$/, '');
    return `Enough music for ${flights} transpacific flights nonstop`;
  }
  const earthOrbits = (totalMinutes / 2700).toFixed(1).replace(/\.0$/, '');
  return `Enough music to circle the globe ${earthOrbits} times by air`;
}

export function computeDayparts(stats: StatsResponse): DaypartBreakdown[] {
  let morning = 0; // 05..11
  let afternoon = 0; // 12..16
  let evening = 0; // 17..21
  let night = 0; // 22..04

  for (const h of stats.hourly) {
    if (h.hour >= 5 && h.hour <= 11) morning += h.minutes;
    else if (h.hour >= 12 && h.hour <= 16) afternoon += h.minutes;
    else if (h.hour >= 17 && h.hour <= 21) evening += h.minutes;
    else night += h.minutes;
  }

  const total = morning + afternoon + evening + night;
  const pct = (val: number) => (total > 0 ? Math.round((val / total) * 100) : 0);

  return [
    {
      key: 'morning',
      label: 'Morning',
      hoursLabel: '5am–12pm',
      minutes: morning,
      pct: pct(morning),
    },
    {
      key: 'afternoon',
      label: 'Afternoon',
      hoursLabel: '12pm–5pm',
      minutes: afternoon,
      pct: pct(afternoon),
    },
    {
      key: 'evening',
      label: 'Evening',
      hoursLabel: '5pm–10pm',
      minutes: evening,
      pct: pct(evening),
    },
    {
      key: 'night',
      label: 'Late Night',
      hoursLabel: '10pm–5am',
      minutes: night,
      pct: pct(night),
    },
  ];
}

export function findPeakWeekday(weekdays: WeekdayBucket[]): PeakWeekdayInsight | null {
  if (!weekdays || weekdays.length === 0) return null;
  let totalMin = 0;
  let best = weekdays[0];
  for (const w of weekdays) {
    totalMin += w.minutes;
    if (w.minutes > best.minutes || (w.minutes === best.minutes && w.streams > best.streams)) {
      best = w;
    }
  }
  if (best.minutes <= 0 && best.streams <= 0) return null;
  return {
    label: best.label,
    fullName: WEEKDAY_FULL_NAMES[best.label] || best.label,
    minutes: best.minutes,
    streams: best.streams,
    sharePct: totalMin > 0 ? Math.round((best.minutes / totalMin) * 100) : 0,
  };
}

export function classifyExplorerProfile(stats: StatsResponse): {
  badge: string;
  summary: string;
} {
  const { newListeningSharePct, newArtistsCount } = stats.insights.discoveries;
  const { repeatTrackSharePct } = stats.insights.loyalty;

  if (stats.period !== 'all' && newListeningSharePct >= 35 && newArtistsCount >= 3) {
    return {
      badge: 'Sonic Trailblazer',
      summary: `${newListeningSharePct}% of your listening went to artists you discovered for the first time in this window.`,
    };
  }
  if (repeatTrackSharePct >= 75) {
    return {
      badge: 'Devoted Loyalist',
      summary: `${repeatTrackSharePct}% of your streams came from songs you came back to on repeat.`,
    };
  }
  if (stats.period !== 'all' && newArtistsCount >= 1) {
    return {
      badge: 'Curated Explorer',
      summary: `You balanced trusted favorites with ${newArtistsCount} fresh ${newArtistsCount === 1 ? 'artist' : 'artists'} (${newListeningSharePct}% new-artist share).`,
    };
  }
  return {
    badge: 'Deep Catalog Diver',
    summary: `You rotated across ${stats.summary.uniqueArtists.toLocaleString()} artists and ${stats.summary.uniqueTracks.toLocaleString()} songs.`,
  };
}

function resolveFirstPlay(stats: StatsResponse): RecentPlayItem | null {
  if (stats.firstPlay) return stats.firstPlay;
  if (stats.recentPlays.length === 0) return null;
  return stats.recentPlays.reduce((earliest, cur) =>
    cur.playedAtMs < earliest.playedAtMs ? cur : earliest
  );
}

export function buildWrappedStory(stats: StatsResponse): WrappedStoryModel {
  const dayparts = computeDayparts(stats);
  const dominantDaypart = dayparts.reduce(
    (best, cur) => (cur.minutes > best.minutes ? cur : best),
    dayparts[0]
  );
  const peakWeekday = findPeakWeekday(stats.weekdays);
  const explorer = classifyExplorerProfile(stats);
  const completionRatePct = Math.max(
    0,
    Math.min(100, Math.round(100 - stats.insights.loyalty.windowSkipRatePct))
  );
  const firstTrackPlay = resolveFirstPlay(stats);
  const { discoveries } = stats.insights;

  const firstTrackHubTitle =
    stats.period === 'year'
      ? 'First Track of the Year'
      : stats.period === 'month'
        ? 'First Track of the Month'
        : stats.period === 'week'
          ? 'First Track of the Week'
          : 'Opening Track';

  const slides: WrappedSlideMeta[] = [];

  if (firstTrackPlay) {
    slides.push({
      id: 'firstTrack',
      kicker: firstTrackHubTitle.toUpperCase(),
      hubTitle: firstTrackHubTitle,
      shortTitle: 'First Track',
      inkId: 'coral',
      inkHex: WRAPPED_THEMES.coral.ink,
      surface: 'obsidian',
      motif: 'cellular-top',
      teaser: firstTrackPlay.trackName,
    });
  }

  slides.push({
    id: 'minutes',
    kicker: 'MINUTES LISTENED',
    hubTitle: 'Minutes Listened',
    shortTitle: 'Minutes',
    inkId: 'lime',
    inkHex: WRAPPED_THEMES.lime.ink,
    surface: 'obsidian',
    motif: 'dual-lobes',
    teaser: `${formatSpacedNumber(stats.summary.totalMinutes)} min`,
  });

  slides.push({
    id: 'status',
    kicker: 'LISTENING STATUS',
    hubTitle: 'Listening Status',
    shortTitle: 'Status',
    inkId: 'periwinkle',
    inkHex: WRAPPED_THEMES.periwinkle.ink,
    surface: 'indigo',
    motif: 'indigo-emerald-orb',
    teaser: stats.persona.badge,
  });

  if (stats.timeline.length > 1 && stats.summary.peakBucketMinutes > 0) {
    slides.push({
      id: 'momentum',
      kicker: 'PATH TO #1',
      hubTitle: 'Path to #1',
      shortTitle: 'Momentum',
      inkId: 'coral',
      inkHex: WRAPPED_THEMES.coral.ink,
      surface: 'obsidian',
      motif: 'cascade-ovals',
      teaser: stats.summary.peakBucketLabel || 'Peak Window',
    });
  }

  if (stats.topTracks.length > 0) {
    slides.push({
      id: 'tracks',
      kicker: 'TOP SONGS',
      hubTitle: 'Top Songs',
      shortTitle: 'Top Songs',
      inkId: 'coral',
      inkHex: WRAPPED_THEMES.coral.ink,
      surface: 'obsidian',
      motif: 'prism-sweep',
      teaser: stats.topTracks[0].trackName,
    });
  }

  if (
    stats.period !== 'all' &&
    (discoveries.newArtistsCount > 0 || discoveries.newTracksCount > 0)
  ) {
    slides.push({
      id: 'discoveries',
      kicker: 'FRESH OBSESSIONS',
      hubTitle: 'Fresh Obsessions',
      shortTitle: 'New Era',
      inkId: 'lime',
      inkHex: WRAPPED_THEMES.lime.ink,
      surface: 'obsidian',
      motif: 'ribbon-corner',
      teaser: `+${discoveries.newArtistsCount || discoveries.newTracksCount} new`,
    });
  }

  if (stats.topAlbums.length > 0) {
    slides.push({
      id: 'albums',
      kicker: 'TOP ALBUMS',
      hubTitle: 'Top Albums',
      shortTitle: 'Albums',
      inkId: 'periwinkle',
      inkHex: WRAPPED_THEMES.periwinkle.ink,
      surface: 'indigo',
      motif: 'indigo-halo',
      teaser: stats.topAlbums[0].albumName,
    });
  }

  slides.push({
    id: 'zone',
    kicker: 'IDEAL LISTENING ZONE',
    hubTitle: 'Ideal Listening Zone',
    shortTitle: 'Peak Zone',
    inkId: 'lime',
    inkHex: WRAPPED_THEMES.lime.ink,
    surface: 'obsidian',
    motif: 'eclipse-ring',
    teaser: `Peak ${stats.persona.peakWindow}`,
  });

  if (stats.topArtists.length > 0) {
    slides.push({
      id: 'artists',
      kicker: 'FAVORITE ARTIST CARDS',
      hubTitle: 'Favorite Artist Cards',
      shortTitle: 'Artists',
      inkId: 'periwinkle',
      inkHex: WRAPPED_THEMES.periwinkle.ink,
      surface: 'indigo',
      motif: 'holo-foil',
      teaser: stats.topArtists[0].artistName,
    });
  }

  slides.push({
    id: 'share',
    kicker: 'YOUR WRAPPED SUMMARY',
    hubTitle: 'Your Wrapped Summary',
    shortTitle: 'Summary',
    inkId: 'coral',
    inkHex: WRAPPED_THEMES.coral.ink,
    surface: 'obsidian',
    motif: 'summary-waves',
    teaser: 'Poster Card',
  });

  const hubChapters = slides.filter((s) => s.id !== 'share');

  return {
    slides,
    hubChapters,
    firstTrackPlay,
    periodTitle: formatWrappedPeriodTitle(stats.period, stats.rangeLabel),
    funEquivalent: buildFunTimeEquivalent(stats.summary.totalMinutes),
    fullDaysEquivalent: (stats.summary.totalMinutes / 1440).toFixed(1),
    dayparts,
    dominantDaypart,
    peakWeekday,
    completionRatePct,
    explorerBadge: explorer.badge,
    explorerSummary: explorer.summary,
  };
}

export function buildWrappedShareText(stats: StatsResponse, userName?: string): string {
  const topArtist = stats.topArtists[0];
  const topTrack = stats.topTracks[0];
  const topAlbum = stats.topAlbums[0];
  const { discoveries, sessions } = stats.insights;

  const headerName = userName ? `${userName}'s ` : 'My ';
  const lines: string[] = [
    `🎧 ${headerName}Spotify Pulse Wrapped (${stats.rangeLabel})`,
    `⏱ ${formatSpacedNumber(stats.summary.totalMinutes)} min (${stats.summary.totalHours} hrs) · ${formatSpacedNumber(stats.summary.totalStreams)} streams`,
  ];

  if (topArtist) {
    lines.push(
      `👑 #1 Artist: ${topArtist.artistName} (${formatSpacedNumber(topArtist.minutes)} min · ${topArtist.sharePct}%)`
    );
  }
  if (topTrack) {
    lines.push(`🔁 #1 Song: ${topTrack.trackName} — ${topTrack.artistName} (${topTrack.streams}x)`);
  }
  if (topAlbum) {
    lines.push(
      `💿 #1 Album: ${topAlbum.albumName} — ${topAlbum.artistName} (${formatSpacedNumber(topAlbum.minutes)} min)`
    );
  }
  if (stats.period !== 'all' && discoveries.newArtistsCount > 0) {
    lines.push(
      `✨ Fresh Era: ${discoveries.newArtistsCount} new ${discoveries.newArtistsCount === 1 ? 'artist' : 'artists'} & ${discoveries.newTracksCount} new ${discoveries.newTracksCount === 1 ? 'song' : 'songs'}`
    );
  }
  if (sessions.longestSessionMinutes >= 30) {
    lines.push(
      `🔥 Longest Marathon: ${sessions.longestSessionMinutes} min · Best Streak: ${stats.summary.longestStreakDays}d`
    );
  } else if (stats.summary.longestStreakDays > 0) {
    lines.push(`🔥 Best Streak: ${stats.summary.longestStreakDays} days`);
  }
  lines.push(`🌙 Aura: ${stats.persona.title} (${stats.persona.badge} · Peak ${stats.persona.peakWindow})`);

  return lines.join('\n');
}
