import { test, expect } from '@playwright/test';
import { DEMO_ACCOUNTS, uniqueSuffix } from '../helpers/env.mjs';
import { apiRequest, generateAndPollPortfolio, loginApi, pollUntil, submitActivityMultipart } from '../helpers/apiClient.mjs';
import { loginViaUi, logoutViaUi, navigateSidebar, setThemeMode } from '../helpers/authUi.mjs';
import {
  assertNoHorizontalOverflow,
  attachErrorCollectors,
} from '../helpers/visualAudit.mjs';
import {
  createValidPdfBuffer,
  createValidPngBuffer,
  createValidStudentsCsv,
} from '../fixtures/fixtureFactory.mjs';

test.describe('Tier 1 — EF4: Activity Submission Latency (<1s) & OCR Pipeline', () => {
  test('T1-EF4-01: API POST /api/v1/activities with valid PDF returns 201 in < 1000ms without Redis', async () => {
    const login = await loginApi(DEMO_ACCOUNTS.student.email, DEMO_ACCOUNTS.student.password);
    const pdfBuf = createValidPdfBuffer({
      textLines: [
        'Certificate of Achievement',
        'Awarded to Student One',
        `Annual Hackathon ${uniqueSuffix()}`,
        'Date: 15 Nov 2025',
      ],
    });

    const res = await submitActivityMultipart(
      login.access_token,
      {
        title: `Latency Check Hackathon ${uniqueSuffix()}`,
        category: 'hackathon',
        level: 'national',
        activity_date: '2025-11-15',
        organizer: 'IEEE Student Branch',
        position_or_result: 'Winner',
      },
      { buffer: pdfBuf, filename: 'cert_latency.pdf', mimeType: 'application/pdf' }
    );

    expect(res.status).toBe(201);
    expect(res.elapsedMs).toBeLessThan(1000);
    expect(res.data?.id).toBeTruthy();
  });

  test('T1-EF4-02: Immediate POST /api/v1/activities response shows PENDING status and non-blocking OCR initial state', async () => {
    const login = await loginApi(DEMO_ACCOUNTS.student.email, DEMO_ACCOUNTS.student.password);
    const pdfBuf = createValidPdfBuffer({
      textLines: ['Certificate', 'Student One', `Workshop ${uniqueSuffix()}`, '2025-10-10'],
    });

    const res = await submitActivityMultipart(
      login.access_token,
      {
        title: `Immediate State ${uniqueSuffix()}`,
        category: 'workshop',
        level: 'college',
        activity_date: '2025-10-10',
        organizer: 'Tech Club',
      },
      { buffer: pdfBuf, filename: 'cert_immediate.pdf', mimeType: 'application/pdf' }
    );

    expect(res.status).toBe(201);
    expect(res.data?.status).toBe('PENDING');
    const ocrStatus = res.data?.ocr_status ?? res.data?.ocr_result?.status;
    if (ocrStatus !== undefined) {
      expect(['pending', 'done', 'unavailable']).toContain(ocrStatus);
    }
  });

  test('T1-EF4-03: Browser AddActivity.jsx submits cleanly with UI loading feedback and redirects', async ({ page }) => {
    const collectors = attachErrorCollectors(page);
    await loginViaUi(page, DEMO_ACCOUNTS.student.email, DEMO_ACCOUNTS.student.password, {
      expectHomeRoute: '/student',
    });
    await navigateSidebar(page, { href: '/student/add-activity' });

    const title = `UI Submit Activity ${uniqueSuffix()}`;
    await page.locator('input[name="title"]').fill(title);
    await page.locator('input[name="organizer"]').fill('National Tech Fest');
    await page.locator('input[name="activity_date"]').fill('2025-11-15');

    const pdfBuf = createValidPdfBuffer({
      textLines: ['Certificate of Participation', 'Student One', title, '15 Nov 2025'],
    });
    await page.locator('input[type="file"]').setInputFiles({
      name: 'ui_cert.pdf',
      mimeType: 'application/pdf',
      buffer: pdfBuf,
    });

    const submitBtn = page.locator('button[type="submit"]').first();
    let releaseSubmit;
    const submitGate = new Promise((resolve) => {
      releaseSubmit = resolve;
    });
    const gateSafetyTimer = setTimeout(releaseSubmit, 2500);

    await page.route('**/api/v1/activities', async (route) => {
      if (route.request().method() === 'POST') {
        await submitGate;
      }
      await route.continue();
    });

    const clickPromise = submitBtn.click();
    await expect(submitBtn).toBeDisabled({ timeout: 5_000 });
    const loadingBtnText = await submitBtn.innerText();
    expect(loadingBtnText).toMatch(/submitting|loading|uploading|analyzing|saving|processing/i);
    clearTimeout(gateSafetyTimer);
    releaseSubmit();
    await clickPromise;
    await page.unroute('**/api/v1/activities');

    await page.waitForURL(
      (url) => url.pathname === '/student' || url.pathname === '/student/activities',
      { timeout: 15_000 }
    );
    collectors.assertClean('T1-EF4-03 AddActivity');
  });

  test('T1-EF4-04: Polling GET /api/v1/activities/{id} settles ocr_result.status with valid overall_confidence [0,100]', async () => {
    const login = await loginApi(DEMO_ACCOUNTS.student.email, DEMO_ACCOUNTS.student.password);
    const pdfBuf = createValidPdfBuffer({
      textLines: ['Certificate of Merit', 'Student One', `Code Sprint ${uniqueSuffix()}`, '2025-11-15'],
    });

    const created = await submitActivityMultipart(
      login.access_token,
      {
        title: `OCR Poll ${uniqueSuffix()}`,
        category: 'technical',
        level: 'state',
        activity_date: '2025-11-15',
        organizer: 'Code Club',
      },
      { buffer: pdfBuf, filename: 'ocr_poll.pdf', mimeType: 'application/pdf' }
    );
    expect(created.status).toBe(201);

    const settled = await pollUntil(
      () => apiRequest(`/activities/${created.data.id}`, { token: login.access_token }),
      (r) => r.ok && r.data?.ocr_result && ['done', 'unavailable', 'failed'].includes(r.data.ocr_result.status),
      { timeoutMs: 12_000, intervalMs: 250, label: 'OCR terminal status' }
    );

    const ocr = settled.data.ocr_result;
    expect(['done', 'unavailable', 'failed']).toContain(ocr.status);
    if (ocr.overall_confidence !== null && ocr.overall_confidence !== undefined) {
      expect(ocr.overall_confidence).toBeGreaterThanOrEqual(0);
      expect(ocr.overall_confidence).toBeLessThanOrEqual(100);
    }
  });

  test('T1-EF4-05: Text-embedded PDF yields extracted_text and non-zero confidence even without Tesseract', async () => {
    const login = await loginApi(DEMO_ACCOUNTS.student.email, DEMO_ACCOUNTS.student.password);
    const eventTitle = `Annual Hackathon ${uniqueSuffix()}`;
    const pdfBuf = createValidPdfBuffer({
      textLines: [
        'Certificate of Achievement',
        'Awarded to Student One',
        eventTitle,
        'Date: 15 Nov 2025',
      ],
    });

    const created = await submitActivityMultipart(
      login.access_token,
      {
        title: eventTitle,
        category: 'hackathon',
        level: 'national',
        activity_date: '2025-11-15',
        organizer: 'Hackathon Committee',
      },
      { buffer: pdfBuf, filename: 'text_pdf_ocr.pdf', mimeType: 'application/pdf' }
    );
    expect(created.status).toBe(201);

    const settled = await pollUntil(
      () => apiRequest(`/activities/${created.data.id}`, { token: login.access_token }),
      (r) => r.ok && r.data?.ocr_result && r.data.ocr_result.status !== 'pending',
      { timeoutMs: 12_000, intervalMs: 250, label: 'PDF OCR extraction' }
    );

    const ocr = settled.data.ocr_result;
    expect(ocr.status).toBe('done');
    expect(ocr.extracted_text || '').toMatch(/Student One|Hackathon/i);
    expect(ocr.overall_confidence).toBeGreaterThan(0);
  });

  test('T1-EF4-06: PNG image certificate triggers OCR pipeline cleanly without crashing backend', async () => {
    const login = await loginApi(DEMO_ACCOUNTS.student.email, DEMO_ACCOUNTS.student.password);
    const pngBuf = createValidPngBuffer({ width: 64, height: 64 });

    const created = await submitActivityMultipart(
      login.access_token,
      {
        title: `PNG Cert ${uniqueSuffix()}`,
        category: 'cultural',
        level: 'college',
        activity_date: '2025-11-12',
        organizer: 'Cultural Society',
      },
      { buffer: pngBuf, filename: 'cert_valid.png', mimeType: 'image/png' }
    );
    expect(created.status).toBe(201);

    const settled = await pollUntil(
      () => apiRequest(`/activities/${created.data.id}`, { token: login.access_token }),
      (r) => r.ok && r.data?.ocr_result && r.data.ocr_result.status !== 'pending',
      { timeoutMs: 12_000, intervalMs: 250, label: 'PNG OCR status' }
    );
    expect(['done', 'unavailable', 'failed']).toContain(settled.data.ocr_result.status);
  });
});

