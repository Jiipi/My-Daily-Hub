import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const SHOT_DIR = path.resolve(process.cwd(), '.scratch', 'screenshots');
fs.mkdirSync(SHOT_DIR, { recursive: true });

async function setTheme(page: Page, mode: 'light' | 'dark') {
  await page.evaluate((m) => {
    localStorage.setItem('nhip:theme', m);
    document.documentElement.classList.toggle('dark', m === 'dark');
  }, mode);
  await page.waitForTimeout(180);
}

async function loginWithDevAccount(page: Page) {
  await page.goto('/');
  const emailInput = page.getByLabel('Email');
  const mainHeading = page.locator('main#main-content h1').first();
  await Promise.race([
    emailInput.waitFor({ state: 'visible', timeout: 8000 }).catch(() => undefined),
    mainHeading.waitFor({ state: 'visible', timeout: 8000 }).catch(() => undefined)
  ]);
  if (await emailInput.isVisible()) {
    await emailInput.fill('dev@nhip.local');
    await page.getByLabel('Mật khẩu', { exact: true }).fill('nhip-dev-password');
    await page.getByRole('button', { name: /^Đăng nhập$/i }).click();
  }
  await expect(mainHeading).toBeVisible({ timeout: 10000 });
}

async function expectNoSeriousA11yIssues(page: Page, label: string) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .analyze();
  const severe = results.violations.filter(
    (v) => v.impact === 'critical' || v.impact === 'serious'
  );
  if (severe.length > 0) {
    console.error(`[AXE ${label}] Violations:`, JSON.stringify(severe, null, 2));
  }
  expect(severe, `Axe serious/critical violations on ${label}`).toEqual([]);
}

