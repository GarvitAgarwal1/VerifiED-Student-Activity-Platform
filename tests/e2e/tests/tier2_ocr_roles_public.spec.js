import { test, expect } from '@playwright/test';
import { DEMO_ACCOUNTS, uniqueSuffix } from '../helpers/env.mjs';
import { apiRequest, generateAndPollPortfolio, loginApi, pollUntil, submitActivityMultipart } from '../helpers/apiClient.mjs';
import { loginViaUi, logoutViaUi, navigateSidebar } from '../helpers/authUi.mjs';
import {
  assertNoHorizontalOverflow,
  attachErrorCollectors,
} from '../helpers/visualAudit.mjs';
import {
  createCorruptPdfBuffer,
  createDisguisedExeBuffer,
  createDisguisedTxtBuffer,
  createEmptyBuffer,
  createMalformedCsv,
  createOversizedBuffer,
  createValidPdfBuffer,
} from '../fixtures/fixtureFactory.mjs';

test.describe('Tier 2 — EF4: Activity Latency & OCR Boundary / Negative', () => {
  test('T2-EF4-01: Uploading disallowed extension (.txt or .exe) returns 400 immediately', async () => {
    const stuLogin = await loginApi(DEMO_ACCOUNTS.student.email, DEMO_ACCOUNTS.student.password);

    const txtRes = await submitActivityMultipart(
      stuLogin.access_token,
      { title: 'Bad Ext TXT', category: 'technical', level: 'college', activity_date: '2025-11-01', organizer: 'Org' },
      { buffer: createDisguisedTxtBuffer(), filename: 'fake.txt', mimeType: 'text/plain' }
    );
    expect(txtRes.status).toBe(400);

    const exeRes = await submitActivityMultipart(
      stuLogin.access_token,
      { title: 'Bad Ext EXE', category: 'technical', level: 'college', activity_date: '2025-11-01', organizer: 'Org' },
      { buffer: createDisguisedExeBuffer(), filename: 'payload.exe', mimeType: 'application/octet-stream' }
    );
    expect(exeRes.status).toBe(400);
  });

  test('T2-EF4-02: Uploading oversized file (> 5MB) returns 400 or 413', async () => {
    const stuLogin = await loginApi(DEMO_ACCOUNTS.student.email, DEMO_ACCOUNTS.student.password);
    const bigRes = await submitActivityMultipart(
      stuLogin.access_token,
      { title: 'Oversized File', category: 'hackathon', level: 'national', activity_date: '2025-11-01', organizer: 'Org' },
      { buffer: createOversizedBuffer(), filename: 'too_big.pdf', mimeType: 'application/pdf' }
    );
    expect([400, 413]).toContain(bigRes.status);
  });

  test('T2-EF4-03: Uploading 0-byte or corrupt PDF returns 201 <1s and OCR settles gracefully to failed/unavailable', async () => {
    const stuLogin = await loginApi(DEMO_ACCOUNTS.student.email, DEMO_ACCOUNTS.student.password);
    for (const [name, buf] of [
      ['empty.pdf', createEmptyBuffer()],
      ['corrupt.pdf', createCorruptPdfBuffer()],
    ]) {
      const res = await submitActivityMultipart(
        stuLogin.access_token,
        { title: `Corrupt ${name} ${uniqueSuffix()}`, category: 'other', level: 'college', activity_date: '2025-11-01', organizer: 'Org' },
        { buffer: buf, filename: name, mimeType: 'application/pdf' }
      );
      expect(res.status).toBe(201);
      expect(res.elapsedMs).toBeLessThan(1000);

      const settled = await pollUntil(
        () => apiRequest(`/activities/${res.data.id}`, { token: stuLogin.access_token }),
        (r) => r.ok && r.data?.ocr_result && r.data.ocr_result.status !== 'pending',
        { timeoutMs: 12_000, intervalMs: 250, label: `OCR corrupt ${name}` }
      );
      expect(['failed', 'unavailable']).toContain(settled.data.ocr_result.status);
    }
  });

  test('T2-EF4-04: Submitting duplicate certificate SHA-256 triggers DUPLICATE_FILE anomaly flag & FLAGGED status', async () => {
    const stuLogin = await loginApi(DEMO_ACCOUNTS.student.email, DEMO_ACCOUNTS.student.password);
    const uniquePdf = createValidPdfBuffer({ textLines: ['Unique Cert', `DupHash_${uniqueSuffix()}`] });

    const first = await submitActivityMultipart(
      stuLogin.access_token,
      { title: `Dup First ${uniqueSuffix()}`, category: 'technical', level: 'college', activity_date: '2025-11-05', organizer: 'Org' },
      { buffer: uniquePdf, filename: 'dup1.pdf', mimeType: 'application/pdf' }
    );
    expect(first.status).toBe(201);

    const second = await submitActivityMultipart(
      stuLogin.access_token,
      { title: `Dup Second ${uniqueSuffix()}`, category: 'technical', level: 'college', activity_date: '2025-11-05', organizer: 'Org' },
      { buffer: uniquePdf, filename: 'dup2.pdf', mimeType: 'application/pdf' }
    );
    expect(second.status).toBe(201);
    expect(second.data.status).toBe('FLAGGED');
    const flagCodes = (second.data.anomaly_flags || []).map((f) => f.rule_code);
    expect(flagCodes).toContain('DUPLICATE_FILE');
  });

  test('T2-EF4-05: Submitting activity with missing required form fields returns 422', async () => {
    const stuLogin = await loginApi(DEMO_ACCOUNTS.student.email, DEMO_ACCOUNTS.student.password);
    const res = await submitActivityMultipart(
      stuLogin.access_token,
      { title: 'Incomplete Only Title' },
      { buffer: createValidPdfBuffer(), filename: 'incomplete.pdf', mimeType: 'application/pdf' }
    );
    expect(res.status).toBe(422);
  });

  test('T2-EF4-06: Burst of 5 sequential POST /api/v1/activities calls without Redis stays < 1000ms each', async () => {
    const stuLogin = await loginApi(DEMO_ACCOUNTS.student.email, DEMO_ACCOUNTS.student.password);
    for (let i = 0; i < 5; i++) {
      const pdf = createValidPdfBuffer({ textLines: ['Burst Cert', `Run_${i}_${uniqueSuffix()}`] });
      const res = await submitActivityMultipart(
        stuLogin.access_token,
        {
          title: `Burst ${i} ${uniqueSuffix()}`,
          category: 'workshop',
          level: 'college',
          activity_date: '2025-11-10',
          organizer: 'Burst Org',
        },
        { buffer: pdf, filename: `burst_${i}.pdf`, mimeType: 'application/pdf' }
      );
      expect(res.status).toBe(201);
      expect(res.elapsedMs, `Burst upload #${i} latency=${res.elapsedMs}ms`).toBeLessThan(1000);
    }
  });
});

