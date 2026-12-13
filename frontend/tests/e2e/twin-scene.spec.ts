import { expect, test } from '@playwright/test';

test('standalone twin changes scope, equipment, size and activity without reloading WebGL or fetching screen data', async ({ page }) => {
  const requests: string[] = [];
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('request', (request) => {
    if (/\/(api|hubs)\//.test(new URL(request.url()).pathname)) requests.push(request.url());
  });
  await page.goto('/early-warning/debug/twin');
  const events = page.getByRole('log');
  const canvas = page.locator('.ew-twin-renderer canvas');
  await expect(events).toContainText('"ready"');
  await expect(canvas).toHaveCount(1);
  const original = await canvas.elementHandle();
  const width = (await canvas.boundingBox())!.width;
  await page.getByRole('button', { name: '气化装置', exact: true }).click();
  await expect(events).toContainText('"plantSelected"');
  await page.getByRole('button', { name: '闪蒸', exact: true }).click();
  await expect(page).toHaveURL(/unit=flash/);
  await page.getByLabel('模拟隐患').check();
  await page.getByRole('button', { name: 'V1303，有隐患' }).click();
  await expect(events).toContainText('"equipmentPicked"');
  await expect(page).toHaveURL(/equipment=V1303/);
  await page.getByRole('button', { name: '暂停' }).click();
  await expect(page.locator('.ew-twin-scene')).toHaveAttribute('inert', '');
  await page.getByRole('button', { name: '缩小' }).click();
  await page.getByRole('button', { name: '继续' }).click();
  await expect.poll(async () => (await canvas.boundingBox())!.width).toBeLessThan(width);
  await expect(page.getByRole('button', { name: 'V1303，有隐患' })).toBeVisible();
  await expect(events.getByText('"ready"')).toHaveCount(1);
  expect(await original!.evaluate((node) => node.isConnected)).toBe(true);
  await page.getByRole('button', { name: '重载' }).click();
  await expect(events.getByText('"ready"')).toHaveCount(2);
  expect(await original!.evaluate((node) => node.isConnected)).toBe(false);
  await expect(canvas).toHaveCount(1);
  expect(requests).toEqual([]);
  expect(errors).toEqual([]);
});
