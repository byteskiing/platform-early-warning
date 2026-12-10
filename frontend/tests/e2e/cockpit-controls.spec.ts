import { expect, test } from '@playwright/test';
import type { AgentRunDto, WarningEventDto } from '../../src/contracts/data-source.contract';

test('all levels omit view buttons and each diagnosis shows one cause', async ({ page }) => {
  const warning: WarningEventDto = {
    id: 'single-cause-test',
    code: 'TEST-001',
    severity: 'P1',
    title: '氧煤比偏高',
    status: 'active',
    unitId: 'gas',
    unitName: '气化单元',
    equipCode: 'R1201',
    time: '10:00',
    durationSec: 60,
    summary: 'Test summary',
    riskStatement: 'Test risk',
    causes: ['Primary cause', 'Secondary cause'],
    consequences: [
      { text: 'First consequence', severity: '严重', likelihood: '高' },
      { text: 'Second consequence', severity: '一般', likelihood: '低' },
    ],
    actions: ['First action', 'Second action'],
  };
  await page.route(/\/api\/v1\/early-warning\/warnings(?:\?.*)?$/, (route) =>
    route.fulfill({ json: [warning] }),
  );
  await page.goto('/early-warning/screens/coal-to-olefins');
  const root = page.locator('.ew-cockpit-root');
  await expect(root).toBeVisible();
  for (const level of ['factory', 'plant', 'unit']) {
    await page.getByTestId(`level-${level}`).click();
    await expect(root).toHaveAttribute('data-focus-level', level);
    await expect(root).toHaveAttribute('data-view-mode', '3d');
    await expect(page.getByRole('button', { name: /^(3D|2D)$/ })).toHaveCount(0);
    await expect(page.locator('.layer-toggles')).toHaveCount(0);
    await expect(page.locator('.layer-divider')).toHaveCount(0);
    await expect(page.getByText('工艺设备')).toHaveCount(0);
    await expect(page.getByText('工艺管线')).toHaveCount(0);
    await expect(page.getByText('装置地坪')).toHaveCount(0);
    await expect(page.getByText('流向粒子')).toHaveCount(0);
    await expect(page.getByText('预警环')).toHaveCount(0);
    await expect(page.locator('.model-controls')).toHaveCount(0);
    await expect(page.getByRole('button', { name: '复位当前视角' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: '聚焦气化炉' })).toHaveCount(0);
    await expect(page.getByTestId('level-plant')).toHaveText(level === 'factory' ? '装置聚焦' : '气化装置');
  }
  for (let attempt = 0; attempt < 2; attempt++) {
    await page.getByRole('button', { name: '启动诊断' }).click();
    await expect(page.locator('.cause-row > span')).toHaveCount(1);
    await expect(page.locator('.cause-row')).toContainText('Primary cause');
    await expect(page.locator('.cause-row')).not.toContainText('Secondary cause');
    await expect(page.locator('.consequence-list li')).toHaveCount(2);
    await expect(page.locator('.detail-section.actions li')).toHaveCount(2);
  }
  await page.getByRole('button', { name: /通知，/ }).click();
  await expect(root).toHaveAttribute('data-warning-active', 'false');
  await expect(page.locator('.cause-row')).toHaveCount(0);
  await page.getByRole('button', { name: '查看分析记录' }).click();
  await expect(page.locator('.cause-row > span')).toHaveCount(1);
});

for (const level of ['factory', 'plant'] as const) {
  test(`${level} trace height stays fixed through patrol, empty runs and hazard changes`, async ({ page, request }) => {
    const recovery = await request.post('/api/v1/early-warning/warnings/recover');
    expect(recovery.ok()).toBe(true);
    let activeRuns = 0;
    await page.route('**/api/v1/early-warning/agent/run?*', (route) => {
      const active = new URL(route.request().url()).searchParams.get('warningActive') === 'true';
      if (active) activeRuns++;
      const run: AgentRunDto = {
        status: active ? 'done' : 'working',
        label: 'Current agent activity',
        detail: active ? undefined : 'Patrol detail',
        startedAt: Date.now(),
        steps: active && activeRuns > 1
          ? Array.from({ length: level === 'factory' ? 9 : 6 }, (_, index) => ({
              id: `agent-${index}`,
              label: `Agent ${index}: ${'Long diagnostic trace text '.repeat(8)}`,
              durationMs: 1000,
            }))
          : [],
      };
      return route.fulfill({ json: run });
    });
    await page.goto('/early-warning/screens/coal-to-olefins');
    const root = page.locator('.ew-cockpit-root');
    await expect(root).toBeVisible();
    await page.getByTestId(`level-${level}`).click();
    await expect(root).toHaveAttribute('data-focus-level', level);

    const trace = page.locator('.tuff-status-wrap');
    const status = trace.locator('.ew-agent-status');
    const current = trace.locator('.ew-agent-current');
    const rows = trace.locator('.ew-agent-steps li');
    await expect(rows).toHaveCount(4);
    await expect(current).toHaveCount(1);
    const initialStepTexts = await rows.locator('.ew-agent-step-label').allTextContents();
    const initialCurrentText = await current.locator('p').textContent();
    expect(initialStepTexts).toContain(initialCurrentText ?? '');
    const baseline = {
      trace: await trace.boundingBox(),
      status: await status.boundingBox(),
    };
    expect(baseline.trace?.height).toBe(220);

    const expectStableLayout = async () => {
      expect(await trace.boundingBox()).toEqual(baseline.trace);
      expect(await status.boundingBox()).toEqual(baseline.status);
      await expect(current).toHaveCount(1);
      await expect(current).not.toContainText('隐患播报');
      await expect(current).not.toContainText('已调用');
      await expect(current).not.toContainText('个智能体');
    };
    const patrolLabel = await rows.first().locator('.ew-agent-step-label').textContent();
    await expect.poll(() => rows.first().locator('.ew-agent-step-label').textContent(), { timeout: 8000 }).not.toBe(patrolLabel);
    await expectStableLayout();

    for (let activation = 0; activation < 2; activation++) {
      await page.getByRole('button', { name: /通知，/ }).click();
      await expect(root).toHaveAttribute('data-warning-active', 'true');
      await expect(current).toHaveCount(1);
      await expect(rows).toHaveCount(activation === 0 ? 0 : level === 'factory' ? 8 : 6);
      await expectStableLayout();
      if (activation > 0) {
        const list = trace.locator('.ew-agent-steps');
        const scrollable = await list.evaluate((element) => element.scrollHeight > element.clientHeight);
        expect(scrollable).toBe(true);
        await list.evaluate((element) => { element.scrollTop = element.scrollHeight; });
        await expect(rows.last()).toBeInViewport();
        await expectStableLayout();
      }
      await page.getByRole('button', { name: /通知，/ }).click();
      await expect(root).toHaveAttribute('data-warning-active', 'false');
      await expect(rows).toHaveCount(4);
      await expectStableLayout();
    }
  });
}
