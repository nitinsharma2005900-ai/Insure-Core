import { test, expect } from '@playwright/test';

test.describe('InsureCore Full End-to-End Business Workflow', () => {
  test('complete lifecycle: register -> quote -> underwrite -> pay & issue -> claim -> assess (Gemini) -> approve -> settle -> admin audit', async ({ page }) => {
    const uniqueEmail = `e2e.user.${Date.now()}@insurecore.demo`;

    // 1. Register new Policyholder
    await page.goto('/login', { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: /Register/i }).click();
    await expect(page.getByPlaceholder('Jordan Taylor')).toBeVisible({ timeout: 15_000 });
    await page.getByPlaceholder('Jordan Taylor').fill('E2E Test Policyholder');
    await page.getByPlaceholder('name@insurecore.demo').fill(uniqueEmail);
    await page.getByPlaceholder('••••••••••••').fill('StrongPass!2026');
    await page.getByRole('button', { name: /Create Policyholder Account/i }).click();

    await expect(page).toHaveURL(/\/dashboard/, { timeout: 15_000 });
    await expect(page.getByText('Active Policies')).toBeVisible();

    // 2. Policyholder creates & submits a quote
    await page.getByRole('button', { name: 'Quotes & Underwriting' }).first().click();
    const submitQuoteBtn = page.getByRole('button', { name: /Calculate & Submit for Underwriting/i });
    await expect(submitQuoteBtn).toBeEnabled({ timeout: 15_000 });
    await submitQuoteBtn.click();
    await expect(page.getByText(/Quote created with deterministic FastAPI rating/i)).toBeVisible({ timeout: 20_000 });

    // Sign out
    await page.getByRole('button', { name: 'Sign Out' }).click();
    await expect(page).toHaveURL(/\/login/);

    // 3. Underwriter logs in and approves the pending quote
    await page.getByRole('button', { name: 'Underwriter' }).click();
    await page.getByRole('button', { name: /Sign In to InsureCore/i }).click();
    await expect(page).toHaveURL(/\/dashboard/);

    await page.getByRole('button', { name: 'Quotes & Underwriting' }).first().click();
    const approveBtn = page.getByRole('button', { name: 'Approve' }).first();
    await expect(approveBtn).toBeVisible({ timeout: 10_000 });
    await approveBtn.click();
    await expect(page.getByText(/Underwriting decision recorded/i)).toBeVisible({ timeout: 10_000 });

    await page.getByRole('button', { name: 'Sign Out' }).click();

    // 4. Policyholder logs back in, pays & issues policy
    await page.getByPlaceholder('name@insurecore.demo').fill(uniqueEmail);
    await page.getByPlaceholder('••••••••••••').fill('StrongPass!2026');
    await page.getByRole('button', { name: /Sign In to InsureCore/i }).click();
    await expect(page).toHaveURL(/\/dashboard/);

    await page.getByRole('button', { name: 'Quotes & Underwriting' }).first().click();
    const payBtn = page.getByRole('button', { name: /Pay & Issue Policy/i }).first();
    await expect(payBtn).toBeVisible({ timeout: 10_000 });
    await payBtn.click();
    await expect(page.getByText(/Sandbox payment succeeded and Policy issued/i)).toBeVisible({ timeout: 10_000 });

    // 5. Verify policy appears and submit a claim
    await page.getByRole('button', { name: 'Claims & Appeals' }).first().click();
    await page.getByPlaceholder(/Describe what happened/i).fill('Emergency diagnostic outpatient procedure following minor accident.');
    await page.getByRole('button', { name: 'Submit Claim' }).click();
    await expect(page.getByText(/Claim submitted and validated/i)).toBeVisible({ timeout: 10_000 });

    await page.getByRole('button', { name: 'Sign Out' }).click();

    // 6. Claims Officer logs in, runs FastAPI + Gemini assessment, and approves
    await page.getByRole('button', { name: 'Claims Officer' }).click();
    await page.getByRole('button', { name: /Sign In to InsureCore/i }).click();
    await expect(page).toHaveURL(/\/dashboard/);

    await page.getByRole('button', { name: 'Claims & Appeals' }).first().click();
    const assessBtn = page.getByRole('button', { name: 'Run Assessment' }).first();
    await expect(assessBtn).toBeVisible({ timeout: 10_000 });
    await assessBtn.click();
    await expect(page.getByText(/Claim assessed with FastAPI/i)).toBeVisible({ timeout: 15_000 });

    const approveClaimBtn = page.getByRole('button', { name: 'Approve' }).first();
    await expect(approveClaimBtn).toBeVisible({ timeout: 10_000 });
    await approveClaimBtn.click();
    await expect(page.getByText(/Claim decision finalized/i)).toBeVisible({ timeout: 10_000 });

    await page.getByRole('button', { name: 'Sign Out' }).click();

    // 7. Finance Officer logs in and disburses settlement
    await page.getByRole('button', { name: 'Finance Officer' }).click();
    await page.getByRole('button', { name: /Sign In to InsureCore/i }).click();
    await expect(page).toHaveURL(/\/dashboard/);

    await page.getByRole('button', { name: 'Settlements & Ledger' }).first().click();
    const disburseBtn = page.getByRole('button', { name: 'Disburse Payout' }).first();
    await expect(disburseBtn).toBeVisible({ timeout: 10_000 });
    await disburseBtn.click();
    await expect(page.getByText(/Settlement disbursed idempotently/i)).toBeVisible({ timeout: 10_000 });

    await page.getByRole('button', { name: 'Sign Out' }).click();

    // 8. Admin logs in manually and checks Governance & Audit Log
    await page.getByPlaceholder('name@insurecore.demo').fill('admin@insurecore.local');
    await page.getByPlaceholder('••••••••••••').fill(process.env.SEED_DEFAULT_PASSWORD || 'InsureCore!Demo2026');
    await page.getByRole('button', { name: /Sign In to InsureCore/i }).click();
    await expect(page).toHaveURL(/\/dashboard/);

    await page.getByRole('button', { name: 'Governance & System' }).first().click();
    await expect(page.getByText('Immutable Audit Log')).toBeVisible();
    await expect(page.getByText('SETTLEMENT_PAID').first()).toBeVisible();
  });
});
