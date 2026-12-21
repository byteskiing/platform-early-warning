import { useId, type ReactNode } from 'react';

type Point = [number, number];

/** A reading with its source time, so separate series share one time axis. */
export type TrendSample = { timestampMs: number; value: number };

type TrendSeries = readonly number[] | readonly TrendSample[];

function smoothPath(points: Point[]): string {
  return points.reduce((d, [x, y], i) => {
    if (i === 0) return `M${x} ${y}`;
    const [px, py] = points[i - 1];
    const cx = (px + x) / 2;
    return `${d} C${cx} ${py} ${cx} ${y} ${x} ${y}`;
  }, '');
}

const VIEW_W = 100;
const VIEW_H = 40;
const PAD_Y = 4;

function isTimedSeries(series: TrendSeries): series is readonly TrendSample[] {
  return series.length > 0 && typeof series[0] === 'object';
}

function readSeries(series: TrendSeries): { values: number[]; times?: number[] } {
  if (!isTimedSeries(series)) return { values: [...series] };
  return {
    values: series.map((sample) => sample.value),
    times: series.map((sample) => sample.timestampMs),
  };
}

function trendPoints(
  values: number[],
  times: number[] | undefined,
  timeRange: [number, number] | undefined,
  y: (value: number) => number,
): Point[] {
  if (times && timeRange) {
    const span = timeRange[1] - timeRange[0] || 1;
    return values.map((value, index) => [((times[index] - timeRange[0]) / span) * VIEW_W, y(value)]);
  }
  return values.map((value, index) => [(index / (values.length - 1)) * VIEW_W, y(value)]);
}

export function TrendChart({
  data,
  compare,
  target,
  domain,
  grid = false,
  showPoints = false,
  className = '',
}: {
  data: TrendSeries;
  /** Optional second series drawn dashed on the same scale, e.g. the forecast line. */
  compare?: TrendSeries;
  /** Fixed [min, max] value range shared by every series; otherwise the range fits the data. */
  domain?: readonly [number, number];
  target?: number;
  grid?: boolean;
  showPoints?: boolean;
  className?: string;
}) {
  const id = useId().replace(/:/g, '');
  const rawData = readSeries(data);
  const rawCompare = compare ? readSeries(compare) : undefined;
  const safeData = rawData.values.length >= 2
    ? rawData.values
    : [rawData.values[0] ?? 0, rawData.values[0] ?? 0];
  const dataTimes = rawData.values.length >= 2 ? rawData.times : undefined;
  const safeCompare = rawCompare && rawCompare.values.length >= 2 ? rawCompare.values : undefined;
  const compareTimes = safeCompare ? rawCompare?.times : undefined;
  const values = [...safeData, ...(safeCompare ?? []), ...(target === undefined ? [] : [target])];
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const span = hi - lo || 1;
  const fixed = domain && domain[1] > domain[0] ? domain : undefined;
  const low = fixed ? fixed[0] : lo - span * 0.12;
  const high = fixed ? fixed[1] : hi + span * 0.12;
  const scale = high - low || 1;
  const y = (value: number) => {
    const bounded = Math.min(high, Math.max(low, value));
    return VIEW_H - PAD_Y - ((bounded - low) / scale) * (VIEW_H - PAD_Y * 2);
  };
  const allTimes = [...(dataTimes ?? []), ...(compareTimes ?? [])];
  const timeRange: [number, number] | undefined = allTimes.length > 0
    ? [Math.min(...allTimes), Math.max(...allTimes)]
    : undefined;
  const points = trendPoints(safeData, dataTimes, timeRange, y);
  const line = smoothPath(points);
  const comparePoints = safeCompare ? trendPoints(safeCompare, compareTimes, timeRange, y) : undefined;
  const compareLine = comparePoints ? smoothPath(comparePoints) : '';
  const lastY = points[points.length - 1]?.[1] ?? VIEW_H / 2;

  return (
    <div className={`trend-chart ${className}`.trim()}>
      <svg viewBox={`0 0 ${VIEW_W} ${VIEW_H}`} preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="currentColor" stopOpacity=".3" />
            <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
          </linearGradient>
        </defs>
        {grid &&
          [0.25, 0.5, 0.75].map((r) => (
            <line
              className="trend-grid"
              key={r}
              x1="0"
              x2={VIEW_W}
              y1={VIEW_H * r}
              y2={VIEW_H * r}
            />
          ))}
        <path d={`${line} L${VIEW_W} ${VIEW_H} L0 ${VIEW_H} Z`} fill={`url(#${id})`} />
        {target !== undefined && (
          <line className="trend-target" x1="0" x2={VIEW_W} y1={y(target)} y2={y(target)} />
        )}
        {compareLine && <path className="trend-line trend-compare" d={compareLine} />}
        <path className="trend-line" d={line} />
        {showPoints &&
          points.map(([px, py], index) => (
            <circle className="trend-point" cx={px} cy={py} r="1.15" key={`${px}-${index}`} />
          ))}
      </svg>
      <span className="trend-dot" style={{ top: `${(lastY / VIEW_H) * 100}%` }} />
    </div>
  );
}

