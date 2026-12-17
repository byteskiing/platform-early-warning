import { expect, test } from '@playwright/test';

test('all levels omit view buttons and data source controls', async ({ page }) => {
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
    await expect(page.getByTestId('level-plant')).toHaveText('气化装置');
    await expect(page.getByTestId('level-unit')).toHaveText('气化单元');
  }
  await expect(page.getByRole('button', { name: '用户菜单' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /通知，/ })).toBeDisabled();
});
