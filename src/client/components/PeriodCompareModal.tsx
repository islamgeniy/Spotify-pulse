import { useEffect, useRef, useState } from 'react';
import {
  ArrowDownRight,
  ArrowLeftRight,
  ArrowUpRight,
  GitCompareArrows,
  Minus,
  Sparkles,
  X,
} from 'lucide-react';
import type {
  EntityRef,
  PeriodComparisonResponse,
  PeriodGranularity,
  RankMoverItem,
} from '../../shared/types';
import { buildDemoComparison } from '../demoData';
import { ArtworkThumb } from './ArtworkThumb';
import { stepAnchorDate } from './PeriodNavigator';

type CompareGranularity = Exclude<PeriodGranularity, 'all'>;

const COMPARE_PERIODS: Array<{ id: CompareGranularity; label: string }> = [
  { id: 'day', label: 'Day vs Day' },
  { id: 'week', label: 'Week vs Week' },
  { id: 'month', label: 'Month vs Month' },
  { id: 'year', label: 'Year vs Year' },
];

function MoverBadge({ item }: { item: RankMoverItem }) {
  if (item.rankA === null) {
    return <span className="mover-chip new">NEW</span>;
  }
  const d = item.rankDelta ?? 0;
  if (d > 0) {
    return (
      <span className="mover-chip up">
        <ArrowUpRight size={12} />+{d}
      </span>
    );
  }
  if (d < 0) {
    return (
      <span className="mover-chip down">
        <ArrowDownRight size={12} />
        {d}
      </span>
    );
  }
  return (
    <span className="mover-chip same">
      <Minus size={11} />
    </span>
  );
}

function DeltaPill({ pct }: { pct: number | null }) {
  if (pct === null) return null;
  const isUp = pct >= 0;
  return (
    <span className={`delta-chip ${isUp ? 'up' : 'down'}`}>
      {isUp ? <ArrowUpRight size={12} /> : <ArrowDownRight size={12} />}
      {Math.abs(pct)}%
    </span>
  );
}

