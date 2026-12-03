import { execFileSync } from 'node:child_process';
import { test, expect } from '@playwright/test';
import {
  BACKEND_DB_PATH,
  CANONICAL_DEPARTMENTS,
  DEMO_ACCOUNTS,
  PYTHON_EXE,
  readRuntimeMeta,
  uniqueSuffix,
} from '../helpers/env.mjs';
import { apiRequest, loginApi, submitActivityMultipart } from '../helpers/apiClient.mjs';
import { loginViaUi, logoutViaUi, navigateSidebar, setThemeMode } from '../helpers/authUi.mjs';
import {
  assertCrispVectorLogo,
  assertMotionSettled,
  assertTrueBlackDarkMode,
  attachErrorCollectors,
} from '../helpers/visualAudit.mjs';
import { createValidPdfBuffer } from '../fixtures/fixtureFactory.mjs';

function runPythonSqlite(script, dbPath) {
  const out = execFileSync(PYTHON_EXE, ['-c', script, dbPath], { encoding: 'utf8' });
  return JSON.parse(out.trim());
}

test.describe('Tier 1 — EF1: Auth & Access Control', () => {
  test('T1-EF1-01: API POST /api/v1/auth/register is disabled (404/405/403/410) and creates no user', async () => {
    const email = `reg_probe_${uniqueSuffix()}@demo.com`;
    const res = await apiRequest('/auth/register', {
      method: 'POST',
      json: {
        full_name: 'Probe User',
        email,
        password: 'Password@123',
        role: 'student',
        department_id: 1,
        enrollment_no: `EN${uniqueSuffix()}`,
        year: 2,
      },
    });
    expect([403, 404, 405, 410]).toContain(res.status);

    const loginCheck = await loginApi(email, 'Password@123');
    expect(loginCheck.ok).toBe(false);
    expect([400, 401]).toContain(loginCheck.status);
  });

  test('T1-EF1-02: Browser visiting /register does not render any registration form', async ({ page }) => {
    const collectors = attachErrorCollectors(page);
    await page.goto('/register', { waitUntil: 'domcontentloaded' });
    await page.waitForLoadState('networkidle').catch(() => {});
    await page.waitForURL((u) => u.pathname === '/login', { timeout: 10_000 }).catch(() => {});
    await page.locator('button[type="submit"]').first().waitFor({ state: 'visible', timeout: 10_000 });

    const currentPath = new URL(page.url()).pathname;
    const hasRegisterHeading = await page.locator('h1, h2').filter({ hasText: /register|create account|sign up/i }).count();
    expect(currentPath === '/login' || hasRegisterHeading === 0).toBe(true);
    await expect(
      page.locator(
        'input[name="enrollment_no"], input[placeholder*="enrollment" i], input[name="confirm_password"], input[name="confirmPassword"], input[placeholder*="confirm password" i]'
      )
    ).toHaveCount(0);
    await expect(
      page.locator('button[type="submit"]').filter({ hasText: /register|create account|sign up/i })
    ).toHaveCount(0);
    collectors.assertClean('T1-EF1-02 /register');
  });

  test('T1-EF1-03: Browser /login DOM contains no Register link and no Quick Fill Demo Accounts buttons', async ({ page }) => {
    const collectors = attachErrorCollectors(page);
    await page.goto('/login', { waitUntil: 'domcontentloaded' });
    await page.waitForLoadState('networkidle').catch(() => {});
    await page.locator('button[type="submit"]').first().waitFor({ state: 'visible', timeout: 10_000 });

    const bodyText = await page.locator('body').innerText();
    expect(bodyText).not.toMatch(/register here/i);
    expect(bodyText).not.toMatch(/quick fill demo accounts/i);

    await expect(page.locator('a[href="/register"], a[href*="register"]')).toHaveCount(0);
    await expect(
      page.locator('button').filter({ hasText: /^(Student|Faculty|Admin|Quick Fill)$/i })
    ).toHaveCount(0);

    collectors.assertClean('T1-EF1-03 /login');
  });

  test('T1-EF1-04: API & UI login succeed for admin, faculty1, and student1 and route to role homes', async ({ page }) => {
    for (const account of Object.values(DEMO_ACCOUNTS)) {
      const apiLogin = await loginApi(account.email, account.password);
      expect(apiLogin.status, `API login for ${account.email}`).toBe(200);
      expect(apiLogin.access_token).toBeTruthy();
      expect(apiLogin.refresh_token).toBeTruthy();

      await loginViaUi(page, account.email, account.password, {
        expectHomeRoute: account.homeRoute,
      });
      expect(new URL(page.url()).pathname.startsWith(account.homeRoute)).toBe(true);
      await logoutViaUi(page);
    }
  });

  test('T1-EF1-05: GET /api/v1/auth/me returns full profile including department_id and department_name', async () => {
    const login = await loginApi(DEMO_ACCOUNTS.student.email, DEMO_ACCOUNTS.student.password);
    expect(login.status).toBe(200);

    const me = await apiRequest('/auth/me', { token: login.access_token });
    expect(me.status).toBe(200);
    expect(me.data).toMatchObject({
      email: DEMO_ACCOUNTS.student.email,
      role: 'student',
      is_active: true,
    });
    for (const field of ['id', 'email', 'full_name', 'role', 'department_id', 'department_name', 'enrollment_no', 'year', 'is_active', 'created_at']) {
      expect(field in me.data, `Missing field ${field} in /auth/me`).toBe(true);
    }
    expect(typeof me.data.department_id).toBe('number');
    expect(typeof me.data.department_name).toBe('string');
    expect(me.data.department_name.length).toBeGreaterThan(0);
  });

  test('T1-EF1-06: POST /api/v1/auth/refresh rotates tokens & POST /api/v1/auth/change-password updates password cleanly', async () => {
    const login = await loginApi(DEMO_ACCOUNTS.student.email, DEMO_ACCOUNTS.student.password);
    expect(login.status).toBe(200);

    const refreshed = await apiRequest('/auth/refresh', {
      method: 'POST',
      json: { refresh_token: login.refresh_token },
    });
    expect(refreshed.status).toBe(200);
    expect(refreshed.data?.access_token).toBeTruthy();
    expect(refreshed.data?.refresh_token).toBeTruthy();

    const tempPassword = 'NewStudent@999';
    try {
      const changed = await apiRequest('/auth/change-password', {
        method: 'POST',
        token: refreshed.data.access_token,
        json: {
          current_password: DEMO_ACCOUNTS.student.password,
          new_password: tempPassword,
        },
      });
      expect(changed.status).toBe(200);
      expect(changed.data?.message).toBeTruthy();

      const loginNew = await loginApi(DEMO_ACCOUNTS.student.email, tempPassword);
      expect(loginNew.status).toBe(200);
      expect(loginNew.access_token).toBeTruthy();
    } finally {
      // Restore demo student password so all subsequent tests remain independent
      const currentLogin = await loginApi(DEMO_ACCOUNTS.student.email, tempPassword);
      if (currentLogin.ok) {
        await apiRequest('/auth/change-password', {
          method: 'POST',
          token: currentLogin.access_token,
          json: {
            current_password: tempPassword,
            new_password: DEMO_ACCOUNTS.student.password,
          },
        });
      }
    }
  });
});

