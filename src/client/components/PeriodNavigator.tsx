import { Calendar, ChevronLeft, ChevronRight, GitCompareArrows, Sparkles } from 'lucide-react';
import type { PeriodGranularity } from '../../shared/types';

const PERIOD_OPTIONS: Array<{ id: PeriodGranularity; label: string }> = [
  { id: 'day', label: 'Day' },
  { id: 'week', label: 'Week' },
  { id: 'month', label: 'Month' },
  { id: 'year', label: 'Year' },
  { id: 'all', label: 'All Time' },
];

function pad2(n: number): string {
  return n < 10 ? `0${n}` : `${n}`;
}

export function getIsoWeekMondayYMD(ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const dow = dt.getUTCDay();
  const diffToMon = dow === 0 ? -6 : 1 - dow;
  const mon = new Date(Date.UTC(y, m - 1, d + diffToMon));
  return `${mon.getUTCFullYear()}-${pad2(mon.getUTCMonth() + 1)}-${pad2(mon.getUTCDate())}`;
}

export function isCurrentOrFuturePeriod(
  period: PeriodGranularity,
  anchorDate: string,
  todayStr: string
): boolean {
  if (period === 'all') return true;
  if (period === 'day') return anchorDate >= todayStr;
  if (period === 'week') return getIsoWeekMondayYMD(anchorDate) >= getIsoWeekMondayYMD(todayStr);
  if (period === 'month') return anchorDate.slice(0, 7) >= todayStr.slice(0, 7);
  return anchorDate.slice(0, 4) >= todayStr.slice(0, 4);
}

export function stepAnchorDate(
  ymd: string,
  period: PeriodGranularity,
  dir: -1 | 1,
  todayStr: string
): string {
  const [y, m, d] = ymd.split('-').map(Number);
  let next: Date;
  if (period === 'day') {
    next = new Date(y, m - 1, d + dir);
  } else if (period === 'week') {
    next = new Date(y, m - 1, d + dir * 7);
  } else if (period === 'month') {
    next = new Date(y, m - 1 + dir, 1);
  } else if (period === 'year') {
    next = new Date(y + dir, m - 1, 1);
  } else {
    return ymd;
  }
  const candidate = `${next.getFullYear()}-${pad2(next.getMonth() + 1)}-${pad2(next.getDate())}`;
  if (dir > 0 && isCurrentOrFuturePeriod(period, candidate, todayStr)) {
    return todayStr;
  }
  return candidate > todayStr ? todayStr : candidate;
}

export function PeriodNavigator({
  period,
  onPeriodChange,
  anchorDate,
  todayStr,
  rangeLabel,
  onStep,
  onJumpToday,
  onDatePick,
  onOpenCompare,
  onOpenWrapped,
  hasPlays,
}: {
  period: PeriodGranularity;
  onPeriodChange: (p: PeriodGranularity) => void;
  anchorDate: string;
  todayStr: string;
  rangeLabel: string;
  onStep: (dir: -1 | 1) => void;
  onJumpToday: () => void;
  onDatePick: (ymd: string) => void;
  onOpenCompare: () => void;
  onOpenWrapped: () => void;
  hasPlays: boolean;
}) {
  const isCurrentPeriod = isCurrentOrFuturePeriod(period, anchorDate, todayStr);

  return (
    <div className="period-bar">
      <div className="segmented-tabs" role="tablist" aria-label="Time period">
        {PERIOD_OPTIONS.map((opt) => (
          <button
            key={opt.id}
            type="button"
            role="tab"
            aria-selected={period === opt.id}
            className={`seg-tab ${period === opt.id ? 'active' : ''}`}
            onClick={() => onPeriodChange(opt.id)}
          >
            {opt.label}
          </button>
        ))}
      </div>

      <div className="date-nav-group">
        {period !== 'all' && (
          <button
            type="button"
            className="icon-btn"
            onClick={() => onStep(-1)}
            title="Previous period"
            aria-label="Previous period"
          >
            <ChevronLeft size={18} />
          </button>
        )}

        <div className="range-pill">
          <Calendar size={15} className="muted-icon" />
          <span>{rangeLabel}</span>
          {period !== 'all' && (
            <input
              type="date"
              className="hidden-date-input"
              value={anchorDate}
              max={todayStr}
              onChange={(e) => {
                if (e.target.value) onDatePick(e.target.value);
              }}
              title="Jump to specific date"
            />
          )}
        </div>

        {period !== 'all' && (
          <button
            type="button"
            className="icon-btn"
            onClick={() => onStep(1)}
            disabled={isCurrentPeriod}
            title="Next period"
            aria-label="Next period"
          >
            <ChevronRight size={18} />
          </button>
        )}

        {period !== 'all' && !isCurrentPeriod && (
          <button type="button" className="ghost-chip" onClick={onJumpToday}>
            Today
          </button>
        )}
      </div>

      <div className="period-cta-group">
        <button
          type="button"
          className="secondary-btn compare-cta-btn"
          onClick={onOpenCompare}
          title="Compare two weeks, months, or years head-to-head"
        >
          <GitCompareArrows size={15} />
          <span>Compare</span>
        </button>

        <button
          type="button"
          className="wrapped-cta-btn"
          onClick={onOpenWrapped}
          disabled={!hasPlays}
          title="Open interactive Wrapped story for this period"
        >
          <Sparkles size={16} />
          <span>
            {period === 'day'
              ? 'Daily Recap'
              : period === 'week'
                ? 'Weekly Wrapped'
                : period === 'month'
                  ? 'Monthly Wrapped'
                  : period === 'year'
                    ? `${anchorDate.slice(0, 4)} Wrapped`
                    : 'All-Time Wrapped'}
          </span>
        </button>
      </div>
    </div>
  );
}
