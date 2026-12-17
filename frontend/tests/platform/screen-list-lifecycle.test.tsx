// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { PlatformMuiThemeBoundary } from '@designer-common/mui-theme';
import { PlatformThemeSettingsProvider } from '@designer-common/platform-theme-settings';
import ScreenListPage from '@/workspace/ScreenListPage';

vi.mock('@/providers/platformScreens', () => ({
  listPlatformScreens: async () => [{
    id: 'coal-to-olefins', name: '煤制烯烃全厂工艺智能预警驾驶舱', description: '', plantName: '',
    rootAssetId: 12, status: 'active', updatedAt: '2026-01-01',
  }],
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('uses the platform directory even with obsolete source parameters', async () => {
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  render(
    <PlatformThemeSettingsProvider enableRemoteSync={false}>
      <PlatformMuiThemeBoundary applyCssBaseline={false}>
        <MemoryRouter initialEntries={['/early-warning?source=mock&settings=data-source']}>
          <Routes>
            <Route path="/early-warning" element={<ScreenListPage />} />
            <Route path="/early-warning/screens/coal-to-olefins" element={<div>已进入驾驶舱</div>} />
          </Routes>
        </MemoryRouter>
      </PlatformMuiThemeBoundary>
    </PlatformThemeSettingsProvider>,
  );
  const title = '煤制烯烃全厂工艺智能预警驾驶舱';
  const card = await screen.findByTestId('screen-card-coal-to-olefins', {}, { timeout: 5000 });
  expect(card.textContent).toContain(title);
  fireEvent.click(screen.getByLabelText('列表视图'));
  expect(screen.getByRole('table')).toBeTruthy();
  fireEvent.click(screen.getByLabelText('卡片视图'));
  expect(screen.queryByRole('table')).toBeNull();
  const search = screen.getByLabelText('搜索驾驶舱名称或装置');
  fireEvent.change(search, { target: { value: '不存在的驾驶舱' } });
  expect(screen.getByText('暂无匹配的预警驾驶舱')).toBeTruthy();
  fireEvent.change(search, { target: { value: '' } });
  expect(screen.getByTestId('screen-card-coal-to-olefins')).toBeTruthy();

  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.getByLabelText('驾驶舱数据配置 · ' + title)).toBeTruthy();
  fireEvent.click(screen.getByText(title));
  expect(await screen.findByText('已进入驾驶舱')).toBeTruthy();
});