test.describe('Tier 2 — EF5: Student Workflows Boundary / Negative', () => {
  test('T2-EF5-01: Student B cannot GET, PATCH, POST /resubmit, or DELETE Student A activity (403)', async () => {
    const adminLogin = await loginApi(DEMO_ACCOUNTS.admin.email, DEMO_ACCOUNTS.admin.password);
    const stuALogin = await loginApi(DEMO_ACCOUNTS.student.email, DEMO_ACCOUNTS.student.password);

    const bEmail = `stub_own_${uniqueSuffix()}@demo.com`;
    await apiRequest('/users', {
      method: 'POST',
      token: adminLogin.access_token,
      json: {
        full_name: 'Student B',
        email: bEmail,
        password: 'Password@123',
        role: 'student',
        department_id: 1,
        enrollment_no: `SB${uniqueSuffix()}`,
        year: 2,
      },
    });
    const stuBLogin = await loginApi(bEmail, 'Password@123');

    const aAct = await submitActivityMultipart(
      stuALogin.access_token,
      { title: `Owned By A ${uniqueSuffix()}`, category: 'technical', level: 'college', activity_date: '2025-11-01', organizer: 'Org' },
      { buffer: createValidPdfBuffer({ textLines: [`OwnA_${uniqueSuffix()}`] }), filename: 'owna.pdf', mimeType: 'application/pdf' }
    );
    const actId = aAct.data.id;

    expect((await apiRequest(`/activities/${actId}`, { token: stuBLogin.access_token })).status).toBe(403);
    expect((await apiRequest(`/activities/${actId}`, { method: 'PATCH', token: stuBLogin.access_token, json: { title: 'Hijack' } })).status).toBe(403);
    expect((await apiRequest(`/activities/${actId}/resubmit`, { method: 'POST', token: stuBLogin.access_token, json: { title: 'Hijack' } })).status).toBe(403);
    expect((await apiRequest(`/activities/${actId}`, { method: 'DELETE', token: stuBLogin.access_token })).status).toBe(403);
  });

  test('T2-EF5-02: Student cannot PATCH or DELETE an APPROVED activity (400)', async () => {
    const stuLogin = await loginApi(DEMO_ACCOUNTS.student.email, DEMO_ACCOUNTS.student.password);
    const facLogin = await loginApi(DEMO_ACCOUNTS.faculty.email, DEMO_ACCOUNTS.faculty.password);

    const act = await submitActivityMultipart(
      stuLogin.access_token,
      { title: `Immutable Approved ${uniqueSuffix()}`, category: 'workshop', level: 'college', activity_date: '2025-11-02', organizer: 'Org' },
      { buffer: createValidPdfBuffer({ textLines: [`Immut_${uniqueSuffix()}`] }), filename: 'immut.pdf', mimeType: 'application/pdf' }
    );
    await apiRequest(`/verification/${act.data.id}/decision`, {
      method: 'POST',
      token: facLogin.access_token,
      json: { decision: 'APPROVED', remarks: 'Approved' },
    });

    const patchRes = await apiRequest(`/activities/${act.data.id}`, {
      method: 'PATCH',
      token: stuLogin.access_token,
      json: { title: 'Should Fail' },
    });
    expect(patchRes.status).toBe(400);

    const delRes = await apiRequest(`/activities/${act.data.id}`, {
      method: 'DELETE',
      token: stuLogin.access_token,
    });
    expect(delRes.status).toBe(400);
  });

  test('T2-EF5-03: Student cannot POST /resubmit an already APPROVED activity (400)', async () => {
    const stuLogin = await loginApi(DEMO_ACCOUNTS.student.email, DEMO_ACCOUNTS.student.password);
    const facLogin = await loginApi(DEMO_ACCOUNTS.faculty.email, DEMO_ACCOUNTS.faculty.password);

    const act = await submitActivityMultipart(
      stuLogin.access_token,
      { title: `No Resubmit Approved ${uniqueSuffix()}`, category: 'technical', level: 'college', activity_date: '2025-11-03', organizer: 'Org' },
      { buffer: createValidPdfBuffer({ textLines: [`NoResub_${uniqueSuffix()}`] }), filename: 'noresub.pdf', mimeType: 'application/pdf' }
    );
    await apiRequest(`/verification/${act.data.id}/decision`, {
      method: 'POST',
      token: facLogin.access_token,
      json: { decision: 'APPROVED', remarks: 'Approved' },
    });

    const resub = await apiRequest(`/activities/${act.data.id}/resubmit`, {
      method: 'POST',
      token: stuLogin.access_token,
      json: { title: 'Cannot Resubmit' },
    });
    expect(resub.status).toBe(400);
  });

  test('T2-EF5-04: POST /api/v1/events/checkin with invalid token returns 404; duplicate check-in returns 400', async () => {
    const facLogin = await loginApi(DEMO_ACCOUNTS.faculty.email, DEMO_ACCOUNTS.faculty.password);
    const stuLogin = await loginApi(DEMO_ACCOUNTS.student.email, DEMO_ACCOUNTS.student.password);

    const badCheckin = await apiRequest('/events/checkin', {
      method: 'POST',
      token: stuLogin.access_token,
      json: { qr_token: `invalid_qr_${uniqueSuffix()}` },
    });
    expect(badCheckin.status).toBe(404);

    const ev = await apiRequest('/events', {
      method: 'POST',
      token: facLogin.access_token,
      json: {
        title: `Dup Checkin Event ${uniqueSuffix()}`,
        department_id: 1,
        event_date: '2026-12-05',
        level: 'college',
        category: 'workshop',
        qr_expires_hours: 24,
      },
    });
    const qrToken = ev.data.qr_token;

    const first = await apiRequest('/events/checkin', {
      method: 'POST',
      token: stuLogin.access_token,
      json: { qr_token: qrToken },
    });
    expect(first.status).toBe(200);

    const dup = await apiRequest('/events/checkin', {
      method: 'POST',
      token: stuLogin.access_token,
      json: { qr_token: qrToken },
    });
    expect(dup.status).toBe(400);
  });

  test('T2-EF5-05: POST /api/v1/events/checkin on deactivated event (is_active=false) returns 400', async () => {
    const facLogin = await loginApi(DEMO_ACCOUNTS.faculty.email, DEMO_ACCOUNTS.faculty.password);
    const stuLogin = await loginApi(DEMO_ACCOUNTS.student.email, DEMO_ACCOUNTS.student.password);

    const ev = await apiRequest('/events', {
      method: 'POST',
      token: facLogin.access_token,
      json: {
        title: `Inactive Event ${uniqueSuffix()}`,
        department_id: 1,
        event_date: '2026-12-06',
        level: 'college',
        category: 'technical',
        qr_expires_hours: 24,
      },
    });
    await apiRequest(`/events/${ev.data.id}`, {
      method: 'PATCH',
      token: facLogin.access_token,
      json: { is_active: false },
    });

    const checkin = await apiRequest('/events/checkin', {
      method: 'POST',
      token: stuLogin.access_token,
      json: { qr_token: ev.data.qr_token },
    });
    expect(checkin.status).toBe(400);
  });

  test('T2-EF5-06: GET /api/v1/portfolio/mine before any generation returns 404 cleanly', async () => {
    const adminLogin = await loginApi(DEMO_ACCOUNTS.admin.email, DEMO_ACCOUNTS.admin.password);
    const freshEmail = `fresh_port_${uniqueSuffix()}@demo.com`;
    await apiRequest('/users', {
      method: 'POST',
      token: adminLogin.access_token,
      json: {
        full_name: 'Fresh Portfolio Student',
        email: freshEmail,
        password: 'Password@123',
        role: 'student',
        department_id: 2,
        enrollment_no: `FP${uniqueSuffix()}`,
        year: 1,
      },
    });
    const freshLogin = await loginApi(freshEmail, 'Password@123');
    const mine = await apiRequest('/portfolio/mine', { token: freshLogin.access_token });
    expect(mine.status).toBe(404);
  });
});

