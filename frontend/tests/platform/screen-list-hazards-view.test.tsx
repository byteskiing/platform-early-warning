import { renderToReadableStream } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { PlatformMuiThemeBoundary } from '@designer-common/mui-theme';
import { PlatformThemeSettingsProvider } from '@designer-common/platform-theme-settings';
import ScreenListPage from '@/workspace/ScreenListPage';

const load = vi.hoisted(() => vi.fn());
vi.mock('@designer-common/federation/mf2RuntimeLoader', () => ({
  createMf2RemoteLoader: () => ({ loadRemoteComponentModule: load }),
}));

async function renderPage(initialPath: string, hosted = true) {
  const stream = await renderToReadableStream(
    <PlatformThemeSettingsProvider enableRemoteSync={false}>
      <PlatformMuiThemeBoundary applyCssBaseline={false}>
        <MemoryRouter initialEntries={[initialPath]}>
          <ScreenListPage request={hosted ? fetch : undefined} />
        </MemoryRouter>
      </PlatformMuiThemeBoundary>
    </PlatformThemeSettingsProvider>,
  );
  await stream.allReady;
  return new Response(stream).text();
}

describe('Early Warning hazard federation', () => {
  it('leaves the directory and standalone demo independent of Float Assistant', async () => {
    expect(await renderPage('/early-warning')).toContain('预警驾驶舱');
    expect(await renderPage('/early-warning?view=hazards', false)).toContain('预警驾驶舱');
    expect(load).not.toHaveBeenCalled();
  });

  it('loads the Float Assistant workspace directly for a hosted edit link', async () => {
    load.mockResolvedValue({ default: () => <div>Hazard workspace</div> });
    const html = await renderPage('/early-warning?view=hazards&mode=edit&hazardId=h1');
    expect(load).toHaveBeenCalledWith(expect.objectContaining({ scope: 'floatAssistant' }), './HazardWorkspace');
    expect(html).toContain('Hazard workspace');
    expect(html).not.toContain('预警驾驶舱');
  });
});
