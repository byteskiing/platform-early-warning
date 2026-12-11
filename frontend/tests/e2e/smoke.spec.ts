import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import * as THREE from 'three';

const UNIT_FRUSTUM = 108;
const UNIT_ISO_DIR = new THREE.Vector3(
  Math.cos(Math.PI / 6) * Math.cos(Math.PI / 4),
  Math.sin(Math.PI / 6),
  Math.cos(Math.PI / 6) * Math.sin(Math.PI / 4),
);
// 与 UNIT_ZONE_CAMERAS（unitZoneIsolation.ts）保持一致：进入单元后按分区聚焦
const UNIT_ZONE_CAMERAS: Record<string, { target: THREE.Vector3; zoom: number }> = {
  gas: { target: new THREE.Vector3(2, 12, -12), zoom: 1.8 },
  flash: { target: new THREE.Vector3(2, 7, 16), zoom: 1.8 },
};
const UNIT_VIEW_DIST = 190;

function projectUnitWorldPoint(
  worldPoint: [number, number, number],
  rect: { left: number; top: number; width: number; height: number },
  unitId: keyof typeof UNIT_ZONE_CAMERAS = 'gas',
): { x: number; y: number } {
  const aspect = rect.width / Math.max(rect.height, 1);
  const cam = new THREE.OrthographicCamera(
    (-UNIT_FRUSTUM * aspect) / 2,
    (UNIT_FRUSTUM * aspect) / 2,
    UNIT_FRUSTUM / 2,
    -UNIT_FRUSTUM / 2,
    1,
    900,
  );
  const zoneCam = UNIT_ZONE_CAMERAS[unitId];
  cam.position.copy(zoneCam.target).addScaledVector(UNIT_ISO_DIR, UNIT_VIEW_DIST);
  cam.lookAt(zoneCam.target);
  cam.zoom = zoneCam.zoom;
  cam.updateMatrixWorld();
  cam.updateProjectionMatrix();

  const vec = new THREE.Vector3(worldPoint[0], worldPoint[1], worldPoint[2]).project(cam);
  return {
    x: rect.left + ((vec.x + 1) * 0.5) * rect.width,
    y: rect.top + ((1 - vec.y) * 0.5) * rect.height,
  };
}

async function clickUnitEquipment(
  page: Page,
  canvasBox: { x: number; y: number; width: number; height: number },
  expectedCode: string,
  candidates: Array<[number, number, number]>,
  unitId: keyof typeof UNIT_ZONE_CAMERAS = 'gas',
) {
  const drawer = page.getByTestId('equipment-opc-drawer');
  for (const pt of candidates) {
    const coords = projectUnitWorldPoint(
      pt,
      {
        left: canvasBox.x,
        top: canvasBox.y,
        width: canvasBox.width,
        height: canvasBox.height,
      },
      unitId,
    );
    await page.mouse.click(coords.x, coords.y);
    try {
      await expect(drawer).toBeVisible({ timeout: 2500 });
      const heading = await drawer.locator('h4').textContent();
      if (heading && heading.includes(expectedCode)) {
        return;
      }
    } catch {
      // Try next sample point on the equipment geometry
    }
  }
  await expect(drawer.locator('h4')).toContainText(expectedCode);
}

async function expect3dOnlyControls(page: Page) {
  await expect(page.getByRole('button', { name: /^(3D|2D)$/ })).toHaveCount(0);
  await expect(page.locator('.ew-cockpit-root')).toHaveAttribute('data-view-mode', '3d');
  await expect(page.locator('.ew-cockpit-root')).toHaveAttribute('data-scene-paused', 'false');
  await expect(page.getByTestId('process-2d-map')).toHaveCount(0);
}

