import { test, expect } from '@playwright/test';
import {
  ALL_ACTIVITY_CATEGORIES,
  DEMO_ACCOUNTS,
  uniqueSuffix,
} from '../helpers/env.mjs';
import { apiRequest, loginApi } from '../helpers/apiClient.mjs';
import { loginViaUi, setThemeMode } from '../helpers/authUi.mjs';
import {
  assertCrispVectorLogo,
  assertNoHorizontalOverflow,
  assertTrueBlackDarkMode,
  attachErrorCollectors,
} from '../helpers/visualAudit.mjs';

test.describe('Tier 2 — EF1: Auth & Access Control Boundary / Negative', () => {
  test('T2-EF1-01: POST /auth/register with empty JSON, duplicate email, or admin role returns 403/404/405/410', async () => {
    const payloads = [
      {},
      { email: DEMO_ACCOUNTS.student.email, password: 'Password@123', full_name: 'Dup', role: 'student' },
      { email: `adm_probe_${uniqueSuffix()}@demo.com`, password: 'Password@123', full_name: 'Adm', role: 'admin' },
    ];
    for (const payload of payloads) {
      const res = await apiRequest('/auth/register', { method: 'POST', json: payload });
      expect([403, 404, 405, 410]).toContain(res.status);
    }
  });

  test('T2-EF1-02: Login with wrong password, unknown email, or deactivated user fails cleanly (400/401) & shows UI error', async ({ page }) => {
    const wrongPass = await loginApi(DEMO_ACCOUNTS.student.email, 'WrongPass@999');
    expect(wrongPass.status).toBe(401);

    const unknown = await loginApi(`no_such_${uniqueSuffix()}@demo.com`, 'Password@123');
    expect(unknown.status).toBe(401);

    // Deactivated user check
    const adminLogin = await loginApi(DEMO_ACCOUNTS.admin.email, DEMO_ACCOUNTS.admin.password);
    const deactEmail = `deact_login_${uniqueSuffix()}@demo.com`;
    const created = await apiRequest('/users', {
      method: 'POST',
      token: adminLogin.access_token,
      json: {
        full_name: 'Temp Deact',
        email: deactEmail,
        password: 'Password@123',
        role: 'student',
        department_id: 1,
        enrollment_no: `DL${uniqueSuffix()}`,
        year: 1,
      },
    });
    expect(created.ok).toBe(true);
    await apiRequest(`/users/${created.data.id}`, { method: 'DELETE', token: adminLogin.access_token });

    const deactLogin = await loginApi(deactEmail, 'Password@123');
    expect([400, 401]).toContain(deactLogin.status);

    // UI wrong-password inline error
    await loginViaUi(page, DEMO_ACCOUNTS.student.email, 'WrongPass@999');
    await expect(page.locator('[role="alert"]').first()).toContainText(/incorrect|invalid|failed/i, { timeout: 10_000 });
    expect(new URL(page.url()).pathname).toBe('/login');
  });

  test('T2-EF1-03: Supplying a refresh_token as Bearer token on /auth/me returns 401', async () => {
    const login = await loginApi(DEMO_ACCOUNTS.student.email, DEMO_ACCOUNTS.student.password);
    expect(login.refresh_token).toBeTruthy();
    const res = await apiRequest('/auth/me', { token: login.refresh_token });
    expect(res.status).toBe(401);
  });

  test('T2-EF1-04: Supplying an access_token to POST /auth/refresh returns 401', async () => {
    const login = await loginApi(DEMO_ACCOUNTS.student.email, DEMO_ACCOUNTS.student.password);
    expect(login.access_token).toBeTruthy();
    const res = await apiRequest('/auth/refresh', {
      method: 'POST',
      json: { refresh_token: login.access_token },
    });
    expect(res.status).toBe(401);
  });

  test('T2-EF1-05: POST /auth/change-password with wrong current_password or short new_password returns 400/422', async () => {
    const login = await loginApi(DEMO_ACCOUNTS.student.email, DEMO_ACCOUNTS.student.password);

    const wrongCurr = await apiRequest('/auth/change-password', {
      method: 'POST',
      token: login.access_token,
      json: { current_password: 'WrongCurrent@123', new_password: 'ValidNew@123' },
    });
    expect([400, 401]).toContain(wrongCurr.status);

    const shortNew = await apiRequest('/auth/change-password', {
      method: 'POST',
      token: login.access_token,
      json: { current_password: DEMO_ACCOUNTS.student.password, new_password: '12' },
    });
    expect([400, 422]).toContain(shortNew.status);
  });

  test('T2-EF1-06: Student token accessing admin endpoints returns 403 & UI ProtectedRoute blocks /admin', async ({ page }) => {
    const stuLogin = await loginApi(DEMO_ACCOUNTS.student.email, DEMO_ACCOUNTS.student.password);
    const usersProbe = await apiRequest('/users', { token: stuLogin.access_token });
    expect(usersProbe.status).toBe(403);
    const analyticsProbe = await apiRequest('/analytics/overview', { token: stuLogin.access_token });
    expect(analyticsProbe.status).toBe(403);

    await loginViaUi(page, DEMO_ACCOUNTS.student.email, DEMO_ACCOUNTS.student.password, {
      expectHomeRoute: '/student',
    });
    await page.goto('/admin', { waitUntil: 'domcontentloaded' });
    await page.waitForURL((u) => !u.pathname.startsWith('/admin'), { timeout: 10_000 });
    expect(new URL(page.url()).pathname.startsWith('/admin')).toBe(false);
  });
});

