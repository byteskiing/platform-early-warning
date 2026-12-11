import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EarlyWarningBrand } from '../../src/components/EarlyWarningBrand';

vi.mock('@/providers/runtimeConfig', () => ({ getShellHomeUrl: () => 'https://platform.test' }));

afterEach(() => vi.unstubAllGlobals());

function renderBrandAt(search: string) {
  vi.stubGlobal('window', {
    location: new URL(`https://platform.test/early-warning/screens/coal-to-olefins${search}`),
  });
  return renderToStaticMarkup(<EarlyWarningBrand />);
}

describe('cockpit brand home link', () => {
  it('leaves the standalone document for the shell card page with a real anchor', () => {
    const markup = renderBrandAt('');
    expect(markup).toContain('<a');
    expect(markup).toContain('href="https://platform.test/early-warning"');
  });

  it('carries the shell list search parameters across the handoff', () => {
    const markup = renderBrandAt(`?list=${encodeURIComponent('q=pump&view=list')}`);
    expect(markup).toContain('href="https://platform.test/early-warning?q=pump&amp;view=list"');
  });

  it('keeps the cockpit list accessible name', () => {
    expect(renderBrandAt('')).toContain('aria-label="返回驾驶舱列表"');
  });
});