test('standalone cockpit opens directly with live Mock data', { tag: '@standalone-mock' }, async ({ page, baseURL }) => {
  const path = '/early-warning/screens/coal-to-olefins';
  const externalRequests: string[] = [];
  const sockets: string[] = [];
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (/^https?:$/.test(url.protocol) && url.origin !== baseURL) externalRequests.push(url.href);
  });
  page.on('websocket', (socket) => sockets.push(socket.url().split('?')[0]));

  const [runtime, navigation] = await Promise.all([
    page.waitForResponse(`/api/v1${path}/runtime-config`),
    page.goto(path),
  ]);
  expect(navigation?.ok()).toBe(true);
  expect(runtime.ok()).toBe(true);
  expect((await runtime.json()).screen.templateKey).toBe('coal-to-olefins');
  await expect(page).toHaveURL(path);
  await expect(page.getByTestId('data-mode-pill')).toHaveText('Mock 演示');
  await expect(page.getByText('系统运行中', { exact: true })).toBeVisible();
  await expect(page.locator('.factory-dashboard .load-trend .trend-line')).toBeVisible();
  await expect(page.locator('.factory-hazard-row').first()).toBeVisible();

  // The ring is absent until a healthy numeric sample arrives from the Mock hub.
  const load = page.locator('.factory-load-ring .ring-value');
  await expect(load).toHaveAttribute('stroke-dasharray', /^\d/);
  const firstReading = await load.getAttribute('stroke-dasharray');
  await expect.poll(async () => {
    const nextReading = await load.getAttribute('stroke-dasharray');
    return Boolean(nextReading && nextReading !== firstReading);
  }).toBe(true);
  expect(sockets).toContain(`${baseURL!.replace('http:', 'ws:')}/hubs/opc`);
  expect(externalRequests).toEqual([]);
  expect(pageErrors).toEqual([]);
});