export function PeriodCompareModal({
  initialPeriod,
  initialAnchorB,
  todayStr,
  demoMode,
  tzOffsetMinutes,
  timeZone,
  onSelectEntity,
  onClose,
}: {
  initialPeriod: PeriodGranularity;
  initialAnchorB: string;
  todayStr: string;
  demoMode: boolean;
  tzOffsetMinutes: number;
  timeZone: string;
  onSelectEntity: (ref: EntityRef) => void;
  onClose: () => void;
}) {
  const defaultGranularity: CompareGranularity =
    initialPeriod === 'all' ? 'month' : initialPeriod;

  const [granularity, setGranularity] = useState<CompareGranularity>(defaultGranularity);
  const [anchorB, setAnchorB] = useState<string>(initialAnchorB);
  const [anchorA, setAnchorA] = useState<string>(() =>
    stepAnchorDate(initialAnchorB, defaultGranularity, -1, todayStr)
  );

  const [data, setData] = useState<PeriodComparisonResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('.drawer-backdrop')) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const handleGranularityChange = (next: CompareGranularity) => {
    setGranularity(next);
    setAnchorA(stepAnchorDate(anchorB, next, -1, todayStr));
  };

  useEffect(() => {
    abortRef.current?.abort();

    if (demoMode) {
      setData(buildDemoComparison(granularity, anchorA, anchorB));
      setLoading(false);
      setError(null);
      return;
    }

    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    setError(null);

    const qs = new URLSearchParams({
      period: granularity,
      anchorA,
      anchorB,
      tzOffset: String(tzOffsetMinutes),
    });
    if (timeZone) qs.set('tz', timeZone);

    fetch(`/api/compare?${qs.toString()}`, { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) {
          const errJson = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(errJson.error || `HTTP ${res.status}`);
        }
        return (await res.json()) as PeriodComparisonResponse;
      })
      .then((resData) => {
        if (!controller.signal.aborted) {
          setData(resData);
        }
      })
      .catch((err) => {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        if (!controller.signal.aborted) {
          setError(err instanceof Error ? err.message : 'Failed to compare periods.');
        }
      })
      .finally(() => {
        if (abortRef.current === controller) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [granularity, anchorA, anchorB, demoMode, tzOffsetMinutes, timeZone]);

  const maxHr = Math.max(
    1,
    ...(data?.hourlyA.map((h) => h.minutes) ?? [1]),
    ...(data?.hourlyB.map((h) => h.minutes) ?? [1])
  );

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel compare-panel" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="title-with-icon">
            <GitCompareArrows size={20} className="accent-icon" />
            <div>
              <h2 className="card-title">Head-to-Head Period Comparison</h2>
              <p className="card-subtitle">
                Compare listening volume, daily rhythm shifts, taste turnover &amp; rank movers
              </p>
            </div>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        {/* Period & Date Controls */}
        <div className="compare-controls">
          <div className="segmented-tabs">
            {COMPARE_PERIODS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={`seg-tab ${granularity === opt.id ? 'active' : ''}`}
                onClick={() => handleGranularityChange(opt.id)}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="compare-pickers">
            <label className="compare-picker-box side-a">
              <span className="picker-tag">Baseline (A)</span>
              <strong>{data?.sideA.rangeLabel || anchorA}</strong>
              <input
                type="date"
                value={anchorA}
                max={todayStr}
                onChange={(e) => e.target.value && setAnchorA(e.target.value)}
              />
            </label>

            <button
              type="button"
              className="icon-btn"
              title="Swap Period A and Period B"
              aria-label="Swap periods"
              onClick={() => {
                const prevA = anchorA;
                setAnchorA(anchorB);
                setAnchorB(prevA);
              }}
            >
              <ArrowLeftRight size={16} />
            </button>

            <label className="compare-picker-box side-b">
              <span className="picker-tag accent">Target (B)</span>
              <strong>{data?.sideB.rangeLabel || anchorB}</strong>
              <input
                type="date"
                value={anchorB}
                max={todayStr}
                onChange={(e) => e.target.value && setAnchorB(e.target.value)}
              />
            </label>
          </div>
        </div>

        {loading && !data ? (
          <div className="loading-state">Comparing periods…</div>
        ) : error ? (
          <div className="alert-box error">{error}</div>
        ) : data ? (
          <div className="compare-body">
            {/* Side-by-Side KPI Scoreboard */}
            <div className="compare-kpi-grid">
              <div className="cmp-kpi-card">
                <div className="cmp-kpi-head">
                  <span>Listening Time</span>
                  <DeltaPill pct={data.deltas.minutesPct} />
                </div>
                <div className="cmp-vals">
                  <div className="cmp-side-a">
                    <small>{data.sideA.rangeLabel}</small>
                    <strong>{data.sideA.totalMinutes.toLocaleString()}m</strong>
                  </div>
                  <div className="cmp-side-b">
                    <small>{data.sideB.rangeLabel}</small>
                    <strong>{data.sideB.totalMinutes.toLocaleString()}m</strong>
                  </div>
                </div>
              </div>

              <div className="cmp-kpi-card">
                <div className="cmp-kpi-head">
                  <span>Total Streams</span>
                  <DeltaPill pct={data.deltas.streamsPct} />
                </div>
                <div className="cmp-vals">
                  <div className="cmp-side-a">
                    <small>{data.sideA.activeDays} active d</small>
                    <strong>{data.sideA.totalStreams.toLocaleString()}</strong>
                  </div>
                  <div className="cmp-side-b">
                    <small>{data.sideB.activeDays} active d</small>
                    <strong>{data.sideB.totalStreams.toLocaleString()}</strong>
                  </div>
                </div>
              </div>

              <div className="cmp-kpi-card">
                <div className="cmp-kpi-head">
                  <span>Artist Variety</span>
                  <DeltaPill pct={data.deltas.artistsPct} />
                </div>
                <div className="cmp-vals">
                  <div className="cmp-side-a">
                    <small>{data.sideA.uniqueTracks} songs</small>
                    <strong>{data.sideA.uniqueArtists}</strong>
                  </div>
                  <div className="cmp-side-b">
                    <small>{data.sideB.uniqueTracks} songs</small>
                    <strong>{data.sideB.uniqueArtists}</strong>
                  </div>
                </div>
              </div>

              <div className="cmp-kpi-card">
                <div className="cmp-kpi-head">
                  <span>Rhythm Shift</span>
                </div>
                <div className="cmp-vals">
                  <div className="cmp-side-a">
                    <small>{data.sideA.personaBadge}</small>
                    <strong>{data.sideA.peakWindow}</strong>
                  </div>
                  <div className="cmp-side-b">
                    <small>{data.sideB.personaBadge}</small>
                    <strong>{data.sideB.peakWindow}</strong>
                  </div>
                </div>
              </div>
            </div>

            {/* Taste Overlap Bar */}
            <div className="overlap-banner">
              <div className="overlap-meta">
                <span>
                  <Sparkles size={14} className="accent-icon" /> Artist Rotation Overlap:{' '}
                  <strong>{data.overlap.artistOverlapPct}%</strong>
                </span>
                <span className="overlap-counts">
                  <strong>{data.overlap.sharedArtists}</strong> shared ·{' '}
                  <strong className="up-txt">+{data.overlap.newArtistsInB}</strong> entered in{' '}
                  {data.sideB.rangeLabel} ·{' '}
                  <strong className="muted-txt">-{data.overlap.droppedArtistsFromA}</strong> rotated
                  out
                </span>
              </div>
              <div className="meter-track">
                <div
                  className="meter-fill"
                  style={{ width: `${Math.max(4, data.overlap.artistOverlapPct)}%` }}
                />
              </div>
            </div>

            {/* Dual 24-Hour Clock Overlay */}
            <div className="compare-clock-box">
              <div className="drawer-sec-header">
                <h4>24-Hour Listening Clock Shift</h4>
                <div className="cmp-legend">
                  <span className="leg-a">{data.sideA.rangeLabel}</span>
                  <span className="leg-b">{data.sideB.rangeLabel}</span>
                </div>
              </div>
              <div className="dual-clock-grid">
                {Array.from({ length: 24 }, (_, h) => {
                  const minA = data.hourlyA[h]?.minutes ?? 0;
                  const minB = data.hourlyB[h]?.minutes ?? 0;
                  const pctA = minA > 0 ? Math.max(8, (minA / maxHr) * 100) : 3;
                  const pctB = minB > 0 ? Math.max(8, (minB / maxHr) * 100) : 3;
                  return (
                    <div
                      key={h}
                      className="dual-hour-col"
                      title={`${String(h).padStart(2, '0')}:00 — ${data.sideA.rangeLabel}: ${minA}m vs ${data.sideB.rangeLabel}: ${minB}m`}
                    >
                      <div className="dual-bars">
                        <span className="dual-bar bar-a" style={{ height: `${pctA}%` }} />
                        <span className="dual-bar bar-b" style={{ height: `${pctB}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className="clock-axis">
                <span>12am</span>
                <span>6am</span>
                <span>12pm</span>
                <span>6pm</span>
                <span>11pm</span>
              </div>
            </div>

            {/* Rank Movers: Top Artists & Top Songs */}
            <div className="insights-two-col">
              <div className="insight-pane">
                <div className="pane-head">
                  <h4>Top Artists in {data.sideB.rangeLabel}</h4>
                  <span className="pane-stat-pill">vs {data.sideA.rangeLabel}</span>
                </div>
                {data.artistMovers.length === 0 ? (
                  <div className="empty-list compact">No plays in {data.sideB.rangeLabel}.</div>
                ) : (
                  <div className="rank-list compact">
                    {data.artistMovers.map((a) => (
                      <button
                        key={a.name}
                        type="button"
                        className="rank-row interactive-row"
                        onClick={() => onSelectEntity({ kind: 'artist', name: a.name })}
                      >
                        <span className={`rank-num ${a.rankB <= 3 ? 'top3' : ''}`}>{a.rankB}</span>
                        <ArtworkThumb
                          url={a.imageUrl}
                          title={a.name}
                          size={36}
                          rounded={999}
                        />
                        <div className="rank-info">
                          <div className="rank-name-row">
                            <span className="rank-primary">{a.name}</span>
                            <MoverBadge item={a} />
                          </div>
                          <span className="rank-secondary">
                            {a.rankA !== null
                              ? `Was #${a.rankA} (${a.minutesA}m)`
                              : `0 plays in ${data.sideA.rangeLabel}`}
                          </span>
                        </div>
                        <div className="rank-metrics">
                          <strong>{a.minutesB}m</strong>
                          <span>{a.streamsB} plays</span>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="insight-pane">
                <div className="pane-head">
                  <h4>Top Songs in {data.sideB.rangeLabel}</h4>
                  <span className="pane-stat-pill">Rank shifts</span>
                </div>
                {data.trackMovers.length === 0 ? (
                  <div className="empty-list compact">No plays in {data.sideB.rangeLabel}.</div>
                ) : (
                  <div className="rank-list compact">
                    {data.trackMovers.map((t) => (
                      <button
                        key={`${t.name}-${t.subtitle}`}
                        type="button"
                        className="rank-row interactive-row"
                        onClick={() =>
                          onSelectEntity({
                            kind: 'track',
                            name: t.name,
                            artistName: t.subtitle,
                          })
                        }
                      >
                        <span className={`rank-num ${t.rankB <= 3 ? 'top3' : ''}`}>{t.rankB}</span>
                        <ArtworkThumb
                          url={t.imageUrl}
                          title={t.name}
                          subtitle={t.subtitle}
                          size={36}
                        />
                        <div className="rank-info">
                          <div className="rank-name-row">
                            <span className="rank-primary">{t.name}</span>
                            <MoverBadge item={t} />
                          </div>
                          <span className="rank-secondary">
                            {t.subtitle} ·{' '}
                            {t.rankA !== null ? `Was #${t.rankA}` : 'New entry'}
                          </span>
                        </div>
                        <div className="rank-metrics">
                          <strong>{t.minutesB}m</strong>
                          <span>{t.streamsB}x</span>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Dropped Favorites from Period A */}
            {data.droppedArtists.length > 0 && (
              <div className="dropped-strip">
                <span className="dropped-label">
                  Cooled off since {data.sideA.rangeLabel}:
                </span>
                <div className="dropped-chips">
                  {data.droppedArtists.map((d) => (
                    <button
                      key={d.name}
                      type="button"
                      className="dropped-chip"
                      onClick={() => onSelectEntity({ kind: 'artist', name: d.name })}
                    >
                      <strong>{d.name}</strong>
                      <span>
                        #{d.rankA} ({d.minutesA}m) →{' '}
                        {d.rankB ? `#${d.rankB} (${d.minutesB}m)` : '0m'}
                      </span>
                    </button>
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