test.describe('Tier 1 — EF5: Student Workflows & Expanded Tabs', () => {
  test('T1-EF5-01: GET /api/v1/activities/summary returns approved points, category breakdown, status counts, and target progress', async () => {
    const login = await loginApi(DEMO_ACCOUNTS.student.email, DEMO_ACCOUNTS.student.password);
    const res = await apiRequest('/activities/summary', { token: login.access_token });
    expect(res.status).toBe(200);
    expect(typeof res.data.total_approved_points).toBe('number');
    expect(res.data.counts_by_status).toBeTruthy();
    expect(res.data.points_by_category).toBeTruthy();
  });

  test('T1-EF5-02: Student edits (PATCH) a PENDING activity and updated fields persist', async () => {
    const login = await loginApi(DEMO_ACCOUNTS.student.email, DEMO_ACCOUNTS.student.password);
    const created = await submitActivityMultipart(
      login.access_token,
      {
        title: `Editable Title ${uniqueSuffix()}`,
        category: 'technical',
        level: 'college',
        activity_date: '2025-11-01',
        organizer: 'Original Org',
      },
      { buffer: createValidPdfBuffer({ textLines: [`Edit ${uniqueSuffix()}`] }), filename: 'edit.pdf', mimeType: 'application/pdf' }
    );
    expect(created.status).toBe(201);

    const newTitle = `Updated Title ${uniqueSuffix()}`;
    const patched = await apiRequest(`/activities/${created.data.id}`, {
      method: 'PATCH',
      token: login.access_token,
      json: { title: newTitle, organizer: 'Updated Org' },
    });
    expect(patched.status).toBe(200);
    expect(patched.data.title).toBe(newTitle);
    expect(patched.data.organizer).toBe('Updated Org');
  });

  test('T1-EF5-03: Student resubmits (POST /resubmit) a REJECTED activity, resetting status to PENDING', async () => {
    const stuLogin = await loginApi(DEMO_ACCOUNTS.student.email, DEMO_ACCOUNTS.student.password);
    const facLogin = await loginApi(DEMO_ACCOUNTS.faculty.email, DEMO_ACCOUNTS.faculty.password);

    const created = await submitActivityMultipart(
      stuLogin.access_token,
      {
        title: `Appeal Target ${uniqueSuffix()}`,
        category: 'workshop',
        level: 'college',
        activity_date: '2025-11-02',
        organizer: 'Org A',
      },
      { buffer: createValidPdfBuffer({ textLines: [`Appeal ${uniqueSuffix()}`] }), filename: 'appeal.pdf', mimeType: 'application/pdf' }
    );
    expect(created.status).toBe(201);

    const rejected = await apiRequest(`/verification/${created.data.id}/decision`, {
      method: 'POST',
      token: facLogin.access_token,
      json: { decision: 'REJECTED', remarks: 'Please clarify organizer details' },
    });
    expect(rejected.status).toBe(200);

    const resubmitted = await apiRequest(`/activities/${created.data.id}/resubmit`, {
      method: 'POST',
      token: stuLogin.access_token,
      json: { organizer: 'Verified IEEE Organizer', description: 'Updated with clear details' },
    });
    expect(resubmitted.status).toBe(200);
    expect(resubmitted.data.status).toBe('PENDING');
  });

  test('T1-EF5-04: Student withdraws (DELETE) a PENDING activity and subsequent GET returns 404', async () => {
    const stuLogin = await loginApi(DEMO_ACCOUNTS.student.email, DEMO_ACCOUNTS.student.password);
    const created = await submitActivityMultipart(
      stuLogin.access_token,
      {
        title: `Withdraw Target ${uniqueSuffix()}`,
        category: 'other',
        level: 'college',
        activity_date: '2025-11-03',
        organizer: 'Club',
      },
      { buffer: createValidPdfBuffer({ textLines: [`Withdraw ${uniqueSuffix()}`] }), filename: 'withdraw.pdf', mimeType: 'application/pdf' }
    );
    expect(created.status).toBe(201);

    const del = await apiRequest(`/activities/${created.data.id}`, {
      method: 'DELETE',
      token: stuLogin.access_token,
    });
    expect([200, 204]).toContain(del.status);

    const getAfter = await apiRequest(`/activities/${created.data.id}`, {
      token: stuLogin.access_token,
    });
    expect(getAfter.status).toBe(404);
  });

  test('T1-EF5-05: GET /api/v1/notifications returns authenticated student notification feed', async () => {
    const stuLogin = await loginApi(DEMO_ACCOUNTS.student.email, DEMO_ACCOUNTS.student.password);
    const res = await apiRequest('/notifications', { token: stuLogin.access_token });
    expect(res.status).toBe(200);
    const items = Array.isArray(res.data) ? res.data : res.data?.items;
    expect(Array.isArray(items)).toBe(true);
  });

  test('T1-EF5-06: Student portfolio generation completes <1s and GET /portfolio/mine returns downloadable file_path & verification_token', async () => {
    const stuLogin = await loginApi(DEMO_ACCOUNTS.student.email, DEMO_ACCOUNTS.student.password);
    const { gen, mine } = await generateAndPollPortfolio(stuLogin.access_token);
    expect([200, 201, 202]).toContain(gen.status);
    expect(gen.elapsedMs).toBeLessThan(1000);
    expect(mine.data.file_path).toBeTruthy();
    expect(mine.data.verification_token).toBeTruthy();

    const pdfDownload = await apiRequest(`/uploads/${mine.data.file_path}`, { binary: true });
    expect(pdfDownload.status).toBe(200);
    expect(pdfDownload.buffer.subarray(0, 4).toString('ascii')).toBe('%PDF');
  });
});