test.describe('Tier 2 — EF6: Faculty Workflows Boundary / Negative', () => {
  test('T2-EF6-01: POST /verification/{id}/decision with REJECTED and empty/whitespace remarks returns 400/422', async () => {
    const stuLogin = await loginApi(DEMO_ACCOUNTS.student.email, DEMO_ACCOUNTS.student.password);
    const facLogin = await loginApi(DEMO_ACCOUNTS.faculty.email, DEMO_ACCOUNTS.faculty.password);

    const act = await submitActivityMultipart(
      stuLogin.access_token,
      { title: `Need Remarks ${uniqueSuffix()}`, category: 'workshop', level: 'college', activity_date: '2025-11-07', organizer: 'Org' },
      { buffer: createValidPdfBuffer({ textLines: [`Rem_${uniqueSuffix()}`] }), filename: 'rem.pdf', mimeType: 'application/pdf' }
    );

    for (const badRemark of ['', '   ']) {
      const dec = await apiRequest(`/verification/${act.data.id}/decision`, {
        method: 'POST',
        token: facLogin.access_token,
        json: { decision: 'REJECTED', remarks: badRemark },
      });
      expect([400, 422]).toContain(dec.status);
    }
  });

  test('T2-EF6-02: Re-deciding an already APPROVED or REJECTED activity returns 400', async () => {
    const stuLogin = await loginApi(DEMO_ACCOUNTS.student.email, DEMO_ACCOUNTS.student.password);
    const facLogin = await loginApi(DEMO_ACCOUNTS.faculty.email, DEMO_ACCOUNTS.faculty.password);

    const act = await submitActivityMultipart(
      stuLogin.access_token,
      { title: `Double Decide ${uniqueSuffix()}`, category: 'technical', level: 'college', activity_date: '2025-11-08', organizer: 'Org' },
      { buffer: createValidPdfBuffer({ textLines: [`Dbl_${uniqueSuffix()}`] }), filename: 'dbl.pdf', mimeType: 'application/pdf' }
    );
    const first = await apiRequest(`/verification/${act.data.id}/decision`, {
      method: 'POST',
      token: facLogin.access_token,
      json: { decision: 'APPROVED', remarks: 'First pass' },
    });
    expect(first.status).toBe(200);

    const second = await apiRequest(`/verification/${act.data.id}/decision`, {
      method: 'POST',
      token: facLogin.access_token,
      json: { decision: 'REJECTED', remarks: 'Second pass should fail' },
    });
    expect(second.status).toBe(400);
  });

  test('T2-EF6-03: POST /verification/bulk-decision with empty list or non-existent ID handles cleanly (no 500)', async () => {
    const facLogin = await loginApi(DEMO_ACCOUNTS.faculty.email, DEMO_ACCOUNTS.faculty.password);
    const emptyRes = await apiRequest('/verification/bulk-decision', {
      method: 'POST',
      token: facLogin.access_token,
      json: { activity_ids: [], decision: 'APPROVED', remarks: 'Empty' },
    });
    expect(emptyRes.status).toBeLessThan(500);

    const missingRes = await apiRequest('/verification/bulk-decision', {
      method: 'POST',
      token: facLogin.access_token,
      json: { activity_ids: [999999], decision: 'APPROVED', remarks: 'Missing' },
    });
    expect(missingRes.status).toBeLessThan(500);
  });

  test('T2-EF6-04: GET /verification/students?department_id=6 filters accurately and excludes unrelated departments', async () => {
    const adminLogin = await loginApi(DEMO_ACCOUNTS.admin.email, DEMO_ACCOUNTS.admin.password);
    const facLogin = await loginApi(DEMO_ACCOUNTS.faculty.email, DEMO_ACCOUNTS.faculty.password);

    const ceEmail = `ce_filter_${uniqueSuffix()}@demo.com`;
    await apiRequest('/users', {
      method: 'POST',
      token: adminLogin.access_token,
      json: {
        full_name: 'Civil Filter Student',
        email: ceEmail,
        password: 'Password@123',
        role: 'student',
        department_id: 6,
        enrollment_no: `CEF${uniqueSuffix()}`,
        year: 2,
      },
    });

    const filtered = await apiRequest('/verification/students?department_id=6', {
      token: facLogin.access_token,
    });
    expect(filtered.status).toBe(200);
    const items = filtered.data?.items || filtered.data;
    expect(items.some((s) => s.email === ceEmail)).toBe(true);
    for (const s of items) {
      expect(s.department_id).toBe(6);
    }
  });

  test('T2-EF6-05: GET /verification/students/999999/activities returns 404 (not 500)', async () => {
    const facLogin = await loginApi(DEMO_ACCOUNTS.faculty.email, DEMO_ACCOUNTS.faculty.password);
    const res = await apiRequest('/verification/students/999999/activities', {
      token: facLogin.access_token,
    });
    expect(res.status).toBe(404);
  });

  test('T2-EF6-06: GET /events/999999/qr and /attendees return 404', async () => {
    const facLogin = await loginApi(DEMO_ACCOUNTS.faculty.email, DEMO_ACCOUNTS.faculty.password);
    const qrRes = await apiRequest('/events/999999/qr', { token: facLogin.access_token });
    expect(qrRes.status).toBe(404);
    const attRes = await apiRequest('/events/999999/attendees', { token: facLogin.access_token });
    expect(attRes.status).toBe(404);
  });
});