test.describe('Tier 1 — EF2: Branding, Dark Mode & UI Overhaul', () => {
  test('T1-EF2-01: VerifiedLogo on /login in light mode renders crisp inline <svg> without raster verified-icon.png', async ({ page }) => {
    await page.goto('/login', { waitUntil: 'domcontentloaded' });
    await page.locator('button[type="submit"]').first().waitFor({ state: 'visible', timeout: 10_000 });
    await setThemeMode(page, 'light');
    await assertCrispVectorLogo(page);
  });

  test('T1-EF2-02: VerifiedLogo in DashboardLayout sidebar renders crisp inline <svg> in light and dark modes', async ({ page }) => {
    await loginViaUi(page, DEMO_ACCOUNTS.student.email, DEMO_ACCOUNTS.student.password, {
      expectHomeRoute: '/student',
    });
    await setThemeMode(page, 'light');
    await assertCrispVectorLogo(page);

    await setThemeMode(page, 'dark');
    await assertCrispVectorLogo(page);
  });

  test('T1-EF2-03: Dark mode adds .dark to <html> and renders true-black surfaces (not bg-gray-900)', async ({ page }) => {
    await loginViaUi(page, DEMO_ACCOUNTS.student.email, DEMO_ACCOUNTS.student.password, {
      expectHomeRoute: '/student',
    });
    await setThemeMode(page, 'dark');
    await assertTrueBlackDarkMode(page);
  });

  test('T1-EF2-04: Login.jsx renders loaded background image/backdrop and #9333ea / #a855f7 purple brand CTA', async ({ page }) => {
    await page.goto('/login', { waitUntil: 'domcontentloaded' });
    await page.waitForLoadState('networkidle').catch(() => {});
    await page.locator('button[type="submit"]').first().waitFor({ state: 'visible', timeout: 10_000 });

    const visualAudit = await page.evaluate(() => {
      const imgs = Array.from(document.querySelectorAll('img')).map((i) => ({
        src: i.getAttribute('src'),
        complete: i.complete,
        naturalWidth: i.naturalWidth,
      }));
      const bgEls = Array.from(document.querySelectorAll('*')).filter((el) => {
        const bgImg = window.getComputedStyle(el).backgroundImage;
        return bgImg && bgImg !== 'none' && bgImg.includes('url(');
      });
      const backdropSvgs = Array.from(document.querySelectorAll('svg')).filter((svg) => {
        const style = window.getComputedStyle(svg);
        if (style.display === 'none' || style.visibility === 'hidden') return false;
        const rect = svg.getBoundingClientRect();
        return rect.width >= 200 && rect.height >= 200;
      });
      const submitBtn = document.querySelector('button[type="submit"]');
      const btnBg = submitBtn ? window.getComputedStyle(submitBtn).backgroundColor : '';
      const btnClass = submitBtn?.className || '';
      return {
        loadedImgs: imgs.filter((i) => i.complete && i.naturalWidth > 0),
        cssBgCount: bgEls.length,
        backdropSvgCount: backdropSvgs.length,
        btnBg,
        btnClass,
      };
    });

    expect(
      visualAudit.loadedImgs.length + visualAudit.cssBgCount + visualAudit.backdropSvgCount,
      'Login.jsx must render a loaded background image, CSS background-image, or large decorative backdrop SVG'
    ).toBeGreaterThan(0);
    // Purple CTA (#9333ea -> rgb(147, 51, 234), #a855f7 -> rgb(168, 85, 247)) or gradient purple classes
    const isPurpleBrand =
      /purple/i.test(visualAudit.btnClass) ||
      visualAudit.btnBg.includes('147, 51, 234') ||
      visualAudit.btnBg.includes('168, 85, 247') ||
      visualAudit.btnBg.includes('126, 34, 206');
    expect(isPurpleBrand, `Expected purple brand CTA, got class="${visualAudit.btnClass}" bg="${visualAudit.btnBg}"`).toBe(true);
  });

  test('T1-EF2-05: Navigating all Student, Faculty, and Admin sidebar routes emits zero console/page/500 errors', async ({ page }) => {
    const collectors = attachErrorCollectors(page);

    const routesByRole = [
      {
        account: DEMO_ACCOUNTS.student,
        routes: ['/student', '/student/add-activity', '/student/activities', '/student/qr', '/student/portfolio'],
      },
      {
        account: DEMO_ACCOUNTS.faculty,
        routes: ['/faculty', '/faculty/events', '/faculty/history'],
      },
      {
        account: DEMO_ACCOUNTS.admin,
        routes: ['/admin', '/admin/users', '/admin/departments', '/admin/rules', '/admin/reports', '/admin/audit'],
      },
    ];

    for (const group of routesByRole) {
      await loginViaUi(page, group.account.email, group.account.password, {
        expectHomeRoute: group.account.homeRoute,
      });
      for (const href of group.routes) {
        await navigateSidebar(page, { href });
      }
      await logoutViaUi(page);
    }

    collectors.assertClean('T1-EF2-05 all role routes');
  });

  test('T1-EF2-06: Framer Motion containers settle to visible (opacity != 0) on /login and dashboards', async ({ page }) => {
    await page.goto('/login', { waitUntil: 'domcontentloaded' });
    await assertMotionSettled(page);

    await loginViaUi(page, DEMO_ACCOUNTS.admin.email, DEMO_ACCOUNTS.admin.password, {
      expectHomeRoute: '/admin',
    });
    await assertMotionSettled(page);
  });
});

