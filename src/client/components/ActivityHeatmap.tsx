import { useMemo, useState } from 'react';
import type { HeatmapDay } from '../../shared/types';

function pad2(n: number): string {
  return n < 10 ? `0${n}` : `${n}`;
}

export function ActivityHeatmap({
  year,
  days,
  onSelectDate,
}: {
  year: number;
  days: HeatmapDay[];
  onSelectDate: (ymd: string) => void;
}) {
  const [hovered, setHovered] = useState<{ date: string; minutes: number; streams: number } | null>(
    null
  );

  const { weeks, maxMinutes, activeCount } = useMemo(() => {
    const yearPrefix = `${year}-`;
    const yearDays = days.filter((d) => d.date.startsWith(yearPrefix));
    const map = new Map(yearDays.map((d) => [d.date, d]));
    let maxM = 1;
    for (const d of yearDays) {
      if (d.minutes > maxM) maxM = d.minutes;
    }

    const jan1 = new Date(year, 0, 1);
    const dec31 = new Date(year, 11, 31);
    // Align grid start to Monday
    const jan1Dow = jan1.getDay();
    const startOffset = jan1Dow === 0 ? -6 : 1 - jan1Dow;
    const cursor = new Date(year, 0, 1 + startOffset);

    const cols: Array<Array<{ date: string; inYear: boolean; minutes: number; streams: number }>> =
      [];

    while (cursor <= dec31) {
      const col: Array<{ date: string; inYear: boolean; minutes: number; streams: number }> = [];
      for (let r = 0; r < 7; r++) {
        const inYear = cursor.getFullYear() === year;
        const ymd = `${cursor.getFullYear()}-${pad2(cursor.getMonth() + 1)}-${pad2(cursor.getDate())}`;
        const entry = map.get(ymd);
        col.push({
          date: ymd,
          inYear,
          minutes: inYear ? (entry?.minutes ?? 0) : 0,
          streams: inYear ? (entry?.streams ?? 0) : 0,
        });
        cursor.setDate(cursor.getDate() + 1);
      }
      cols.push(col);
    }

    return {
      weeks: cols,
      maxMinutes: maxM,
      activeCount: yearDays.filter((d) => d.minutes > 0).length,
    };
  }, [year, days]);

  const getLevel = (minutes: number): number => {
    if (minutes <= 0) return 0;
    const ratio = minutes / maxMinutes;
    if (ratio < 0.2) return 1;
    if (ratio < 0.45) return 2;
    if (ratio < 0.75) return 3;
    return 4;
  };

  return (
    <section className="card heatmap-card">
      <div className="card-header compact">
        <div>
          <h3 className="card-title">{year} Listening Consistency</h3>
          <p className="card-subtitle">
            {activeCount} active listening {activeCount === 1 ? 'day' : 'days'} in {year} — click any square to inspect that day
          </p>
        </div>

        <div className="heatmap-meta">
          {hovered ? (
            <span className="heatmap-readout">
              <strong>{hovered.date}</strong> · {hovered.minutes} min · {hovered.streams} streams
            </span>
          ) : (
            <div className="heatmap-legend">
              <span>Less</span>
              {[0, 1, 2, 3, 4].map((lv) => (
                <span key={lv} className={`heat-cell lv-${lv}`} />
              ))}
              <span>More</span>
            </div>
          )}
        </div>
      </div>

      <div className="heatmap-scroll" onMouseLeave={() => setHovered(null)}>
        <div className="heatmap-grid">
          {weeks.map((col, ci) => (
            <div key={ci} className="heat-col">
              {col.map((cell) => {
                if (!cell.inYear) {
                  return <span key={cell.date} className="heat-cell empty" />;
                }
                const lv = getLevel(cell.minutes);
                return (
                  <button
                    key={cell.date}
                    type="button"
                    className={`heat-cell lv-${lv}`}
                    onMouseEnter={() => setHovered(cell)}
                    onClick={() => onSelectDate(cell.date)}
                    aria-label={`${cell.date}: ${cell.minutes} minutes`}
                  />
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
