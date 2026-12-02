import { test, expect } from '@playwright/test';

const MON_PAGES = [
  'dashboard.html',
  'room-rounds.html',
  'headcount.html',
  'faculty-check.html',
  'inspection-logs.html',
  'scan-feed.html',
  'attendance-calendar.html',
  'profile.html'
];

test.describe('Monitoring Portal E2E', () => {
  test('unauthenticated visit to /monitoring/dashboard.html redirects to login', async ({ page }) => {
    await page.goto('/monitoring/dashboard.html');
    await page.waitForURL(/\/(index(\.html)?)?$/);
    await expect(page.locator('#loginForm')).toBeVisible();
  });

  test('student cached role is blocked from /monitoring/dashboard.html', async ({ page }) => {
    await page.addInitScript(() => {
      sessionStorage.setItem('ams_cached_role', 'student');
    });
    await page.goto('/monitoring/dashboard.html', { waitUntil: 'domcontentloaded' });
    await expect(page).toHaveURL(/\/shared\/unauthorized/);
  });

  test('mobile viewport renders without horizontal overflow', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/monitoring/dashboard.html', { waitUntil: 'domcontentloaded' });
    const hasOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    expect(hasOverflow).toBe(false);
  });

  for (const pageFile of MON_PAGES) {
    test(`loads /monitoring/${pageFile} without 404 assets or JS runtime errors`, async ({ page }) => {
      const pageErrors = [];
      const failedLocalAssets = [];

      page.on('pageerror', (err) => pageErrors.push(err.message));
      page.on('response', (res) => {
        const url = res.url();
        if (url.startsWith('http://localhost:5510') && res.status() >= 400) {
          failedLocalAssets.push(`${res.status()} ${url}`);
        }
      });

      const res = await page.goto(`/monitoring/${pageFile}`, { waitUntil: 'domcontentloaded' });
      expect(res?.status()).toBeLessThan(400);
      expect(pageErrors).toEqual([]);
      expect(failedLocalAssets).toEqual([]);
    });
  }
});
