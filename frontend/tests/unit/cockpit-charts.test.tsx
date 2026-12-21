import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { TrendChart } from '../../src/screens/coal-to-olefins/components/CockpitCharts';

function renderTrend(props: Parameters<typeof TrendChart>[0]): string {
  return renderToStaticMarkup(<TrendChart {...props} />);
}

describe('TrendChart comparison coordinate system', () => {
  it('draws live and forecast on one fixed 405-425 value scale', () => {
    const chart = renderTrend({
      data: [{ timestampMs: 0, value: 405 }, { timestampMs: 2_000, value: 425 }],
      compare: [{ timestampMs: 0, value: 425 }, { timestampMs: 2_000, value: 405 }],
      domain: [405, 425],
      grid: true,
    });
    expect(chart).toContain('class="trend-line" d="M0 36 C50 36 50 4 100 4"');
    expect(chart).toContain('class="trend-line trend-compare" d="M0 4 C50 4 50 36 100 36"');
  });

  it('keeps a one-unit live change visible inside the fixed domain', () => {
    expect(renderTrend({ data: [412, 412], domain: [405, 425] }))
      .toContain('class="trend-line" d="M0 24.8 C50 24.8 50 24.8 100 24.8"');
    expect(renderTrend({ data: [413, 413], domain: [405, 425] }))
      .toContain('class="trend-line" d="M0 23.2 C50 23.2 50 23.2 100 23.2"');
  });

  it('clamps readings outside the fixed domain instead of rescaling the axis', () => {
    const chart = renderTrend({
      data: [{ timestampMs: 0, value: 0 }, { timestampMs: 1_000, value: 500 }],
      domain: [405, 425],
    });
    expect(chart).toContain('class="trend-line" d="M0 36 C50 36 50 4 100 4"');
  });

  it('aligns both series on the shared time axis when sample counts differ', () => {
    const chart = renderTrend({
      data: [
        { timestampMs: 0, value: 405 },
        { timestampMs: 1_000, value: 425 },
        { timestampMs: 2_000, value: 405 },
      ],
      compare: [{ timestampMs: 0, value: 425 }, { timestampMs: 2_000, value: 425 }],
      domain: [405, 425],
    });
    expect(chart).toContain('class="trend-line" d="M0 36 C25 36 25 4 50 4 C75 4 75 36 100 36"');
    expect(chart).toContain('class="trend-line trend-compare" d="M0 4 C50 4 50 4 100 4"');
  });

  it('keeps index spacing for plain value arrays', () => {
    const chart = renderTrend({ data: [405, 425], domain: [405, 425] });
    expect(chart).toContain('class="trend-line" d="M0 36 C50 36 50 4 100 4"');
  });
});
