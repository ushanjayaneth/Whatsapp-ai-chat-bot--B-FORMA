import { expect, test } from '@playwright/test';

const DEMO_PASS = 'Forma-Demo-2026!';

test.describe('Step 1 — Auth, i18n, theme & responsive shell', () => {
  test('redirects unauthenticated users from /dashboard to /login', async ({ page }) => {
    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByTestId('login-submit')).toBeVisible();
  });

  test('switches language to Sinhala and back to English', async ({ page }) => {
    await page.goto('/login');
    await page.getByTestId('language-toggle').click();
    await page.getByTestId('lang-si').click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'si');
    await expect(page.getByRole('heading', { name: /FORMA වෙත Sign in වන්න/ })).toBeVisible();

    await page.getByTestId('language-toggle').click();
    await page.getByTestId('lang-en').click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  });

  test('toggles dark and light themes', async ({ page }) => {
    await page.goto('/login');
    await page.getByTestId('theme-toggle').click();
    const hasDark = await page.locator('html').evaluate((el) => el.classList.contains('dark'));
    await page.getByTestId('theme-toggle').click();
    const hasDarkAfter = await page.locator('html').evaluate((el) => el.classList.contains('dark'));
    expect(hasDarkAfter).toBe(!hasDark);
  });

  test('shows lockout after repeated invalid logins', async ({ page }) => {
    await page.goto('/login');
    const email = `lockout-${Date.now()}@lankathreads.demo`;
    await page.getByLabel(/Email/i).fill(email);
    await page.getByLabel(/Password/i).fill('wrong-password-123');
    for (let i = 0; i < 6; i++) {
      await page.getByTestId('login-submit').click();
      await expect(page.getByTestId('login-error')).toBeVisible();
    }
    await expect(page.getByTestId('login-error')).toContainText(/locked|too many|15 minutes/i);
  });

  test('logs in support user, opens dashboard, and handles 375px mobile drawer', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/login');
    await page.getByLabel(/Email/i).fill('support@lankathreads.demo');
    await page.getByLabel(/Password/i).fill(DEMO_PASS);
    await page.getByTestId('login-submit').click();
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByTestId('mobile-menu-button')).toBeVisible();
    await page.getByTestId('mobile-menu-button').click();
    await expect(page.getByRole('link', { name: /Security/i })).toBeVisible();
  });

  test('handles MFA verification flow (simulated mock code 123456)', async ({ page }) => {
    await page.goto('/login');
    await page.getByLabel(/Email/i).fill('owner@lankathreads.demo');
    await page.getByLabel(/Password/i).fill(DEMO_PASS);
    await page.getByTestId('login-submit').click();
    await expect(page).toHaveURL(/\/mfa-verify$/);
    await page.getByLabel(/Verification code/i).fill('123456');
    await page.getByTestId('mfa-verify-submit').click();
    await expect(page).toHaveURL(/\/dashboard$/);
  });
});
