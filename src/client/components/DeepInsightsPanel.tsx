import { useState } from 'react';
import {
  Compass,
  ExternalLink,
  Flame,
  HeartHandshake,
  PlayCircle,
  RotateCcw,
  SkipForward,
  Sparkles,
  Timer,
} from 'lucide-react';
import type { DeepInsights, EntityRef, PeriodGranularity } from '../../shared/types';
import { ArtworkThumb } from './ArtworkThumb';

type InsightTab = 'discoveries' | 'sessions' | 'loyalty';

function formatMinutesOrHours(min: number): string {
  if (min < 90) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

function formatShortDate(ms: number): string {
  return new Date(ms).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });
}

export function DeepInsightsPanel({
  period,
  insights,
  onSelectEntity,
  onSelectDate,
}: {
  period: PeriodGranularity;
  insights: DeepInsights;
  onSelectEntity: (ref: EntityRef) => void;
  onSelectDate: (ymd: string) => void;
}) {
  const [tab, setTab] = useState<InsightTab>('discoveries');

  const { discoveries, forgottenGems, sessions, loyalty } = insights;
  const comfortPct = Math.max(0, 100 - discoveries.newListeningSharePct);

  return (
    <section className="card insights-card">
      <div className="card-header compact insights-header">
        <div>
          <h2 className="card-title">Deep Listening Intelligence</h2>
          <p className="card-subtitle">
            First-time discoveries, forgotten favorites, marathon sessions &amp; replay loyalty — click any item to inspect
          </p>
        </div>

        <div className="mini-tabs insights-tabs" role="tablist" aria-label="Deep analytics">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'discoveries'}
            className={`mini-tab ${tab === 'discoveries' ? 'active' : ''}`}
            onClick={() => setTab('discoveries')}
          >
            <Compass size={14} />
            Discoveries &amp; Gems
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'sessions'}
            className={`mini-tab ${tab === 'sessions' ? 'active' : ''}`}
            onClick={() => setTab('sessions')}
          >
            <Timer size={14} />
            Sessions &amp; Marathons
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'loyalty'}
            className={`mini-tab ${tab === 'loyalty' ? 'active' : ''}`}
            onClick={() => setTab('loyalty')}
          >
            <HeartHandshake size={14} />
            Loyalty &amp; Skips
          </button>
        </div>
      </div>

      {/* TAB 1: Discoveries & Forgotten Gems */}
      {tab === 'discoveries' && (
        <div className="insights-two-col">
          <div className="insight-pane">
            <div className="pane-head">
              <div className="title-with-icon">
                <Sparkles size={16} className="accent-icon" />
                <h4>Fresh Finds in This Window</h4>
              </div>
              {period !== 'all' && (
                <span className="pane-stat-pill">
                  {discoveries.newArtistsCount} new artists · {discoveries.newTracksCount} songs
                </span>
              )}
            </div>

            {period === 'all' ? (
              <div className="empty-list compact">
                Switch to <strong>Month</strong>, <strong>Week</strong>, or <strong>Year</strong> to
                see which artists and songs you discovered for the very first time in that period.
              </div>
            ) : (
              <>
                <div className="exploration-meter">
                  <div className="meter-labels">
                    <span>
                      New Artist Exploration: <strong>{discoveries.newListeningSharePct}%</strong>
                    </span>
                    <span>Familiar Rotation: {comfortPct}%</span>
                  </div>
                  <div className="meter-track">
                    <div
                      className="meter-fill"
                      style={{ width: `${Math.max(3, discoveries.newListeningSharePct)}%` }}
                    />
                  </div>
                </div>

                {discoveries.topNewArtists.length === 0 && discoveries.topNewTracks.length === 0 ? (
                  <div className="empty-list compact">
                    100% familiar favorites in this window — zero brand-new artists or songs heard for the first time.
                  </div>
                ) : (
                  <div className="rank-list compact">
                    {discoveries.topNewArtists.slice(0, 3).map((a) => (
                      <button
                        key={`na-${a.artistName}`}
                        type="button"
                        className="rank-row interactive-row"
                        onClick={() => onSelectEntity({ kind: 'artist', name: a.artistName })}
                      >
                        <ArtworkThumb
                          url={a.sampleImageUrl}
                          title={a.artistName}
                          size={38}
                          rounded={999}
                        />
                        <div className="rank-info">
                          <div className="rank-name-row">
                            <span className="rank-primary">{a.artistName}</span>
                            <span className="new-badge">NEW ARTIST</span>
                          </div>
                          <span className="rank-secondary">
                            Discovered {formatShortDate(a.firstPlayedMs)}
                            {a.firstTrackName ? ` via "${a.firstTrackName}"` : ''}
                          </span>
                        </div>
                        <div className="rank-metrics">
                          <strong>{formatMinutesOrHours(a.minutes)}</strong>
                          <span>{a.streams} plays</span>
                        </div>
                      </button>
                    ))}

                    {discoveries.topNewTracks.slice(0, 3).map((t) => (
                      <button
                        key={`nt-${t.trackName}-${t.artistName}`}
                        type="button"
                        className="rank-row interactive-row"
                        onClick={() =>
                          onSelectEntity({
                            kind: 'track',
                            name: t.trackName,
                            artistName: t.artistName,
                          })
                        }
                      >
                        <ArtworkThumb
                          url={t.albumImageUrl}
                          title={t.trackName}
                          subtitle={t.artistName}
                          size={38}
                        />
                        <div className="rank-info">
                          <div className="rank-name-row">
                            <span className="rank-primary">{t.trackName}</span>
                            <span className="new-badge subtle">FIRST SPIN</span>
                          </div>
                          <span className="rank-secondary">
                            {t.artistName} · First heard {formatShortDate(t.firstPlayedMs)}
                          </span>
                        </div>
                        <div className="rank-metrics">
                          <strong>{formatMinutesOrHours(t.minutes)}</strong>
                          <span>{t.streams}x</span>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>

          <div className="insight-pane">
            <div className="pane-head">
              <div className="title-with-icon">
                <RotateCcw size={16} className="accent-icon" />
                <h4>Forgotten Gems (Rediscover)</h4>
              </div>
              <span className="pane-stat-pill">Dormant 45+ days</span>
            </div>

            {forgottenGems.length === 0 ? (
              <div className="empty-list compact">
                No dormant heavy-rotation tracks yet — import your past Spotify JSON archives to surface old obsessions you haven&apos;t played lately.
              </div>
            ) : (
              <div className="rank-list compact">
                {forgottenGems.slice(0, 6).map((g) => (
                  <button
                    key={`${g.trackName}-${g.artistName}`}
                    type="button"
                    className="rank-row interactive-row"
                    onClick={() =>
                      onSelectEntity({
                        kind: 'track',
                        name: g.trackName,
                        artistName: g.artistName,
                      })
                    }
                  >
                    <ArtworkThumb
                      url={g.albumImageUrl}
                      title={g.trackName}
                      subtitle={g.artistName}
                      size={38}
                    />
                    <div className="rank-info">
                      <div className="rank-name-row">
                        <span className="rank-primary">{g.trackName}</span>
                        {g.spotifyTrackId && (
                          <a
                            href={`https://open.spotify.com/track/${g.spotifyTrackId}`}
                            target="_blank"
                            rel="noreferrer"
                            className="spotify-ext"
                            title="Play on Spotify"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <ExternalLink size={12} />
                          </a>
                        )}
                      </div>
                      <span className="rank-secondary">
                        {g.artistName} · {g.daysSinceLastPlay}d since last spin
                      </span>
                    </div>
                    <div className="rank-metrics">
                      <strong>{g.totalStreams} plays</strong>
                      <span>{formatMinutesOrHours(g.totalMinutes)}</span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: Sessions & Marathons */}
      {tab === 'sessions' && (
        <div className="insights-stack">
          <div className="insight-kpi-strip">
            <div className="insight-stat-box">
              <span>Listening Sessions</span>
              <strong>{sessions.totalSessions.toLocaleString()}</strong>
              <small>{sessions.multiTrackSessions} multi-song queues (&lt;15m gap)</small>
            </div>
            <div className="insight-stat-box">
              <span>Average Session</span>
              <strong>{formatMinutesOrHours(sessions.avgSessionMinutes)}</strong>
              <small>~{sessions.avgSessionStreams} songs per session</small>
            </div>
            <div className="insight-stat-box">
              <span>Longest Marathon</span>
              <strong>{formatMinutesOrHours(sessions.longestSessionMinutes)}</strong>
              <small>Continuous listening block</small>
            </div>
          </div>

          <div className="insights-two-col">
            <div className="insight-pane">
              <div className="pane-head">
                <div className="title-with-icon">
                  <Flame size={16} className="accent-icon" />
                  <h4>Longest Marathon Sessions</h4>
                </div>
                <span className="pane-stat-pill">Click to open day</span>
              </div>

              {sessions.marathons.length === 0 ? (
                <div className="empty-list compact">No listening sessions recorded in this period.</div>
              ) : (
                <div className="rank-list compact">
                  {sessions.marathons.map((m, idx) => (
                    <button
                      key={`${m.startMs}-${idx}`}
                      type="button"
                      className="marathon-row interactive-row"
                      onClick={() => onSelectDate(m.date)}
                    >
                      <div className="marathon-left">
                        <div className="marathon-tags">
                          <span className="vibe-tag">{m.vibeLabel}</span>
                          <span className="marathon-date">
                            {m.date} · {m.windowLabel}
                          </span>
                        </div>
                        <span className="rank-secondary">
                          Kicked off with <strong>{m.openerTrack}</strong> — {m.openerArtist}
                        </span>
                      </div>
                      <div className="rank-metrics">
                        <strong>{formatMinutesOrHours(m.minutes)}</strong>
                        <span>{m.streams} songs</span>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="insight-pane">
              <div className="pane-head">
                <div className="title-with-icon">
                  <PlayCircle size={16} className="accent-icon" />
                  <h4>Go-To Session Openers</h4>
                </div>
                <span className="pane-stat-pill">First song queued</span>
              </div>

              {sessions.topOpeners.length === 0 ? (
                <div className="empty-list compact">
                  Play multi-song sessions to reveal which tracks you reach for first.
                </div>
              ) : (
                <div className="rank-list compact">
                  {sessions.topOpeners.map((o) => (
                    <button
                      key={`${o.trackName}-${o.artistName}`}
                      type="button"
                      className="rank-row interactive-row"
                      onClick={() =>
                        onSelectEntity({
                          kind: 'track',
                          name: o.trackName,
                          artistName: o.artistName,
                        })
                      }
                    >
                      <ArtworkThumb
                        url={o.albumImageUrl}
                        title={o.trackName}
                        subtitle={o.artistName}
                        size={38}
                      />
                      <div className="rank-info">
                        <span className="rank-primary">{o.trackName}</span>
                        <span className="rank-secondary">{o.artistName}</span>
                      </div>
                      <div className="rank-metrics">
                        <strong>{o.openedCount}x</strong>
                        <span>sessions</span>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: Loyalty & Skips */}
      {tab === 'loyalty' && (
        <div className="insights-stack">
          <div className="insight-kpi-strip two">
            <div className="insight-stat-box">
              <span>Repeat Rotation Share</span>
              <strong>{loyalty.repeatTrackSharePct}%</strong>
              <small>Of streams came from tracks spun 2+ times in this window</small>
            </div>
            <div className="insight-stat-box">
              <span>Early Skip Rate (&lt;30s)</span>
              <strong>{loyalty.windowSkipRatePct}%</strong>
              <small>Captured automatically from imported Spotify JSON history</small>
            </div>
          </div>

          <div className="insights-two-col">
            <div className="insight-pane">
              <div className="pane-head">
                <div className="title-with-icon">
                  <HeartHandshake size={16} className="accent-icon" />
                  <h4>Unskippable Heavy Rotation</h4>
                </div>
                <span className="pane-stat-pill">Highest completion</span>
              </div>

              {loyalty.unskippable.length === 0 ? (
                <div className="empty-list compact">
                  Need at least 2 full plays of a song in this window to rank replay loyalty.
                </div>
              ) : (
                <div className="rank-list compact">
                  {loyalty.unskippable.map((t) => (
                    <button
                      key={`unskip-${t.trackName}-${t.artistName}`}
                      type="button"
                      className="rank-row interactive-row"
                      onClick={() =>
                        onSelectEntity({
                          kind: 'track',
                          name: t.trackName,
                          artistName: t.artistName,
                        })
                      }
                    >
                      <ArtworkThumb
                        url={t.albumImageUrl}
                        title={t.trackName}
                        subtitle={t.artistName}
                        size={38}
                      />
                      <div className="rank-info">
                        <span className="rank-primary">{t.trackName}</span>
                        <span className="rank-secondary">
                          {t.artistName} · {t.completionPct}% avg listen
                        </span>
                      </div>
                      <div className="rank-metrics">
                        <strong>{t.fullStreams}x</strong>
                        <span>{formatMinutesOrHours(t.minutes)}</span>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="insight-pane">
              <div className="pane-head">
                <div className="title-with-icon">
                  <SkipForward size={16} className="muted-icon" />
                  <h4>Most Skipped Tracks</h4>
                </div>
                <span className="pane-stat-pill">Early skips</span>
              </div>

              {loyalty.mostSkipped.length === 0 ? (
                <div className="empty-list compact">
                  No early skips detected in this window (Spotify&apos;s live API only logs plays &ge;30s;
                  import Privacy JSON files to analyze 5–29s skips).
                </div>
              ) : (
                <div className="rank-list compact">
                  {loyalty.mostSkipped.map((t) => (
                    <button
                      key={`skip-${t.trackName}-${t.artistName}`}
                      type="button"
                      className="rank-row interactive-row"
                      onClick={() =>
                        onSelectEntity({
                          kind: 'track',
                          name: t.trackName,
                          artistName: t.artistName,
                        })
                      }
                    >
                      <ArtworkThumb
                        url={t.albumImageUrl}
                        title={t.trackName}
                        subtitle={t.artistName}
                        size={38}
                      />
                      <div className="rank-info">
                        <span className="rank-primary">{t.trackName}</span>
                        <span className="rank-secondary">
                          {t.artistName} · {t.completionPct}% avg completion
                        </span>
                      </div>
                      <div className="rank-metrics">
                        <strong>{t.shortSkips} skips</strong>
                        <span>{t.attempts} tries</span>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
