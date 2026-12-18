// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ThemeProvider } from '@mui/material/styles';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createPlatformMuiTheme } from '@designer-common/mui-theme';
import {
  NotificationCategoryValue,
  NotificationClientStore,
  NotificationSeverityValue,
  type NotificationDeliveryDto,
  type NotificationRealtimeAdapter,
  type NotificationsClient,
} from '@designer-common/platform-notifications';
import { CockpitTopbar } from '@/screens/coal-to-olefins/components/CockpitTopbar';
import LocateAssetPage from '@/pages/LocateAssetPage';

afterEach(cleanup);

const darkTheme = createPlatformMuiTheme('dark', { density: 'standard' });

const noopRealtime: NotificationRealtimeAdapter = {
  start: async () => {},
  stop: async () => {},
  onDelivered: () => () => {},
  onDismissed: () => () => {},
  onRead: () => () => {},
  onReconnected: () => () => {},
};

function LocationEcho() {
  const location = useLocation();
  return <div data-testid="located-url">{`${location.pathname}${location.search}`}</div>;
}

describe('EarlyWarning Phase 2 notification integration', () => {
  it('renders interactive CockpitTopbar trigger, dismisses without changing activeWarningCount, and handles item click', async () => {
    const dismiss = vi.fn(async (id: number) => ({
      deliveryId: id,
      isDismissed: true,
      summary: { activeCount: 0, unreadCount: 0, urgentActiveCount: 0, byModule: {} },
    }));
    const markRead = vi.fn(async () => ({ isRead: true }));
    const item: NotificationDeliveryDto = {
      deliveryId: 901,
      messageId: 'msg-901',
      sourceModuleKey: 'float-assistant',
      targetModuleKey: 'early-warning',
      category: NotificationCategoryValue.Alert,
      severity: NotificationSeverityValue.Critical,
      title: '气化炉 R1201 超温触发',
      summary: '点位 TI-1201 超过报警阈值',
      resourceId: '11',
      actionUrl: '/early-warning/locate?assetId=11&hazardId=h-901',
      isBroadcast: false,
      isRead: false,
      isDismissed: false,
      occurredAtUtc: new Date('2026-12-18T08:00:00Z'),
      createdAtUtc: new Date('2026-12-18T08:00:00Z'),
    };
    const store = new NotificationClientStore({
      client: {
        notifications_GetInbox: vi.fn(async () => ({
          items: [item],
          latestDeliveryId: 901,
          hiddenModulesFiltered: false,
        })),
        notifications_GetSummary: vi.fn(async () => ({
          activeCount: 1,
          unreadCount: 1,
          urgentActiveCount: 0,
          byModule: { 'early-warning': { activeCount: 1, unreadCount: 1, urgentActiveCount: 0 } },
        })),
        notifications_Dismiss: dismiss,
        notifications_DismissBatch: vi.fn(async () => ({ dismissedCount: 1 })),
        notifications_MarkRead: markRead,
      } as unknown as NotificationsClient,
      getToken: () => 'ew-jwt',
      realtimeFactory: () => noopRealtime,
      channelFactory: () => null,
    });

    const onSelect = vi.fn(() => true);
    render(
      <ThemeProvider theme={darkTheme}>
        <CockpitTopbar
          activeWarningCount={3}
          transportStatus="connected"
          onBack={() => {}}
          screenAssetIds={['11', '12']}
          notificationStore={store}
          onSelectNotification={onSelect}
        />
      </ThemeProvider>,
    );

    const trigger = await screen.findByRole('button', { name: /预警通知/ });
    expect((trigger as HTMLButtonElement).disabled).toBe(false);
    await waitFor(() => {
      expect(trigger.textContent).toContain('1');
    });

    await act(async () => {
      fireEvent.click(trigger);
    });

    expect(await screen.findByText('气化炉 R1201 超温触发')).toBeTruthy();

    await act(async () => {
      fireEvent.click(screen.getByText('气化炉 R1201 超温触发'));
    });

    await waitFor(() => {
      expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ deliveryId: 901, resourceId: '11' }));
    });
    expect(markRead).toHaveBeenCalled();

    await act(async () => {
      fireEvent.click(trigger);
    });
    const dismissButton = await screen.findByRole('button', { name: /关闭通知/ });
    await act(async () => {
      fireEvent.click(dismissButton);
    });

    await waitFor(() => {
      expect(dismiss).toHaveBeenCalledWith(901);
    });
    // Local hazard warning count stays independent of dismissed notifications.
    expect(trigger.getAttribute('aria-label')).toContain('当前隐患 3 条');
  });

  it('LocateAssetPage resolves assetId to screen route and renders fallback error on 404', async () => {
    const screenId = '11111111-2222-3333-4444-555555555555';
    const okRequest = vi.fn(async () =>
      new Response(
        JSON.stringify({ screenId, screenName: 'Demo', sceneKey: 'R1201', assetId: 11 }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    ) as unknown as typeof fetch;

    render(
      <ThemeProvider theme={darkTheme}>
        <MemoryRouter initialEntries={['/early-warning/locate?assetId=11&hazardId=hz-1']}>
          <Routes>
            <Route path="/early-warning/locate" element={<LocateAssetPage request={okRequest} />} />
            <Route path="/early-warning/screens/:screenId" element={<LocationEcho />} />
          </Routes>
        </MemoryRouter>
      </ThemeProvider>,
    );

    const located = await screen.findByTestId('located-url');
    expect(located.textContent).toBe(`/early-warning/screens/${screenId}?assetId=11&sceneKey=R1201&hazardId=hz-1`);
    expect(okRequest).toHaveBeenCalledWith(
      expect.stringContaining('/api/v1/early-warning/screens/locate?assetId=11'),
      expect.any(Object),
    );

    cleanup();
    const notFoundRequest = vi.fn(async () => new Response(null, { status: 404 })) as unknown as typeof fetch;
    render(
      <ThemeProvider theme={darkTheme}>
        <MemoryRouter initialEntries={['/early-warning/locate?assetId=999']}>
          <Routes>
            <Route path="/early-warning/locate" element={<LocateAssetPage request={notFoundRequest} />} />
          </Routes>
        </MemoryRouter>
      </ThemeProvider>,
    );

    expect(await screen.findByText(/未找到包含该资产或当前用户有权限访问的已发布驾驶舱/)).toBeTruthy();
  });
});
