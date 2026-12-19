import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Locator, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { addDaysVn, formatDdMmVn, getVnDateParts } from '../src/shared/date-vn';

const FINAL_SHOT_DIR = path.resolve(process.cwd(), '.scratch', 'screenshots', 'final');
fs.mkdirSync(FINAL_SHOT_DIR, { recursive: true });

const E2E_WEBHOOK_SECRET = 'nhip-e2e-webhook-secret-2026';

async function setTheme(page: Page, mode: 'light' | 'dark') {
  await page.evaluate((m) => {
    localStorage.setItem('nhip:theme', m);
    document.documentElement.classList.toggle('dark', m === 'dark');
  }, mode);
  await page.waitForTimeout(160);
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

async function expectNoHorizontalOverflow(page: Page, label: string) {
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth
  }));
  expect(
    metrics.scrollWidth,
    `Horizontal overflow on ${label}: scrollWidth=${metrics.scrollWidth} > innerWidth=${metrics.innerWidth}`
  ).toBeLessThanOrEqual(metrics.innerWidth + 1);
}

async function pointerDrag(page: Page, fromLocator: Locator, toLocator: Locator, fromYOffset?: number) {
  await fromLocator.scrollIntoViewIfNeeded();
  await toLocator.scrollIntoViewIfNeeded();
  const fromBox = await fromLocator.boundingBox();
  const toBox = await toLocator.boundingBox();
  if (!fromBox || !toBox) {
    throw new Error('Missing boundingBox for pointerDrag');
  }
  const fx = fromBox.x + fromBox.width / 2;
  const fy = fromYOffset !== undefined ? fromBox.y + fromYOffset : fromBox.y + fromBox.height / 2;
  const tx = toBox.x + toBox.width / 2;
  const ty = toBox.y + toBox.height / 2;

  await page.mouse.move(fx, fy);
  await page.mouse.down();
  const stepY = ty < fy ? -8 : 8;
  await page.mouse.move(fx + 4, fy + stepY, { steps: 4 });
  const liveTo = (await toLocator.boundingBox()) ?? toBox;
  await page.mouse.move(liveTo.x + liveTo.width / 2, liveTo.y + liveTo.height / 2, { steps: 18 });
  await page.waitForTimeout(100);
  await page.mouse.up();
  await page.waitForTimeout(250);
}