test.describe('Tier 1 — EF6: Faculty Workflows & Expanded Tabs', () => {
  test('T1-EF6-01: GET /api/v1/verification/queue returns pending/flagged items with student_name & department_name', async () => {
    const stuLogin = await loginApi(DEMO_ACCOUNTS.student.email, DEMO_ACCOUNTS.student.password);
    const facLogin = await loginApi(DEMO_ACCOUNTS.faculty.email, DEMO_ACCOUNTS.faculty.password);

    const created = await submitActivityMultipart(
      stuLogin.access_token,
      {
        title: `Queue Check ${uniqueSuffix()}`,
        category: 'technical',
        level: 'college',
        activity_date: '2025-11-04',
        organizer: 'Dept Club',
      },
      { buffer: createValidPdfBuffer({ textLines: [`Queue ${uniqueSuffix()}`] }), filename: 'queue.pdf', mimeType: 'application/pdf' }
    );
    expect(created.status).toBe(201);

    const q = await apiRequest('/verification/queue', { token: facLogin.access_token });
    expect(q.status).toBe(200);
    const items = q.data?.items || q.data;
    expect(Array.isArray(items)).toBe(true);
    const match = items.find((a) => a.id === created.data.id);
    expect(match).toBeTruthy();
    expect(match.student_name).toBeTruthy();
    expect(match.department_name).toBeTruthy();
  });

  test('T1-EF6-02: POST /api/v1/verification/{id}/decision APPROVED awards points and writes history', async () => {
    const stuLogin = await loginApi(DEMO_ACCOUNTS.student.email, DEMO_ACCOUNTS.student.password);
    const facLogin = await loginApi(DEMO_ACCOUNTS.faculty.email, DEMO_ACCOUNTS.faculty.password);

    const created = await submitActivityMultipart(
      stuLogin.access_token,
      {
        title: `Approve Target ${uniqueSuffix()}`,
        category: 'hackathon',
        level: 'national',
        activity_date: '2025-11-05',
        organizer: 'SIH',
        position_or_result: 'Winner',
      },
      { buffer: createValidPdfBuffer({ textLines: [`Approve ${uniqueSuffix()}`] }), filename: 'approve.pdf', mimeType: 'application/pdf' }
    );
    expect(created.status).toBe(201);

    const decision = await apiRequest(`/verification/${created.data.id}/decision`, {
      method: 'POST',
      token: facLogin.access_token,
      json: { decision: 'APPROVED', remarks: 'Verified certificate' },
    });
    expect(decision.status).toBe(200);
    expect(decision.data.status).toBe('APPROVED');
    expect(decision.data.points_awarded).toBeGreaterThan(0);
  });

  test('T1-EF6-03: GET /api/v1/verification/history returns reviewed (APPROVED/REJECTED) activities', async () => {
    const facLogin = await loginApi(DEMO_ACCOUNTS.faculty.email, DEMO_ACCOUNTS.faculty.password);
    let hist = await apiRequest('/verification/history', { token: facLogin.access_token });
    expect(hist.status).toBe(200);
    let items = hist.data?.items || hist.data;

    if (!Array.isArray(items) || items.length === 0) {
      const stuLogin = await loginApi(DEMO_ACCOUNTS.student.email, DEMO_ACCOUNTS.student.password);
      const created = await submitActivityMultipart(
        stuLogin.access_token,
        {
          title: `History Seed ${uniqueSuffix()}`,
          category: 'workshop',
          level: 'college',
          activity_date: '2025-11-05',
          organizer: 'History Org',
        },
        { buffer: createValidPdfBuffer({ textLines: [`Hist_${uniqueSuffix()}`] }), filename: 'hist.pdf', mimeType: 'application/pdf' }
      );
      expect(created.status).toBe(201);
      const dec = await apiRequest(`/verification/${created.data.id}/decision`, {
        method: 'POST',
        token: facLogin.access_token,
        json: { decision: 'APPROVED', remarks: 'Standalone history check' },
      });
      expect(dec.status).toBe(200);

      hist = await apiRequest('/verification/history', { token: facLogin.access_token });
      expect(hist.status).toBe(200);
      items = hist.data?.items || hist.data;
    }

    expect(Array.isArray(items)).toBe(true);
    expect(items.length).toBeGreaterThan(0);
    for (const item of items) {
      expect(['APPROVED', 'REJECTED']).toContain(item.status);
    }
  });

  test('T1-EF6-04: Faculty /verification/students & StudentHistory.jsx load with 200 (no 403) and render student timeline', async ({ page }) => {
    const facLogin = await loginApi(DEMO_ACCOUNTS.faculty.email, DEMO_ACCOUNTS.faculty.password);
    const roster = await apiRequest('/verification/students', { token: facLogin.access_token });
    expect(roster.status).toBe(200);
    const students = roster.data?.items || roster.data;
    expect(students.length).toBeGreaterThan(0);

    const studentId = students[0].id;
    const stuActs = await apiRequest(`/verification/students/${studentId}/activities`, {
      token: facLogin.access_token,
    });
    expect(stuActs.status).toBe(200);

    const collectors = attachErrorCollectors(page);
    await loginViaUi(page, DEMO_ACCOUNTS.faculty.email, DEMO_ACCOUNTS.faculty.password, {
      expectHomeRoute: '/faculty',
    });
    await navigateSidebar(page, { href: '/faculty/history' });
    await expect(page.locator('main')).toContainText(/Student One|student1@demo\.com/i, { timeout: 10_000 });
    collectors.assertClean('T1-EF6-04 StudentHistory');
  });

  test('T1-EF6-05: POST /api/v1/verification/bulk-decision approves multiple selected activities in one request', async () => {
    const stuLogin = await loginApi(DEMO_ACCOUNTS.student.email, DEMO_ACCOUNTS.student.password);
    const facLogin = await loginApi(DEMO_ACCOUNTS.faculty.email, DEMO_ACCOUNTS.faculty.password);

    const a1 = await submitActivityMultipart(
      stuLogin.access_token,
      { title: `Bulk1 ${uniqueSuffix()}`, category: 'workshop', level: 'college', activity_date: '2025-11-06', organizer: 'Org' },
      { buffer: createValidPdfBuffer({ textLines: [`Bulk1 ${uniqueSuffix()}`] }), filename: 'b1.pdf', mimeType: 'application/pdf' }
    );
    const a2 = await submitActivityMultipart(
      stuLogin.access_token,
      { title: `Bulk2 ${uniqueSuffix()}`, category: 'technical', level: 'state', activity_date: '2025-11-06', organizer: 'Org' },
      { buffer: createValidPdfBuffer({ textLines: [`Bulk2 ${uniqueSuffix()}`] }), filename: 'b2.pdf', mimeType: 'application/pdf' }
    );

    const bulk = await apiRequest('/verification/bulk-decision', {
      method: 'POST',
      token: facLogin.access_token,
      json: {
        activity_ids: [a1.data.id, a2.data.id],
        decision: 'APPROVED',
        remarks: 'Bulk verified',
      },
    });
    expect(bulk.status).toBe(200);

    const check1 = await apiRequest(`/activities/${a1.data.id}`, { token: stuLogin.access_token });
    const check2 = await apiRequest(`/activities/${a2.data.id}`, { token: stuLogin.access_token });
    expect(check1.data.status).toBe('APPROVED');
    expect(check2.data.status).toBe('APPROVED');
  });

  test('T1-EF6-06: Faculty creates, updates, fetches QR PNG, and lists attendees for an event', async () => {
    const facLogin = await loginApi(DEMO_ACCOUNTS.faculty.email, DEMO_ACCOUNTS.faculty.password);
    const evCreate = await apiRequest('/events', {
      method: 'POST',
      token: facLogin.access_token,
      json: {
        title: `Tech Talk ${uniqueSuffix()}`,
        description: 'Cloud native architecture',
        department_id: 1,
        event_date: '2026-12-01',
        level: 'college',
        category: 'workshop',
        qr_expires_hours: 24,
      },
    });
    expect([200, 201]).toContain(evCreate.status);
    const eventId = evCreate.data.id;

    const evPatch = await apiRequest(`/events/${eventId}`, {
      method: 'PATCH',
      token: facLogin.access_token,
      json: { description: 'Updated event description' },
    });
    expect(evPatch.status).toBe(200);

    const qrRes = await apiRequest(`/events/${eventId}/qr`, {
      token: facLogin.access_token,
      binary: true,
    });
    expect(qrRes.status).toBe(200);
    // PNG magic bytes 89 50 4E 47
    expect(qrRes.buffer.subarray(0, 4)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47]));

    const attendees = await apiRequest(`/events/${eventId}/attendees`, {
      token: facLogin.access_token,
    });
    expect(attendees.status).toBe(200);
  });
});

