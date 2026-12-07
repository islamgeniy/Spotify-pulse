export type PeriodGranularity = 'day' | 'week' | 'month' | 'year' | 'all';

export type EntityKind = 'artist' | 'track' | 'album';

export interface EntityRef {
  kind: EntityKind;
  name: string;
  artistName?: string;
}

export interface AccountStatus {
  configured: boolean;
  connected: boolean;
  authenticated: boolean;
  user?: {
    spotifyUserId: string;
    displayName: string;
    avatarUrl: string | null;
    product: string | null;
  };
  sync?: {
    lastSyncedAtMs: number | null;
    lastSyncAdded: number;
    lastSyncError: string | null;
  };
  totalStoredPlays: number;
  earliestPlayMs: number | null;
  latestPlayMs: number | null;
}

export interface TimelineBucket {
  key: string;
  label: string;
  sublabel?: string;
  minutes: number;
  msPlayed: number;
  streams: number;
}

export interface TopTrackItem {
  rank: number;
  trackName: string;
  artistName: string;
  albumName: string | null;
  albumImageUrl: string | null;
  spotifyTrackId: string | null;
  msPlayed: number;
  minutes: number;
  streams: number;
  sharePct: number;
  isNew?: boolean;
}

export interface TopArtistItem {
  rank: number;
  artistName: string;
  spotifyArtistId: string | null;
  sampleImageUrl: string | null;
  msPlayed: number;
  minutes: number;
  streams: number;
  uniqueTracks: number;
  sharePct: number;
  isNew?: boolean;
}

export interface TopAlbumItem {
  rank: number;
  albumName: string;
  artistName: string;
  albumImageUrl: string | null;
  msPlayed: number;
  minutes: number;
  streams: number;
  sharePct: number;
}

export interface RecentPlayItem {
  id: number;
  playedAt: string;
  playedAtMs: number;
  trackName: string;
  artistName: string;
  albumName: string | null;
  albumImageUrl: string | null;
  spotifyTrackId: string | null;
  msPlayed: number;
  source: 'api' | 'import';
}

export interface HeatmapDay {
  date: string; // YYYY-MM-DD in user's local timezone
  minutes: number;
  streams: number;
}

export interface HourlyBucket {
  hour: number; // 0..23
  minutes: number;
  streams: number;
}

export interface WeekdayBucket {
  weekday: number; // 0=Sun..6=Sat
  label: string;
  minutes: number;
  streams: number;
}

export interface ListeningPersona {
  title: string;
  badge: string;
  description: string;
  peakWindow: string;
}

export interface DiscoveryArtistItem {
  artistName: string;
  sampleImageUrl: string | null;
  firstPlayedMs: number;
  minutes: number;
  streams: number;
  firstTrackName: string | null;
}

export interface DiscoveryTrackItem {
  trackName: string;
  artistName: string;
  albumImageUrl: string | null;
  spotifyTrackId: string | null;
  firstPlayedMs: number;
  minutes: number;
  streams: number;
}

export interface ForgottenGemItem {
  trackName: string;
  artistName: string;
  albumName: string | null;
  albumImageUrl: string | null;
  spotifyTrackId: string | null;
  totalStreams: number;
  totalMinutes: number;
  lastPlayedMs: number;
  daysSinceLastPlay: number;
}

export interface TrackLoyaltyItem {
  trackName: string;
  artistName: string;
  albumImageUrl: string | null;
  attempts: number;
  fullStreams: number;
  shortSkips: number;
  completionPct: number;
  minutes: number;
}

export interface MarathonSessionItem {
  date: string; // YYYY-MM-DD local
  startMs: number;
  endMs: number;
  windowLabel: string; // e.g. "21:30 – 01:15"
  vibeLabel: string; // e.g. "Late-Night Marathon"
  minutes: number;
  streams: number;
  openerTrack: string;
  openerArtist: string;
}

export interface SessionOpenerItem {
  trackName: string;
  artistName: string;
  albumImageUrl: string | null;
  openedCount: number;
}