test.describe('Tier 2 — EF7: Admin Workflows Boundary / Negative', () => {
  test('T2-EF7-01: POST /api/v1/users with duplicate email or short password (<8 chars) returns 400/422', async () => {
    const adminLogin = await loginApi(DEMO_ACCOUNTS.admin.email, DEMO_ACCOUNTS.admin.password);
    const dup = await apiRequest('/users', {
      method: 'POST',
      token: adminLogin.access_token,
      json: {
        full_name: 'Dup User',
        email: DEMO_ACCOUNTS.student.email,
        password: 'Password@123',
        role: 'student',
        department_id: 1,
      },
    });
    expect([400, 409]).toContain(dup.status);

    const shortPwd = await apiRequest('/users', {
      method: 'POST',
      token: adminLogin.access_token,
      json: {
        full_name: 'Short Pass',
        email: `short_${uniqueSuffix()}@demo.com`,
        password: '123',
        role: 'student',
        department_id: 1,
      },
    });
    expect(shortPwd.status).toBe(422);
  });

  test('T2-EF7-02: POST /api/v1/users/import with malformed CSV reports errors cleanly without returning 500', async () => {
    const adminLogin = await loginApi(DEMO_ACCOUNTS.admin.email, DEMO_ACCOUNTS.admin.password);
    const fd = new FormData();
    fd.append('file', new Blob([createMalformedCsv()], { type: 'text/csv' }), 'bad.csv');

    const res = await apiRequest('/users/import', {
      method: 'POST',
      token: adminLogin.access_token,
      formData: fd,
    });
    expect(res.status).toBeLessThan(500);
    if (res.ok) {
      expect(Array.isArray(res.data.errors)).toBe(true);
      expect(res.data.errors.length).toBeGreaterThan(0);
    }
  });

  test('T2-EF7-03: Admin DELETE /users/{id} deactivates user and prevents login', async () => {
    const adminLogin = await loginApi(DEMO_ACCOUNTS.admin.email, DEMO_ACCOUNTS.admin.password);
    const email = `deact_adm_${uniqueSuffix()}@demo.com`;
    const created = await apiRequest('/users', {
      method: 'POST',
      token: adminLogin.access_token,
      json: {
        full_name: 'Will Deactivate',
        email,
        password: 'Password@123',
        role: 'student',
        department_id: 1,
        enrollment_no: `WD${uniqueSuffix()}`,
        year: 1,
      },
    });
    const del = await apiRequest(`/users/${created.data.id}`, {
      method: 'DELETE',
      token: adminLogin.access_token,
    });
    expect([200, 204]).toContain(del.status);

    const loginAttempt = await loginApi(email, 'Password@123');
    expect([400, 401]).toContain(loginAttempt.status);
  });

  test('T2-EF7-04: PUT /api/v1/rules/{id} with negative base_points returns 422', async () => {
    const adminLogin = await loginApi(DEMO_ACCOUNTS.admin.email, DEMO_ACCOUNTS.admin.password);
    const rules = await apiRequest('/rules', { token: adminLogin.access_token });
    const firstId = (rules.data?.items || rules.data)[0].id;

    const bad = await apiRequest(`/rules/${firstId}`, {
      method: 'PUT',
      token: adminLogin.access_token,
      json: { base_points: -10 },
    });
    expect([400, 422]).toContain(bad.status);
  });

  test('T2-EF7-05: POST /api/v1/reports/generate with invalid academic_year or format returns 422', async () => {
    const adminLogin = await loginApi(DEMO_ACCOUNTS.admin.email, DEMO_ACCOUNTS.admin.password);
    const badYear = await apiRequest('/reports/generate', {
      method: 'POST',
      token: adminLogin.access_token,
      json: { academic_year: 'bad', format: 'pdf' },
    });
    expect(badYear.status).toBe(422);

    const badFmt = await apiRequest('/reports/generate', {
      method: 'POST',
      token: adminLogin.access_token,
      json: { academic_year: '2025-2026', format: 'exe' },
    });
    expect(badFmt.status).toBe(422);
  });

  test('T2-EF7-06: GET /api/v1/reports/download path traversal returns 400 or 404 (never 200)', async () => {
    const adminLogin = await loginApi(DEMO_ACCOUNTS.admin.email, DEMO_ACCOUNTS.admin.password);
    const traversal = await apiRequest('/reports/download/..%2F..%2Fstudent_activity.db', {
      token: adminLogin.access_token,
    });
    expect([400, 403, 404]).toContain(traversal.status);
  });
});

