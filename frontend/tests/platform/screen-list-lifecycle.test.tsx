// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { PlatformMuiThemeBoundary } from '@designer-common/mui-theme';
import { PlatformThemeSettingsProvider } from '@designer-common/platform-theme-settings';
import ScreenListPage from '@/workspace/ScreenListPage';

vi.mock('@/providers/runtimeConfig', async (original) => ({
  ...await original<typeof import('@/providers/runtimeConfig')>(),
  isMockMode: true,
}));
vi.mock('@/providers/mockBridge', async () => {
  const { createScreenStore } = await import('../../../mock-server/seedData.mjs');
  const store = createScreenStore();
  return {
    loadMockProvider: async () => ({
      listScreens: store.list, createScreen: store.create, updateScreen: store.update, deleteScreen: store.remove,
    }),
  };
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('opens, switches, searches and edits screens in the Shell-hosted mock directory', async () => {
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  render(
    <PlatformThemeSettingsProvider enableRemoteSync={false}>
      <PlatformMuiThemeBoundary applyCssBaseline={false}>
        <MemoryRouter initialEntries={['/early-warning?source=mock']}>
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

  const submit = async (action: string, name?: string) => {
    const dialog = within(await screen.findByRole('dialog'));
    if (name) fireEvent.change(dialog.getByLabelText('驾驶舱名称'), { target: { value: name } });
    fireEvent.click(dialog.getByRole('button', { name: action }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  };
  fireEvent.click(screen.getByRole('button', { name: '新建驾驶舱' }));
  await submit('创建', 'E2E临时驾驶舱');
  expect(screen.getByText('E2E临时驾驶舱')).toBeTruthy();
  fireEvent.click(screen.getByLabelText('操作 E2E临时驾驶舱'));
  fireEvent.click(screen.getByRole('menuitem', { name: '重命名' }));
  await submit('保存', 'E2E已重命名驾驶舱');
  expect(screen.getByText('E2E已重命名驾驶舱')).toBeTruthy();
  fireEvent.click(screen.getByLabelText('操作 E2E已重命名驾驶舱'));
  fireEvent.click(screen.getByRole('menuitem', { name: '删除' }));
  await submit('删除');
  expect(screen.queryByText('E2E已重命名驾驶舱')).toBeNull();
  fireEvent.click(screen.getByLabelText(`打开驾驶舱 · ${title}`));
  expect(screen.getByText('已进入驾驶舱')).toBeTruthy();
}, 15000);
