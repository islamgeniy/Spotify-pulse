import { useState, type KeyboardEvent } from 'react';
import { ExternalLink, History, Mic2, Music2, Disc } from 'lucide-react';
import type {
  EntityRef,
  RecentPlayItem,
  TopAlbumItem,
  TopArtistItem,
  TopTrackItem,
} from '../../shared/types';
import { ArtworkThumb } from './ArtworkThumb';

function formatMinutesOrHours(min: number): string {
  if (min < 90) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

function formatRelativeTime(ms: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 60) return 'just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  const dt = new Date(ms);
  return dt.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function onRowKey(e: KeyboardEvent<HTMLDivElement>, activate: () => void) {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    activate();
  }
}

export function TopLists({
  topTracks,
  topArtists,
  topAlbums,
  recentPlays,
  onSelectEntity,
}: {
  topTracks: TopTrackItem[];
  topArtists: TopArtistItem[];
  topAlbums: TopAlbumItem[];
  recentPlays: RecentPlayItem[];
  onSelectEntity: (ref: EntityRef) => void;
}) {
  const [rightTab, setRightTab] = useState<'albums' | 'recent'>('recent');

  const maxTrackMs = Math.max(1, topTracks[0]?.msPlayed ?? 1);
  const maxArtistMs = Math.max(1, topArtists[0]?.msPlayed ?? 1);
  const maxAlbumMs = Math.max(1, topAlbums[0]?.msPlayed ?? 1);

  return (
    <div className="lists-layout">
      {/* Top Tracks */}
      <section className="card list-card">
        <div className="card-header compact">
          <div className="title-with-icon">
            <Music2 size={18} className="accent-icon" />
            <div>
              <h3 className="card-title">Top Songs</h3>
              <p className="card-subtitle">Click any song for its lifetime profile</p>
            </div>
          </div>
        </div>

        {topTracks.length === 0 ? (
          <div className="empty-list">No tracks recorded in this period yet.</div>
        ) : (
          <div className="rank-list">
            {topTracks.slice(0, 10).map((t) => {
              const openTrack = () =>
                onSelectEntity({
                  kind: 'track',
                  name: t.trackName,
                  artistName: t.artistName,
                });
              return (
                <div
                  key={`${t.trackName}-${t.artistName}`}
                  className="rank-row interactive-row"
                  role="button"
                  tabIndex={0}
                  onClick={openTrack}
                  onKeyDown={(e) => onRowKey(e, openTrack)}
                >
                  <span className={`rank-num ${t.rank <= 3 ? 'top3' : ''}`}>{t.rank}</span>
                  <ArtworkThumb
                    url={t.albumImageUrl}
                    title={t.trackName}
                    subtitle={t.artistName}
                    size={42}
                  />
                  <div className="rank-info">
                    <div className="rank-name-row">
                      <span className="rank-primary" title={t.trackName}>
                        {t.trackName}
                      </span>
                      {t.isNew && <span className="new-badge">NEW</span>}
                      {t.spotifyTrackId && (
                        <a
                          href={`https://open.spotify.com/track/${t.spotifyTrackId}`}
                          target="_blank"
                          rel="noreferrer"
                          className="spotify-ext"
                          title="Open in Spotify"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <ExternalLink size={12} />
                        </a>
                      )}
                    </div>
                    <span className="rank-secondary">{t.artistName}</span>
                    <div className="share-bar">
                      <div
                        className="share-fill"
                        style={{ width: `${Math.max(4, (t.msPlayed / maxTrackMs) * 100)}%` }}
                      />
                    </div>
                  </div>
                  <div className="rank-metrics">
                    <strong>{formatMinutesOrHours(t.minutes)}</strong>
                    <span>{t.streams}x</span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Top Artists */}
      <section className="card list-card">
        <div className="card-header compact">
          <div className="title-with-icon">
            <Mic2 size={18} className="accent-icon" />
            <div>
              <h3 className="card-title">Top Artists</h3>
              <p className="card-subtitle">Click any artist for discography &amp; sparkline</p>
            </div>
          </div>
        </div>

        {topArtists.length === 0 ? (
          <div className="empty-list">No artists recorded in this period yet.</div>
        ) : (
          <div className="rank-list">
            {topArtists.slice(0, 10).map((a) => {
              const openArtist = () =>
                onSelectEntity({ kind: 'artist', name: a.artistName });
              return (
                <div
                  key={a.artistName}
                  className="rank-row interactive-row"
                  role="button"
                  tabIndex={0}
                  onClick={openArtist}
                  onKeyDown={(e) => onRowKey(e, openArtist)}
                >
                  <span className={`rank-num ${a.rank <= 3 ? 'top3' : ''}`}>{a.rank}</span>
                  <ArtworkThumb
                    url={a.sampleImageUrl}
                    title={a.artistName}
                    size={42}
                    rounded={999}
                  />
                  <div className="rank-info">
                    <div className="rank-name-row">
                      <span className="rank-primary">{a.artistName}</span>
                      {a.isNew && <span className="new-badge">NEW</span>}
                      {a.spotifyArtistId && (
                        <a
                          href={`https://open.spotify.com/artist/${a.spotifyArtistId}`}
                          target="_blank"
                          rel="noreferrer"
                          className="spotify-ext"
                          title="Open in Spotify"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <ExternalLink size={12} />
                        </a>
                      )}
                    </div>
                    <span className="rank-secondary">
                      {a.uniqueTracks} {a.uniqueTracks === 1 ? 'song' : 'songs'} · {a.sharePct}% of time
                    </span>
                    <div className="share-bar">
                      <div
                        className="share-fill"
                        style={{ width: `${Math.max(4, (a.msPlayed / maxArtistMs) * 100)}%` }}
                      />
                    </div>
                  </div>
                  <div className="rank-metrics">
                    <strong>{formatMinutesOrHours(a.minutes)}</strong>
                    <span>{a.streams} plays</span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Recent Streams / Top Albums toggle card */}
      <section className="card list-card">
        <div className="card-header compact">
          <div className="mini-tabs">
            <button
              type="button"
              className={`mini-tab ${rightTab === 'recent' ? 'active' : ''}`}
              onClick={() => setRightTab('recent')}
            >
              <History size={14} />
              Recent Streams
            </button>
            <button
              type="button"
              className={`mini-tab ${rightTab === 'albums' ? 'active' : ''}`}
              onClick={() => setRightTab('albums')}
            >
              <Disc size={14} />
              Top Albums
            </button>
          </div>
        </div>

        {rightTab === 'recent' ? (
          recentPlays.length === 0 ? (
            <div className="empty-list">No plays in this range yet.</div>
          ) : (
            <div className="rank-list">
              {recentPlays.slice(0, 10).map((p) => {
                const openRecent = () =>
                  onSelectEntity({
                    kind: 'track',
                    name: p.trackName,
                    artistName: p.artistName,
                  });
                return (
                  <div
                    key={p.id}
                    className="rank-row interactive-row"
                    role="button"
                    tabIndex={0}
                    onClick={openRecent}
                    onKeyDown={(e) => onRowKey(e, openRecent)}
                  >
                    <ArtworkThumb
                      url={p.albumImageUrl}
                      title={p.trackName}
                      subtitle={p.artistName}
                      size={40}
                    />
                    <div className="rank-info">
                      <span className="rank-primary" title={p.trackName}>
                        {p.trackName}
                      </span>
                      <span className="rank-secondary">{p.artistName}</span>
                    </div>
                    <div className="rank-metrics">
                      <strong>{formatRelativeTime(p.playedAtMs)}</strong>
                      <span>{(p.msPlayed / 60_000).toFixed(1)}m</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )
        ) : topAlbums.length === 0 ? (
          <div className="empty-list">
            Album titles appear automatically from live syncs and Extended History imports.
          </div>
        ) : (
          <div className="rank-list">
            {topAlbums.slice(0, 10).map((al) => {
              const openAlbum = () =>
                onSelectEntity({
                  kind: 'album',
                  name: al.albumName,
                  artistName: al.artistName,
                });
              return (
                <div
                  key={`${al.albumName}-${al.artistName}`}
                  className="rank-row interactive-row"
                  role="button"
                  tabIndex={0}
                  onClick={openAlbum}
                  onKeyDown={(e) => onRowKey(e, openAlbum)}
                >
                  <span className={`rank-num ${al.rank <= 3 ? 'top3' : ''}`}>{al.rank}</span>
                  <ArtworkThumb
                    url={al.albumImageUrl}
                    title={al.albumName}
                    subtitle={al.artistName}
                    size={42}
                  />
                  <div className="rank-info">
                    <span className="rank-primary" title={al.albumName}>
                      {al.albumName}
                    </span>
                    <span className="rank-secondary">{al.artistName}</span>
                    <div className="share-bar">
                      <div
                        className="share-fill"
                        style={{ width: `${Math.max(4, (al.msPlayed / maxAlbumMs) * 100)}%` }}
                      />
                    </div>
                  </div>
                  <div className="rank-metrics">
                    <strong>{formatMinutesOrHours(al.minutes)}</strong>
                    <span>{al.streams} plays</span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