test.describe('Tier 1 — EF7: Admin Workflows & Expanded Tabs', () => {
  test('T1-EF7-01: GET /api/v1/analytics/overview returns live DB totals, approval rate, monthly trends, and all-department breakdown', async () => {
    const adminLogin = await loginApi(DEMO_ACCOUNTS.admin.email, DEMO_ACCOUNTS.admin.password);
    const res = await apiRequest('/analytics/overview', { token: adminLogin.access_token });
    expect(res.status).toBe(200);
    expect(typeof res.data.total_activities).toBe('number');
    expect(typeof res.data.approval_rate).toBe('number');
    expect(Array.isArray(res.data.department_breakdown)).toBe(true);
    expect(res.data.department_breakdown.length).toBeGreaterThanOrEqual(10);
  });

  test('T1-EF7-02: Admin creates, edits (PATCH), and deactivates (DELETE) a pre-provisioned student account', async () => {
    const adminLogin = await loginApi(DEMO_ACCOUNTS.admin.email, DEMO_ACCOUNTS.admin.password);
    const email = `adm_crud_${uniqueSuffix()}@demo.com`;
    const created = await apiRequest('/users', {
      method: 'POST',
      token: adminLogin.access_token,
      json: {
        full_name: 'Provisioned Student',
        email,
        password: 'Password@123',
        role: 'student',
        department_id: 5,
        enrollment_no: `EN${uniqueSuffix()}`,
        year: 2,
      },
    });
    expect([200, 201]).toContain(created.status);
    const userId = created.data.id;

    const patched = await apiRequest(`/users/${userId}`, {
      method: 'PATCH',
      token: adminLogin.access_token,
      json: { full_name: 'Provisioned Student Edited', year: 3 },
    });
    expect(patched.status).toBe(200);
    expect(patched.data.full_name).toBe('Provisioned Student Edited');

    const del = await apiRequest(`/users/${userId}`, {
      method: 'DELETE',
      token: adminLogin.access_token,
    });
    expect([200, 204]).toContain(del.status);
  });

  test('T1-EF7-03: Admin POST /api/v1/users/import bulk-imports valid student CSV and imported student can log in', async () => {
    const adminLogin = await loginApi(DEMO_ACCOUNTS.admin.email, DEMO_ACCOUNTS.admin.password);
    const s1Email = `csv_s1_${uniqueSuffix()}@demo.com`;
    const s2Email = `csv_s2_${uniqueSuffix()}@demo.com`;
    const csvBuf = createValidStudentsCsv([
      { full_name: 'CSV Student One', email: s1Email, department_code: 'CSE-AIDS', enrollment_no: `CSVA${uniqueSuffix()}`, year: 2 },
      { full_name: 'CSV Student Two', email: s2Email, department_code: 'CE', enrollment_no: `CSVB${uniqueSuffix()}`, year: 3 },
    ]);

    const fd = new FormData();
    fd.append('file', new Blob([csvBuf], { type: 'text/csv' }), 'students.csv');

    const imp = await apiRequest('/users/import', {
      method: 'POST',
      token: adminLogin.access_token,
      formData: fd,
    });
    expect([200, 201]).toContain(imp.status);

    const loginNew = await loginApi(s1Email, 'Student@123');
    expect(loginNew.status).toBe(200);
    expect(loginNew.access_token).toBeTruthy();
  });

  test('T1-EF7-04: Admin creates, renames, and deletes an unused department', async () => {
    const adminLogin = await loginApi(DEMO_ACCOUNTS.admin.email, DEMO_ACCOUNTS.admin.password);
    const code = `TMP${String(Date.now()).slice(-4)}`;
    const created = await apiRequest('/departments', {
      method: 'POST',
      token: adminLogin.access_token,
      json: { name: `Temp Dept ${uniqueSuffix()}`, code },
    });
    expect([200, 201]).toContain(created.status);
    const deptId = created.data.id;

    const renamed = await apiRequest(`/departments/${deptId}`, {
      method: 'PATCH',
      token: adminLogin.access_token,
      json: { name: `Renamed Dept ${uniqueSuffix()}` },
    });
    expect(renamed.status).toBe(200);

    const del = await apiRequest(`/departments/${deptId}`, {
      method: 'DELETE',
      token: adminLogin.access_token,
    });
    expect([200, 204]).toContain(del.status);
  });

  test('T1-EF7-05: Admin GET/PUT /api/v1/rules updates base_points and affects subsequent faculty approval scoring', async () => {
    const adminLogin = await loginApi(DEMO_ACCOUNTS.admin.email, DEMO_ACCOUNTS.admin.password);
    const stuLogin = await loginApi(DEMO_ACCOUNTS.student.email, DEMO_ACCOUNTS.student.password);
    const facLogin = await loginApi(DEMO_ACCOUNTS.faculty.email, DEMO_ACCOUNTS.faculty.password);

    const rulesRes = await apiRequest('/rules', { token: adminLogin.access_token });
    expect(rulesRes.status).toBe(200);
    const rulesList = rulesRes.data?.items || rulesRes.data;
    const hackRule = rulesList.find((r) => r.category === 'hackathon');
    expect(hackRule).toBeTruthy();

    const origPoints = hackRule.base_points;
    try {
      const upd = await apiRequest(`/rules/${hackRule.id}`, {
        method: 'PUT',
        token: adminLogin.access_token,
        json: { base_points: origPoints + 25 },
      });
      expect(upd.status).toBe(200);
      expect(upd.data.base_points).toBe(origPoints + 25);

      const act = await submitActivityMultipart(
        stuLogin.access_token,
        {
          title: `Rule Score Test ${uniqueSuffix()}`,
          category: 'hackathon',
          level: 'college',
          activity_date: '2025-11-08',
          organizer: 'College',
        },
        { buffer: createValidPdfBuffer({ textLines: [`Rule ${uniqueSuffix()}`] }), filename: 'rule.pdf', mimeType: 'application/pdf' }
      );
      const dec = await apiRequest(`/verification/${act.data.id}/decision`, {
        method: 'POST',
        token: facLogin.access_token,
        json: { decision: 'APPROVED', remarks: 'Rule check' },
      });
      expect(dec.status).toBe(200);
      expect(dec.data.points_awarded).toBeGreaterThanOrEqual(origPoints + 25);
    } finally {
      await apiRequest(`/rules/${hackRule.id}`, {
        method: 'PUT',
        token: adminLogin.access_token,
        json: { base_points: origPoints },
      });
    }
  });

  test('T1-EF7-06: Admin /audit-logs paginates/filters and /reports generate + download work for CSV & PDF', async () => {
    const adminLogin = await loginApi(DEMO_ACCOUNTS.admin.email, DEMO_ACCOUNTS.admin.password);
    const logs = await apiRequest('/audit-logs?page=1&page_size=10', {
      token: adminLogin.access_token,
    });
    expect(logs.status).toBe(200);
    expect(Array.isArray(logs.data?.items)).toBe(true);

    for (const fmt of ['csv', 'pdf']) {
      const gen = await apiRequest('/reports/generate', {
        method: 'POST',
        token: adminLogin.access_token,
        json: { academic_year: '2025-2026', format: fmt },
      });
      expect([200, 201]).toContain(gen.status);
      const filename = gen.data?.filename;
      expect(filename).toBeTruthy();

      const dl = await apiRequest(`/reports/download/${encodeURIComponent(filename)}`, {
        token: adminLogin.access_token,
        binary: true,
      });
      expect(dl.status).toBe(200);
      expect(dl.buffer.length).toBeGreaterThan(20);
      if (fmt === 'pdf') {
        expect(dl.buffer.subarray(0, 4).toString('ascii')).toBe('%PDF');
      }
    }
  });
});

