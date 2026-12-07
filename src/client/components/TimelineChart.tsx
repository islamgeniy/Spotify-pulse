import { useState } from 'react';
import type { PeriodGranularity, TimelineBucket } from '../../shared/types';

function formatDurationShort(minutes: number): string {
  if (minutes < 60) return `${minutes}m`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

export function TimelineChart({
  period,
  buckets,
  onDrillDown,
}: {
  period: PeriodGranularity;
  buckets: TimelineBucket[];
  onDrillDown?: (bucket: TimelineBucket) => void;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const maxMin = Math.max(1, ...buckets.map((b) => b.minutes));
  const nonZero = buckets.filter((b) => b.minutes > 0);
  const avgMin =
    nonZero.length > 0 && buckets.length > 0
      ? Math.round(nonZero.reduce((acc, b) => acc + b.minutes, 0) / buckets.length)
      : 0;

  const canDrill = period === 'year' || period === 'month' || period === 'week' || period === 'all';
  const hovered = hoverIdx !== null ? buckets[hoverIdx] : null;
  const allTickStep = Math.max(1, Math.ceil(buckets.length / 10));

  return (
    <section className="card chart-card">
      <div className="card-header">
        <div>
          <h2 className="card-title">
            {period === 'day'
              ? 'Hourly Listening Timeline'
              : period === 'week'
                ? 'Daily Breakdown (Mon – Sun)'
                : period === 'month'
                  ? 'Daily Listening Across Month'
                  : period === 'year'
                    ? 'Monthly Listening Volume'
                    : 'Monthly History'}
          </h2>
          <p className="card-subtitle">
            {canDrill
              ? 'Hover any bar for exact time & streams — click an active bar to drill in'
              : 'Hover any hour to inspect exact minutes & stream count'}
          </p>
        </div>

        <div className="chart-readout">
          {hovered ? (
            <>
              <span className="readout-label">{hovered.sublabel || hovered.label}</span>
              <span className="readout-val">
                {formatDurationShort(hovered.minutes)} · {hovered.streams}{' '}
                {hovered.streams === 1 ? 'stream' : 'streams'}
              </span>
            </>
          ) : (
            <>
              <span className="readout-label">Average per slot</span>
              <span className="readout-val">{formatDurationShort(avgMin)}</span>
            </>
          )}
        </div>
      </div>

      <div className="bars-stage" onMouseLeave={() => setHoverIdx(null)}>
        {avgMin > 0 && (
          <div
            className="avg-line"
            style={{ bottom: `${Math.min(96, (avgMin / maxMin) * 100)}%` }}
            title={`Average: ${avgMin} min`}
          />
        )}

        <div
          className="bars-grid"
          style={{
            gridTemplateColumns: `repeat(${Math.max(1, buckets.length)}, minmax(0, 1fr))`,
          }}
        >
          {buckets.map((b, idx) => {
            const pct = b.minutes > 0 ? Math.max(4, (b.minutes / maxMin) * 100) : 0;
            const isPeak = b.minutes > 0 && b.minutes === maxMin;
            const isHovered = hoverIdx === idx;
            const isInteractive = Boolean(canDrill && b.minutes > 0 && onDrillDown);
            const showTick =
              buckets.length <= 14 ||
              (period === 'day' && idx % 3 === 0) ||
              (period === 'month' && (idx === 0 || (idx + 1) % 5 === 0 || idx === buckets.length - 1)) ||
              (period === 'all' && idx % allTickStep === 0);

            return (
              <div
                key={b.key}
                className={`bar-col ${isInteractive ? 'clickable' : ''}`}
                role={isInteractive ? 'button' : undefined}
                tabIndex={isInteractive ? 0 : undefined}
                aria-label={`${b.sublabel || b.label}: ${formatDurationShort(b.minutes)}, ${b.streams} streams`}
                onMouseEnter={() => setHoverIdx(idx)}
                onFocus={() => setHoverIdx(idx)}
                onClick={() => {
                  if (isInteractive && onDrillDown) onDrillDown(b);
                }}
                onKeyDown={(e) => {
                  if (isInteractive && onDrillDown && (e.key === 'Enter' || e.key === ' ')) {
                    e.preventDefault();
                    onDrillDown(b);
                  }
                }}
              >
                <div className="bar-track">
                  <div
                    className={`bar-fill ${isPeak ? 'peak' : ''} ${isHovered ? 'hovered' : ''}`}
                    style={{ height: `${pct}%` }}
                  />
                </div>
                <span className={`bar-tick ${showTick ? 'visible' : ''}`}>{b.label}</span>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