test.describe('Tier 1 — EF3: Database Integrity & 10 Canonical Departments', () => {
  test('T1-EF3-01: Isolated DB passes PRAGMA integrity_check and enforces PRAGMA foreign_keys', async () => {
    const meta = readRuntimeMeta();
    expect(meta?.dbPath).toBeTruthy();

    const dbCheck = runPythonSqlite(
      `
import json, sqlite3, sys
conn = sqlite3.connect(sys.argv[1])
integrity = conn.execute("PRAGMA integrity_check").fetchone()[0]
tables = [r[0] for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()]
conn.close()
print(json.dumps({"integrity": integrity, "tables": tables}))
`,
      meta.dbPath
    );
    expect(dbCheck.integrity).toBe('ok');
    expect(dbCheck.tables.length).toBeGreaterThanOrEqual(11);

    // Verify foreign_keys enforcement through backend API
    const adminLogin = await loginApi(DEMO_ACCOUNTS.admin.email, DEMO_ACCOUNTS.admin.password);
    const badDeptUser = await apiRequest('/users', {
      method: 'POST',
      token: adminLogin.access_token,
      json: {
        full_name: 'FK Probe',
        email: `fk_probe_${uniqueSuffix()}@demo.com`,
        password: 'Password@123',
        role: 'student',
        department_id: 999999,
      },
    });
    expect([400, 404, 422]).toContain(badDeptUser.status);
  });

  test('T1-EF3-02: Source DB contains only the 3 demo users and zero leftover test records', async () => {
    const cleanCheck = runPythonSqlite(
      `
import json, sqlite3, sys
from pathlib import Path
uri = Path(sys.argv[1]).resolve().as_uri() + "?mode=ro"
conn = sqlite3.connect(uri, uri=True)
users = sorted([r[0] for r in conn.execute("SELECT email FROM users").fetchall()])
counts = {
    "activities": conn.execute("SELECT COUNT(*) FROM activities").fetchone()[0],
    "verifications": conn.execute("SELECT COUNT(*) FROM verifications").fetchone()[0],
    "ocr_results": conn.execute("SELECT COUNT(*) FROM ocr_results").fetchone()[0],
    "anomaly_flags": conn.execute("SELECT COUNT(*) FROM anomaly_flags").fetchone()[0],
    "portfolios": conn.execute("SELECT COUNT(*) FROM portfolios").fetchone()[0],
    "audit_logs": conn.execute("SELECT COUNT(*) FROM audit_logs").fetchone()[0],
}
conn.close()
print(json.dumps({"users": users, "counts": counts}))
`,
      BACKEND_DB_PATH
    );

    expect(cleanCheck.users).toEqual(['admin@demo.com', 'faculty1@demo.com', 'student1@demo.com']);
    expect(cleanCheck.counts.activities).toBe(0);
    expect(cleanCheck.counts.verifications).toBe(0);
    expect(cleanCheck.counts.ocr_results).toBe(0);
    expect(cleanCheck.counts.anomaly_flags).toBe(0);
    expect(cleanCheck.counts.portfolios).toBe(0);
    expect(cleanCheck.counts.audit_logs).toBe(0);
  });

  test('T1-EF3-03: GET /api/v1/departments returns all 10 canonical engineering departments with IDs 1..10 preserved', async () => {
    const res = await apiRequest('/departments');
    expect(res.status).toBe(200);
    const items = res.data?.items || [];
    expect(items.length).toBeGreaterThanOrEqual(10);

    for (const expected of CANONICAL_DEPARTMENTS) {
      const found = items.find((d) => d.id === expected.id);
      expect(found, `Missing canonical department id=${expected.id} (${expected.code})`).toBeTruthy();
      expect(found.code).toBe(expected.code);
      expect(found.name).toBe(expected.name);
    }
  });

  test('T1-EF3-04: Admin UserManagement modal department dropdown lists all 10 canonical departments', async ({ page }) => {
    await loginViaUi(page, DEMO_ACCOUNTS.admin.email, DEMO_ACCOUNTS.admin.password, {
      expectHomeRoute: '/admin',
    });
    await navigateSidebar(page, { href: '/admin/users' });

    const addBtn = page
      .locator('button')
      .filter({ hasText: /add.*user|create.*user|new.*user|add faculty/i })
      .first();
    await addBtn.click();
    await expect
      .poll(
        async () => {
          const joined = (await page.locator('select option').allInnerTexts()).join(' | ');
          return CANONICAL_DEPARTMENTS
            .filter((dept) => !joined.includes(dept.name) && !joined.includes(dept.code))
            .map((dept) => `${dept.name} (${dept.code})`);
        },
        { timeout: 10_000, message: 'Admin UserManagement dropdown missing canonical departments' }
      )
      .toEqual([]);
  });

  test('T1-EF3-05: Admin Reports & AnalyticsDashboard display/filter all 10 canonical departments', async ({ page }) => {
    await loginViaUi(page, DEMO_ACCOUNTS.admin.email, DEMO_ACCOUNTS.admin.password, {
      expectHomeRoute: '/admin',
    });

    await navigateSidebar(page, { href: '/admin/reports' });
    await expect
      .poll(
        async () => {
          const reportJoined = (await page.locator('select option').allInnerTexts()).join(' | ');
          return CANONICAL_DEPARTMENTS
            .filter((dept) => !reportJoined.includes(dept.name) && !reportJoined.includes(dept.code))
            .map((dept) => `${dept.name} (${dept.code})`);
        },
        { timeout: 10_000, message: 'Reports department filter missing canonical departments' }
      )
      .toEqual([]);

    await navigateSidebar(page, { href: '/admin' });
    await expect
      .poll(
        async () => {
          const analyticsText = await page.locator('main').innerText();
          return CANONICAL_DEPARTMENTS
            .filter((dept) => !analyticsText.includes(dept.name) && !analyticsText.includes(dept.code))
            .map((dept) => `${dept.name} (${dept.code})`);
        },
        { timeout: 10_000, message: 'AnalyticsDashboard missing canonical departments' }
      )
      .toEqual([]);
  });

  test('T1-EF3-06: Faculty Events modal & Student Portfolio consume dynamic department names', async ({ page }) => {
    await loginViaUi(page, DEMO_ACCOUNTS.faculty.email, DEMO_ACCOUNTS.faculty.password, {
      expectHomeRoute: '/faculty',
    });
    await navigateSidebar(page, { href: '/faculty/events' });

    const createBtn = page.locator('button').filter({ hasText: /create.*event|new event/i }).first();
    await createBtn.click();
    await expect
      .poll(
        async () => {
          const eventOpts = (await page.locator('select option').allInnerTexts()).join(' | ');
          return CANONICAL_DEPARTMENTS
            .filter((dept) => !eventOpts.includes(dept.name) && !eventOpts.includes(dept.code))
            .map((dept) => `${dept.name} (${dept.code})`);
        },
        { timeout: 10_000, message: 'Faculty Events modal dropdown missing canonical departments' }
      )
      .toEqual([]);
    await logoutViaUi(page);

    // Also verify Student Portfolio displays the student's actual department dynamically
    const adminLogin = await loginApi(DEMO_ACCOUNTS.admin.email, DEMO_ACCOUNTS.admin.password);
    const ceEmail = `ce_port_${uniqueSuffix()}@demo.com`;
    const ceCreate = await apiRequest('/users', {
      method: 'POST',
      token: adminLogin.access_token,
      json: {
        full_name: 'Civil Dept Student',
        email: ceEmail,
        password: 'Password@123',
        role: 'student',
        department_id: 6, // Civil Engineering
        enrollment_no: `CE${uniqueSuffix()}`,
        year: 3,
      },
    });
    expect(ceCreate.ok).toBe(true);

    await loginViaUi(page, ceEmail, 'Password@123', { expectHomeRoute: '/student' });
    await navigateSidebar(page, { href: '/student/portfolio' });
    await expect(page.locator('main')).toContainText('Civil Engineering', { timeout: 10_000 });
  });
});
