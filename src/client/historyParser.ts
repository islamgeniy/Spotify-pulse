import type { ImportPlayRow } from '../shared/types';

interface AccountDataRow {
  endTime?: string;
  artistName?: string;
  trackName?: string;
  msPlayed?: number;
}

interface ExtendedHistoryRow {
  ts?: string;
  ms_played?: number;
  master_metadata_track_name?: string | null;
  master_metadata_album_artist_name?: string | null;
  master_metadata_album_album_name?: string | null;
  spotify_track_uri?: string | null;
}

function extractTrackId(uri?: string | null): string | null {
  if (!uri) return null;
  const parts = uri.split(':');
  return parts.length === 3 && parts[1] === 'track' ? parts[2] : null;
}

export function parseSpotifyHistoryJson(rawText: string): ImportPlayRow[] {
  const parsed = JSON.parse(rawText) as unknown;
  if (!Array.isArray(parsed)) {
    throw new Error('Expected a JSON array of streaming history items.');
  }

  const out: ImportPlayRow[] = [];

  for (const item of parsed) {
    if (!item || typeof item !== 'object') continue;

    // Format B: Extended Streaming History (Streaming_History_Audio_*.json)
    if ('ts' in item && 'ms_played' in item) {
      const row = item as ExtendedHistoryRow;
      const trackName = row.master_metadata_track_name?.trim();
      const artistName = row.master_metadata_album_artist_name?.trim();
      const msPlayed = typeof row.ms_played === 'number' ? row.ms_played : 0;
      if (!row.ts || !trackName || !artistName || msPlayed < 5000) continue;

      const playedAtMs = Date.parse(row.ts);
      if (!Number.isFinite(playedAtMs)) continue;

      out.push({
        playedAt: new Date(playedAtMs).toISOString(),
        playedAtMs,
        trackName,
        artistName,
        albumName: row.master_metadata_album_album_name?.trim() || null,
        spotifyTrackId: extractTrackId(row.spotify_track_uri),
        msPlayed: Math.trunc(msPlayed),
      });
      continue;
    }

    // Format A: Account Data 1-year export (StreamingHistory_music_*.json)
    if ('endTime' in item && 'msPlayed' in item) {
      const row = item as AccountDataRow;
      const trackName = row.trackName?.trim();
      const artistName = row.artistName?.trim();
      const msPlayed = typeof row.msPlayed === 'number' ? row.msPlayed : 0;
      if (!row.endTime || !trackName || !artistName || msPlayed < 5000) continue;
      if (trackName === 'Unknown Track' && artistName === 'Unknown Artist') continue;

      // "YYYY-MM-DD HH:MM" in Spotify Account Data is UTC
      const isoCandidate = row.endTime.includes('T')
        ? row.endTime
        : `${row.endTime.trim().replace(' ', 'T')}:00Z`;
      const playedAtMs = Date.parse(isoCandidate);
      if (!Number.isFinite(playedAtMs)) continue;

      out.push({
        playedAt: new Date(playedAtMs).toISOString(),
        playedAtMs,
        trackName,
        artistName,
        albumName: null,
        spotifyTrackId: null,
        msPlayed: Math.trunc(msPlayed),
      });
    }
  }

  return out;
}
