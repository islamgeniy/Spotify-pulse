import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  Clock,
  Disc,
  ExternalLink,
  Flame,
  History,
  Mic2,
  Music2,
  Sparkles,
  X,
} from 'lucide-react';
import type { EntityDetailResponse, EntityRef } from '../../shared/types';
import { buildDemoEntityDetail } from '../demoData';
import { ArtworkThumb } from './ArtworkThumb';

function formatMinutesOrHours(min: number): string {
  if (min < 90) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

function formatShortDate(ms: number | null): string {
  if (!ms) return '—';
  return new Date(ms).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function formatDateTime(ms: number): string {
  return new Date(ms).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function EntityDetailModal({
  initialEntity,
  demoMode,
  tzOffsetMinutes,
  timeZone,
  onJumpToDate,
  onJumpToMonth,
  onClose,
}: {
  initialEntity: EntityRef;
  demoMode: boolean;
  tzOffsetMinutes: number;
  timeZone: string;
  onJumpToDate: (ymd: string) => void;
  onJumpToMonth: (ym: string) => void;
  onClose: () => void;
}) {
  const [stack, setStack] = useState<EntityRef[]>([initialEntity]);
  const [detail, setDetail] = useState<EntityDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [hoverMonthIdx, setHoverMonthIdx] = useState<number | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const currentRef = stack[stack.length - 1];

  useEffect(() => {
    setStack([initialEntity]);
  }, [initialEntity]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    abortRef.current?.abort();
    setHoverMonthIdx(null);

    if (demoMode) {
      setDetail(buildDemoEntityDetail(currentRef));
      setLoading(false);
      setError(null);
      return;
    }

    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    setError(null);

    const qs = new URLSearchParams({
      kind: currentRef.kind,
      name: currentRef.name,
      tzOffset: String(tzOffsetMinutes),
    });
    if (currentRef.artistName) qs.set('artist', currentRef.artistName);
    if (timeZone) qs.set('tz', timeZone);

    fetch(`/api/entity?${qs.toString()}`, { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) {
          const data = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(data.error || `HTTP ${res.status}`);
        }
        return (await res.json()) as EntityDetailResponse;
      })
      .then((data) => {
        if (!controller.signal.aborted) {
          setDetail(data);
        }
      })
      .catch((err) => {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        if (!controller.signal.aborted) {
          setError(err instanceof Error ? err.message : 'Failed to load profile.');
        }
      })
      .finally(() => {
        if (abortRef.current === controller) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [currentRef, demoMode, tzOffsetMinutes, timeZone]);

  const pushEntity = (next: EntityRef) => {
    if (
      next.kind === currentRef.kind &&
      next.name === currentRef.name &&
      next.artistName === currentRef.artistName
    ) {
      return;
    }
    setStack((prev) => [...prev, next]);
  };

  const maxMonthlyMin = Math.max(1, ...(detail?.monthlyTimeline.map((m) => m.minutes) ?? [1]));
  const maxHourlyMin = Math.max(1, ...(detail?.hourly.map((h) => h.minutes) ?? [1]));
  const hoveredMonth =
    hoverMonthIdx !== null && detail ? detail.monthlyTimeline[hoverMonthIdx] : null;

  return (
    <div className="modal-backdrop drawer-backdrop" onClick={onClose}>
      <div className="drawer-panel" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header drawer-topbar">
          <div className="title-with-icon">
            {stack.length > 1 && (
              <button
                type="button"
                className="icon-btn"
                onClick={() => setStack((prev) => prev.slice(0, -1))}
                aria-label="Back"
                title="Back"
              >
                <ArrowLeft size={17} />
              </button>
            )}
            <span className="entity-kind-pill">
              {currentRef.kind === 'artist' ? (
                <>
                  <Mic2 size={12} /> Artist Deep-Dive
                </>
              ) : currentRef.kind === 'track' ? (
                <>
                  <Music2 size={12} /> Song Deep-Dive
                </>
              ) : (
                <>
                  <Disc size={12} /> Album Deep-Dive
                </>
              )}
            </span>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        {loading && !detail ? (
          <div className="loading-state">Loading lifetime history…</div>
        ) : error ? (
          <div className="alert-box error">{error}</div>
        ) : detail ? (
          <div className="drawer-body">
            {/* Hero Identity */}
            <div className="entity-hero">
              <ArtworkThumb
                url={detail.imageUrl}
                title={detail.name}
                subtitle={detail.subtitle || undefined}
                size={76}
                rounded={detail.kind === 'artist' ? 999 : 16}
              />
              <div className="entity-hero-meta">
                <div className="entity-badges-row">
                  {detail.summary.allTimeRank && (
                    <span className="rank-pill">#{detail.summary.allTimeRank} All-Time</span>
                  )}
                  <span className="share-pill">
                    {detail.summary.allTimeSharePct}% of lifetime listening
                  </span>
                </div>
                <h2 className="entity-title">{detail.name}</h2>
                <div className="entity-links-row">
                  {detail.kind !== 'artist' && detail.subtitle && (
                    <button
                      type="button"
                      className="entity-parent-link"
                      onClick={() => pushEntity({ kind: 'artist', name: detail.subtitle! })}
                    >
                      <Mic2 size={13} />
                      {detail.subtitle}
                    </button>
                  )}
                  {detail.kind === 'track' && detail.albumName && (
                    <button
                      type="button"
                      className="entity-parent-link"
                      onClick={() =>
                        pushEntity({
                          kind: 'album',
                          name: detail.albumName!,
                          artistName: detail.subtitle || undefined,
                        })
                      }
                    >
                      <Disc size={13} />
                      {detail.albumName}
                    </button>
                  )}
                  {detail.spotifyUrl && (
                    <a
                      href={detail.spotifyUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="entity-parent-link accent"
                    >
                      Open in Spotify <ExternalLink size={12} />
                    </a>
                  )}
                </div>
              </div>
            </div>

            {/* 4 Lifetime KPI Tiles */}
            <div className="entity-kpi-grid">
              <div className="mini-kpi">
                <span className="mini-kpi-label">Lifetime Time</span>
                <strong>
                  {detail.summary.totalMinutes >= 120
                    ? `${detail.summary.totalHours.toLocaleString()} hrs`
                    : `${detail.summary.totalMinutes.toLocaleString()} min`}
                </strong>
                <small>{detail.summary.totalMinutes.toLocaleString()} exact min</small>
              </div>

              <div className="mini-kpi">
                <span className="mini-kpi-label">Total Streams</span>
                <strong>{detail.summary.totalStreams.toLocaleString()}</strong>
                <small>
                  {detail.summary.activeDays} active days · {detail.summary.completionPct}% full plays
                </small>
              </div>

              <div className="mini-kpi">
                <span className="mini-kpi-label">
                  <Sparkles size={12} className="accent-icon" /> First Heard
                </span>
                <strong>{formatShortDate(detail.summary.firstPlayedMs)}</strong>
                <small>
                  {detail.kind === 'artist' && detail.summary.firstTrackName
                    ? `Via "${detail.summary.firstTrackName}"`
                    : `Last: ${formatShortDate(detail.summary.lastPlayedMs)}`}
                </small>
              </div>

              <div className="mini-kpi">
                <span className="mini-kpi-label">
                  <Flame size={12} className="accent-icon" /> Peak Day
                </span>
                {detail.summary.peakDay ? (
                  <>
                    <button
                      type="button"
                      className="inline-jump-btn"
                      onClick={() => {
                        onJumpToDate(detail.summary.peakDay!.date);
                        onClose();
                      }}
                      title="Inspect this day on dashboard"
                    >
                      {detail.summary.peakDay.date}
                    </button>
                    <small>
                      {detail.summary.peakDay.minutes}m ({detail.summary.peakDay.streams}x) · Peak{' '}
                      {detail.summary.peakHourWindow}
                    </small>
                  </>
                ) : (
                  <>
                    <strong>—</strong>
                    <small>Peak {detail.summary.peakHourWindow}</small>
                  </>
                )}
              </div>
            </div>

            {/* Monthly History Sparkline */}
            {detail.monthlyTimeline.length > 0 && (
              <div className="drawer-section">
                <div className="drawer-sec-header">
                  <div>
                    <h4>Monthly Listening Trajectory</h4>
                    <p>Click any month bar to open it on the dashboard</p>
                  </div>
                  <span className="spark-readout">
                    {hoveredMonth
                      ? `${hoveredMonth.sublabel}: ${formatMinutesOrHours(hoveredMonth.minutes)} (${hoveredMonth.streams}x)`
                      : `${detail.monthlyTimeline.length} ${detail.monthlyTimeline.length === 1 ? 'month' : 'months'} span`}
                  </span>
                </div>
                <div
                  className="entity-spark-bars"
                  onMouseLeave={() => setHoverMonthIdx(null)}
                  style={{
                    gridTemplateColumns: `repeat(${detail.monthlyTimeline.length}, minmax(0, 1fr))`,
                  }}
                >
                  {detail.monthlyTimeline.map((m, idx) => {
                    const pct = m.minutes > 0 ? Math.max(8, (m.minutes / maxMonthlyMin) * 100) : 3;
                    return (
                      <button
                        key={m.key}
                        type="button"
                        className={`spark-col ${m.minutes === maxMonthlyMin && m.minutes > 0 ? 'peak' : ''}`}
                        onMouseEnter={() => setHoverMonthIdx(idx)}
                        onFocus={() => setHoverMonthIdx(idx)}
                        onClick={() => {
                          if (m.minutes > 0) {
                            onJumpToMonth(m.key);
                            onClose();
                          }
                        }}
                        aria-label={`${m.sublabel}: ${m.minutes} minutes`}
                      >
                        <span
                          className="spark-fill"
                          style={{
                            height: `${pct}%`,
                            opacity: m.minutes > 0 ? 0.45 + 0.55 * (m.minutes / maxMonthlyMin) : 0.14,
                          }}
                        />
                      </button>
                    );
                  })}
                </div>
                <div className="spark-axis">
                  <span>{detail.monthlyTimeline[0]?.label}</span>
                  {detail.monthlyTimeline.length > 2 && (
                    <span>
                      {detail.monthlyTimeline[Math.floor(detail.monthlyTimeline.length / 2)]?.label}
                    </span>
                  )}
                  {detail.monthlyTimeline.length > 1 && (
                    <span>{detail.monthlyTimeline[detail.monthlyTimeline.length - 1]?.label}</span>
                  )}
                </div>
              </div>
            )}

            {/* 24-Hour Clock Signature */}
            <div className="drawer-section">
              <div className="drawer-sec-header">
                <h4>
                  <Clock size={14} className="accent-icon" /> 24-Hour Rhythm
                </h4>
                <span className="spark-readout">Peak {detail.summary.peakHourWindow}</span>
              </div>
              <div className="clock-bars compact">
                {detail.hourly.map((h) => {
                  const pct = h.minutes > 0 ? Math.max(10, (h.minutes / maxHourlyMin) * 100) : 4;
                  return (
                    <div
                      key={h.hour}
                      className="clock-bar-wrap"
                      title={`${String(h.hour).padStart(2, '0')}:00 — ${h.minutes} min (${h.streams}x)`}
                    >
                      <div
                        className={`clock-bar ${h.minutes === maxHourlyMin && h.minutes > 0 ? 'peak' : ''}`}
                        style={{
                          height: `${pct}%`,
                          opacity: h.minutes > 0 ? 0.35 + 0.65 * (h.minutes / maxHourlyMin) : 0.12,
                        }}
                      />
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Artist or Album Tracklist */}
            {detail.relatedTracks.length > 0 && (
              <div className="drawer-section">
                <div className="drawer-sec-header">
                  <h4>
                    <Music2 size={14} className="accent-icon" />{' '}
                    {detail.kind === 'artist'
                      ? `Your Top ${detail.name} Songs`
                      : 'Played Tracks on Album'}
                  </h4>
                  <span className="spark-readout">{detail.relatedTracks.length} ranked</span>
                </div>
                <div className="rank-list compact">
                  {detail.relatedTracks.slice(0, 10).map((t) => (
                    <button
                      key={`${t.trackName}-${t.artistName}`}
                      type="button"
                      className="rank-row interactive-row"
                      onClick={() =>
                        pushEntity({
                          kind: 'track',
                          name: t.trackName,
                          artistName: t.artistName,
                        })
                      }
                    >
                      <span className={`rank-num ${t.rank <= 3 ? 'top3' : ''}`}>{t.rank}</span>
                      <ArtworkThumb
                        url={t.albumImageUrl}
                        title={t.trackName}
                        subtitle={t.artistName}
                        size={36}
                      />
                      <div className="rank-info">
                        <span className="rank-primary">{t.trackName}</span>
                        <span className="rank-secondary">
                          {t.albumName ? `${t.albumName} · ` : ''}
                          {t.sharePct}% of {detail.kind} time
                        </span>
                      </div>
                      <div className="rank-metrics">
                        <strong>{formatMinutesOrHours(t.minutes)}</strong>
                        <span>{t.streams}x</span>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Artist Albums */}
            {detail.relatedAlbums.length > 0 && (
              <div className="drawer-section">
                <div className="drawer-sec-header">
                  <h4>
                    <Disc size={14} className="accent-icon" /> Top Albums Played
                  </h4>
                </div>
                <div className="album-chips-grid">
                  {detail.relatedAlbums.slice(0, 6).map((al) => (
                    <button
                      key={al.albumName}
                      type="button"
                      className="album-chip-card"
                      onClick={() =>
                        pushEntity({
                          kind: 'album',
                          name: al.albumName,
                          artistName: al.artistName,
                        })
                      }
                    >
                      <ArtworkThumb
                        url={al.albumImageUrl}
                        title={al.albumName}
                        subtitle={al.artistName}
                        size={40}
                      />
                      <div className="album-chip-info">
                        <strong>{al.albumName}</strong>
                        <small>
                          {formatMinutesOrHours(al.minutes)} · {al.streams} plays
                        </small>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Recent Plays History */}
            {detail.recentPlays.length > 0 && (
              <div className="drawer-section">
                <div className="drawer-sec-header">
                  <h4>
                    <History size={14} className="accent-icon" /> Recent Plays
                  </h4>
                  <span className="spark-readout">Latest {detail.recentPlays.length}</span>
                </div>
                <div className="recent-log-list">
                  {detail.recentPlays.slice(0, 10).map((p) => (
                    <div key={p.id} className="recent-log-row">
                      <span className="recent-log-track">{p.trackName}</span>
                      <span className="recent-log-meta">
                        <Calendar size={11} /> {formatDateTime(p.playedAtMs)} ·{' '}
                        {(p.msPlayed / 60_000).toFixed(1)}m
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}