export interface DeepInsights {
  discoveries: {
    newArtistsCount: number;
    newTracksCount: number;
    newListeningSharePct: number; // % of window minutes spent on artists first discovered in this window
    topNewArtists: DiscoveryArtistItem[];
    topNewTracks: DiscoveryTrackItem[];
  };
  forgottenGems: ForgottenGemItem[];
  sessions: {
    totalSessions: number;
    multiTrackSessions: number;
    avgSessionMinutes: number;
    avgSessionStreams: number;
    longestSessionMinutes: number;
    marathons: MarathonSessionItem[];
    topOpeners: SessionOpenerItem[];
  };
  loyalty: {
    windowSkipRatePct: number;
    repeatTrackSharePct: number; // % of streams from tracks played >= 2x in window
    unskippable: TrackLoyaltyItem[];
    mostSkipped: TrackLoyaltyItem[];
  };
}

export interface StatsResponse {
  period: PeriodGranularity;
  rangeLabel: string;
  startMs: number;
  endMs: number;
  heatmapYear: number;
  summary: {
    totalMs: number;
    totalMinutes: number;
    totalHours: number;
    totalStreams: number;
    uniqueArtists: number;
    uniqueTracks: number;
    uniqueAlbums: number;
    activeDays: number;
    avgDailyMinutes: number;
    prevPeriodMs: number | null;
    deltaPct: number | null;
    currentStreakDays: number;
    longestStreakDays: number;
    peakBucketLabel: string | null;
    peakBucketMinutes: number;
  };
  persona: ListeningPersona;
  timeline: TimelineBucket[];
  hourly: HourlyBucket[];
  weekdays: WeekdayBucket[];
  heatmap: HeatmapDay[];
  topTracks: TopTrackItem[];
  topArtists: TopArtistItem[];
  topAlbums: TopAlbumItem[];
  recentPlays: RecentPlayItem[];
  firstPlay?: RecentPlayItem | null;
  insights: DeepInsights;
}

export interface EntityDetailResponse {
  kind: EntityKind;
  name: string;
  subtitle: string | null;
  albumName: string | null;
  imageUrl: string | null;
  spotifyUrl: string | null;
  summary: {
    totalMs: number;
    totalMinutes: number;
    totalHours: number;
    totalStreams: number;
    shortSkips: number;
    completionPct: number;
    activeDays: number;
    allTimeSharePct: number;
    allTimeRank: number | null;
    firstPlayedMs: number | null;
    firstTrackName: string | null;
    lastPlayedMs: number | null;
    peakDay: {
      date: string;
      minutes: number;
      streams: number;
    } | null;
    peakHourWindow: string;
  };
  monthlyTimeline: TimelineBucket[];
  hourly: HourlyBucket[];
  relatedTracks: TopTrackItem[];
  relatedAlbums: TopAlbumItem[];
  recentPlays: RecentPlayItem[];
}

export interface ComparisonSideSummary {
  anchor: string;
  rangeLabel: string;
  totalMinutes: number;
  totalHours: number;
  totalStreams: number;
  uniqueArtists: number;
  uniqueTracks: number;
  activeDays: number;
  avgDailyMinutes: number;
  personaTitle: string;
  personaBadge: string;
  peakWindow: string;
}

export interface RankMoverItem {
  name: string;
  subtitle?: string;
  imageUrl: string | null;
  rankB: number;
  rankA: number | null; // null => NEW in period B
  rankDelta: number | null; // positive => climbed up in B
  minutesB: number;
  minutesA: number;
  streamsB: number;
  streamsA: number;
}

export interface DroppedFavoriteItem {
  name: string;
  subtitle?: string;
  imageUrl: string | null;
  rankA: number;
  rankB: number | null; // null => 0 plays in B
  minutesA: number;
  minutesB: number;
  streamsA: number;
}

export interface PeriodComparisonResponse {
  period: Exclude<PeriodGranularity, 'all'>;
  sideA: ComparisonSideSummary;
  sideB: ComparisonSideSummary;
  deltas: {
    minutesPct: number | null;
    streamsPct: number | null;
    artistsPct: number | null;
    avgDailyPct: number | null;
  };
  overlap: {
    sharedArtists: number;
    newArtistsInB: number;
    droppedArtistsFromA: number;
    artistOverlapPct: number;
  };
  hourlyA: HourlyBucket[];
  hourlyB: HourlyBucket[];
  artistMovers: RankMoverItem[];
  trackMovers: RankMoverItem[];
  droppedArtists: DroppedFavoriteItem[];
}

export interface ImportPlayRow {
  playedAt: string;
  playedAtMs: number;
  trackName: string;
  artistName: string;
  albumName?: string | null;
  spotifyTrackId?: string | null;
  msPlayed: number;
}
