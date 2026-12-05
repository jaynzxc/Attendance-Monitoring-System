import { test, expect } from '@playwright/test';

const SUPER_ADMIN_PAGES = [
  'dashboard.html',
  'devices.html',
  'users.html',
  'audit-logs.html',
  'settings.html',
  'attendance-logs.html',
  'teacher-attendance.html',
  'attendance-calendar.html',
  'sections.html',
  'excuse-slips.html',
  'analytics.html',
  'parent-alerts.html',
  'awards.html',
  'reports.html'
];

test.describe('Super Admin Portal E2E', () => {
  test('unauthenticated visit to /super-admin/dashboard.html redirects to login', async ({ page }) => {
    await page.goto('/super-admin/dashboard.html');
    await page.waitForURL(/\/(index(\.html)?)?$/);
    await expect(page.locator('#loginForm')).toBeVisible();
  });

  test('non-super_admin cached role is blocked by RBAC guard', async ({ page }) => {
    await page.addInitScript(() => {
      sessionStorage.setItem('ams_cached_role', 'student');
    });
    await page.goto('/super-admin/dashboard.html', { waitUntil: 'domcontentloaded' });
    await expect(page).toHaveURL(/\/shared\/unauthorized/);
  });

  for (const pageFile of SUPER_ADMIN_PAGES) {
    test(`loads /super-admin/${pageFile} without 404 assets or JS runtime errors`, async ({ page }) => {
      const pageErrors = [];
      const failedLocalAssets = [];

      page.on('pageerror', (err) => pageErrors.push(err.message));
      page.on('response', (res) => {
        const url = res.url();
        if (url.startsWith('http://localhost:5510') && res.status() >= 400) {
          failedLocalAssets.push(`${res.status()} ${url}`);
        }
      });

      const res = await page.goto(`/super-admin/${pageFile}`, { waitUntil: 'domcontentloaded' });
      expect(res?.status()).toBeLessThan(400);
      expect(pageErrors).toEqual([]);
      expect(failedLocalAssets).toEqual([]);
    });
  }
});
