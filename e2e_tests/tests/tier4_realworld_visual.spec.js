import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import { DEMO_ACCOUNTS, SCREENSHOTS_DIR, uniqueSuffix } from '../helpers/env.mjs';
import { apiRequest, generateAndPollPortfolio, getBackendBaseUrl, loginApi, pollUntil, submitActivityMultipart } from '../helpers/apiClient.mjs';
import { loginViaUi, logoutViaUi, navigateSidebar, setThemeMode } from '../helpers/authUi.mjs';
import {
  assertCrispVectorLogo,
  assertMotionSettled,
  assertNoHorizontalOverflow,
  assertTrueBlackDarkMode,
  attachErrorCollectors,
  captureAuditScreenshot,
} from '../helpers/visualAudit.mjs';
import {
  createCorruptPdfBuffer,
  createOversizedBuffer,
  createValidPdfBuffer,
  createValidPngBuffer,
  createValidStudentsCsv,
} from '../fixtures/fixtureFactory.mjs';

test.describe('Tier 4 — Real-World Application & Multi-Viewport Visual Scenarios', () => {
  test('T4-S1: Semester Onboarding & Pre-Provisioning Flow (Admin CSV + manual CE student -> Student login & password change)', async ({ page }) => {
    const collectors = attachErrorCollectors(page);
    const regRes = await apiRequest('/auth/register', {
      method: 'POST',
      json: { email: `s1_block_${uniqueSuffix()}@demo.com`, password: 'Password@123', full_name: 'Blocked', role: 'student' },
    });
    expect([403, 404, 405, 410]).toContain(regRes.status);

    await page.goto('/login', { waitUntil: 'domcontentloaded' });
    await page.locator('button[type="submit"]').first().waitFor({ state: 'visible', timeout: 10_000 });
    const loginText = await page.locator('body').innerText();
    expect(loginText).not.toMatch(/register here/i);
    expect(loginText).not.toMatch(/quick fill/i);

    const adminLogin = await loginApi(DEMO_ACCOUNTS.admin.email, DEMO_ACCOUNTS.admin.password);
    const csvEmail = `s1_csv_${uniqueSuffix()}@demo.com`;
    const csvBuf = createValidStudentsCsv([
      { full_name: 'S1 CSV Civil', email: csvEmail, department_code: 'CE', enrollment_no: `S1C${uniqueSuffix()}`, year: 2 },
    ]);
    const fd = new FormData();
    fd.append('file', new Blob([csvBuf], { type: 'text/csv' }), 's1.csv');
    const imp = await apiRequest('/users/import', {
      method: 'POST',
      token: adminLogin.access_token,
      formData: fd,
    });
    expect([200, 201]).toContain(imp.status);

    const manualEmail = `s1_manual_${uniqueSuffix()}@demo.com`;
    const initPass = 'Initial@123';
    const newPass = 'Updated@456';
    const created = await apiRequest('/users', {
      method: 'POST',
      token: adminLogin.access_token,
      json: {
        full_name: 'S1 Manual Civil',
        email: manualEmail,
        password: initPass,
        role: 'student',
        department_id: 6, // Civil Engineering (CE)
        enrollment_no: `S1M${uniqueSuffix()}`,
        year: 3,
      },
    });
    expect([200, 201]).toContain(created.status);

    // Student logs in via UI, changes password via API, logs out, logs back in via UI with new password
    await loginViaUi(page, manualEmail, initPass, { expectHomeRoute: '/student' });
    const stuLogin = await loginApi(manualEmail, initPass);
    const chg = await apiRequest('/auth/change-password', {
      method: 'POST',
      token: stuLogin.access_token,
      json: { current_password: initPass, new_password: newPass },
    });
    expect(chg.status).toBe(200);

    await logoutViaUi(page);
    await loginViaUi(page, manualEmail, newPass, { expectHomeRoute: '/student' });

    const newStuLogin = await loginApi(manualEmail, newPass);
    const me = await apiRequest('/auth/me', { token: newStuLogin.access_token });
    expect(me.data.department_name).toBe('Civil Engineering');

    await navigateSidebar(page, { href: '/student/portfolio' });
    await expect(page.locator('main')).toContainText('Civil Engineering', { timeout: 10_000 });
    collectors.assertClean('T4-S1');
  });

  test('T4-S2: Full Activity Lifecycle & Public Credential Verification (Submit <1s -> OCR -> Faculty approve -> Portfolio -> /verify/:token)', async ({ browser }) => {
    const stuLogin = await loginApi(DEMO_ACCOUNTS.student.email, DEMO_ACCOUNTS.student.password);
    const facLogin = await loginApi(DEMO_ACCOUNTS.faculty.email, DEMO_ACCOUNTS.faculty.password);

    const actTitle = `S2 Smart India Hackathon ${uniqueSuffix()}`;
    const pdfBuf = createValidPdfBuffer({
      textLines: ['Certificate of Excellence', 'Student One', actTitle, '15 Nov 2025'],
    });
    const sub = await submitActivityMultipart(
      stuLogin.access_token,
      {
        title: actTitle,
        category: 'hackathon',
        level: 'national',
        activity_date: '2025-11-15',
        organizer: 'Ministry of Education',
        position_or_result: 'Winner',
      },
      { buffer: pdfBuf, filename: 's2_hack.pdf', mimeType: 'application/pdf' }
    );
    expect(sub.status).toBe(201);
    expect(sub.elapsedMs).toBeLessThan(1000);

    const ocrDone = await pollUntil(
      () => apiRequest(`/activities/${sub.data.id}`, { token: stuLogin.access_token }),
      (r) => r.ok && r.data?.ocr_result && r.data.ocr_result.status !== 'pending',
      { timeoutMs: 12_000, intervalMs: 250, label: 'T4-S2 OCR' }
    );
    expect(ocrDone.data.ocr_result.status).toBe('done');

    // Proof file reachable via /api/v1/uploads/...
    const proofRes = await apiRequest(`/uploads/${ocrDone.data.proof_file_path}`, { binary: true });
    expect(proofRes.status).toBe(200);

    // Faculty approves
    const approve = await apiRequest(`/verification/${sub.data.id}/decision`, {
      method: 'POST',
      token: facLogin.access_token,
      json: { decision: 'APPROVED', remarks: 'Verified SIH winner' },
    });
    expect(approve.status).toBe(200);
    expect(approve.data.points_awarded).toBeGreaterThan(0);

    // Student summary & notifications reflect approval
    const summary = await apiRequest('/activities/summary', { token: stuLogin.access_token });
    expect(summary.data.total_approved_points).toBeGreaterThan(0);
    const notifs = await apiRequest('/notifications', { token: stuLogin.access_token });
    expect(notifs.status).toBe(200);

    // Generate portfolio <1s & download PDF
    const { gen, mine } = await generateAndPollPortfolio(stuLogin.access_token);
    expect(gen.elapsedMs).toBeLessThan(1000);
    const portPdf = await apiRequest(`/uploads/${mine.data.file_path}`, { binary: true });
    expect(portPdf.status).toBe(200);
    expect(portPdf.buffer.subarray(0, 4).toString('ascii')).toBe('%PDF');

    // Public unauthenticated verification
    const anonCtx = await browser.newContext();
    const anonPage = await anonCtx.newPage();
    try {
      const collectors = attachErrorCollectors(anonPage);
      await anonPage.goto(`/verify/${mine.data.verification_token}`, { waitUntil: 'domcontentloaded' });
      await anonPage.waitForLoadState('networkidle').catch(() => {});
      await expect(anonPage.locator('body')).toContainText(/verified/i, { timeout: 10_000 });
      await expect(anonPage.locator('body')).toContainText('Student One', { timeout: 10_000 });
      await expect(anonPage.locator('body')).toContainText(actTitle, { timeout: 10_000 });
      collectors.assertClean('T4-S2 PublicVerify');
    } finally {
      await anonCtx.close();
    }
  });

  test('T4-S3: Campus Tech Symposium Event Lifecycle (Faculty event + QR in CSE-AIDS -> Student QR check-in -> Attendees & Analytics)', async () => {
    const facLogin = await loginApi(DEMO_ACCOUNTS.faculty.email, DEMO_ACCOUNTS.faculty.password);
    const stuLogin = await loginApi(DEMO_ACCOUNTS.student.email, DEMO_ACCOUNTS.student.password);
    const adminLogin = await loginApi(DEMO_ACCOUNTS.admin.email, DEMO_ACCOUNTS.admin.password);

    const evTitle = `S3 AI Symposium ${uniqueSuffix()}`;
    const ev = await apiRequest('/events', {
      method: 'POST',
      token: facLogin.access_token,
      json: {
        title: evTitle,
        description: 'Annual AI & DS Symposium',
        department_id: 5, // CS (AI & Data Science)
        event_date: '2026-12-12',
        level: 'national',
        category: 'technical',
        qr_expires_hours: 48,
      },
    });
    expect([200, 201]).toContain(ev.status);

    const qrImg = await apiRequest(`/events/${ev.data.id}/qr`, { token: facLogin.access_token, binary: true });
    expect(qrImg.status).toBe(200);

    const patchEv = await apiRequest(`/events/${ev.data.id}`, {
      method: 'PATCH',
      token: facLogin.access_token,
      json: { description: 'Updated AI & DS Symposium Details' },
    });
    expect(patchEv.status).toBe(200);

    const checkin = await apiRequest('/events/checkin', {
      method: 'POST',
      token: stuLogin.access_token,
      json: { qr_token: ev.data.qr_token },
    });
    expect(checkin.status).toBe(200);

    const attendees = await apiRequest(`/events/${ev.data.id}/attendees`, { token: facLogin.access_token });
    expect(attendees.status).toBe(200);
    const attItems = attendees.data?.items || attendees.data;
    expect(attItems.length).toBeGreaterThanOrEqual(1);

    const q = await apiRequest('/verification/queue', { token: facLogin.access_token });
    const evActivity = (q.data?.items || q.data).find((a) => a.event_id === ev.data.id);
    expect(evActivity).toBeTruthy();

    const approved = await apiRequest(`/verification/${evActivity.id}/decision`, {
      method: 'POST',
      token: facLogin.access_token,
      json: { decision: 'APPROVED', remarks: 'Symposium attendance verified' },
    });
    expect(approved.status).toBe(200);

    const analytics = await apiRequest('/analytics/overview', { token: adminLogin.access_token });
    expect(analytics.status).toBe(200);
    expect(analytics.data.department_breakdown.length).toBeGreaterThanOrEqual(10);
  });

  test('T4-S4: Disputed Submission Appeal & Bulk Faculty Triage (Reject -> Edit/Resubmit -> Bulk approve -> Audit & NAAC Reports)', async () => {
    const stuLogin = await loginApi(DEMO_ACCOUNTS.student.email, DEMO_ACCOUNTS.student.password);
    const facLogin = await loginApi(DEMO_ACCOUNTS.faculty.email, DEMO_ACCOUNTS.faculty.password);
    const adminLogin = await loginApi(DEMO_ACCOUNTS.admin.email, DEMO_ACCOUNTS.admin.password);

    const appealTitle = `S4 Appeal Activity ${uniqueSuffix()}`;
    const a1 = await submitActivityMultipart(
      stuLogin.access_token,
      { title: appealTitle, category: 'workshop', level: 'state', activity_date: '2025-11-10', organizer: 'Unclear Org' },
      { buffer: createValidPdfBuffer({ textLines: [`S4A_${uniqueSuffix()}`] }), filename: 's4a.pdf', mimeType: 'application/pdf' }
    );
    const rej = await apiRequest(`/verification/${a1.data.id}/decision`, {
      method: 'POST',
      token: facLogin.access_token,
      json: { decision: 'REJECTED', remarks: 'Specify official organizer name' },
    });
    expect(rej.status).toBe(200);

    const resub = await apiRequest(`/activities/${a1.data.id}/resubmit`, {
      method: 'POST',
      token: stuLogin.access_token,
      json: { organizer: 'IEEE Computer Society' },
    });
    expect(resub.status).toBe(200);
    expect(resub.data.status).toBe('PENDING');

    const a2 = await submitActivityMultipart(
      stuLogin.access_token,
      { title: `S4 Second Activity ${uniqueSuffix()}`, category: 'technical', level: 'college', activity_date: '2025-11-11', organizer: 'ACM' },
      { buffer: createValidPdfBuffer({ textLines: [`S4B_${uniqueSuffix()}`] }), filename: 's4b.pdf', mimeType: 'application/pdf' }
    );

    const bulk = await apiRequest('/verification/bulk-decision', {
      method: 'POST',
      token: facLogin.access_token,
      json: { activity_ids: [a1.data.id, a2.data.id], decision: 'APPROVED', remarks: 'Bulk triage verified' },
    });
    expect(bulk.status).toBe(200);

    const logs = await apiRequest('/audit-logs?page=1&page_size=20', { token: adminLogin.access_token });
    expect(logs.status).toBe(200);
    expect(logs.data.items.length).toBeGreaterThan(0);

    const csvRep = await apiRequest('/reports/generate', {
      method: 'POST',
      token: adminLogin.access_token,
      json: { academic_year: '2025-2026', format: 'csv' },
    });
    expect([200, 201]).toContain(csvRep.status);
    const csvDl = await apiRequest(`/reports/download/${encodeURIComponent(csvRep.data.filename)}`, {
      token: adminLogin.access_token,
    });
    expect(csvDl.status).toBe(200);
    expect(csvDl.text).toContain(appealTitle);

    const pdfRep = await apiRequest('/reports/generate', {
      method: 'POST',
      token: adminLogin.access_token,
      json: { academic_year: '2025-2026', format: 'pdf' },
    });
    expect([200, 201]).toContain(pdfRep.status);
    const pdfDl = await apiRequest(`/reports/download/${encodeURIComponent(pdfRep.data.filename)}`, {
      token: adminLogin.access_token,
      binary: true,
    });
    expect(pdfDl.status).toBe(200);
    expect(pdfDl.buffer.subarray(0, 4).toString('ascii')).toBe('%PDF');
  });

  test('T4-S5: Multi-Viewport Visual & Theme Audit Matrix (64 PNGs across 1440x900 & 375x812, Light & Dark, 16 views)', async ({ page }) => {
    test.setTimeout(300_000);
    // Ensure student1 has a generated portfolio so /verify/:token renders live verified data
    const stuLogin = await loginApi(DEMO_ACCOUNTS.student.email, DEMO_ACCOUNTS.student.password);
    const { mine } = await generateAndPollPortfolio(stuLogin.access_token);
    const verifyToken = mine.data.verification_token;

    const collectors = attachErrorCollectors(page);
    const viewports = [
      { name: 'desktop-1440x900', width: 1440, height: 900 },
      { name: 'mobile-375x812', width: 375, height: 812 },
    ];
    const themes = ['light', 'dark'];

    const studentRoutes = [
      { slug: '02-student-dashboard', href: '/student' },
      { slug: '03-student-add-activity', href: '/student/add-activity' },
      { slug: '04-student-my-activities', href: '/student/activities' },
      { slug: '05-student-portfolio', href: '/student/portfolio' },
      { slug: '06-student-qr-checkin', href: '/student/qr' },
    ];
    const facultyRoutes = [
      { slug: '07-faculty-review-queue', href: '/faculty' },
      { slug: '08-faculty-student-history', href: '/faculty/history' },
      { slug: '09-faculty-events', href: '/faculty/events' },
    ];
    const adminRoutes = [
      { slug: '10-admin-analytics', href: '/admin' },
      { slug: '11-admin-users', href: '/admin/users' },
      { slug: '12-admin-departments', href: '/admin/departments' },
      { slug: '13-admin-rules', href: '/admin/rules' },
      { slug: '14-admin-audit-logs', href: '/admin/audit' },
      { slug: '15-admin-reports', href: '/admin/reports' },
    ];

    const capturedFiles = [];

    for (const vp of viewports) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      const isDesktop = vp.width >= 768;

      for (const theme of themes) {
        // 01 Login
        await page.goto('/login', { waitUntil: 'domcontentloaded' });
        await page.waitForLoadState('networkidle').catch(() => {});
        await setThemeMode(page, theme);
        await assertMotionSettled(page);
        await assertCrispVectorLogo(page);
        if (theme === 'dark') await assertTrueBlackDarkMode(page);
        await assertNoHorizontalOverflow(page, `${vp.name}/${theme}/01-login`);
        capturedFiles.push(await captureAuditScreenshot(page, vp.name, theme, '01-login'));

        // Student routes (02..06)
        await loginViaUi(page, DEMO_ACCOUNTS.student.email, DEMO_ACCOUNTS.student.password, {
          expectHomeRoute: '/student',
        });
        await setThemeMode(page, theme);
        if (!isDesktop) {
          // Verify mobile drawer logo explicitly when drawer is open, then close cleanly before route captures
          const openBtn = page
            .locator('button[aria-label*="open navigation" i], button[aria-label*="menu" i]')
            .filter({ visible: true })
            .first();
          if ((await openBtn.count()) > 0) {
            await openBtn.click();
            const closeBtn = page
              .locator('button[aria-label*="close" i]')
              .filter({ visible: true })
              .first();
            await closeBtn.waitFor({ state: 'visible', timeout: 5_000 });
            await page.waitForTimeout(350);
            await assertCrispVectorLogo(page);
            if ((await closeBtn.count()) > 0) {
              await closeBtn.click();
              await closeBtn.waitFor({ state: 'hidden', timeout: 5_000 }).catch(() => {});
              await page.locator('div.fixed.inset-0.z-40').waitFor({ state: 'detached', timeout: 5_000 });
            }
          }
        }
        for (const r of studentRoutes) {
          await navigateSidebar(page, { href: r.href });
          await assertMotionSettled(page);
          if (isDesktop) await assertCrispVectorLogo(page);
          if (theme === 'dark') await assertTrueBlackDarkMode(page);
          await assertNoHorizontalOverflow(page, `${vp.name}/${theme}/${r.slug}`);
          capturedFiles.push(await captureAuditScreenshot(page, vp.name, theme, r.slug));
        }
        await logoutViaUi(page);

        // Faculty routes (07..09)
        await loginViaUi(page, DEMO_ACCOUNTS.faculty.email, DEMO_ACCOUNTS.faculty.password, {
          expectHomeRoute: '/faculty',
        });
        await setThemeMode(page, theme);
        for (const r of facultyRoutes) {
          await navigateSidebar(page, { href: r.href });
          await assertMotionSettled(page);
          if (isDesktop) await assertCrispVectorLogo(page);
          if (theme === 'dark') await assertTrueBlackDarkMode(page);
          await assertNoHorizontalOverflow(page, `${vp.name}/${theme}/${r.slug}`);
          capturedFiles.push(await captureAuditScreenshot(page, vp.name, theme, r.slug));
        }
        await logoutViaUi(page);

        // Admin routes (10..15)
        await loginViaUi(page, DEMO_ACCOUNTS.admin.email, DEMO_ACCOUNTS.admin.password, {
          expectHomeRoute: '/admin',
        });
        await setThemeMode(page, theme);
        for (const r of adminRoutes) {
          await navigateSidebar(page, { href: r.href });
          await assertMotionSettled(page);
          if (isDesktop) await assertCrispVectorLogo(page);
          if (theme === 'dark') await assertTrueBlackDarkMode(page);
          await assertNoHorizontalOverflow(page, `${vp.name}/${theme}/${r.slug}`);
          capturedFiles.push(await captureAuditScreenshot(page, vp.name, theme, r.slug));
        }
        await logoutViaUi(page);

        // 16 Public Verify
        await page.goto(`/verify/${verifyToken}`, { waitUntil: 'domcontentloaded' });
        await page.waitForLoadState('networkidle').catch(() => {});
        await setThemeMode(page, theme);
        await assertMotionSettled(page);
        await assertCrispVectorLogo(page);
        if (theme === 'dark') await assertTrueBlackDarkMode(page);
        await assertNoHorizontalOverflow(page, `${vp.name}/${theme}/16-public-verify`);
        capturedFiles.push(await captureAuditScreenshot(page, vp.name, theme, '16-public-verify'));
      }
    }

    expect(capturedFiles.length).toBe(64);
    for (const filePath of capturedFiles) {
      expect(fs.existsSync(filePath), `Missing screenshot ${filePath}`).toBe(true);
      expect(fs.statSync(filePath).size).toBeGreaterThan(1000);
    }
    expect(fs.existsSync(SCREENSHOTS_DIR)).toBe(true);
    collectors.assertClean('T4-S5 64-view visual matrix');
  });

  test('T4-S6: Resilient Offline-Redis & Windows-OCR Semester Burst (5 mixed uploads <1s, corrupt/oversized/duplicate)', async () => {
    const stuLogin = await loginApi(DEMO_ACCOUNTS.student.email, DEMO_ACCOUNTS.student.password);
    const uniquePdf = createValidPdfBuffer({
      textLines: ['Certificate of Merit', 'Student One', `S6 Burst ${uniqueSuffix()}`, '15 Nov 2025'],
    });

    // 1. Valid PDF
    const r1 = await submitActivityMultipart(
      stuLogin.access_token,
      { title: `S6 Valid PDF ${uniqueSuffix()}`, category: 'hackathon', level: 'national', activity_date: '2025-09-10', organizer: 'SIH' },
      { buffer: uniquePdf, filename: 's6_1.pdf', mimeType: 'application/pdf' }
    );
    expect(r1.status).toBe(201);
    expect(r1.elapsedMs).toBeLessThan(1000);

    // 2. Valid PNG (unique seed so SHA-256 never collides with T1-EF4-06)
    const r2 = await submitActivityMultipart(
      stuLogin.access_token,
      { title: `S6 Valid PNG ${uniqueSuffix()}`, category: 'cultural', level: 'college', activity_date: '2025-09-12', organizer: 'Fest' },
      { buffer: createValidPngBuffer({ width: 64, height: 64, seed: Date.now() }), filename: 's6_2.png', mimeType: 'image/png' }
    );
    expect(r2.status).toBe(201);
    expect(r2.elapsedMs).toBeLessThan(1000);
    expect(r2.data.status).not.toBe('FLAGGED');

    // 3. Corrupt PDF (accepted quickly, OCR records failed/unavailable gracefully)
    const r3 = await submitActivityMultipart(
      stuLogin.access_token,
      { title: `S6 Corrupt PDF ${uniqueSuffix()}`, category: 'other', level: 'college', activity_date: '2025-09-14', organizer: 'Org' },
      { buffer: createCorruptPdfBuffer(), filename: 's6_3.pdf', mimeType: 'application/pdf' }
    );
    expect(r3.status).toBe(201);
    expect(r3.elapsedMs).toBeLessThan(1000);

    // 4. Oversized file rejected synchronously with 400/413
    const r4 = await submitActivityMultipart(
      stuLogin.access_token,
      { title: `S6 Oversized ${uniqueSuffix()}`, category: 'technical', level: 'state', activity_date: '2025-09-16', organizer: 'Org' },
      { buffer: createOversizedBuffer(), filename: 's6_4.pdf', mimeType: 'application/pdf' }
    );
    expect([400, 413]).toContain(r4.status);

    // 5. Duplicate file flagged cleanly <1s
    const r5 = await submitActivityMultipart(
      stuLogin.access_token,
      { title: `S6 Duplicate ${uniqueSuffix()}`, category: 'hackathon', level: 'national', activity_date: '2025-09-10', organizer: 'SIH' },
      { buffer: uniquePdf, filename: 's6_5.pdf', mimeType: 'application/pdf' }
    );
    expect(r5.status).toBe(201);
    expect(r5.elapsedMs).toBeLessThan(1000);
    expect(r5.data.status).toBe('FLAGGED');

    // Poll terminal OCR states for all valid submissions
    for (const [id, expectedStatuses] of [
      [r1.data.id, ['done']],
      [r2.data.id, ['done', 'unavailable', 'failed']],
      [r3.data.id, ['failed', 'unavailable']],
    ]) {
      const settled = await pollUntil(
        () => apiRequest(`/activities/${id}`, { token: stuLogin.access_token }),
        (res) => res.ok && res.data?.ocr_result && res.data.ocr_result.status !== 'pending',
        { timeoutMs: 12_000, intervalMs: 250, label: `S6 OCR #${id}` }
      );
      expect(expectedStatuses).toContain(settled.data.ocr_result.status);
    }

    // Backend still healthy after burst
    const health = await apiRequest(`${getBackendBaseUrl()}/health`);
    expect(health.status).toBe(200);
    expect(health.data?.status).toBe('ok');
    expect(r5.ok).toBe(true);
    const meta = await apiRequest('/departments');
    expect(meta.status).toBe(200);
  });
});