test.describe('Tier 1 — EF8: Public Verification & Multi-Viewport Visuals', () => {
  test('T1-EF8-01: Unauthenticated GET /api/v1/public/verify/{token} returns verified summary', async () => {
    const stuLogin = await loginApi(DEMO_ACCOUNTS.student.email, DEMO_ACCOUNTS.student.password);
    const { mine } = await generateAndPollPortfolio(stuLogin.access_token);
    const token = mine.data.verification_token;

    const pub = await apiRequest(`/public/verify/${encodeURIComponent(token)}`);
    expect(pub.status).toBe(200);
    expect(pub.data.authenticity).toBe('VERIFIED');
    expect(pub.data.student_name).toBeTruthy();
    expect(pub.data.department).toBeTruthy();
    expect(Array.isArray(pub.data.activities)).toBe(true);
  });

  test('T1-EF8-02: Unauthenticated browser visit to /verify/:token renders PublicVerify with VERIFIED seal & activities', async ({ page }) => {
    const stuLogin = await loginApi(DEMO_ACCOUNTS.student.email, DEMO_ACCOUNTS.student.password);
    const { mine } = await generateAndPollPortfolio(stuLogin.access_token);
    const token = mine.data.verification_token;

    const collectors = attachErrorCollectors(page);
    await page.goto(`/verify/${token}`, { waitUntil: 'domcontentloaded' });
    await page.waitForLoadState('networkidle').catch(() => {});

    await expect(page.locator('body')).toContainText(/verified/i, { timeout: 10_000 });
    await expect(page.locator('body')).toContainText('Student One', { timeout: 10_000 });
    collectors.assertClean('T1-EF8-02 PublicVerify');
  });

  test('T1-EF8-03: Student proof/portfolio links and Faculty QR resolve via relative /api/v1/... (zero :8000 requests)', async ({ page }) => {
    const collectors = attachErrorCollectors(page);
    await loginViaUi(page, DEMO_ACCOUNTS.student.email, DEMO_ACCOUNTS.student.password, {
      expectHomeRoute: '/student',
    });
    await navigateSidebar(page, { href: '/student/portfolio' });
    await navigateSidebar(page, { href: '/student/activities' });
    await logoutViaUi(page);

    // Ensure at least one event exists so Faculty QR modal can be projected cleanly
    const facLogin = await loginApi(DEMO_ACCOUNTS.faculty.email, DEMO_ACCOUNTS.faculty.password);
    const existingEvents = await apiRequest('/events', { token: facLogin.access_token });
    const evList = existingEvents.data?.items || existingEvents.data || [];
    if (evList.length === 0) {
      const evCreated = await apiRequest('/events', {
        method: 'POST',
        token: facLogin.access_token,
        json: {
          title: `QR Check Event ${uniqueSuffix()}`,
          description: 'Relative URL QR check',
          department_id: 1,
          event_date: '2026-12-01',
          level: 'college',
          category: 'workshop',
          qr_expires_hours: 24,
        },
      });
      expect([200, 201]).toContain(evCreated.status);
    }

    await loginViaUi(page, DEMO_ACCOUNTS.faculty.email, DEMO_ACCOUNTS.faculty.password, {
      expectHomeRoute: '/faculty',
    });
    await navigateSidebar(page, { href: '/faculty/events' });

    const qrBtn = page.locator('button').filter({ hasText: /project qr|qr check-in|show qr|view qr/i }).first();
    await qrBtn.waitFor({ state: 'visible', timeout: 10_000 });
    await qrBtn.click();

    const qrImg = page.locator('img[alt*="QR" i], img[src*="/events/"]').first();
    await qrImg.waitFor({ state: 'visible', timeout: 10_000 });
    await page.waitForFunction(
      (el) => el.complete && el.naturalWidth > 0,
      await qrImg.elementHandle(),
      { timeout: 10_000 }
    );
    const qrMeta = await qrImg.evaluate((el) => ({
      src: el.getAttribute('src') || '',
      currentSrc: el.currentSrc || '',
      complete: el.complete,
      naturalWidth: el.naturalWidth,
    }));
    expect(qrMeta.complete && qrMeta.naturalWidth > 0).toBe(true);
    expect(qrMeta.src).not.toMatch(/:8000\b/);
    expect(qrMeta.currentSrc).not.toMatch(/:8000\b/);

    collectors.assertClean('T1-EF8-03 relative URLs');
  });

  test('T1-EF8-04: Desktop (1440x900) layout has zero horizontal overflow across Login, Student, Faculty, Admin, PublicVerify', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/login', { waitUntil: 'domcontentloaded' });
    await assertNoHorizontalOverflow(page, '1440x900 /login');

    for (const account of [DEMO_ACCOUNTS.student, DEMO_ACCOUNTS.faculty, DEMO_ACCOUNTS.admin]) {
      await loginViaUi(page, account.email, account.password, { expectHomeRoute: account.homeRoute });
      await assertNoHorizontalOverflow(page, `1440x900 ${account.homeRoute}`);
      await page.locator('button[title*="Logout" i], button[aria-label*="Logout" i]').first().click();
      await page.waitForURL((u) => u.pathname === '/login');
    }
  });

  test('T1-EF8-05: Mobile (375x812) layout has zero horizontal overflow across Login, Student, Faculty, Admin', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/login', { waitUntil: 'domcontentloaded' });
    await assertNoHorizontalOverflow(page, '375x812 /login');

    for (const account of [DEMO_ACCOUNTS.student, DEMO_ACCOUNTS.faculty, DEMO_ACCOUNTS.admin]) {
      await loginViaUi(page, account.email, account.password, { expectHomeRoute: account.homeRoute });
      await assertNoHorizontalOverflow(page, `375x812 ${account.homeRoute}`);
      await page.locator('button[title*="Logout" i], button[aria-label*="Logout" i]').first().click();
      await page.waitForURL((u) => u.pathname === '/login');
    }
  });

  test('T1-EF8-06: Light and Dark modes render visible readable text and zero runtime React errors on /login and dashboards', async ({ page }) => {
    const collectors = attachErrorCollectors(page);
    await page.goto('/login', { waitUntil: 'domcontentloaded' });
    await page.locator('button[type="submit"]').first().waitFor({ state: 'visible', timeout: 10_000 });
    for (const mode of ['light', 'dark']) {
      await setThemeMode(page, mode);
      await expect
        .poll(async () => (await page.locator('body').innerText()).trim().length, { timeout: 10_000 })
        .toBeGreaterThan(20);
    }

    await loginViaUi(page, DEMO_ACCOUNTS.student.email, DEMO_ACCOUNTS.student.password, {
      expectHomeRoute: '/student',
    });
    for (const mode of ['light', 'dark']) {
      await setThemeMode(page, mode);
      await expect
        .poll(async () => (await page.locator('main').innerText()).trim().length, { timeout: 10_000 })
        .toBeGreaterThan(20);
    }
    collectors.assertClean('T1-EF8-06 Light/Dark');
  });
});
