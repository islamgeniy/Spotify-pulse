import { Clock, Disc3 } from 'lucide-react';
import type { HourlyBucket, ListeningPersona, WeekdayBucket } from '../../shared/types';

export function ClockBreakdown({
  persona,
  hourly,
  weekdays,
}: {
  persona: ListeningPersona;
  hourly: HourlyBucket[];
  weekdays: WeekdayBucket[];
}) {
  const maxHr = Math.max(1, ...hourly.map((h) => h.minutes));
  const maxWd = Math.max(1, ...weekdays.map((w) => w.minutes));

  return (
    <div className="split-grid">
      <section className="card persona-card">
        <div className="persona-top">
          <div>
            <span className="persona-badge">
              <Disc3 size={13} />
              {persona.badge}
            </span>
            <h3 className="persona-title">{persona.title}</h3>
            <p className="persona-desc">{persona.description}</p>
          </div>
          <div className="peak-hour-box">
            <Clock size={15} className="accent-icon" />
            <span className="peak-caption">Peak Hour</span>
            <strong className="peak-time">{persona.peakWindow}</strong>
          </div>
        </div>

        <div className="mini-clock-section">
          <div className="mini-caption-row">
            <span>24-Hour Rhythm</span>
            <span>00:00 → 23:00</span>
          </div>
          <div className="clock-bars">
            {hourly.map((h) => {
              const pct = h.minutes > 0 ? Math.max(8, (h.minutes / maxHr) * 100) : 4;
              return (
                <div
                  key={h.hour}
                  className="clock-bar-wrap"
                  title={`${String(h.hour).padStart(2, '0')}:00 — ${h.minutes} min (${h.streams} streams)`}
                >
                  <div
                    className={`clock-bar ${h.minutes === maxHr && h.minutes > 0 ? 'peak' : ''}`}
                    style={{
                      height: `${pct}%`,
                      opacity: h.minutes > 0 ? 0.35 + 0.65 * (h.minutes / maxHr) : 0.12,
                    }}
                  />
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
      </section>

      <section className="card">
        <div className="card-header compact">
          <div>
            <h3 className="card-title">Day-of-Week Pulse</h3>
            <p className="card-subtitle">Which days carry the heaviest listening volume</p>
          </div>
        </div>

        <div className="weekday-rows">
          {weekdays.map((w) => {
            const pct = w.minutes > 0 ? Math.max(3, (w.minutes / maxWd) * 100) : 0;
            const hrs = (w.minutes / 60).toFixed(1);
            return (
              <div key={w.weekday} className="weekday-row">
                <span className="wd-label">{w.label}</span>
                <div className="wd-bar-bg">
                  <div
                    className={`wd-bar-fill ${w.minutes === maxWd && w.minutes > 0 ? 'peak' : ''}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <span className="wd-val">
                  {w.minutes >= 60 ? `${hrs}h` : `${w.minutes}m`}
                </span>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