test.describe('Early Warning Gate 1 E2E Smoke', () => {
  test('full dashboard lifecycle, 3D scene, equipment picking, fault isolation & disposal', async ({
    page,
    request,
  }) => {
    const pageErrors: string[] = [];
    const webglErrors: string[] = [];

    page.on('pageerror', (err) => {
      pageErrors.push(err.message);
    });
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const text = msg.text();
        if (/webgl|gl_invalid|context lost|shader|three\.webglrenderer/i.test(text)) {
          webglErrors.push(text);
        }
      }
    });

    const initialReset = await request.post('/api/v1/early-warning/faults/reset');
    expect(initialReset.ok()).toBe(true);

    // 1. ScreenListPage: seeded screen, search, view toggle, create/rename/delete
    await page.goto('/');
    const seededCard = page.getByTestId('screen-card-coal-to-olefins');
    await expect(seededCard).toBeVisible();
    await expect(seededCard).toContainText('煤制烯烃全厂工艺智能预警驾驶舱');

    // View toggle: list -> card
    await page.getByRole('button', { name: '列表视图' }).click();
    await expect(page.locator('table')).toBeVisible();
    await page.getByRole('button', { name: '卡片视图' }).click();
    await expect(page.locator('table')).toHaveCount(0);

    // Search filter
    const searchInput = page.getByLabel('搜索驾驶舱名称或装置');
    await searchInput.fill('不存在的驾驶舱');
    await expect(page.getByText('暂无匹配的预警驾驶舱')).toBeVisible();
    await searchInput.fill('');
    await expect(seededCard).toBeVisible();

    // Create -> Rename -> Delete temporary screen
    await page.getByRole('button', { name: '新建驾驶舱' }).click();
    const createDialog = page.getByRole('dialog');
    await createDialog.getByLabel('驾驶舱名称').fill('E2E临时驾驶舱');
    await createDialog.getByRole('button', { name: '创建' }).click();
    await expect(page.getByText('E2E临时驾驶舱')).toBeVisible();

    await page.getByRole('button', { name: '操作 E2E临时驾驶舱' }).click();
    await page.getByRole('menuitem', { name: '重命名' }).click();
    const renameDialog = page.getByRole('dialog');
    await renameDialog.getByLabel('驾驶舱名称').fill('E2E已重命名驾驶舱');
    await renameDialog.getByRole('button', { name: '保存' }).click();
    await expect(page.getByText('E2E已重命名驾驶舱')).toBeVisible();

    await page.getByRole('button', { name: '操作 E2E已重命名驾驶舱' }).click();
    await page.getByRole('menuitem', { name: '删除' }).click();
    await page.getByRole('dialog').getByRole('button', { name: '删除' }).click();
    await expect(page.getByText('E2E已重命名驾驶舱')).toHaveCount(0);

    // Open CoalToOlefinsScreen
    await seededCard.click();
    const cockpitRoot = page.locator('.ew-cockpit-root');
    await expect(cockpitRoot).toBeVisible();
    await expect(cockpitRoot).toHaveAttribute('data-focus-level', 'factory');
    await expect3dOnlyControls(page);

    // 2 & 3. WebGL initialized cleanly and factory overview drawCalls <= 150
    const canvas = page.locator('.twin-webgl-host canvas');
    await expect(canvas).toBeVisible();
    await page.waitForFunction(() => {
      const s = (window as Window & { __EW_SCENE_STATS__?: { drawCalls: number; disposed: boolean } })
        .__EW_SCENE_STATS__;
      return Boolean(s && s.drawCalls > 0 && !s.disposed);
    });

    const factoryStats = await page.evaluate(() => {
      const c = document.querySelector('.twin-webgl-host canvas') as HTMLCanvasElement | null;
      const gl = c?.getContext('webgl2') || c?.getContext('webgl');
      return {
        hasGl: Boolean(gl),
        stats: (window as Window & { __EW_SCENE_STATS__?: { drawCalls: number; paused: boolean; disposed: boolean } })
          .__EW_SCENE_STATS__,
      };
    });
    expect(factoryStats.hasGl).toBe(true);
    expect(factoryStats.stats?.drawCalls).toBeGreaterThan(0);
    expect(factoryStats.stats?.drawCalls).toBeLessThanOrEqual(150);
    const fpsReadout = page.getByTestId('twin-fps');
    await expect(fpsReadout).toBeVisible();
    await expect(fpsReadout).toHaveText(/^[1-9]\d* FPS$/);

    // 4. Switch across factory -> plant -> unit and verify ModelAgentMarkers transforms update without DOM churn
    await expect(page.locator('.model-anchor-layer .model-anchor')).toHaveCount(5);
    await page.waitForFunction(() => {
      const anchors = Array.from(document.querySelectorAll('.model-anchor-layer .model-anchor')) as HTMLElement[];
      return anchors.some((el) => /translate3d\([^)]+\)/.test(el.style.transform));
    });

    // Observe marker layer mutations while switching to plant and orbiting slightly
    await page.evaluate(() => {
      const layer = document.querySelector('.model-anchor-layer');
      if (!layer) return;
      (window as Window & { __ewMarkerChildMutations?: number }).__ewMarkerChildMutations = 0;
      const obs = new MutationObserver((records) => {
        const w = window as Window & { __ewMarkerChildMutations?: number };
        for (const r of records) {
          if (r.type === 'childList') {
            w.__ewMarkerChildMutations = (w.__ewMarkerChildMutations ?? 0) + 1;
          }
        }
      });
      obs.observe(layer, { childList: true });
      (window as Window & { __ewMarkerObserver?: MutationObserver }).__ewMarkerObserver = obs;
    });

    await page.getByTestId('level-plant').click();
    await expect(cockpitRoot).toHaveAttribute('data-focus-level', 'plant');
    await expect3dOnlyControls(page);
    await expect(page.locator('.model-anchor-layer .model-anchor')).toHaveCount(6);
    await page.waitForFunction(() => {
      const anchors = Array.from(document.querySelectorAll('.model-anchor-layer .model-anchor')) as HTMLElement[];
      return anchors.filter((el) => /translate3d\([^)]+\)/.test(el.style.transform)).length >= 4;
    });

    // Reset mutation counter after plant anchors mounted, then drag camera to verify transform updates with 0 childList re-renders
    const beforeTransforms = await page.evaluate(() => {
      (window as Window & { __ewMarkerChildMutations?: number }).__ewMarkerChildMutations = 0;
      return Array.from(document.querySelectorAll('.model-anchor-layer .model-anchor')).map(
        (el) => (el as HTMLElement).style.transform,
      );
    });
    const stageBox = await canvas.boundingBox();
    expect(stageBox).not.toBeNull();
    if (stageBox) {
      await page.mouse.move(stageBox.x + stageBox.width * 0.5, stageBox.y + stageBox.height * 0.5);
      await page.mouse.down();
      await page.mouse.move(stageBox.x + stageBox.width * 0.62, stageBox.y + stageBox.height * 0.44, {
        steps: 6,
      });
      await page.mouse.up();
    }
    await page.waitForTimeout(300);

    const afterOrbit = await page.evaluate(() => {
      const w = window as Window & {
        __ewMarkerChildMutations?: number;
        __ewMarkerObserver?: MutationObserver;
      };
      w.__ewMarkerObserver?.disconnect();
      return {
        mutations: w.__ewMarkerChildMutations ?? 0,
        transforms: Array.from(document.querySelectorAll('.model-anchor-layer .model-anchor')).map(
          (el) => (el as HTMLElement).style.transform,
        ),
      };
    });
    expect(afterOrbit.mutations).toBe(0);
    expect(afterOrbit.transforms).not.toEqual(beforeTransforms);

    // Switch to unit focus
    await page.getByTestId('level-unit').click();
    await expect(cockpitRoot).toHaveAttribute('data-focus-level', 'unit');
    await expect3dOnlyControls(page);
    await expect(page.locator('.model-anchor-layer')).toHaveCount(0);

    // Let the unit camera finish refocusing before projecting picking coordinates.
    await page.waitForTimeout(250);

    const canvasBox = await canvas.boundingBox();
    expect(canvasBox).not.toBeNull();
    if (!canvasBox) throw new Error('Canvas bounding box missing');

    // 6. Click equipment and verify the simplified realtime parameter card
    await expect(page.locator('.top-summary')).toContainText('系统运行中');

    await clickUnitEquipment(page, canvasBox, 'X1301', [
      [9.5, 1.8, -7.8],
      [9.5, 3.2, -7.8],
      [9.5, 4.7, -7.8],
    ]);
    await expect(page.getByTestId('equip-tag-1010')).toBeVisible();
    await page.getByRole('button', { name: '关闭设备抽屉' }).click();

    await clickUnitEquipment(page, (await canvas.boundingBox()) ?? canvasBox, 'T1301', [
      [13.5, 11.5, -12],
      [14.4, 9.6, -11.4],
      [13.5, 7.2, -12],
      [13.5, 6.3, -12],
      [13.5, 10.2, -12],
    ]);
    await expect(page.getByTestId('equip-tag-1008')).toBeVisible();
    await page.getByRole('button', { name: '关闭设备抽屉' }).click();

    await clickUnitEquipment(page, (await canvas.boundingBox()) ?? canvasBox, 'R1201', [
      [-0.8, 21.0, -9.2],
      [-0.8, 17.0, -9.2],
      [0.8, 25.0, -10.8],
      [-0.8, 12.5, -9.2],
    ]);
    const drawer = page.getByTestId('equipment-opc-drawer');
    await expect(page.getByTestId('equip-value-1001')).not.toHaveText('--');
    await expect(page.getByTestId('equip-value-1002')).not.toHaveText('--');
    await expect(drawer.locator('.equip-inspect-bar, .equip-trend-card, .equip-range-tabs, .equip-tag-meta')).toHaveCount(0);
    await expect(drawer).not.toContainText(/资产编码|介质:|Good|Bad|OPC Server/);
    const rows = drawer.locator('.equip-tag-row');
    const trendButtons = drawer.getByRole('button', { name: /趋势（预留）/ });
    await expect(trendButtons).toHaveCount(await rows.count());
    for (const button of await trendButtons.all()) {
      await expect(button).toBeDisabled();
    }
    const drawerBox = await drawer.boundingBox();
    const twinBox = await page.locator('.twin-stage').boundingBox();
    expect(drawerBox).not.toBeNull();
    expect(twinBox).not.toBeNull();
    if (drawerBox && twinBox) {
      expect(twinBox.x + twinBox.width - drawerBox.x - drawerBox.width).toBeCloseTo(12, 0);
    }

    // 7. Fault injection: single tag Bad (1002) + serverId 1 disconnect while serverId 2 (V1303 / 2001) remains Good
    const tagFaultRes = await request.post('/api/v1/early-warning/faults/tag-quality', {
      data: { tagId: 1002, quality: 'Bad' },
    });
    expect(tagFaultRes.ok()).toBe(true);

    await expect(page.getByTestId('equip-value-1002')).toHaveText('--');
    await expect(page.getByTestId('equip-value-1001')).not.toHaveText('--');

    const srvFaultRes = await request.post(
      '/api/v1/early-warning/faults/server-disconnect',
      {
        data: { serverId: 1, connected: false, errorMessage: 'OPC Server 1 disconnected' },
      },
    );
    expect(srvFaultRes.ok()).toBe(true);

    await expect(page.getByTestId('equip-value-1001')).toHaveText('--');

    // Verify 3D scene remains interactive: close drawer, switch to the flash unit (zone isolation
    // hides surrounding zones inside a unit view), click V1303 (serverId: 2) and check tag 2001 stays Good!
    await page.getByRole('button', { name: '关闭设备抽屉' }).click();
    await page.getByTestId('level-plant').click();
    await page.getByRole('tab', { name: /闪蒸/ }).click();
    await page.getByTestId('level-unit').click();
    await expect(cockpitRoot).toHaveAttribute('data-selected-unit', 'flash');
    await expect(cockpitRoot).toHaveAttribute('data-focus-level', 'unit');
    await page.waitForTimeout(300);
    const freshCanvasBox = (await canvas.boundingBox()) ?? canvasBox;
    await clickUnitEquipment(
      page,
      freshCanvasBox,
      'V1303',
      [
        [0, 2.5, 14],
        [0.8, 2.5, 14.8],
        [-0.8, 2.5, 14.8],
        [0, 3.6, 14],
      ],
      'flash',
    );
    await expect(page.getByTestId('equip-value-2001')).not.toHaveText('--');

    // Reset faults and verify R1201 recovers (back to the gasification unit view)
    const resetRes = await request.post('/api/v1/early-warning/faults/reset');
    expect(resetRes.ok()).toBe(true);

    await page.getByRole('button', { name: '关闭设备抽屉' }).click();
    await page.getByTestId('level-plant').click();
    await page.getByRole('tab', { name: /气化/ }).click();
    await page.getByTestId('level-unit').click();
    await expect(cockpitRoot).toHaveAttribute('data-selected-unit', 'gas');
    await expect(cockpitRoot).toHaveAttribute('data-focus-level', 'unit');
    await page.waitForTimeout(300);
    const recoverCanvasBox = (await canvas.boundingBox()) ?? freshCanvasBox;
    await clickUnitEquipment(page, recoverCanvasBox, 'R1201', [
      [-0.8, 21.0, -9.2],
      [-0.8, 17.0, -9.2],
      [0.8, 25.0, -10.8],
      [-0.8, 12.5, -9.2],
    ]);
    await expect(page.getByTestId('equip-value-1001')).not.toHaveText('--');
    await expect(page.getByTestId('equip-value-1002')).not.toHaveText('--');

    // 8. Navigate back to ScreenListPage -> verify dispose() executed
    await page.getByRole('link', { name: '返回驾驶舱列表' }).click();
    await expect(page.getByTestId('screen-card-coal-to-olefins')).toBeVisible();
    await page.waitForFunction(() => {
      const s = (window as Window & { __EW_SCENE_STATS__?: { disposed: boolean } })
        .__EW_SCENE_STATS__;
      return Boolean(s && s.disposed === true);
    });

    expect(pageErrors).toEqual([]);
    expect(webglErrors).toEqual([]);
  });
});