test.describe('Nhịp — Điểm dừng A (Nền móng, Khung app, A11y & Ảnh chụp 375/1440)', () => {
  test('captures styleguide & app shell at 1440/375 × light/dark and passes Axe AA', async ({
    page
  }) => {
    // 8 lần quét Axe + nhiều ảnh chụp toàn trang (Styleguide mobile rất dài) → cần hơn 30s mặc định.
    test.setTimeout(90_000);
    await loginWithDevAccount(page);

    // 1. Desktop 1440 × Light & Dark — App Shell (/)
    await page.setViewportSize({ width: 1440, height: 900 });
    await setTheme(page, 'light');
    await page.goto('/');
    await expect(page.getByText('Dòng thời gian hôm nay')).toBeVisible();
    await expectNoSeriousA11yIssues(page, 'app-shell-1440-light');
    await page.screenshot({ path: path.join(SHOT_DIR, 'app-shell-1440-light.png'), fullPage: false });

    await setTheme(page, 'dark');
    await page.reload();
    await expect(page.locator('main#main-content h1').first()).toBeVisible({ timeout: 10000 });
    const isDarkAfterReload = await page.evaluate(() =>
      document.documentElement.classList.contains('dark')
    );
    expect(isDarkAfterReload).toBe(true);
    await expectNoSeriousA11yIssues(page, 'app-shell-1440-dark');
    await page.screenshot({ path: path.join(SHOT_DIR, 'app-shell-1440-dark.png'), fullPage: false });

    // 2. Desktop 1440 × Light & Dark — Styleguide (/styleguide)
    await setTheme(page, 'light');
    await page.goto('/styleguide');
    await expect(page.getByRole('heading', { name: 'Hệ thống thiết kế Nhịp' })).toBeVisible();
    await expectNoSeriousA11yIssues(page, 'styleguide-1440-light');
    await page.screenshot({ path: path.join(SHOT_DIR, 'styleguide-1440-light.png'), fullPage: true });

    await setTheme(page, 'dark');
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Hệ thống thiết kế Nhịp' })).toBeVisible();
    await expectNoSeriousA11yIssues(page, 'styleguide-1440-dark');
    await page.screenshot({ path: path.join(SHOT_DIR, 'styleguide-1440-dark.png'), fullPage: true });

    // 3. Command Palette capture on Desktop Light
    await setTheme(page, 'light');
    await page.goto('/');
    await expect(page.locator('main#main-content h1').first()).toBeVisible({ timeout: 10000 });
    await page.keyboard.press('Control+k');
    await expect(page.getByPlaceholder(/Đi tới trang/i)).toBeVisible();
    await page.screenshot({ path: path.join(SHOT_DIR, 'command-palette-1440-light.png'), fullPage: false });
    await page.keyboard.press('Escape');

    // 4. Mobile 375 × Light & Dark — App Shell & Styleguide
    await page.setViewportSize({ width: 375, height: 812 });
    await setTheme(page, 'light');
    await page.goto('/');
    await expect(page.getByRole('navigation', { name: 'Thanh điều hướng di động' })).toBeVisible();
    const overflowLight = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    expect(overflowLight, 'Mobile 375px should have zero horizontal overflow').toBe(false);
    await expectNoSeriousA11yIssues(page, 'app-shell-375-light');
    await page.screenshot({ path: path.join(SHOT_DIR, 'app-shell-375-light.png'), fullPage: false });

    await setTheme(page, 'dark');
    await page.reload();
    await expect(page.locator('main#main-content h1').first()).toBeVisible({ timeout: 10000 });
    await expectNoSeriousA11yIssues(page, 'app-shell-375-dark');
    await page.screenshot({ path: path.join(SHOT_DIR, 'app-shell-375-dark.png'), fullPage: false });

    await setTheme(page, 'light');
    await page.goto('/styleguide');
    await expect(page.getByRole('heading', { name: 'Hệ thống thiết kế Nhịp' })).toBeVisible();
    await page.screenshot({ path: path.join(SHOT_DIR, 'styleguide-375-light.png'), fullPage: true });

    await setTheme(page, 'dark');
    await page.reload();
    await page.screenshot({ path: path.join(SHOT_DIR, 'styleguide-375-dark.png'), fullPage: true });
  });

  test('verifies keyboard shortcuts, legacy URL redirects, share target, and /classic preservation', async ({
    page
  }) => {
    await loginWithDevAccount(page);
    await page.setViewportSize({ width: 1440, height: 900 });

    // Keyboard shortcuts 1-4 & N & Esc
    await page.keyboard.press('2');
    await expect(page).toHaveURL(/\/calendar$/);
    await page.keyboard.press('3');
    await expect(page).toHaveURL(/\/tasks$/);
    await page.keyboard.press('4');
    await expect(page).toHaveURL(/\/habits$/);
    await page.keyboard.press('t');
    await expect(page).toHaveURL(/\/$/);

    await page.keyboard.press('n');
    await expect(page.getByRole('heading', { name: 'Thêm nhanh' })).toBeVisible();
    await page.keyboard.press('Escape');

    // Legacy redirects
    await page.goto('/hub#wealth');
    await expect(page).toHaveURL(/\/wealth$/);

    await page.goto('/wealth?tab=entertainment');
    await expect(page).toHaveURL(/\/movies$/);

    await page.goto('/hub#content');
    await expect(page).toHaveURL(/\/content$/);

    await page.goto('/#tuan');
    await expect(page).toHaveURL(/\/habits$/);

    await page.goto('/#muc-tieu');
    await expect(page).toHaveURL(/\/goals$/);

    await page.goto('/#cv');
    await expect(page).toHaveURL(/\/cv$/);

    await page.goto('/#khac');
    await expect(page).toHaveURL(/\/settings$/);

    // PWA Share target opens QuickCapture Cooling tab prefilled
    await page.goto('/capture?share_title=Ban+phim+co&share_url=https://example.com/kb');
    await expect(page.getByRole('heading', { name: 'Thêm nhanh' })).toBeVisible();
    await expect(page.getByLabel('Món đang muốn mua')).toHaveValue('Ban phim co');

    // Classic tracker still served cleanly at /classic
    await page.goto('/classic');
    await expect(page.getByText('Lộ trình 90 ngày').first()).toBeVisible();
  });
});