function polar(cx: number, cy: number, r: number, ratio: number): Point {
  const angle = Math.PI * (1 - ratio);
  return [cx + r * Math.cos(angle), cy - r * Math.sin(angle)];
}

function arc(r: number, from: number, to: number): string {
  const [x0, y0] = polar(60, 62, r, from);
  const [x1, y1] = polar(60, 62, r, to);
  return `M${x0} ${y0} A${r} ${r} 0 0 1 ${x1} ${y1}`;
}

export function NeedleGauge({
  value,
  min = 0,
  max = 100,
  threshold = 60,
  className = '',
  children,
}: {
  value: number | null;
  min?: number;
  max?: number;
  threshold?: number;
  className?: string;
  children?: ReactNode;
}) {
  const span = max - min || 1;
  const clampRatio = (v: number) => Math.min(1, Math.max(0, (v - min) / span));
  const ratio = value === null ? 0 : clampRatio(value);
  const split = clampRatio(threshold);
  const [nx, ny] = polar(60, 62, 32, ratio);

  return (
    <div className={`needle-gauge ${className}`.trim()}>
      <svg viewBox="0 0 120 78" aria-hidden="true">
        <path className="needle-gauge-track" d={arc(46, 0, 1)} />
        <path className="needle-gauge-zone is-low" d={arc(46, 0, split)} />
        <path className="needle-gauge-zone is-good" d={arc(46, split, 1)} />
        {[0, 0.25, 0.5, 0.75, 1].map((tick) => {
          const [x1, y1] = polar(60, 62, 39, tick);
          const [x2, y2] = polar(60, 62, 43, tick);
          return <line className="needle-gauge-tick" key={tick} x1={x1} y1={y1} x2={x2} y2={y2} />;
        })}
        {value !== null && <line className="needle-gauge-needle" x1="60" y1="62" x2={nx} y2={ny} />}
        <circle className="needle-gauge-hub" cx="60" cy="62" r="4" />
      </svg>
      <div className="needle-gauge-center">{children}</div>
    </div>
  );
}

export function RingProgress({
  value,
  className = '',
  children,
}: {
  value: number | null;
  className?: string;
  children?: ReactNode;
}) {
  const radius = 42;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.min(100, Math.max(0, value ?? 0));
  return (
    <div className={`ring-progress ${className}`.trim()}>
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <circle className="ring-track" cx="50" cy="50" r={radius} />
        <circle className="ring-guide" cx="50" cy="50" r="34" />
        {value !== null && <circle
          className="ring-value"
          cx="50"
          cy="50"
          r={radius}
          strokeDasharray={`${(clamped / 100) * circumference} ${circumference}`}
        />}
      </svg>
      <div className="ring-progress-center">{children}</div>
    </div>
  );
}

const DIGITS = '0123456789';

export function RollingNumber({
  value,
  stagger = 24,
  className = '',
}: {
  value: number | string;
  stagger?: number;
  className?: string;
}) {
  const text = typeof value === 'number' ? value.toLocaleString('en-US') : value;
  const chars = Array.from(text);

  return (
    <span dir="ltr" role="img" aria-label={text} className={`ew-rolling ${className}`.trim()}>
      <span aria-hidden="true" className="ew-rolling-track">
        {chars.map((char, i) => {
          const fromRight = chars.length - 1 - i;
          return DIGITS.includes(char) ? (
            <span key={fromRight} className="ew-rolling-digit">
              <span className="ew-rolling-ghost">0</span>
              <span
                className="ew-rolling-wheel"
                style={{
                  transform: `translateY(${-Number(char) * 10}%)`,
                  transitionDelay: `${fromRight * stagger}ms`,
                }}
              >
                {Array.from(DIGITS, (d) => (
                  <span key={d} className="ew-rolling-cell">
                    {d}
                  </span>
                ))}
              </span>
            </span>
          ) : (
            <span key={`${fromRight}${char}`}>{char}</span>
          );
        })}
      </span>
    </span>
  );
}
