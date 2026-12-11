import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { PlatformMuiThemeBoundary } from '@designer-common/mui-theme';
import { PlatformThemeSettingsProvider } from '@designer-common/platform-theme-settings';
import ScreenListPage from '@/workspace/ScreenListPage';

function HostedHazardsPanel() {
  return <div data-testid="hosted-hazards-panel">hosted hazards ledger</div>;
}

function renderPage(initialPath: string, hazardsPanel?: typeof HostedHazardsPanel) {
  return renderToStaticMarkup(
    <PlatformThemeSettingsProvider enableRemoteSync={false}>
      <PlatformMuiThemeBoundary applyCssBaseline={false}>
        <MemoryRouter initialEntries={[initialPath]}>
          <ScreenListPage hazardsPanel={hazardsPanel} />
        </MemoryRouter>
      </PlatformMuiThemeBoundary>
    </PlatformThemeSettingsProvider>,
  );
}

describe('ScreenListPage hosted hazards view', () => {
  it('renders the shell-hosted ledger panel for view=hazards', () => {
    const html = renderPage('/early-warning?view=hazards', HostedHazardsPanel);
    expect(html).toContain('hosted hazards ledger');
    expect(html).not.toContain('预警驾驶舱');
  });

  it('falls back to the cockpit directory when view=hazards has no panel', () => {
    const html = renderPage('/early-warning?view=hazards');
    expect(html).toContain('预警驾驶舱');
    expect(html).not.toContain('hosted hazards ledger');
  });

  it('keeps the cockpit directory when no view param is set', () => {
    const html = renderPage('/early-warning', HostedHazardsPanel);
    expect(html).toContain('预警驾驶舱');
    expect(html).not.toContain('hosted hazards ledger');
  });
});