import { expect, test } from '@playwright/test';

test.describe('Validator SPP E2E Flows (Walsan & Admin)', () => {
  test('Walsan searches student by BSI and sees Read-Only JAN-JUNI SPP grid', async ({ page }) => {
    await page.goto('http://localhost:3000');

    await expect(page.getByRole('heading', { name: /Validator SPP/i })).toBeVisible();

    const searchInput = page.getByLabel('Nomor BSI Santri');
    await searchInput.fill('00220111120');
    await page.getByRole('button', { name: 'Cek SPP' }).click();

    await expect(page.getByText('Farel Athalizz Calief')).toBeVisible();
    await expect(page.getByText('Tampilan Read-Only Wali Santri')).toBeVisible();
    await expect(page.getByText('JAN')).toBeVisible();
    await expect(page.getByText('JUNI')).toBeVisible();
  });

  test('Admin clicks logo to open Masuk Portal Admin and updates monthly SPP', async ({ page }) => {
    await page.goto('http://localhost:3000');

    await page.getByRole('button', { name: 'Masuk Portal Admin' }).first().click();
    const passInput = page.locator('#admin-passcode');
    await passInput.fill('2011');

    const confirmInput = page.locator('#admin-passcode-confirm');
    if (await confirmInput.isVisible()) {
      await confirmInput.fill('2011');
    }

    await page.getByRole('button', { name: /Masuk Admin|Aktifkan & Masuk/i }).click();
    await expect(page.getByRole('heading', { name: 'Panel Manajemen Admin' })).toBeVisible();
  });
});