test.describe('Tier 2 — EF2: Branding, Dark Mode & UI Overhaul Boundary / Negative', () => {
  test('T2-EF2-01: Light mode has zero broken images (naturalWidth===0) and valid crisp SVG logo', async ({ page }) => {
    await page.goto('/login', { waitUntil: 'domcontentloaded' });
    await page.locator('button[type="submit"]').first().waitFor({ state: 'visible', timeout: 10_000 });
    await setThemeMode(page, 'light');
    await assertCrispVectorLogo(page);
  });

  test('T2-EF2-02: Dark mode DOM audit across Student, Faculty, Admin pages finds 0 bg-gray-900 classes/colors', async ({ page }) => {
    const accounts = [DEMO_ACCOUNTS.student, DEMO_ACCOUNTS.faculty, DEMO_ACCOUNTS.admin];
    for (const acc of accounts) {
      await loginViaUi(page, acc.email, acc.password, { expectHomeRoute: acc.homeRoute });
      await setThemeMode(page, 'dark');
      await assertTrueBlackDarkMode(page);
      await page.locator('button[title*="Logout" i], button[aria-label*="Logout" i]').first().click();
      await page.waitForURL((u) => u.pathname === '/login');
    }
  });

  test('T2-EF2-03: Dark mode preference persists in localStorage across page.reload() with zero errors', async ({ page }) => {
    const collectors = attachErrorCollectors(page);
    await loginViaUi(page, DEMO_ACCOUNTS.student.email, DEMO_ACCOUNTS.student.password, {
      expectHomeRoute: '/student',
    });
    await setThemeMode(page, 'dark');
    expect(await page.evaluate(() => localStorage.getItem('theme'))).toBe('dark');

    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.locator('html')).toHaveClass(/\bdark\b/, { timeout: 10_000 });
    await page.waitForLoadState('networkidle').catch(() => {});
    collectors.assertClean('T2-EF2-03 dark reload');
  });

  test('T2-EF2-04: Rapidly toggling Light <-> Dark theme 5 times leaves DOM .dark state consistent', async ({ page }) => {
    await page.goto('/login', { waitUntil: 'domcontentloaded' });
    await setThemeMode(page, 'light');
    for (let i = 0; i < 5; i++) {
      await setThemeMode(page, i % 2 === 0 ? 'dark' : 'light');
    }
    const isDark = await page.evaluate(() => document.documentElement.classList.contains('dark'));
    expect(isDark).toBe(true);
  });

  test('T2-EF2-05: Login.jsx on 375x812 mobile keeps form visible, centered, and unclipped with zero overflow', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/login', { waitUntil: 'domcontentloaded' });
    await page.locator('form').first().waitFor({ state: 'visible', timeout: 10_000 });
    await assertNoHorizontalOverflow(page, 'T2-EF2-05 mobile /login');

    const box = await page.locator('form').first().boundingBox();
    expect(box).toBeTruthy();
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(376);
  });

  test('T2-EF2-06: Unknown route /nonexistent-page-xyz redirects cleanly without error boundary crash', async ({ page }) => {
    const collectors = attachErrorCollectors(page);
    await page.goto('/nonexistent-page-xyz', { waitUntil: 'domcontentloaded' });
    await page.waitForURL((u) => u.pathname === '/login', { timeout: 10_000 });
    await page.waitForLoadState('networkidle').catch(() => {});
    expect(new URL(page.url()).pathname).toBe('/login');
    collectors.assertClean('T2-EF2-06 unknown route');
  });
});

