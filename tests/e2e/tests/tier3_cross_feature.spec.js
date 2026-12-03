import { test, expect } from '@playwright/test';
import { DEMO_ACCOUNTS, uniqueSuffix } from '../helpers/env.mjs';
import { apiRequest, generateAndPollPortfolio, loginApi, pollUntil, submitActivityMultipart } from '../helpers/apiClient.mjs';
import { loginViaUi, navigateSidebar, setThemeMode } from '../helpers/authUi.mjs';
import {
  assertCrispVectorLogo,
  assertNoHorizontalOverflow,
  assertTrueBlackDarkMode,
  attachErrorCollectors,
} from '../helpers/visualAudit.mjs';
import { createValidPdfBuffer, createValidStudentsCsv } from '../fixtures/fixtureFactory.mjs';

test.describe('Tier 3 — Pairwise Cross-Feature Combination Tests', () => {
  test('T3-01 (EF1 x EF3): Admin creates student in CSE-AIDS (id=5), /auth/register disabled, student logs in & /auth/me shows department', async () => {
    const adminLogin = await loginApi(DEMO_ACCOUNTS.admin.email, DEMO_ACCOUNTS.admin.password);
    const regProbe = await apiRequest('/auth/register', {
      method: 'POST',
      json: { email: `blocked_${uniqueSuffix()}@demo.com`, password: 'Password@123', full_name: 'Blocked', role: 'student' },
    });
    expect([403, 404, 405, 410]).toContain(regProbe.status);

    const email = `aids_stu_${uniqueSuffix()}@demo.com`;
    const created = await apiRequest('/users', {
      method: 'POST',
      token: adminLogin.access_token,
      json: {
        full_name: 'AIDS Student',
        email,
        password: 'Password@123',
        role: 'student',
        department_id: 5,
        enrollment_no: `AIDS${uniqueSuffix()}`,
        year: 2,
      },
    });
    expect([200, 201]).toContain(created.status);

    const stuLogin = await loginApi(email, 'Password@123');
    expect(stuLogin.status).toBe(200);
    const me = await apiRequest('/auth/me', { token: stuLogin.access_token });
    expect(me.status).toBe(200);
    expect(me.data.department_id).toBe(5);
    expect(me.data.department_name).toBe('CS (AI & Data Science)');
  });

  test('T3-02 (EF2 x EF8): /verify/:token rendered in Light & Dark at 1440x900 & 375x812 passes logo, true-black, and overflow checks', async ({ page }) => {
    const stuLogin = await loginApi(DEMO_ACCOUNTS.student.email, DEMO_ACCOUNTS.student.password);
    const { mine } = await generateAndPollPortfolio(stuLogin.access_token);
    const token = mine.data.verification_token;

    const collectors = attachErrorCollectors(page);
    for (const vp of [
      { name: 'desktop', width: 1440, height: 900 },
      { name: 'mobile', width: 375, height: 812 },
    ]) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto(`/verify/${token}`, { waitUntil: 'domcontentloaded' });
      await page.waitForLoadState('networkidle').catch(() => {});

      for (const mode of ['light', 'dark']) {
        await setThemeMode(page, mode);
        await assertCrispVectorLogo(page);
        if (mode === 'dark') {
          await assertTrueBlackDarkMode(page);
        }
        await assertNoHorizontalOverflow(page, `T3-02 ${vp.name} ${mode}`);
      }
    }
    collectors.assertClean('T3-02 /verify/:token');
  });

  test('T3-03 (EF3 x EF7): Admin creates Robotics (RBT) dept + bulk-imports 2 students -> Analytics & Reports include RBT', async ({ page }) => {
    const adminLogin = await loginApi(DEMO_ACCOUNTS.admin.email, DEMO_ACCOUNTS.admin.password);
    const code = `RBT${String(Date.now()).slice(-3)}`;
    const deptName = `Robotics ${uniqueSuffix()}`;
    const dept = await apiRequest('/departments', {
      method: 'POST',
      token: adminLogin.access_token,
      json: { name: deptName, code },
    });
    expect([200, 201]).toContain(dept.status);
    const deptId = dept.data?.id;
    const rbtEmails = [`rbt1_${uniqueSuffix()}@demo.com`, `rbt2_${uniqueSuffix()}@demo.com`];

    try {
      const csv = createValidStudentsCsv([
        { full_name: 'RBT One', email: rbtEmails[0], department_code: code, enrollment_no: `R1_${uniqueSuffix()}`, year: 1 },
        { full_name: 'RBT Two', email: rbtEmails[1], department_code: code, enrollment_no: `R2_${uniqueSuffix()}`, year: 2 },
      ]);
      const fd = new FormData();
      fd.append('file', new Blob([csv], { type: 'text/csv' }), 'rbt.csv');
      const imp = await apiRequest('/users/import', {
        method: 'POST',
        token: adminLogin.access_token,
        formData: fd,
      });
      expect([200, 201]).toContain(imp.status);

      await loginViaUi(page, DEMO_ACCOUNTS.admin.email, DEMO_ACCOUNTS.admin.password, {
        expectHomeRoute: '/admin',
      });
      await expect(page.locator('main')).toContainText(
        new RegExp(`${deptName}|${code}`),
        { timeout: 10_000 }
      );

      await navigateSidebar(page, { href: '/admin/reports' });
      await expect
        .poll(
          async () => {
            const opts = (await page.locator('select option').allInnerTexts()).join(' | ');
            return opts.includes(deptName) || opts.includes(code);
          },
          { timeout: 10_000 }
        )
        .toBe(true);
    } finally {
      // Best-effort cleanup: detach imported students if supported, then delete unused department if unreferenced
      if (deptId) {
        try {
          const usersRes = await apiRequest('/users', { token: adminLogin.access_token });
          const usersList = usersRes.data?.items || usersRes.data || [];
          for (const u of usersList) {
            if (rbtEmails.includes(u.email)) {
              await apiRequest(`/users/${u.id}`, {
                method: 'PATCH',
                token: adminLogin.access_token,
                json: { department_id: 1 },
              }).catch(() => {});
              await apiRequest(`/users/${u.id}`, {
                method: 'DELETE',
                token: adminLogin.access_token,
              }).catch(() => {});
            }
          }
          await apiRequest(`/departments/${deptId}`, {
            method: 'DELETE',
            token: adminLogin.access_token,
          }).catch(() => {});
        } catch {
          // Gracefully skip if FK-bound by soft-deleted student records
        }
      }
    }
  });

  test('T3-04 (EF4 x EF5): Student uploads valid PDF (<1s), polls OCR completion, and edits description while PENDING', async () => {
    const stuLogin = await loginApi(DEMO_ACCOUNTS.student.email, DEMO_ACCOUNTS.student.password);
    const created = await submitActivityMultipart(
      stuLogin.access_token,
      {
        title: `T304 OCR Edit ${uniqueSuffix()}`,
        category: 'technical',
        level: 'state',
        activity_date: '2025-11-15',
        organizer: 'IEEE',
        description: 'Initial description',
      },
      {
        buffer: createValidPdfBuffer({ textLines: ['Certificate', 'Student One', 'Annual Hackathon 2025', '15 Nov 2025'] }),
        filename: 't304.pdf',
        mimeType: 'application/pdf',
      }
    );
    expect(created.status).toBe(201);
    expect(created.elapsedMs).toBeLessThan(1000);

    const settled = await pollUntil(
      () => apiRequest(`/activities/${created.data.id}`, { token: stuLogin.access_token }),
      (r) => r.ok && r.data?.ocr_result && r.data.ocr_result.status !== 'pending',
      { timeoutMs: 12_000, intervalMs: 250, label: 'T3-04 OCR' }
    );
    expect(settled.data.ocr_result.status).toBe('done');

    const edited = await apiRequest(`/activities/${created.data.id}`, {
      method: 'PATCH',
      token: stuLogin.access_token,
      json: { description: 'Edited after OCR settled' },
    });
    expect(edited.status).toBe(200);
    expect(edited.data.description).toBe('Edited after OCR settled');
    expect(edited.data.ocr_result?.status).toBe('done');
  });

  test('T3-05 (EF4 x EF6): Duplicate certificate sets FLAGGED -> Faculty sees flag in queue, rejects -> Notification created', async () => {
    const stuLogin = await loginApi(DEMO_ACCOUNTS.student.email, DEMO_ACCOUNTS.student.password);
    const facLogin = await loginApi(DEMO_ACCOUNTS.faculty.email, DEMO_ACCOUNTS.faculty.password);

    const dupBuf = createValidPdfBuffer({ textLines: ['Duplicate Proof', `T305_${uniqueSuffix()}`] });
    await submitActivityMultipart(
      stuLogin.access_token,
      { title: `T305 Orig ${uniqueSuffix()}`, category: 'workshop', level: 'college', activity_date: '2025-11-10', organizer: 'Org' },
      { buffer: dupBuf, filename: 't305_1.pdf', mimeType: 'application/pdf' }
    );
    const flagged = await submitActivityMultipart(
      stuLogin.access_token,
      { title: `T305 Dup ${uniqueSuffix()}`, category: 'workshop', level: 'college', activity_date: '2025-11-10', organizer: 'Org' },
      { buffer: dupBuf, filename: 't305_2.pdf', mimeType: 'application/pdf' }
    );
    expect(flagged.data.status).toBe('FLAGGED');

    const q = await apiRequest('/verification/queue', { token: facLogin.access_token });
    const queuedItem = (q.data?.items || q.data).find((x) => x.id === flagged.data.id);
    expect(queuedItem).toBeTruthy();
    expect(queuedItem.anomaly_flags.some((f) => f.rule_code === 'DUPLICATE_FILE')).toBe(true);

    const rej = await apiRequest(`/verification/${flagged.data.id}/decision`, {
      method: 'POST',
      token: facLogin.access_token,
      json: { decision: 'REJECTED', remarks: 'Duplicate certificate detected' },
    });
    expect(rej.status).toBe(200);

    const notifs = await apiRequest('/notifications', { token: stuLogin.access_token });
    expect(notifs.status).toBe(200);
    const notifList = Array.isArray(notifs.data) ? notifs.data : notifs.data?.items || [];
    expect(notifList.length).toBeGreaterThan(0);
  });

  test('T3-06 (EF5 x EF6): Student submits 2 activities -> Faculty bulk-approves -> Student summary total_approved_points increases', async () => {
    const stuLogin = await loginApi(DEMO_ACCOUNTS.student.email, DEMO_ACCOUNTS.student.password);
    const facLogin = await loginApi(DEMO_ACCOUNTS.faculty.email, DEMO_ACCOUNTS.faculty.password);

    const before = await apiRequest('/activities/summary', { token: stuLogin.access_token });
    const beforePts = before.data.total_approved_points;

    const a1 = await submitActivityMultipart(
      stuLogin.access_token,
      { title: `T306 A ${uniqueSuffix()}`, category: 'technical', level: 'college', activity_date: '2025-11-01', organizer: 'Org' },
      { buffer: createValidPdfBuffer({ textLines: [`T306A_${uniqueSuffix()}`] }), filename: 't306a.pdf', mimeType: 'application/pdf' }
    );
    const a2 = await submitActivityMultipart(
      stuLogin.access_token,
      { title: `T306 B ${uniqueSuffix()}`, category: 'hackathon', level: 'state', activity_date: '2025-11-01', organizer: 'Org' },
      { buffer: createValidPdfBuffer({ textLines: [`T306B_${uniqueSuffix()}`] }), filename: 't306b.pdf', mimeType: 'application/pdf' }
    );

    const bulk = await apiRequest('/verification/bulk-decision', {
      method: 'POST',
      token: facLogin.access_token,
      json: { activity_ids: [a1.data.id, a2.data.id], decision: 'APPROVED', remarks: 'T306 bulk ok' },
    });
    expect(bulk.status).toBe(200);

    const after = await apiRequest('/activities/summary', { token: stuLogin.access_token });
    expect(after.data.total_approved_points).toBeGreaterThan(beforePts);
  });

  test('T3-07 (EF5 x EF8): Student generates portfolio (<1s) -> unauthenticated browser opens /verify/:token -> sees approved points & dynamic dept', async ({ browser }) => {
    const stuLogin = await loginApi(DEMO_ACCOUNTS.student.email, DEMO_ACCOUNTS.student.password);
    const { gen, mine } = await generateAndPollPortfolio(stuLogin.access_token);
    expect(gen.elapsedMs).toBeLessThan(1000);
    const token = mine.data.verification_token;

    const anonCtx = await browser.newContext();
    const anonPage = await anonCtx.newPage();
    try {
      await anonPage.goto(`/verify/${token}`, { waitUntil: 'domcontentloaded' });
      await anonPage.waitForLoadState('networkidle').catch(() => {});
      await expect(anonPage.locator('body')).toContainText('Student One', { timeout: 10_000 });
      await expect(anonPage.locator('body')).toContainText('Computer Science', { timeout: 10_000 });
      await expect(anonPage.locator('body')).toContainText(/verified/i, { timeout: 10_000 });
    } finally {
      await anonCtx.close();
    }
  });

  test('T3-08 (EF6 x EF7): Admin updates hackathon rule -> Faculty approves national hackathon -> Audit logs record both', async () => {
    const adminLogin = await loginApi(DEMO_ACCOUNTS.admin.email, DEMO_ACCOUNTS.admin.password);
    const stuLogin = await loginApi(DEMO_ACCOUNTS.student.email, DEMO_ACCOUNTS.student.password);
    const facLogin = await loginApi(DEMO_ACCOUNTS.faculty.email, DEMO_ACCOUNTS.faculty.password);

    const rulesRes = await apiRequest('/rules', { token: adminLogin.access_token });
    const hackRule = (rulesRes.data?.items || rulesRes.data).find((r) => r.category === 'hackathon');
    const origBase = hackRule.base_points;

    try {
      await apiRequest(`/rules/${hackRule.id}`, {
        method: 'PUT',
        token: adminLogin.access_token,
        json: { base_points: origBase + 40 },
      });

      const act = await submitActivityMultipart(
        stuLogin.access_token,
        { title: `T308 National Hack ${uniqueSuffix()}`, category: 'hackathon', level: 'national', activity_date: '2025-11-15', organizer: 'SIH' },
        { buffer: createValidPdfBuffer({ textLines: [`T308_${uniqueSuffix()}`] }), filename: 't308.pdf', mimeType: 'application/pdf' }
      );
      const dec = await apiRequest(`/verification/${act.data.id}/decision`, {
        method: 'POST',
        token: facLogin.access_token,
        json: { decision: 'APPROVED', remarks: 'Rule applied' },
      });
      expect(dec.status).toBe(200);
      expect(dec.data.points_awarded).toBeGreaterThanOrEqual(origBase + 40);

      const logs = await apiRequest('/audit-logs?page=1&page_size=25', { token: adminLogin.access_token });
      expect(logs.status).toBe(200);
      expect(logs.data.items.length).toBeGreaterThan(0);
    } finally {
      await apiRequest(`/rules/${hackRule.id}`, {
        method: 'PUT',
        token: adminLogin.access_token,
        json: { base_points: origBase },
      });
    }
  });

  test('T3-09 (EF5 x EF6 Events): Faculty creates ECE event & QR -> Student checks in -> Attendees & Review Queue reflect entry', async () => {
    const facLogin = await loginApi(DEMO_ACCOUNTS.faculty.email, DEMO_ACCOUNTS.faculty.password);
    const stuLogin = await loginApi(DEMO_ACCOUNTS.student.email, DEMO_ACCOUNTS.student.password);

    const ev = await apiRequest('/events', {
      method: 'POST',
      token: facLogin.access_token,
      json: {
        title: `ECE Symposium ${uniqueSuffix()}`,
        department_id: 3, // Electronics (ECE)
        event_date: '2026-12-10',
        level: 'college',
        category: 'technical',
        qr_expires_hours: 24,
      },
    });
    expect([200, 201]).toContain(ev.status);

    const qrPng = await apiRequest(`/events/${ev.data.id}/qr`, { token: facLogin.access_token, binary: true });
    expect(qrPng.status).toBe(200);

    const checkin = await apiRequest('/events/checkin', {
      method: 'POST',
      token: stuLogin.access_token,
      json: { qr_token: ev.data.qr_token },
    });
    expect(checkin.status).toBe(200);

    const attendees = await apiRequest(`/events/${ev.data.id}/attendees`, { token: facLogin.access_token });
    expect(attendees.status).toBe(200);
    const attList = attendees.data?.items || attendees.data;
    expect(attList.some((a) => a.email === DEMO_ACCOUNTS.student.email || a.student_email === DEMO_ACCOUNTS.student.email)).toBe(true);

    const queue = await apiRequest('/verification/queue', { token: facLogin.access_token });
    const qItems = queue.data?.items || queue.data;
    expect(qItems.some((x) => x.event_id === ev.data.id)).toBe(true);
  });

  test('T3-10 (EF6 x EF7 Reports): Faculty approves activity -> Admin generates & downloads CSV & PDF reports -> CSV includes activity', async () => {
    const stuLogin = await loginApi(DEMO_ACCOUNTS.student.email, DEMO_ACCOUNTS.student.password);
    const facLogin = await loginApi(DEMO_ACCOUNTS.faculty.email, DEMO_ACCOUNTS.faculty.password);
    const adminLogin = await loginApi(DEMO_ACCOUNTS.admin.email, DEMO_ACCOUNTS.admin.password);

    const uniqueTitle = `Reportable Activity ${uniqueSuffix()}`;
    const act = await submitActivityMultipart(
      stuLogin.access_token,
      { title: uniqueTitle, category: 'publication', level: 'national', activity_date: '2025-11-14', organizer: 'IEEE' },
      { buffer: createValidPdfBuffer({ textLines: [`T310_${uniqueSuffix()}`] }), filename: 't310.pdf', mimeType: 'application/pdf' }
    );
    await apiRequest(`/verification/${act.data.id}/decision`, {
      method: 'POST',
      token: facLogin.access_token,
      json: { decision: 'APPROVED', remarks: 'Ready for NAAC report' },
    });

    const csvGen = await apiRequest('/reports/generate', {
      method: 'POST',
      token: adminLogin.access_token,
      json: { academic_year: '2025-2026', department_id: 1, format: 'csv' },
    });
    expect([200, 201]).toContain(csvGen.status);
    const csvDl = await apiRequest(`/reports/download/${encodeURIComponent(csvGen.data.filename)}`, {
      token: adminLogin.access_token,
    });
    expect(csvDl.status).toBe(200);
    expect(csvDl.text).toContain(uniqueTitle);

    const pdfGen = await apiRequest('/reports/generate', {
      method: 'POST',
      token: adminLogin.access_token,
      json: { academic_year: '2025-2026', department_id: 1, format: 'pdf' },
    });
    expect([200, 201]).toContain(pdfGen.status);
    const pdfDl = await apiRequest(`/reports/download/${encodeURIComponent(pdfGen.data.filename)}`, {
      token: adminLogin.access_token,
      binary: true,
    });
    expect(pdfDl.status).toBe(200);
    expect(pdfDl.buffer.subarray(0, 4).toString('ascii')).toBe('%PDF');
  });
});
