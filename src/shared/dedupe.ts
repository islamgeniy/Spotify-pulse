import type { ImportPlayRow } from './types';

export interface PlayTimingPoint {
  playedAtMs: number;
  msPlayed: number;
}

export function makeTrackArtistKey(trackName: string, artistName: string): string {
  return `${trackName.trim().toLowerCase()}|||${artistName.trim().toLowerCase()}`;
}

/**
 * Determines whether two recorded plays of the same (track, artist) represent
 * the same listening event across Spotify API (ms precision), Extended History
 * (second precision), and Account Data (minute-truncated HH:MM:00.000Z),
 * while preserving genuine back-to-back repeat plays of short tracks.
 */
export function arePlaysOverlapping(a: PlayTimingPoint, b: PlayTimingPoint): boolean {
  const diff = Math.abs(a.playedAtMs - b.playedAtMs);
  if (diff === 0) return true;
  if (diff > 90_000) return false;

  const aMinuteAligned = a.playedAtMs % 60_000 === 0;
  const bMinuteAligned = b.playedAtMs % 60_000 === 0;

  // Cross-format comparison where one side is minute-truncated Account Data ("YYYY-MM-DD HH:MM")
  if (aMinuteAligned !== bMinuteAligned) {
    const minuteMs = aMinuteAligned ? a.playedAtMs : b.playedAtMs;
    const exactMs = aMinuteAligned ? b.playedAtMs : a.playedAtMs;
    const delta = exactMs - minuteMs;
    return delta >= -20_000 && delta <= 75_000;
  }

  // Same precision: two real repeat plays of a track of length minDur must be at least ~minDur apart
  const durA = a.msPlayed > 0 ? a.msPlayed : 90_000;
  const durB = b.msPlayed > 0 ? b.msPlayed : 90_000;
  const minDur = Math.min(durA, durB);
  const maxOverlapWindow = Math.min(90_000, Math.max(15_000, minDur - 3_000));
  return diff <= maxOverlapWindow;
}

/**
 * Sorts and merges overlapping plays across multiple imported JSON files
 * (e.g. when a user selects both Account Data and Extended History together),
 * keeping the richer metadata (albumName, spotifyTrackId, exact timestamp).
 */
export function mergeAndSortImportRows(rows: ImportPlayRow[]): ImportPlayRow[] {
  const sorted = [...rows].sort((a, b) => a.playedAtMs - b.playedAtMs);
  const kept: ImportPlayRow[] = [];
  const lastIndexByKey = new Map<string, number[]>();

  for (const row of sorted) {
    const key = makeTrackArtistKey(row.trackName, row.artistName);
    const indices = lastIndexByKey.get(key) || [];

    // Prune old indices outside 90s window
    while (indices.length > 0 && row.playedAtMs - kept[indices[0]].playedAtMs > 90_000) {
      indices.shift();
    }

    const matchIdx = indices.find((idx) => arePlaysOverlapping(kept[idx], row));
    if (matchIdx !== undefined) {
      const existing = kept[matchIdx];
      const preferIncomingTime =
        existing.playedAtMs % 60_000 === 0 && row.playedAtMs % 60_000 !== 0;
      kept[matchIdx] = {
        ...existing,
        playedAt: preferIncomingTime ? row.playedAt : existing.playedAt,
        playedAtMs: preferIncomingTime ? row.playedAtMs : existing.playedAtMs,
        albumName: existing.albumName || row.albumName || null,
        spotifyTrackId: existing.spotifyTrackId || row.spotifyTrackId || null,
        msPlayed: Math.max(existing.msPlayed, row.msPlayed),
      };
      continue;
    }

    const newIdx = kept.length;
    kept.push(row);
    indices.push(newIdx);
    lastIndexByKey.set(key, indices);
  }

  return kept.sort((a, b) => a.playedAtMs - b.playedAtMs);
}
