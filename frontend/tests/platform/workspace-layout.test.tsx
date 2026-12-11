import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { PlatformMuiThemeBoundary } from '@designer-common/mui-theme';
import { PlatformThemeSettingsProvider } from '@designer-common/platform-theme-settings';
import EarlyWarningWorkspaceLayout from '@/workspace/EarlyWarningWorkspaceLayout';
import { EarlyWarningHeaderActions } from '@/workspace/EarlyWarningHeaderActions';
import ScreenListPage from '@/workspace/ScreenListPage';
import { ScreenCard } from '@/workspace/ScreenCard';
import EarlyWarningPlaceholderPage from '@/workspace/EarlyWarningPlaceholderPage';
import StandaloneEarlyWarningModule from '@/StandaloneEarlyWarningModule';

function renderWorkspace(initialPath: string) {
  return renderToStaticMarkup(
    <PlatformThemeSettingsProvider enableRemoteSync={false}>
      <PlatformMuiThemeBoundary applyCssBaseline={false}>
        <MemoryRouter initialEntries={[initialPath]}>
          <Routes>
            <Route path="/early-warning" element={<EarlyWarningWorkspaceLayout />}>
              <Route index element={<ScreenListPage />} />
              <Route path="hazards" element={<EarlyWarningPlaceholderPage section="hazards" />} />
              <Route path="hazard-analysis" element={<EarlyWarningPlaceholderPage section="hazard-analysis" />} />
              <Route path="knowledge-base" element={<EarlyWarningPlaceholderPage section="knowledge-base" />} />
            </Route>
          </Routes>
        </MemoryRouter>
      </PlatformMuiThemeBoundary>
    </PlatformThemeSettingsProvider>,
  );
}

describe('early-warning platform workspace layout', () => {
  it('renders platform workspace chrome, header actions, all 4 navigation items, and ScreenListPage header/toolbar', () => {
    const html = renderWorkspace('/early-warning');
    expect(html).toContain('data-platform-workspace-frame');
    expect(html).toContain('data-platform-app-header');
    expect(html).toContain('data-platform-workspace-navigation');
    expect(html).toContain('返回平台首页');
    expect(html).toContain('帮助');
    expect(html).toContain('aria-label="主题"');
    expect(html).toContain('aria-label="登录平台"');
    expect(html).toContain('IOC管理');
    expect(html).toContain('隐患管理');
    expect(html).toContain('隐患分析');
    expect(html).toContain('知识库');
    expect(html).toContain('预警驾驶舱');
    expect(html).toContain('搜索驾驶舱名称或装置');
    expect(html).toContain('新建驾驶舱');
  });

  it('renders avatar user menu in EarlyWarningHeaderActions when signed in', () => {
    const html = renderToStaticMarkup(
      <PlatformThemeSettingsProvider enableRemoteSync={false}>
        <PlatformMuiThemeBoundary applyCssBaseline={false}>
          <MemoryRouter>
            <EarlyWarningHeaderActions
              initialSessionUser={{
                displayName: 'Alice Zhang',
                username: 'azhang',
                accessToken: 'token',
              }}
            />
          </MemoryRouter>
        </PlatformMuiThemeBoundary>
      </PlatformThemeSettingsProvider>,
    );
    expect(html).toContain('返回平台首页');
    expect(html).toContain('帮助');
    expect(html).toContain('aria-label="主题"');
    expect(html).toContain('aria-label="Open user menu for Alice Zhang"');
    expect(html).toContain('>AZ<');
    expect(html).not.toContain('aria-label="登录平台"');
  });

  it('renders the factory cover, cockpit title, publication status, and actions', () => {
    const html = renderToStaticMarkup(
      <PlatformThemeSettingsProvider enableRemoteSync={false}>
        <PlatformMuiThemeBoundary applyCssBaseline={false}>
          <ScreenCard
            screen={{
              id: 'coal-to-olefins',
              templateKey: 'coal-to-olefins',
              name: '煤制烯烃全厂工艺智能预警驾驶舱',
              description: '煤制烯烃全厂及水煤浆气化装置工艺数字孪生与智能预警驾驶舱',
              plantName: '煤制烯烃示范基地',
              rootAssetId: 101,
              zoneCount: 25,
              unitCount: 6,
              status: 'active',
              updatedAt: '2026-12-10T08:00:00Z',
            }}
            statusLabel="已发布"
            onOpen={() => undefined}
            onConfigureBindings={() => undefined}
            onMenuOpen={() => undefined}
          />
        </PlatformMuiThemeBoundary>
      </PlatformThemeSettingsProvider>,
    );
    expect(html).toContain('data-testid="screen-card-coal-to-olefins"');
    expect(html).toMatch(/<img[^>]+coal-to-olefins-factory-cover\.webp/);
    expect(html).toContain('煤制烯烃全厂工艺智能预警驾驶舱');
    expect(html).toContain('已发布');
    expect(html).not.toContain('煤制烯烃示范基地');
    expect(html).not.toContain('煤制烯烃全厂及水煤浆气化装置工艺数字孪生与智能预警驾驶舱');
    expect(html).not.toContain('根资产');
    expect(html).not.toContain('工艺区');
    expect(html).toContain('aria-label="打开驾驶舱 · 煤制烯烃全厂工艺智能预警驾驶舱"');
    expect(html).toContain('aria-label="驾驶舱数据配置 · 煤制烯烃全厂工艺智能预警驾驶舱"');
    expect(html).toContain('aria-label="操作 煤制烯烃全厂工艺智能预警驾驶舱"');
  });

  it('renders workspace placeholder pages for hazards, hazard-analysis, and knowledge-base', () => {
    for (const [path, title] of [
      ['/early-warning/hazards', '隐患管理'],
      ['/early-warning/hazard-analysis', '隐患分析'],
      ['/early-warning/knowledge-base', '知识库'],
    ] as const) {
      const html = renderWorkspace(path);
      expect(html).toContain('data-platform-workspace-frame');
      expect(html).toContain(title);
      expect(html).toContain('待接入');
    }
  });

  it('renders standalone entry without platform workspace chrome or management navigation', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter initialEntries={['/early-warning']}>
        <Routes>
          <Route path="/early-warning/*" element={<StandaloneEarlyWarningModule />} />
          <Route path="/early-warning/screens/coal-to-olefins" element={<div data-testid="redirected-cockpit" />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(html).toContain('ew-cockpit-host');
    expect(html).not.toContain('data-platform-workspace-frame');
    expect(html).not.toContain('IOC管理');
  });

  it('renders the shell-hosted configuration view for ?screen= instead of the directory grid', () => {
    const html = renderToStaticMarkup(
      <PlatformThemeSettingsProvider enableRemoteSync={false}>
        <PlatformMuiThemeBoundary applyCssBaseline={false}>
          <MemoryRouter initialEntries={['/early-warning?screen=site1']}>
            <ScreenListPage />
          </MemoryRouter>
        </PlatformMuiThemeBoundary>
      </PlatformThemeSettingsProvider>,
    );
    expect(html).toContain('aria-label="正在加载"');
    expect(html).not.toContain('新建驾驶舱');
    expect(html).not.toContain('预警驾驶舱');
  });
});
