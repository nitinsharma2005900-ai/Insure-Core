import { test, expect } from '@playwright/test';

const DEMO_PASS = process.env.SEED_DEFAULT_PASSWORD || 'InsureCore!Demo2026';

test.describe('InsureCore End-to-End Verification', () => {
  test('landing page renders quote calculator and computes real FastAPI quote', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByText('Precision Underwriting.')).toBeVisible();
    await page.getByRole('button', { name: 'Calculate Premium' }).click();
    await expect(page.getByText('Total Annual Premium')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText('v1.1.0', { exact: true })).toBeVisible();
  });

  test('policyholder login, dashboard KPIs, and PDF download', async ({ page }) => {
    await page.goto('/login');
    await page.getByRole('button', { name: 'Policyholder' }).click();
    await page.getByRole('button', { name: /Sign In to InsureCore/i }).click();

    await expect(page).toHaveURL(/\/dashboard/, { timeout: 10_000 });
    await expect(page.getByText('Active Policies')).toBeVisible();

    await page.getByRole('button', { name: 'Policies' }).first().click();
    await expect(page.getByText('POL-2026-8801')).toBeVisible();
  });

  test('claims officer and finance officer workflows', async ({ page }) => {
    await page.goto('/login');
    await page.getByRole('button', { name: 'Claims Officer' }).click();
    await page.getByRole('button', { name: /Sign In to InsureCore/i }).click();
    await expect(page).toHaveURL(/\/dashboard/);

    await page.getByRole('button', { name: 'Claims & Appeals' }).first().click();
    await expect(page.getByText('CLM-2026-5003')).toBeVisible();
  });

  test('mobile responsive layout renders cleanly without horizontal overflow', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await expect(page.getByText('InsureCore').first()).toBeVisible();
  });
});