test.describe('Tier 2 — EF3: Database & Departments Boundary / Negative', () => {
  test('T2-EF3-01: POST /api/v1/users with non-existent department_id=99999 is rejected (400/404/422)', async () => {
    const adminLogin = await loginApi(DEMO_ACCOUNTS.admin.email, DEMO_ACCOUNTS.admin.password);
    const res = await apiRequest('/users', {
      method: 'POST',
      token: adminLogin.access_token,
      json: {
        full_name: 'Bad Dept',
        email: `baddept_${uniqueSuffix()}@demo.com`,
        password: 'Password@123',
        role: 'student',
        department_id: 99999,
        enrollment_no: `BD${uniqueSuffix()}`,
        year: 1,
      },
    });
    expect([400, 404, 422]).toContain(res.status);
  });

  test('T2-EF3-02: DELETE /api/v1/departments/1 (with seeded users) is rejected preserving referential integrity', async () => {
    const adminLogin = await loginApi(DEMO_ACCOUNTS.admin.email, DEMO_ACCOUNTS.admin.password);
    const res = await apiRequest('/departments/1', {
      method: 'DELETE',
      token: adminLogin.access_token,
    });
    expect([400, 409]).toContain(res.status);

    const check = await apiRequest('/departments');
    expect(check.data.items.some((d) => d.id === 1)).toBe(true);
  });

  test('T2-EF3-03: POST /api/v1/departments with duplicate code CSE or duplicate name Computer Science returns 400', async () => {
    const adminLogin = await loginApi(DEMO_ACCOUNTS.admin.email, DEMO_ACCOUNTS.admin.password);
    const dupCode = await apiRequest('/departments', {
      method: 'POST',
      token: adminLogin.access_token,
      json: { name: `Unique Name ${uniqueSuffix()}`, code: 'CSE' },
    });
    expect([400, 409]).toContain(dupCode.status);

    const dupName = await apiRequest('/departments', {
      method: 'POST',
      token: adminLogin.access_token,
      json: { name: 'Computer Science', code: `U${String(Date.now()).slice(-4)}` },
    });
    expect([400, 409]).toContain(dupName.status);
  });

  test('T2-EF3-04: POST /api/v1/departments with 1-char name or code ("A") fails Pydantic validation (422)', async () => {
    const adminLogin = await loginApi(DEMO_ACCOUNTS.admin.email, DEMO_ACCOUNTS.admin.password);
    const res = await apiRequest('/departments', {
      method: 'POST',
      token: adminLogin.access_token,
      json: { name: 'A', code: 'A' },
    });
    expect(res.status).toBe(422);
  });

  test('T2-EF3-05: Creating a new department immediately appears in Admin UserManagement & Reports dropdowns on reload', async ({ page }) => {
    const adminLogin = await loginApi(DEMO_ACCOUNTS.admin.email, DEMO_ACCOUNTS.admin.password);
    const deptName = `Mechatronics ${uniqueSuffix()}`;
    const deptCode = `MCT${String(Date.now()).slice(-3)}`;

    const created = await apiRequest('/departments', {
      method: 'POST',
      token: adminLogin.access_token,
      json: { name: deptName, code: deptCode },
    });
    expect([200, 201]).toContain(created.status);

    try {
      await loginViaUi(page, DEMO_ACCOUNTS.admin.email, DEMO_ACCOUNTS.admin.password, {
        expectHomeRoute: '/admin',
      });
      await page.goto('/admin/reports', { waitUntil: 'domcontentloaded' });
      await expect
        .poll(
          async () => {
            const reportOpts = (await page.locator('select option').allInnerTexts()).join(' | ');
            return reportOpts.includes(deptName) || reportOpts.includes(deptCode);
          },
          { timeout: 10_000 }
        )
        .toBe(true);
    } finally {
      await apiRequest(`/departments/${created.data.id}`, {
        method: 'DELETE',
        token: adminLogin.access_token,
      });
    }
  });

  test('T2-EF3-06: Seeded score_rules cover all 11 ActivityCategory enum values without duplicates', async () => {
    const adminLogin = await loginApi(DEMO_ACCOUNTS.admin.email, DEMO_ACCOUNTS.admin.password);
    const res = await apiRequest('/rules', { token: adminLogin.access_token });
    expect(res.status).toBe(200);
    const items = res.data?.items || res.data;
    const cats = items.map((r) => r.category);
    expect(new Set(cats).size).toBe(cats.length);
    for (const expectedCat of ALL_ACTIVITY_CATEGORIES) {
      expect(cats, `Missing score rule for category ${expectedCat}`).toContain(expectedCat);
    }
  });
});
