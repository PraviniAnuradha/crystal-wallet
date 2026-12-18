import { formatGBP, type MonthlySpend } from '@crystal/core';

const monthName = (key: string, style: 'short' | 'long' = 'short') =>
  new Intl.DateTimeFormat('en-GB', {
    month: style,
    ...(style === 'long' ? { year: 'numeric' } : {}),
  }).format(new Date(`${key}-01T00:00:00Z`));

/**
 * Accessible bar chart: each bar is a real button (keyboard and screen reader
 * friendly) with its value written above it, so the chart never relies on colour.
 */
export function SpendChart({
  months,
  selected,
  onSelect,
}: {
  months: MonthlySpend[];
  selected: string | undefined;
  onSelect: (month: string) => void;
}) {
  const max = Math.max(1, ...months.map((m) => m.totalPence));
  return (
    <div
      className="chart"
      role="group"
      aria-label="Monthly spending, select a month for its breakdown"
    >
      {months.map((m) => {
        const on = m.month === selected;
        return (
          <button
            key={m.month}
            type="button"
            className={`bar ${on ? 'bar-on' : ''}`}
            aria-pressed={on}
            aria-label={`${monthName(m.month, 'long')}: ${formatGBP(m.totalPence)} spent`}
            onClick={() => onSelect(m.month)}
          >
            <span className="bar-value">
              £{Math.round(m.totalPence / 100).toLocaleString('en-GB')}
            </span>
            <span
              className="bar-fill"
              style={{ height: `${Math.max(4, (m.totalPence / max) * 100)}%` }}
            />
            <span className="bar-label">{monthName(m.month)}</span>
          </button>
        );
      })}
    </div>
  );
}

export { monthName };