test.describe('Nhịp — GĐ 10 Kiểm thử toàn diện E2E, A11y & Ảnh chụp 375/768/1024/1440', () => {
  test('1. Data import parity: lt90:* localStorage -> auto-banner -> Settings import -> matches /classic', async ({
    page
  }) => {
    const todayVn = getVnDateParts().dateVn;
    const yesterdayVn = addDaysVn(todayVn, -1);

    await loginWithDevAccount(page);
    await page.setViewportSize({ width: 1440, height: 900 });

    // Seed real classic lt90:* v2 data into localStorage (matches public/tracker/app.js 1:1)
    await page.evaluate(
      ({ today, yesterday }) => {
        localStorage.setItem(
          `lt90:d-${today}`,
          JSON.stringify({
            wake: true,
            lang: true,
            deep: 2.5,
            vlong: 1,
            vshort: 2,
            money: 350000,
            r1: 'Hoàn thiện Nhịp',
            r2: 'Không có',
            r3: 'Ngủ sớm'
          })
        );
        localStorage.setItem(
          `lt90:d-${yesterday}`,
          JSON.stringify({
            wake: true,
            lang: true,
            deep: 1.5,
            money: 280000
          })
        );
        localStorage.setItem(
          'lt90:road',
          JSON.stringify({
            done: {
              'w1-0': true,
              'w1-1': true
            }
          })
        );
        localStorage.setItem(
          'lt90:apps',
          JSON.stringify({
            list: [
              {
                id: 'app-e2e-1',
                date: today,
                co: 'FPT Software Da Nang',
                role: 'Fullstack',
                track: 'web',
                status: 'sent'
              },
              {
                id: 'app-e2e-2',
                date: yesterday,
                co: 'KMS Technology',
                role: 'DevOps',
                track: 'devops',
                status: 'interview'
              }
            ]
          })
        );
        localStorage.setItem(
          'lt90:prefs',
          JSON.stringify({
            grab: [{ from: '2000-01-01', days: [0, 2, 3, 6] }],
            start: 0,
            targets: { sg: 15000000, pc: 20000000, moto: 40000000 }
          })
        );
      },
      { today: todayVn, yesterday: yesterdayVn }
    );

    // Reload Today -> auto-import banner must appear when SQLite tracker_docs is empty
    await page.goto('/');
    await expect(page.getByText(/Phát hiện dữ liệu Lộ trình 90 ngày/i)).toBeVisible({
      timeout: 8000
    });

    // Navigate to Settings #import via banner CTA (auto-switches to Dữ liệu & Nâng cao tab)
    await page.getByRole('button', { name: /Xem trước & Nhập/i }).click();
    await expect(page).toHaveURL(/\/settings#import$/);

    // Load from browser storage & confirm preview
    await page.getByRole('button', { name: /1\. Nhập từ dữ liệu đã lưu trên trình duyệt/i }).click();
    await expect(page.getByText(/Xem trước trước khi nhập/i)).toBeVisible();
    await page.getByRole('button', { name: /Xác nhận nhập/i }).click();

    await expect(page.getByText(/Đã nhập 2 ngày/i)).toBeVisible({ timeout: 8000 });

    // Verify Today page banner is gone after import
    await page.goto('/');
    await expect(page.getByText(/Phát hiện dữ liệu Lộ trình 90 ngày/i)).toHaveCount(0);

    // Verify CV page shows the 2 imported CVs
    await page.goto('/cv');
    await expect(page.getByText('FPT Software Da Nang').first()).toBeVisible({ timeout: 8000 });
    await expect(page.getByText('KMS Technology').first()).toBeVisible();

    // Verify Goals page shows imported roadmap progress, funds & daily journal tab (+350 nghìn)
    await page.goto('/goals');
    await expect(page.getByRole('heading', { name: /Mục tiêu/i }).first()).toBeVisible();
    await expect(page.getByText('2/34').first()).toBeVisible();
    await expect(page.getByText(/630 nghìn/i).first()).toBeVisible();
    await page.getByRole('tab', { name: /Nhật ký & Chỉ tiêu tuần/i }).click();
    await expect(page.getByText(/\+350 nghìn/i).first()).toBeVisible({ timeout: 8000 });

    // Verify /classic still loads the exact same localStorage data cleanly
    await page.goto('/classic');
    await expect(page.getByText('Lộ trình 90 ngày').first()).toBeVisible();
  });

  test('2. Calendar create, drag-move, 15-min resize & reload persistence', async ({ page }) => {
    const todayVn = getVnDateParts().dateVn;

    await loginWithDevAccount(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/calendar?view=week');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

    // Click 09:00 slot on today to create event
    const slot09 = page.getByTestId(`cal-slot-${todayVn}-09:00`);
    await slot09.scrollIntoViewIfNeeded();
    await slot09.click();

    await expect(page.getByRole('heading', { name: 'Tạo sự kiện mới' })).toBeVisible();
    await page.getByLabel('Tiêu đề').fill('Họp đồng bộ Nhịp');
    await page.getByRole('button', { name: 'Tạo sự kiện' }).click();

    // Find created event block
    const eventBlock = page
      .locator('[data-testid^="cal-event-"]')
      .filter({ hasText: 'Họp đồng bộ Nhịp' })
      .first();
    await expect(eventBlock).toBeVisible({ timeout: 8000 });
    await expect(eventBlock).toContainText('09:00–10:00');

    // Drag-move event from 09:00 to 11:00
    const slot11 = page.getByTestId(`cal-slot-${todayVn}-11:00`);
    await pointerDrag(page, eventBlock, slot11, 14);
    await expect(eventBlock).toContainText('11:00–12:00', { timeout: 8000 });

    // Resize bottom edge by +28px (= +30 min, since HOUR_HEIGHT_PX = 56px)
    const eventTestId = await eventBlock.getAttribute('data-testid');
    const eventId = eventTestId!.replace('cal-event-', '');
    const resizeHandle = page.getByTestId(`cal-resize-${eventId}`);
    await resizeHandle.scrollIntoViewIfNeeded();
    const handleBox = await resizeHandle.boundingBox();
    expect(handleBox).not.toBeNull();
    const hx = handleBox!.x + handleBox!.width / 2;
    const hy = handleBox!.y + handleBox!.height / 2;
    await page.mouse.move(hx, hy);
    await page.mouse.down();
    await page.mouse.move(hx, hy + 28, { steps: 8 });
    await page.mouse.up();
    await page.waitForTimeout(300);

    await expect(eventBlock).toContainText('11:00–12:30', { timeout: 8000 });

    // Reload and verify persistence from SQLite
    await page.reload();
    const reloadedBlock = page
      .locator('[data-testid^="cal-event-"]')
      .filter({ hasText: 'Họp đồng bộ Nhịp' })
      .first();
    await expect(reloadedBlock).toBeVisible({ timeout: 8000 });
    await expect(reloadedBlock).toContainText('11:00–12:30');

    // Regression: Midnight-crossing event 23:30 -> 00:30 must NOT shrink to 15m or reset to 23:59 when clicking resize handle
    const slot2330 = page.getByTestId(`cal-slot-${todayVn}-23:30`);
    await slot2330.scrollIntoViewIfNeeded();
    await slot2330.click();
    await expect(page.getByRole('heading', { name: 'Tạo sự kiện mới' })).toBeVisible();
    await page.getByLabel('Tiêu đề').fill('Stream qua nửa đêm');
    await page.getByRole('button', { name: 'Tạo sự kiện' }).click();

    const overnightBlock = page
      .locator('[data-testid^="cal-event-"]')
      .filter({ hasText: 'Stream qua nửa đêm' })
      .first();
    await expect(overnightBlock).toBeVisible({ timeout: 8000 });
    await expect(overnightBlock).toContainText('23:30–00:30 (+1)');

    // Click resize handle WITHOUT moving -> end time must stay 00:30 (+1), NOT become 23:59!
    const overnightTestId = await overnightBlock.getAttribute('data-testid');
    const overnightId = overnightTestId!.replace('cal-event-', '');
    const overnightResize = page.getByTestId(`cal-resize-${overnightId}`);
    await overnightResize.scrollIntoViewIfNeeded();
    const ovBox = await overnightResize.boundingBox();
    expect(ovBox).not.toBeNull();
    await page.mouse.move(ovBox!.x + ovBox!.width / 2, ovBox!.y + ovBox!.height / 2);
    await page.mouse.down();
    await page.mouse.up();
    await page.waitForTimeout(200);
    await expect(overnightBlock).toContainText('23:30–00:30 (+1)');

    // Drag-move overnight event to 22:00 -> must preserve full 60-min duration (22:00–23:00), NOT shrink to 15m!
    const slot2200 = page.getByTestId(`cal-slot-${todayVn}-22:00`);
    await pointerDrag(page, overnightBlock, slot2200, 10);
    await expect(overnightBlock).toContainText('22:00–23:00', { timeout: 8000 });
  });

  test('3. NL quick-add, MIT <-> Task bidirectional sync, and drag unscheduled task into calendar', async ({
    page
  }) => {
    const todayVn = getVnDateParts().dateVn;
    const tomorrowVn = addDaysVn(todayVn, 1);

    await loginWithDevAccount(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/tasks');

    // 3a. NL quick-add: "mai 9h họp dự án !2"
    const nlInput = page.getByTestId('nl-quick-add-input');
    await nlInput.fill('mai 9h họp dự án !2');
    const preview = page.getByTestId('nl-quick-add-preview');
    await expect(preview).toBeVisible();
    await expect(preview).toContainText(formatDdMmVn(tomorrowVn));
    await expect(preview).toContainText('09:00–10:00');
    await expect(preview).toContainText('Cao');
    await nlInput.press('Enter');

    await expect(page.getByText(/Đã thêm "họp dự án"/i)).toBeVisible({ timeout: 8000 });

    // Verify task persisted via API with exact VN local time
    const tasksRes = await page.request.get('/api/tasks');
    expect(tasksRes.ok()).toBe(true);
    const tasksBody = (await tasksRes.json()) as {
      tasks: Array<{
        id: string;
        title: string;
        dueDateVn: string | null;
        scheduledStart: string | null;
        scheduledEnd: string | null;
        priority: number;
      }>;
    };
    const nlTask = tasksBody.tasks.find((t) => t.title.toLowerCase().includes('họp dự án'));
    expect(nlTask).toBeTruthy();
    expect(nlTask?.dueDateVn).toBe(tomorrowVn);
    expect(nlTask?.scheduledStart).toBe(`${tomorrowVn}T09:00`);
    expect(nlTask?.scheduledEnd).toBe(`${tomorrowVn}T10:00`);
    expect(nlTask?.priority).toBe(2);

    // 3b. Create a Today task and pin it to Trọng tâm (MIT) via 1-tap Star button -> bidirectional sync
    await nlInput.fill('Tối ưu truy vấn SQLite');
    await nlInput.press('Enter');
    const syncRow = page
      .locator('[data-testid^="task-row-"]')
      .filter({ hasText: 'Tối ưu truy vấn SQLite' })
      .first();
    await expect(syncRow).toBeVisible({ timeout: 8000 });

    // 1-tap Star button pins task to Trọng tâm hôm nay (daily_mits)
    await page.getByRole('button', { name: 'Gắn Trọng tâm: Tối ưu truy vấn SQLite' }).click();
    await expect(
      page.getByRole('button', { name: 'Bỏ Trọng tâm: Tối ưu truy vấn SQLite' })
    ).toHaveAttribute('aria-pressed', 'true', { timeout: 8000 });

    // Check the task -> both /api/tasks and /api/mits must sync to 'done'
    await page.getByRole('checkbox', { name: 'Hoàn thành việc Tối ưu truy vấn SQLite' }).click();

    await expect
      .poll(async () => {
        const res = await page.request.get('/api/tasks');
        const json = (await res.json()) as { tasks: Array<{ title: string; status: string }> };
        return json.tasks.find((t) => t.title === 'Tối ưu truy vấn SQLite')?.status;
      })
      .toBe('done');

    await expect
      .poll(async () => {
        const res = await page.request.get(`/api/mits?date=${todayVn}`);
        const json = (await res.json()) as { mits: Array<{ title: string; status: string }> };
        return json.mits.find((m) => m.title === 'Tối ưu truy vấn SQLite')?.status;
      })
      .toBe('done');

    // Expand Completed section and uncheck -> both task and MIT sync back to 'todo'
    await page.getByRole('button', { name: /Đã hoàn thành/i }).click();
    await page.getByRole('checkbox', { name: 'Hoàn thành việc Tối ưu truy vấn SQLite' }).click();

    await expect
      .poll(async () => {
        const res = await page.request.get(`/api/mits?date=${todayVn}`);
        const json = (await res.json()) as { mits: Array<{ title: string; status: string }> };
        return json.mits.find((m) => m.title === 'Tối ưu truy vấn SQLite')?.status;
      })
      .toBe('todo');

    // Un-star removes Trọng tâm label while keeping task safely in /api/tasks
    await page.getByRole('button', { name: 'Bỏ Trọng tâm: Tối ưu truy vấn SQLite' }).click();
    await expect(
      page.getByRole('button', { name: 'Gắn Trọng tâm: Tối ưu truy vấn SQLite' })
    ).toBeVisible({ timeout: 8000 });

    // 3c. Create unscheduled Inbox task & drag it from Calendar dock onto today 16:00 slot
    await page.getByRole('tab', { name: /Hộp thư/i }).click();
    await nlInput.fill('Viết tài liệu API');
    await nlInput.press('Enter');
    await expect(
      page.locator('[data-testid^="task-row-"]').filter({ hasText: 'Viết tài liệu API' }).first()
    ).toBeVisible({ timeout: 8000 });

    await page.goto('/calendar?view=week');
    const draggableTask = page
      .locator('[data-testid^="cal-draggable-task-"]')
      .filter({ hasText: 'Viết tài liệu API' })
      .first();
    await expect(draggableTask).toBeVisible({ timeout: 8000 });

    const slot16 = page.getByTestId(`cal-slot-${todayVn}-16:00`);
    await pointerDrag(page, draggableTask, slot16);

    const scheduledTaskBlock = page
      .locator('[data-testid^="cal-event-"]')
      .filter({ hasText: 'Viết tài liệu API' })
      .first();
    await expect(scheduledTaskBlock).toBeVisible({ timeout: 8000 });
    await expect(scheduledTaskBlock).toContainText('16:00–17:00');

    // Reload and verify scheduled task remains on grid
    await page.reload();
    await expect(
      page.locator('[data-testid^="cal-event-"]').filter({ hasText: 'Viết tài liệu API' }).first()
    ).toBeVisible({ timeout: 8000 });
  });

  test('4. Signed Google Calendar webhook renders read-only event on / and /calendar', async ({
    page
  }) => {
    const todayVn = getVnDateParts().dateVn;
    await loginWithDevAccount(page);
    await page.setViewportSize({ width: 1440, height: 900 });

    const bodyObj = {
      dateVn: todayVn,
      events: [
        {
          eventUid: 'gcal-e2e-readonly-1',
          timeSlot: '15:00-16:00',
          privateTitle: 'Lịch Google Read-Only',
          sanitizedCategory: 'work_meeting',
          locationMode: 'indoor',
          formality: 'smart_casual'
        }
      ]
    };
    const rawBody = JSON.stringify(bodyObj);
    const ts = String(Math.floor(Date.now() / 1000));
    const sig = crypto
      .createHmac('sha256', E2E_WEBHOOK_SECRET)
      .update(`${ts}.${rawBody}`)
      .digest('hex');

    const hookRes = await page.request.post('/api/webhooks/calendar', {
      data: rawBody,
      headers: {
        'Content-Type': 'application/json',
        'X-Hub-Timestamp': ts,
        'X-Hub-Signature': sig
      }
    });
    expect(hookRes.ok(), `Webhook status: ${hookRes.status()}`).toBe(true);

    // Check Today timeline shows the Google event
    await page.goto('/');
    await expect(page.getByText('Lịch Google Read-Only').first()).toBeVisible({ timeout: 8000 });

    // Check Calendar Day view renders Google event with read-only popover
    await page.goto('/calendar?view=day');
    const gcalBlock = page
      .locator('[data-testid^="cal-event-"]')
      .filter({ hasText: 'Lịch Google Read-Only' })
      .first();
    await expect(gcalBlock).toBeVisible({ timeout: 8000 });
    await gcalBlock.locator('button').first().click();

    await expect(page.getByText('Google · Chỉ đọc')).toBeVisible();
    await expect(page.getByText(/Đồng bộ một chiều từ Google Calendar/i)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Sửa' })).toHaveCount(0);
  });

  test('5. Dark reload no-flash, prefers-reduced-motion, keyboard nav & 401 session expiry -> Account Login', async ({
    page,
    context
  }) => {
    await loginWithDevAccount(page);
    await page.setViewportSize({ width: 1440, height: 900 });

    // Dark reload persistence check
    await setTheme(page, 'dark');
    await page.reload();
    await expect(page.locator('main#main-content h1').first()).toBeVisible({ timeout: 10000 });
    const darkPersisted = await page.evaluate(() =>
      document.documentElement.classList.contains('dark')
    );
    expect(darkPersisted).toBe(true);

    // Emulate prefers-reduced-motion: reduce
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const matchesReduced = await page.evaluate(
      () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
    expect(matchesReduced).toBe(true);

    // Keyboard navigation: ⌘K / Ctrl+K -> navigate to /goals
    await page.keyboard.press('Control+k');
    const cmdInput = page.getByPlaceholder(/Đi tới trang/i);
    await expect(cmdInput).toBeVisible();
    await cmdInput.fill('Mục tiêu');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/goals$/);
    await expect(cmdInput).toBeHidden();
    await expect(page.locator('main#main-content h1').first()).toBeVisible({ timeout: 10000 });

    // Numeric shortcuts
    await page.keyboard.press('3');
    await expect(page).toHaveURL(/\/tasks$/);
    await page.keyboard.press('t');
    await expect(page).toHaveURL(/\/$/);

    // Session expiry (401): clear session cookie and navigate/trigger query -> auto Account Login
    await context.clearCookies();
    await page.goto('/tasks');
    await expect(page.getByLabel('Email')).toBeVisible({ timeout: 8000 });
    await expectNoSeriousA11yIssues(page, 'login-page-1440-dark');
    await page.screenshot({
      path: path.join(FINAL_SHOT_DIR, 'login-1440-dark.png'),
      fullPage: false
    });

    // Re-authenticate cleanly via Account Login
    await page.getByLabel('Email').fill('dev@nhip.local');
    await page.getByLabel('Mật khẩu', { exact: true }).fill('nhip-dev-password');
    await page.getByRole('button', { name: /^Đăng nhập$/i }).click();
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible({ timeout: 8000 });

    // Verify Account & Active Devices card in Settings #account
    await page.goto('/settings#account');
    await expect(page.getByText('Thiết bị đang đăng nhập')).toBeVisible({ timeout: 8000 });
    await expect(page.getByText('Thiết bị này', { exact: true })).toBeVisible({ timeout: 8000 });
    await page.screenshot({
      path: path.join(FINAL_SHOT_DIR, 'settings-account-1440-dark.png'),
      fullPage: false
    });

    // Regression: Savings input >= 10M (15000 nghìn = 15.000.000 đ) survives focus + blur without dividing by 1000
    await page.goto('/goals');
    await page.getByRole('tab', { name: /Nhật ký & Chỉ tiêu tuần/i }).click();
    const moneyInput = page.locator('#today-money');
    await expect(moneyInput).toBeVisible({ timeout: 8000 });
    await moneyInput.fill('15000');
    await expect(page.getByTestId('today-money-vnd-preview')).toContainText('15.000.000 đ');
    await moneyInput.blur();
    await page.waitForTimeout(300);
    // Focus and blur again without typing -> must still be 15000 (15.000.000 đ), NOT 15!
    await moneyInput.focus();
    await moneyInput.blur();
    await page.waitForTimeout(300);
    await expect(moneyInput).toHaveValue('15000');
    await expect(page.getByTestId('today-money-vnd-preview')).toContainText('15.000.000 đ');

    // Regression: Unknown route renders dedicated 404 page
    await page.goto('/duong-dan-khong-ton-tai-404');
    await expect(page.getByText(/404 · Không tìm thấy trang/i)).toBeVisible({ timeout: 8000 });
    await page.locator('#main-content').getByRole('button', { name: /Về trang Hôm nay/i }).click();
    await expect(page).toHaveURL(/\/$/);
  });

  test('5b. Đã lưu: dán link YouTube/Facebook, yêu thích, lọc, xoá + hoàn tác, chia sẻ TikTok, chống trùng', async ({
    page
  }) => {
    test.setTimeout(120_000);
    await loginWithDevAccount(page);
    await page.goto('/saved');
    await expect(page.getByRole('heading', { level: 1, name: 'Đã lưu' })).toBeVisible();
    await expect(page.getByText('Chưa lưu bài nào')).toBeVisible();
    await expectNoSeriousA11yIssues(page, 'saved-empty');

    const urlInput = page.getByLabel(
      'Dán link YouTube, TikTok, Facebook, Instagram, Threads hoặc X'
    );
    const ytHref = 'https://www.youtube.com/watch?v=Llw9Q6akRo4';
    const ytCard = page.locator('article', { has: page.locator(`a[href="${ytHref}"]`) });

    // 1. Lưu YouTube (bỏ ?si=), ảnh bìa lấy từ i.ytimg.com
    await urlInput.fill('https://youtu.be/Llw9Q6akRo4?si=e2e-tracking');
    await urlInput.press('Enter');
    await expect(ytCard).toBeVisible({ timeout: 20000 });
    await expect(urlInput).toHaveValue('');
    const listed = (await (await page.request.get('/api/saved-links')).json()) as {
      links: Array<{ url: string; thumbnailUrl: string | null }>;
    };
    expect(listed.links.find((l) => l.url === ytHref)?.thumbnailUrl).toBe(
      'https://i.ytimg.com/vi/Llw9Q6akRo4/hqdefault.jpg'
    );

    // 2. Lưu Facebook: bỏ tham số theo dõi, vẫn lưu dù không lấy được ảnh
    const fbHref = 'https://www.facebook.com/somepage/posts/pfbid0e2eTest';
    await urlInput.fill(`${fbHref}?mibextid=abc&__tn__=R`);
    await page.getByRole('button', { name: 'Lưu', exact: true }).click();
    await expect(page.locator(`a[href="${fbHref}"]`)).toBeVisible({ timeout: 25000 });

    // 3. Yêu thích + lọc
    await ytCard.getByRole('button', { name: /^Yêu thích:/ }).click();
    await expect(ytCard.getByRole('button', { name: /^Bỏ yêu thích:/ })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    await page
      .getByRole('group', { name: 'Lọc theo nền tảng' })
      .getByRole('button', { name: 'Yêu thích' })
      .click();
    await expect(page.locator('ul[aria-label="Mục đã lưu"] > li')).toHaveCount(1);
    await page
      .getByRole('group', { name: 'Lọc theo nền tảng' })
      .getByRole('button', { name: 'TikTok' })
      .click();
    await expect(page.getByText('Không có mục nào khớp bộ lọc.')).toBeVisible();
    await page.getByRole('button', { name: 'Bỏ lọc' }).click();
    await expect(page.locator('ul[aria-label="Mục đã lưu"] > li')).toHaveCount(2);

    // 3b. Gắn thể loại trên thẻ + lọc theo thể loại & Chưa phân loại
    await ytCard.getByRole('button', { name: /^Gắn thể loại cho:/ }).click();
    await page
      .getByRole('group', { name: 'Gắn thể loại nhanh' })
      .getByRole('button', { name: 'Nhạc', exact: true })
      .click();
    await page.keyboard.press('Escape');
    await expect(ytCard.getByRole('button', { name: 'Nhạc', exact: true })).toBeVisible({
      timeout: 8000
    });
    const categoryBar = page.getByRole('group', { name: 'Lọc theo thể loại' });
    await categoryBar.getByRole('button', { name: /^Nhạc/ }).click();
    await expect(page.locator('ul[aria-label="Mục đã lưu"] > li')).toHaveCount(1);
    await categoryBar.getByRole('button', { name: /^Chưa phân loại/ }).click();
    await expect(page.locator('ul[aria-label="Mục đã lưu"] > li')).toHaveCount(1);
    await categoryBar.getByRole('button', { name: /^Chưa phân loại/ }).click();
    await expect(page.locator('ul[aria-label="Mục đã lưu"] > li')).toHaveCount(2);

    // 4. Xoá rồi Hoàn tác
    await ytCard.getByRole('button', { name: /^Tuỳ chọn:/ }).click();
    await page.getByRole('button', { name: 'Xoá', exact: true }).click();
    await expect(ytCard).toHaveCount(0);
    await page.getByRole('button', { name: 'Hoàn tác' }).click();
    await expect(ytCard).toBeVisible({ timeout: 8000 });

    // 5. Dán lại cùng bài qua YouTube Music → báo trùng, không thêm thẻ
    await urlInput.fill('https://music.youtube.com/watch?v=Llw9Q6akRo4&si=x');
    await urlInput.press('Enter');
    await expect(page.getByText('Bài này đã có trong Đã lưu.')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('ul[aria-label="Mục đã lưu"] > li')).toHaveCount(2);

    // 6. Chia sẻ từ app (PWA share target) → tab Link có sẵn link TikTok + chọn nhanh thể loại Phim
    await page.goto(
      '/capture?share_title=Video+hay&share_text=' +
        encodeURIComponent(
          'Xem nè https://www.tiktok.com/@e2e.user/video/7312345678901234567?_r=1'
        )
    );
    const linkField = page.locator('#qc-link-url');
    await expect(linkField).toHaveValue(/tiktok\.com\/@e2e\.user\/video\/7312345678901234567/);
    await expect(page.getByText('Nhận ra: TikTok.')).toBeVisible();
    await page.getByRole('button', { name: 'Phim', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Phim', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
      { timeout: 8000 }
    );
    await page.getByRole('button', { name: 'Lưu vào Đã lưu' }).click();
    await expect(page.getByText(/^Đã lưu "/)).toBeVisible({ timeout: 25000 });
    await page.goto('/saved');
    const tiktokCard = page.locator('article', {
      has: page.locator('a[href="https://www.tiktok.com/@e2e.user/video/7312345678901234567"]')
    });
    await expect(tiktokCard).toBeVisible();
    await expect(tiktokCard.getByRole('button', { name: 'Phim', exact: true })).toBeVisible();

    // 7. Mobile 375: không tràn ngang, Axe AA
    await page.setViewportSize({ width: 375, height: 812 });
    await page.reload();
    await expect(ytCard).toBeVisible();
    await expectNoHorizontalOverflow(page, 'saved-375');
    await expectNoSeriousA11yIssues(page, 'saved-375');
  });

  test('5c. Stream Tiệm Net: chọn nền tảng, tải script .bat, tuỳ chỉnh Overlay & tải lên Backup .zip', async ({
    page
  }) => {
    test.setTimeout(90_000);
    await loginWithDevAccount(page);
    await page.goto('/stream');
    await expect(page.getByRole('heading', { level: 1, name: 'Stream Tiệm Net' })).toBeVisible();

    // 1. Kiểm tra máy & mạng + đổi nền tảng sang TikTok 9:16
    await page.getByRole('button', { name: 'Kiểm tra máy' }).click();
    await expect(page.getByText(/Đề xuất:/)).toBeVisible({ timeout: 15000 });
    await page.getByRole('button', { name: 'Áp dụng', exact: true }).click();

    await page.getByRole('button', { name: /TikTok 9:16/i }).click();
    await expect(page.getByText(/1080×1920/)).toBeVisible();
    const batRes = await page.request.get(
      '/api/stream/download/setup-bat?platform=tiktok&resolution=1080p&fps=60'
    );
    expect(batRes.status()).toBe(200);
    expect(await batRes.text()).toContain('Nhip TikTok 1080p60');

    // 2. Tab Tuỳ chỉnh OBS: mở form thêm Overlay + lưu cấu hình
    await page.getByRole('tab', { name: 'Tuỳ chỉnh OBS' }).click();
    await page.getByRole('button', { name: 'Thêm Overlay' }).click();
    await page.getByLabel('Tên Overlay').fill('Alert StreamElements');
    await page.getByLabel('Link Browser Source').fill('https://streamelements.com/overlay/e2e');
    await page.getByRole('button', { name: 'Thêm', exact: true }).click();
    await expect(page.getByText('Alert StreamElements')).toBeVisible();
    await page.getByRole('button', { name: 'Lưu cấu hình OBS' }).click();
    await expect(page.getByText('Đã lưu cấu hình OBS mặc định.')).toBeVisible({ timeout: 8000 });

    // 3. Tab Kho Backup: mở Dialog tải lên file ZIP hợp lệ → hiện trong danh sách & ở tab Dựng nhanh → xoá sạch
    await page.getByRole('tab', { name: /Kho Backup/i }).click();
    await page.getByRole('button', { name: 'Tải gói backup' }).click();
    const emptyZip = Buffer.alloc(22, 0);
    emptyZip[0] = 0x50;
    emptyZip[1] = 0x4b;
    emptyZip[2] = 0x05;
    emptyZip[3] = 0x06;
    await page.locator('#bk-file').setInputFiles({
      name: 'obs-net-test.zip',
      mimeType: 'application/zip',
      buffer: emptyZip
    });
    await page.getByLabel('Tên gói Backup').fill('Bộ OBS E2E Test');
    await page.getByRole('button', { name: 'Lưu Backup' }).click();
    await expect(page.getByRole('heading', { name: 'Bộ OBS E2E Test' })).toBeVisible({
      timeout: 8000
    });

    await page.getByRole('tab', { name: 'Dựng nhanh' }).click();
    await expect(page.getByText(/Backup mặc định:/)).toBeVisible();
    await expect(page.getByText(/1 overlay/)).toBeVisible();

    // Dọn gói backup E2E
    await page.getByRole('tab', { name: /Kho Backup/i }).click();
    await page.getByRole('button', { name: 'Xoá', exact: true }).click();
    await page.getByRole('button', { name: 'Xác nhận xoá' }).click();
    await expect(page.getByText('Chưa có gói backup OBS nào.')).toBeVisible({ timeout: 8000 });

    await expectNoHorizontalOverflow(page, 'stream-1440');
    await expectNoSeriousA11yIssues(page, 'stream-1440');

    // Mobile 375 với kết quả kiểm tra máy đang mở: không tràn ngang, Axe AA
    await page.getByRole('tab', { name: 'Dựng nhanh' }).click();
    await page.setViewportSize({ width: 375, height: 812 });
    await expect(page.getByText(/Đề xuất:/)).toBeVisible();
    await expectNoHorizontalOverflow(page, 'stream-probe-375');
    await expectNoSeriousA11yIssues(page, 'stream-probe-375');
  });

  test('5d. Tủ Phim: tự tìm tên phim lấy poster, lọc Popover Quốc gia & Đài, Chọn nhanh, đổi trạng thái, xoá + hoàn tác', async ({
    page
  }) => {
    test.setTimeout(90_000);
    await loginWithDevAccount(page);

    const mockPosterUrl =
      'https://m.media-amazon.com/images/M/MV5BMjAxMzY3NjcxNF5BMl5BanBnXkFtZTcwNTI5OTM0Mw@@._V1_UX500_.jpg';

    await page.route('**/api/movies/search?*', async (route) => {
      const url = new URL(route.request().url());
      const q = (url.searchParams.get('q') ?? '').toLowerCase();
      const results =
        q.includes('khánh') || q.includes('khanh')
          ? [
              {
                externalSource: 'imdb',
                externalId: 'tt11273352',
                title: 'Khánh dư niên',
                originalTitle: 'Joy of Life',
                year: 2019,
                kind: 'series',
                region: 'trung_quoc',
                network: 'Tencent Video (WeTV)',
                posterUrl: null,
                subtitle: 'Trương Nhược Quân, Lý Thấm'
              }
            ]
          : [
              {
                externalSource: 'imdb',
                externalId: 'tt27668559',
                title: 'Nữ hoàng nước mắt',
                originalTitle: 'Queen of Tears',
                year: 2024,
                kind: 'series',
                region: 'han_quoc',
                network: 'tvN',
                posterUrl: mockPosterUrl,
                subtitle: 'Kim Soo-hyun, Kim Ji-won'
              }
            ];
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ results, source: 'e2e-mock' })
      });
    });

    await page.goto('/movies');
    await expect(page.getByRole('heading', { level: 1, name: 'Tủ Phim' })).toBeVisible();
    await expect(page.getByText(/Chưa có phim nào/i)).toBeVisible();
    await expectNoSeriousA11yIssues(page, 'movies-empty');

    // 1. Mở hộp thoại "+ Thêm phim" -> Gõ tên phim 1 (Hàn Quốc · tvN) -> bấm Lưu ngay
    await page.getByRole('button', { name: 'Thêm phim' }).first().click();
    const lookupInput = page.getByRole('textbox', { name: 'Thêm phim', exact: true });
    await lookupInput.fill('Nữ hoàng nước mắt');
    await expect(page.getByText('Queen of Tears')).toBeVisible({ timeout: 8000 });
    await page.getByRole('button', { name: 'Lưu ngay' }).first().click();

    const krCard = page.locator('article', {
      has: page.getByRole('heading', { name: 'Nữ hoàng nước mắt' })
    });
    await expect(krCard).toBeVisible({ timeout: 8000 });

    // 2. Mở lại "+ Thêm phim" -> Gõ tên phim 2 (Trung Quốc · Tencent Video (WeTV)) -> Lưu ngay
    await page.getByRole('button', { name: 'Thêm phim' }).first().click();
    await lookupInput.fill('Khánh dư niên');
    await expect(page.getByText('Joy of Life')).toBeVisible({ timeout: 8000 });
    await page.getByRole('button', { name: 'Lưu ngay' }).first().click();

    const cnCard = page.locator('article', {
      has: page.getByRole('heading', { name: 'Khánh dư niên' })
    });
    await expect(cnCard).toBeVisible({ timeout: 8000 });

    // 2b. Mở Popover "Gợi ý tối nay" -> Chọn nhanh phim tối nay
    await page.getByRole('button', { name: 'Gợi ý tối nay' }).click();
    await page.getByRole('button', { name: 'Chọn nhanh' }).click();
    await expect(page.getByText('Gợi ý xem ngay')).toBeVisible();
    await page.getByRole('button', { name: 'Đóng gợi ý chọn nhanh' }).click();
    await expect(page.getByText('Gợi ý xem ngay')).toHaveCount(0);
    await page.keyboard.press('Escape');

    // 3. Lọc theo Khu vực & Đài trong Popover "Lọc"
    await page.getByRole('button', { name: /^Lọc/ }).click();
    await page.getByRole('button', { name: /^Hàn Quốc/ }).first().click();
    await expect(krCard).toBeVisible();
    await expect(cnCard).toHaveCount(0);

    await page.getByRole('button', { name: /^tvN/ }).first().click();
    await page.keyboard.press('Escape');
    await expect(krCard).toBeVisible();

    // Bỏ lọc về Tất cả
    await page.getByRole('button', { name: 'Xoá lọc' }).click();
    await expect(krCard).toBeVisible();
    await expect(cnCard).toBeVisible();

    // 4. Đổi trạng thái xem sang "Đang xem" + Yêu thích
    await krCard.getByRole('button', { name: /^Đổi trạng thái xem/ }).click();
    await page.getByRole('button', { name: 'Đang xem', exact: true }).last().click();
    await expect(krCard.getByRole('button', { name: /hiện tại: Đang xem/ })).toBeVisible();

    await krCard.getByRole('button', { name: /^Yêu thích: Nữ hoàng nước mắt/ }).click();
    await expect(
      krCard.getByRole('button', { name: /^Bỏ yêu thích: Nữ hoàng nước mắt/ })
    ).toHaveAttribute('aria-pressed', 'true');

    // 5. Xoá khỏi tủ + Hoàn tác
    await cnCard.getByRole('button', { name: /^Tuỳ chọn: Khánh dư niên/ }).click();
    await page.getByRole('button', { name: 'Xoá khỏi tủ' }).click();
    await expect(cnCard).toHaveCount(0);
    await page.getByRole('button', { name: 'Hoàn tác' }).click();
    await expect(cnCard).toBeVisible({ timeout: 8000 });

    // 6. Kiểm tra lưu bền vững + Desktop 1440px / Mobile 375px & Axe WCAG 2.1 AA khi tủ phim có dữ liệu
    await page.reload();
    await expect(krCard).toBeVisible({ timeout: 8000 });
    await expect(cnCard).toBeVisible({ timeout: 8000 });
    await expectNoHorizontalOverflow(page, 'movies-1440');
    await expectNoSeriousA11yIssues(page, 'movies-1440');

    await page.setViewportSize({ width: 375, height: 812 });
    await expect(krCard).toBeVisible();
    await expectNoHorizontalOverflow(page, 'movies-375');
    await expectNoSeriousA11yIssues(page, 'movies-375');
  });

  test('5e. Genshin Impact (Nhựa thời gian thực, Nhân vật) & Google Drive đa tài khoản (GB, thư mục, tệp nặng)', async ({
    page
  }) => {
    test.setTimeout(90_000);
    await loginWithDevAccount(page);

    // 1. Kiểm tra trang Genshin Impact (Tab Hằng ngày + Tab Nhân vật)
    const futureFullAt = new Date(Date.now() + 2 * 3600 * 1000).toISOString();
    await page.route('**/api/genshin/accounts', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          accounts: [
            {
              id: 'gi-e2e-1',
              label: 'Acc Chính Asia',
              gameUid: '801234567',
              region: 'os_asia',
              regionName: 'Asia Server',
              nickname: 'HungTraveler',
              level: 60,
              cookieHint: 'ltuid_v2=801***67',
              dailyNote: {
                currentResin: 185,
                maxResin: 200,
                resinRecoverySec: 7200,
                resinFullAt: futureFullAt,
                finishedTasks: 4,
                totalTasks: 4,
                isExtraTaskRewardReceived: true,
                currentHomeCoin: 1920,
                maxHomeCoin: 2400,
                homeCoinRecoverySec: 54000,
                homeCoinFullAt: futureFullAt,
                remainResinDiscountNum: 2,
                resinDiscountNumLimit: 3,
                currentExpeditionNum: 5,
                maxExpeditionNum: 5,
                expeditions: [
                  { avatarSideIcon: null, status: 'Finished', remainedSec: 0, finishAt: null }
                ],
                transformer: { obtained: true, ready: true, recoveryLabel: 'Sẵn sàng dùng ngay' },
                fetchedAt: new Date().toISOString()
              },
              stats: {
                activeDays: 912,
                achievements: 1140,
                avatarsCount: 62,
                spiralAbyss: '12-3',
                theaterProgress: 'Màn 10',
                luxuriousChests: 190,
                preciousChests: 430
              },
              characters: [
                {
                  id: 10000089,
                  name: 'Furina',
                  element: 'Hydro',
                  rarity: 5,
                  level: 90,
                  fetter: 10,
                  constellation: 2,
                  icon: null,
                  weapon: {
                    name: 'Sắc Nước Lộng Lẫy',
                    rarity: 5,
                    level: 90,
                    refinement: 1,
                    icon: null
                  }
                },
                {
                  id: 10000032,
                  name: 'Bennett',
                  element: 'Pyro',
                  rarity: 4,
                  level: 90,
                  fetter: 10,
                  constellation: 6,
                  icon: null,
                  weapon: {
                    name: 'Phong Ưng Kiếm',
                    rarity: 5,
                    level: 90,
                    refinement: 1,
                    icon: null
                  }
                }
              ],
              syncStatus: 'ok',
              syncMessage: null,
              lastSyncedAt: new Date().toISOString(),
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString()
            }
          ]
        })
      });
    });

    await page.goto('/genshin');
    await expect(page.getByRole('heading', { level: 1, name: 'Genshin Impact' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Nhựa Nguyên Chất' })).toBeVisible();
    await page.screenshot({
      path: path.join(FINAL_SHOT_DIR, 'genshin-populated-1440.png'),
      fullPage: false
    });

    // Chuyển sang tab Nhân vật -> hiện Furina & Bennett, lọc Thủy chỉ còn Furina
    await page.getByRole('tab', { name: /Nhân vật/ }).click();
    await expect(page.getByText('Furina')).toBeVisible();
    await expect(page.getByText('Bennett')).toBeVisible();

    await page
      .getByRole('group', { name: 'Lọc nhân vật' })
      .getByRole('button', { name: 'Thủy', exact: true })
      .click();
    await expect(page.getByText('Furina')).toBeVisible();
    await expect(page.getByText('Bennett')).toHaveCount(0);

    await expectNoHorizontalOverflow(page, 'genshin-1440');
    await expectNoSeriousA11yIssues(page, 'genshin-1440');

    await page.setViewportSize({ width: 375, height: 812 });
    await expectNoHorizontalOverflow(page, 'genshin-375');
    await expectNoSeriousA11yIssues(page, 'genshin-375');

    // 2. Kiểm tra trang Google Drive đa tài khoản (GB tổng + 2 acc + duyệt thư mục + Top tệp nặng)
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.route('**/api/gdrive/overview', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          oauth: {
            configured: true,
            source: 'db',
            clientId: '123456-e2e.apps.googleusercontent.com',
            redirectUri: 'http://127.0.0.1:3198/api/gdrive/oauth/callback'
          },
          accounts: [
            {
              id: 'gd-e2e-1',
              email: 'hung.main@gmail.com',
              displayName: 'Hùng Chính',
              avatarUrl: null,
              label: 'Acc Chính',
              quotaLimitBytes: 15 * 1024 ** 3,
              quotaUsageBytes: 12 * 1024 ** 3,
              quotaDriveBytes: 10 * 1024 ** 3,
              quotaTrashBytes: 1 * 1024 ** 3,
              quotaOtherBytes: 2 * 1024 ** 3,
              syncStatus: 'ok',
              syncMessage: null,
              lastSyncedAt: new Date().toISOString(),
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString()
            },
            {
              id: 'gd-e2e-2',
              email: 'hung.stream@gmail.com',
              displayName: 'Hùng Stream',
              avatarUrl: null,
              label: 'Acc Lưu Clip Stream',
              quotaLimitBytes: 15 * 1024 ** 3,
              quotaUsageBytes: 4 * 1024 ** 3,
              quotaDriveBytes: 4 * 1024 ** 3,
              quotaTrashBytes: 0,
              quotaOtherBytes: 0,
              syncStatus: 'ok',
              syncMessage: null,
              lastSyncedAt: new Date().toISOString(),
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString()
            }
          ]
        })
      });
    });

    await page.route('**/api/gdrive/accounts/*/files?*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          accountId: 'gd-e2e-1',
          folderId: 'root',
          nextPageToken: null,
          items: [
            {
              id: 'fld-1',
              name: 'VOD Stream 2026',
              mimeType: 'application/vnd.google-apps.folder',
              isFolder: true,
              sizeBytes: 0,
              modifiedTime: new Date().toISOString(),
              webViewLink: 'https://drive.google.com/drive/folders/fld-1',
              accountId: 'gd-e2e-1',
              accountEmail: 'hung.main@gmail.com',
              accountLabel: 'Acc Chính'
            }
          ]
        })
      });
    });

    await page.route('**/api/gdrive/heavy-files?*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          mode: 'heavy',
          items: [
            {
              id: 'f-heavy-1',
              name: 'stream-raw-4k.mkv',
              mimeType: 'video/x-matroska',
              isFolder: false,
              sizeBytes: 5 * 1024 ** 3,
              modifiedTime: new Date().toISOString(),
              webViewLink: 'https://drive.google.com/file/d/f-heavy-1/view',
              accountId: 'gd-e2e-2',
              accountEmail: 'hung.stream@gmail.com',
              accountLabel: 'Acc Lưu Clip Stream'
            }
          ]
        })
      });
    });

    await page.goto('/drive');
    await expect(page.getByRole('heading', { level: 1, name: 'Google Drive' })).toBeVisible();
    await expect(page.getByText('hung.main@gmail.com')).toBeVisible();
    await expect(page.getByText('hung.stream@gmail.com')).toBeVisible();
    await expect(page.getByText('VOD Stream 2026')).toBeVisible();
    await page.screenshot({
      path: path.join(FINAL_SHOT_DIR, 'drive-populated-1440.png'),
      fullPage: false
    });

    await page.getByRole('tab', { name: 'Top tệp nặng nhất' }).click();
    await expect(page.getByText('stream-raw-4k.mkv')).toBeVisible();

    await expectNoHorizontalOverflow(page, 'drive-1440');
    await expectNoSeriousA11yIssues(page, 'drive-1440');

    await page.setViewportSize({ width: 375, height: 812 });
    await expectNoHorizontalOverflow(page, 'drive-375');
    await expectNoSeriousA11yIssues(page, 'drive-375');
  });

  test('5f. Mạng xã hội 10 nền tảng: thêm kênh nhận URL tự động, Check-in 10s, chiến dịch 1->10 & chi tiết', async ({
    page
  }) => {
    await loginWithDevAccount(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/socials');
    await expect(page.getByRole('heading', { level: 1, name: 'Mạng xã hội' })).toBeVisible();

    // 1. Thêm tài khoản GitHub bằng cách dán link -> tự nhận nền tảng & handle
    await page.getByRole('button', { name: /Thêm tài khoản/i }).first().click();
    await page.getByLabel(/Dán nhanh link profile/i).fill('https://github.com/hungdev-vn');
    await expect(page.getByLabel('Tên kênh / Tài khoản *')).toHaveValue('hungdev-vn');
    await page.getByLabel('Tên kênh / Tài khoản *').fill('GitHub Chính');
    await page.locator('#social-m1').fill('120');
    await page.getByRole('button', { name: 'Thêm tài khoản' }).last().click();
    await expect(page.getByRole('heading', { name: 'GitHub Chính' })).toBeVisible({ timeout: 8000 });

    // 2. Thêm tài khoản TikTok
    await page.getByRole('button', { name: /Thêm tài khoản/i }).first().click();
    await page.getByLabel(/Dán nhanh link profile/i).fill('https://www.tiktok.com/@hungdaily');
    await page.getByLabel('Tên kênh / Tài khoản *').fill('TikTok Đà Nẵng');
    await page.locator('#social-m1').fill('2500');
    await page.getByRole('button', { name: 'Thêm tài khoản' }).last().click();
    await expect(page.getByRole('heading', { name: 'TikTok Đà Nẵng' })).toBeVisible({ timeout: 8000 });

    await page.screenshot({
      path: path.join(FINAL_SHOT_DIR, 'socials-populated-1440.png'),
      fullPage: false
    });

    // 3. Chạy Check-in 10s
    await page.getByRole('tab', { name: /Check-in 10s/i }).click();
    await page.getByRole('button', { name: /Lưu toàn bộ/i }).click();
    await expect(page.getByText(/Đã lưu số liệu Check-in/i)).toBeVisible({ timeout: 8000 });

    // 4. Tạo chiến dịch đa nền tảng 1 -> N
    await page.getByRole('tab', { name: /Lịch & Bài/i }).click();
    await page.getByRole('button', { name: /Tạo chiến dịch 1→10/i }).click();
    await page.getByLabel(/Chủ đề \/ Tiêu đề gốc/i).fill('Video mở hộp góc làm việc 2026');
    await page.getByRole('button', { name: /Tạo 3 bài đa nền tảng/i }).click();
    await expect(page.getByText('Video mở hộp góc làm việc 2026').first()).toBeVisible({
      timeout: 8000
    });

    await expectNoHorizontalOverflow(page, 'socials-populated-1440');
    await expectNoSeriousA11yIssues(page, 'socials-populated-1440');
  });

  test('6. All 17 routes × 4 viewports (375/768/1024/1440), Axe WCAG 2.1 AA & final screenshots', async ({
    page
  }) => {
    test.setTimeout(320_000);
    await loginWithDevAccount(page);

    const routes = [
      { path: '/', slug: 'today' },
      { path: '/calendar', slug: 'calendar' },
      { path: '/tasks', slug: 'tasks' },
      { path: '/habits', slug: 'habits' },
      { path: '/goals', slug: 'goals' },
      { path: '/cv', slug: 'cv' },
      { path: '/wardrobe', slug: 'wardrobe' },
      { path: '/content', slug: 'content' },
      { path: '/socials', slug: 'socials' },
      { path: '/stream', slug: 'stream' },
      { path: '/movies', slug: 'movies' },
      { path: '/genshin', slug: 'genshin' },
      { path: '/drive', slug: 'drive' },
      { path: '/wealth', slug: 'wealth' },
      { path: '/saved', slug: 'saved' },
      { path: '/settings', slug: 'settings' },
      { path: '/styleguide', slug: 'styleguide' }
    ];

    // 6a. Desktop 1440 × Light & Dark — all 16 routes: Axe AA + zero overflow + screenshots
    await page.setViewportSize({ width: 1440, height: 900 });
    for (const mode of ['light', 'dark'] as const) {
      await setTheme(page, mode);
      for (const r of routes) {
        await page.goto(r.path);
        await expect(page.locator('main#main-content h1').first()).toBeVisible({
          timeout: 10000
        });
        await page.waitForTimeout(220);
        await expectNoHorizontalOverflow(page, `${r.slug}-1440-${mode}`);
        await expectNoSeriousA11yIssues(page, `${r.slug}-1440-${mode}`);
        await page.screenshot({
          path: path.join(FINAL_SHOT_DIR, `${r.slug}-1440-${mode}.png`),
          fullPage: false
        });
      }
    }

    // 6b. Mobile 375 × Light & Dark — all 16 routes: Axe AA + zero overflow + screenshots
    await page.setViewportSize({ width: 375, height: 812 });
    for (const mode of ['light', 'dark'] as const) {
      await setTheme(page, mode);
      for (const r of routes) {
        await page.goto(r.path);
        await expect(page.locator('main#main-content h1').first()).toBeVisible({
          timeout: 10000
        });
        await page.waitForTimeout(220);
        await expectNoHorizontalOverflow(page, `${r.slug}-375-${mode}`);
        await expectNoSeriousA11yIssues(page, `${r.slug}-375-${mode}`);
        await page.screenshot({
          path: path.join(FINAL_SHOT_DIR, `${r.slug}-375-${mode}.png`),
          fullPage: false
        });
      }
    }

    // 6c. Tablet 768 & Small Laptop 1024 — overflow + Axe AA on core routes
    await setTheme(page, 'light');
    for (const vp of [
      { width: 768, height: 1024, label: '768' },
      { width: 1024, height: 768, label: '1024' }
    ]) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      for (const r of routes) {
        await page.goto(r.path);
        await expect(page.locator('main#main-content h1').first()).toBeVisible({
          timeout: 10000
        });
        await page.waitForTimeout(150);
        await expectNoHorizontalOverflow(page, `${r.slug}-${vp.label}-light`);
      }
      await page.goto('/');
      await expect(page.locator('main#main-content h1').first()).toBeVisible({
        timeout: 10000
      });
      await page.waitForTimeout(220);
      await expectNoSeriousA11yIssues(page, `today-${vp.label}-light`);
    }
  });
});
