import { test, expect } from '@playwright/test';

const ACAD_PAGES = [
  'dashboard.html',
  'analytics.html',
  'faculty-compliance.html',
  'attendance-logs.html',
  'risk-watchlist.html',
  'excuse-slips.html',
  'awards.html',
  'reports.html',
  'attendance-calendar.html',
  'profile.html'
];

test.describe('Academic Official Portal E2E', () => {
  test('unauthenticated visit to /acad-official/dashboard.html redirects to login', async ({ page }) => {
    await page.goto('/acad-official/dashboard.html');
    await page.waitForURL(/\/(index(\.html)?)?$/);
    await expect(page.locator('#loginForm')).toBeVisible();
  });

  test('student cached role is blocked from /acad-official/dashboard.html', async ({ page }) => {
    await page.addInitScript(() => {
      sessionStorage.setItem('ams_cached_role', 'student');
    });
    await page.goto('/acad-official/dashboard.html', { waitUntil: 'domcontentloaded' });
    await expect(page).toHaveURL(/\/shared\/unauthorized/);
  });

  for (const pageFile of ACAD_PAGES) {
    test(`loads /acad-official/${pageFile} without 404 assets or JS runtime errors`, async ({ page }) => {
      const pageErrors = [];
      const failedLocalAssets = [];

      page.on('pageerror', (err) => pageErrors.push(err.message));
      page.on('response', (res) => {
        const url = res.url();
        if (url.startsWith('http://localhost:5510') && res.status() >= 400) {
          failedLocalAssets.push(`${res.status()} ${url}`);
        }
      });

      const res = await page.goto(`/acad-official/${pageFile}`, { waitUntil: 'domcontentloaded' });
      expect(res?.status()).toBeLessThan(400);
      expect(pageErrors).toEqual([]);
      expect(failedLocalAssets).toEqual([]);
    });
  }
});
