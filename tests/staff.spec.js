import { test, expect } from '@playwright/test';

const STAFF_PAGES = [
  'dashboard.html',
  'scan-logs.html',
  'faculty-logs.html',
  'excuse-intake.html',
  'student-lookup.html',
  'sections.html',
  'alert-logs.html',
  'attendance-calendar.html',
  'profile.html'
];

test.describe('Staff Portal E2E', () => {
  test('unauthenticated visit to /staff/dashboard.html redirects to login', async ({ page }) => {
    await page.goto('/staff/dashboard.html');
    await page.waitForURL(/\/(index(\.html)?)?$/);
    await expect(page.locator('#loginForm')).toBeVisible();
  });

  test('student cached role is blocked from /staff/dashboard.html', async ({ page }) => {
    await page.addInitScript(() => {
      sessionStorage.setItem('ams_cached_role', 'student');
    });
    await page.goto('/staff/dashboard.html', { waitUntil: 'domcontentloaded' });
    await expect(page).toHaveURL(/\/shared\/unauthorized/);
  });

  for (const pageFile of STAFF_PAGES) {
    test(`loads /staff/${pageFile} without 404 assets or JS runtime errors`, async ({ page }) => {
      const pageErrors = [];
      const failedLocalAssets = [];

      page.on('pageerror', (err) => pageErrors.push(err.message));
      page.on('response', (res) => {
        const url = res.url();
        if (url.startsWith('http://localhost:5510') && res.status() >= 400) {
          failedLocalAssets.push(`${res.status()} ${url}`);
        }
      });

      const res = await page.goto(`/staff/${pageFile}`, { waitUntil: 'domcontentloaded' });
      expect(res?.status()).toBeLessThan(400);
      expect(pageErrors).toEqual([]);
      expect(failedLocalAssets).toEqual([]);
    });
  }
});