test.describe('Tier 2 — EF8: Public Verification & Visual Boundary / Negative', () => {
  test('T2-EF8-01: GET /api/v1/public/verify/invalid-token-999 returns 404', async () => {
    const res = await apiRequest('/public/verify/invalid-token-999');
    expect(res.status).toBe(404);
  });

  test('T2-EF8-02: Browser /verify/invalid-token-999 shows clean error state with zero uncaught page errors', async ({ page }) => {
    const collectors = attachErrorCollectors(page);
    await page.goto('/verify/invalid-token-999', { waitUntil: 'domcontentloaded' });
    await page.waitForLoadState('networkidle').catch(() => {});

    await expect(page.locator('body')).toContainText(/not found|invalid|expired|unavailable|unable/i, {
      timeout: 10_000,
    });
    collectors.assertClean('T2-EF8-02 invalid verify token', { allowConsole404: true });
  });

  test('T2-EF8-03: Public verification only exposes APPROVED activities (never PENDING, FLAGGED, or REJECTED)', async () => {
    const stuLogin = await loginApi(DEMO_ACCOUNTS.student.email, DEMO_ACCOUNTS.student.password);
    const pendingTitle = `Secret Pending ${uniqueSuffix()}`;
    await submitActivityMultipart(
      stuLogin.access_token,
      { title: pendingTitle, category: 'other', level: 'college', activity_date: '2025-11-11', organizer: 'Org' },
      { buffer: createValidPdfBuffer({ textLines: [`Secret_${uniqueSuffix()}`] }), filename: 'secret.pdf', mimeType: 'application/pdf' }
    );
    const { mine } = await generateAndPollPortfolio(stuLogin.access_token);

    const pub = await apiRequest(`/public/verify/${encodeURIComponent(mine.data.verification_token)}`);
    expect(pub.status).toBe(200);
    const exposedTitles = pub.data.activities.map((a) => a.title);
    expect(exposedTitles).not.toContain(pendingTitle);
  });

  test('T2-EF8-04: Long activity titles (150+ chars) do not cause horizontal overflow on 375x812 mobile', async ({ page }) => {
    const stuLogin = await loginApi(DEMO_ACCOUNTS.student.email, DEMO_ACCOUNTS.student.password);
    const longTitle = `Long_Activity_${'X'.repeat(150)}_${uniqueSuffix()}`;
    await submitActivityMultipart(
      stuLogin.access_token,
      { title: longTitle, category: 'technical', level: 'national', activity_date: '2025-11-12', organizer: 'Very_Long_Organizer_' + 'Y'.repeat(80) },
      { buffer: createValidPdfBuffer({ textLines: [`Long_${uniqueSuffix()}`] }), filename: 'long.pdf', mimeType: 'application/pdf' }
    );

    await page.setViewportSize({ width: 375, height: 812 });
    await loginViaUi(page, DEMO_ACCOUNTS.student.email, DEMO_ACCOUNTS.student.password, {
      expectHomeRoute: '/student',
    });
    await navigateSidebar(page, { href: '/student/activities' });
    await assertNoHorizontalOverflow(page, 'T2-EF8-04 mobile long title');
  });

  test('T2-EF8-05: Switching role sessions (student -> faculty -> admin) clears prior user state and renders correct sidebar', async ({ page }) => {
    await loginViaUi(page, DEMO_ACCOUNTS.student.email, DEMO_ACCOUNTS.student.password, {
      expectHomeRoute: '/student',
    });
    await expect
      .poll(() => page.locator('nav a[href="/student/portfolio"]').count(), { timeout: 5_000 })
      .toBeGreaterThan(0);
    await logoutViaUi(page);

    await loginViaUi(page, DEMO_ACCOUNTS.faculty.email, DEMO_ACCOUNTS.faculty.password, {
      expectHomeRoute: '/faculty',
    });
    await expect
      .poll(() => page.locator('nav a[href="/faculty/events"]').count(), { timeout: 5_000 })
      .toBeGreaterThan(0);
    await expect(page.locator('nav a[href="/student/portfolio"]')).toHaveCount(0, { timeout: 5_000 });
    await logoutViaUi(page);

    await loginViaUi(page, DEMO_ACCOUNTS.admin.email, DEMO_ACCOUNTS.admin.password, {
      expectHomeRoute: '/admin',
    });
    await expect
      .poll(() => page.locator('nav a[href="/admin/audit"]').count(), { timeout: 5_000 })
      .toBeGreaterThan(0);
    await expect(page.locator('nav a[href="/faculty/events"]')).toHaveCount(0, { timeout: 5_000 });
  });

  test('T2-EF8-06: Tampered/invalid JWT in localStorage redirects cleanly to /login without infinite loop', async ({ page }) => {
    const collectors = attachErrorCollectors(page);
    await page.goto('/login', { waitUntil: 'domcontentloaded' });
    await page.evaluate(() => {
      localStorage.setItem('access_token', 'tampered.jwt.token');
      localStorage.setItem('refresh_token', 'tampered.refresh.token');
    });
    await page.goto('/student', { waitUntil: 'domcontentloaded' });
    await page.waitForURL((u) => u.pathname === '/login', { timeout: 10_000 });
    await page.waitForLoadState('networkidle').catch(() => {});
    expect(new URL(page.url()).pathname).toBe('/login');
    collectors.assertClean('T2-EF8-06 tampered JWT', { allowConsole404: true, allowConsole401: true });
  });
});
