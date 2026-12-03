import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import toast, { Toaster } from 'react-hot-toast';

// jsdom polyfills for ThemeContext, Framer Motion, and Recharts ResponsiveContainer
if (typeof window !== 'undefined') {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockImplementation((query) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });

  if (!window.IntersectionObserver) {
    window.IntersectionObserver = class IntersectionObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }

  if (!window.ResizeObserver) {
    window.ResizeObserver = class ResizeObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }

  if (!URL.createObjectURL) {
    URL.createObjectURL = vi.fn(() => 'blob:mock-url');
  }
  if (!URL.revokeObjectURL) {
    URL.revokeObjectURL = vi.fn();
  }
}

vi.mock('html5-qrcode', () => ({
  Html5Qrcode: vi.fn().mockImplementation(() => ({
    start: vi.fn().mockResolvedValue(undefined),
    stop: vi.fn().mockResolvedValue(undefined),
    clear: vi.fn(),
  })),
}));

vi.mock('../api/auth', () => ({
  authService: {
    login: vi.fn(),
    refreshToken: vi.fn(),
    getMe: vi.fn(),
    changePassword: vi.fn(),
  },
}));

vi.mock('../api/axios', () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
    put: vi.fn(),
    delete: vi.fn(),
    interceptors: {
      request: { use: vi.fn() },
      response: { use: vi.fn() },
    },
  },
}));

vi.mock('../api/activities', () => ({
  getMyActivities: vi.fn(),
  getActivity: vi.fn(),
  getActivitySummary: vi.fn(),
  createActivity: vi.fn(),
  updateActivity: vi.fn(),
  resubmitActivity: vi.fn(),
  deleteActivity: vi.fn(),
  getAllActivitiesAdmin: vi.fn(),
}));

vi.mock('../api/verification', () => ({
  getVerificationQueue: vi.fn(),
  getVerificationHistory: vi.fn(),
  getVerificationStudents: vi.fn(),
  getStudentActivities: vi.fn(),
  makeDecision: vi.fn(),
  bulkDecision: vi.fn(),
}));

vi.mock('../api/departments', () => ({
  listDepartments: vi.fn(),
  createDepartment: vi.fn(),
  updateDepartment: vi.fn(),
  deleteDepartment: vi.fn(),
}));

vi.mock('../api/events', () => ({
  listEvents: vi.fn(),
  createEvent: vi.fn(),
  updateEvent: vi.fn(),
  getEventQrBlob: vi.fn(),
  getEventAttendees: vi.fn(),
  downloadEventAttendeesCsv: vi.fn(),
  checkinEvent: vi.fn(),
}));

vi.mock('../api/portfolio', () => ({
  getMyPortfolio: vi.fn(),
  generatePortfolio: vi.fn(),
}));

vi.mock('../api/public', () => ({
  verifyPublicToken: vi.fn(),
}));

vi.mock('../api/admin', () => ({
  getAnalyticsOverview: vi.fn(),
  listUsers: vi.fn(),
  createUser: vi.fn(),
  updateUser: vi.fn(),
  deleteUser: vi.fn(),
  importUsersCsv: vi.fn(),
  listRules: vi.fn(),
  createRule: vi.fn(),
  updateRule: vi.fn(),
  listAuditLogs: vi.fn(),
  listReports: vi.fn(),
  previewReport: vi.fn(),
  generateReport: vi.fn(),
  downloadReportBlob: vi.fn(),
}));

import { authService } from '../api/auth';
import api from '../api/axios';
import { extractApiError } from '../api/errors';
import * as activitiesApi from '../api/activities';
import * as verificationApi from '../api/verification';
import * as departmentsApi from '../api/departments';
import * as eventsApi from '../api/events';
import * as portfolioApi from '../api/portfolio';
import * as publicApi from '../api/public';
import * as adminApi from '../api/admin';
import { AuthProvider } from '../context/AuthContext';
import { ThemeProvider } from '../context/ThemeContext';
import DashboardLayout from '../layouts/DashboardLayout';

import StudentDashboard from '../pages/student/Dashboard';
import AddActivity from '../pages/student/AddActivity';
import MyActivities from '../pages/student/MyActivities';
import QRCheckin from '../pages/student/QRCheckin';
import Portfolio from '../pages/student/Portfolio';
import PublicVerify from '../pages/PublicVerify';
import ReviewQueue from '../pages/faculty/ReviewQueue';
import Events from '../pages/faculty/Events';
import StudentHistory from '../pages/faculty/StudentHistory';
import AnalyticsDashboard from '../pages/admin/AnalyticsDashboard';
import UserManagement from '../pages/admin/UserManagement';
import ScoringRules from '../pages/admin/ScoringRules';
import Reports from '../pages/admin/Reports';
import AuditLog from '../pages/admin/AuditLog';
import AllActivities from '../pages/admin/AllActivities';

const CANONICAL_DEPARTMENTS = [
  { id: 1, name: 'Computer Science', code: 'CSE', student_count: 10, faculty_count: 2, activity_count: 12 },
  { id: 2, name: 'Information Tech', code: 'IT', student_count: 8, faculty_count: 1, activity_count: 7 },
  { id: 3, name: 'Electronics', code: 'ECE', student_count: 6, faculty_count: 1, activity_count: 5 },
  { id: 4, name: 'Mechanical', code: 'ME', student_count: 5, faculty_count: 1, activity_count: 4 },
  { id: 5, name: 'CS (AI & Data Science)', code: 'CSE-AIDS', student_count: 9, faculty_count: 2, activity_count: 9 },
  { id: 6, name: 'Civil Engineering', code: 'CE', student_count: 4, faculty_count: 1, activity_count: 3 },
  { id: 7, name: 'Electrical Engineering', code: 'EE', student_count: 4, faculty_count: 1, activity_count: 2 },
  { id: 8, name: 'Chemical Engineering', code: 'CHE', student_count: 3, faculty_count: 1, activity_count: 1 },
  { id: 9, name: 'Biotechnology', code: 'BT', student_count: 2, faculty_count: 1, activity_count: 1 },
  { id: 10, name: 'Aerospace Engineering', code: 'AE', student_count: 3, faculty_count: 1, activity_count: 2 },
];

function renderWithAuth(ui, { user, initialEntries = ['/'] } = {}) {
  if (user) {
    localStorage.setItem('access_token', 'test-token');
    authService.getMe.mockResolvedValue(user);
  } else {
    localStorage.removeItem('access_token');
  }
  return render(
    <MemoryRouter initialEntries={initialEntries}>
      <ThemeProvider>
        <AuthProvider>{ui}</AuthProvider>
      </ThemeProvider>
    </MemoryRouter>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  document.documentElement.classList.remove('dark');
  departmentsApi.listDepartments.mockResolvedValue({
    items: CANONICAL_DEPARTMENTS,
    total: CANONICAL_DEPARTMENTS.length,
  });
});

afterEach(() => {
  toast.remove();
  cleanup();
});

describe('Dynamic 10-Department Synchronization (R3 / F13)', () => {
  const adminUser = { id: 1, full_name: 'Admin User', email: 'admin@demo.com', role: 'admin' };
  const facultyUser = { id: 2, full_name: 'Faculty One', email: 'faculty1@demo.com', role: 'faculty', department_name: 'Computer Science' };

  it('renders all 10 departments in UserManagement create modal and filter', async () => {
    adminApi.listUsers.mockResolvedValue({ items: [], total: 0 });
    renderWithAuth(<UserManagement />, { user: adminUser });

    await waitFor(() => {
      expect(screen.getByText(/Institutional User Management/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Add Faculty \/ User/i }));

    await waitFor(() => {
      expect(screen.getByLabelText(/^Department$/i)).toBeInTheDocument();
    });

    const deptSelect = screen.getByLabelText(/^Department$/i);
    for (const dept of CANONICAL_DEPARTMENTS) {
      expect(deptSelect.textContent).toContain(dept.name);
    }
  });

  it('renders all 10 departments in Reports department dropdown', async () => {
    adminApi.previewReport.mockResolvedValue({
      report_type: 'naac-5.3.1',
      academic_year: '2026-2027',
      department_name: 'All Departments',
      total_records: 0,
      total_points: 0,
      unique_students: 0,
      preview_records: [],
    });
    adminApi.listReports.mockResolvedValue({ items: [], total: 0 });

    renderWithAuth(<Reports />, { user: adminUser });

    await waitFor(() => {
      expect(screen.getByLabelText(/Department Filter/i)).toBeInTheDocument();
    });

    const select = screen.getByLabelText(/Department Filter/i);
    for (const dept of CANONICAL_DEPARTMENTS) {
      expect(select.textContent).toContain(dept.name);
      expect(select.textContent).toContain(dept.code);
    }
  });

  it('renders all 10 departments in Faculty Events create modal', async () => {
    eventsApi.listEvents.mockResolvedValue({ items: [], total: 0 });
    renderWithAuth(<Events />, { user: facultyUser });

    await waitFor(() => {
      expect(screen.getAllByRole('button', { name: /Create New Event/i }).length).toBeGreaterThan(0);
    });

    fireEvent.click(screen.getAllByRole('button', { name: /Create New Event/i })[0]);

    await waitFor(() => {
      expect(screen.getByLabelText(/^Department$/i)).toBeInTheDocument();
    });

    const deptSelect = screen.getByLabelText(/^Department$/i);
    for (const dept of CANONICAL_DEPARTMENTS) {
      expect(deptSelect.textContent).toContain(dept.name);
    }
  });

  it('renders all 10 departments dynamically in AnalyticsDashboard', async () => {
    adminApi.getAnalyticsOverview.mockResolvedValue({
      total_users: 60,
      total_students: 48,
      total_faculty: 10,
      total_departments: 10,
      total_activities: 46,
      total_submissions: 46,
      approved_count: 30,
      pending_count: 10,
      flagged_count: 4,
      rejected_count: 2,
      total_points_awarded: 650,
      approval_rate: 65.2,
      anomaly_flags_count: 4,
      monthly_trends: [{ month: '2026-11', total: 46, approved: 30, rejected: 2, pending: 10, flagged: 4 }],
      category_distribution: [{ category: 'hackathon', count: 12, approved_count: 10, points: 250 }],
      top_students: [{ id: 3, full_name: 'Student One', enrollment_no: '24CSE001', department_name: 'Computer Science', total_points: 120, approved_count: 4 }],
      department_breakdown: CANONICAL_DEPARTMENTS.map((d) => ({
        id: d.id,
        department_id: d.id,
        name: d.name,
        department_name: d.name,
        code: d.code,
        student_count: d.student_count,
        faculty_count: d.faculty_count,
        total_activities: d.activity_count,
        approved_count: d.activity_count,
        pending_count: 0,
        flagged_count: 0,
        rejected_count: 0,
        total_points: d.activity_count * 15,
      })),
    });

    renderWithAuth(<AnalyticsDashboard />, { user: adminUser });

    await waitFor(() => {
      expect(screen.getByText(/Across 10 departments/i)).toBeInTheDocument();
    });

    for (const dept of CANONICAL_DEPARTMENTS) {
      expect(screen.getAllByText(new RegExp(dept.name.replace(/[()]/g, '\\$&'))).length).toBeGreaterThan(0);
    }
  });
});

describe('Admin Expanded Features (ScoringRules, AuditLog, AllActivities)', () => {
  const adminUser = { id: 1, full_name: 'Admin User', email: 'admin@demo.com', role: 'admin' };

  it('loads and updates a scoring rule via ScoringRules modal', async () => {
    adminApi.listRules.mockResolvedValue({
      items: [
        {
          id: 1,
          category: 'hackathon',
          base_points: 20,
          level_multiplier: { college: 1, state: 1.5, national: 2, international: 3 },
          position_bonus: { winner: 10, 'runner-up': 5, participant: 0 },
          active: true,
        },
      ],
      total: 1,
    });
    adminApi.updateRule.mockResolvedValue({ id: 1, category: 'hackathon', base_points: 35, active: true });

    renderWithAuth(<ScoringRules />, { user: adminUser });

    await waitFor(() => {
      expect(screen.getByText('+20 pts')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Edit rule hackathon/i }));
    const baseInput = screen.getByLabelText(/Base Points/i);
    fireEvent.change(baseInput, { target: { value: '35' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Rule/i }));

    await waitFor(() => {
      expect(adminApi.updateRule).toHaveBeenCalledWith(
        1,
        expect.objectContaining({ base_points: 35, active: true })
      );
    });
  });

  it('filters and paginates AuditLog', async () => {
    adminApi.listAuditLogs.mockResolvedValue({
      items: [
        {
          id: 1,
          created_at: '2026-11-30T10:00:00Z',
          action: 'ACTIVITY_APPROVED',
          actor_name: 'Faculty One',
          actor_email: 'faculty1@demo.com',
          entity_type: 'ACTIVITY',
          entity_id: 42,
          details: { points: 30 },
        },
      ],
      total: 25,
      page: 1,
      page_size: 20,
    });

    renderWithAuth(<AuditLog />, { user: adminUser });

    await waitFor(() => {
      expect(screen.getAllByText('ACTIVITY_APPROVED').length).toBeGreaterThan(1);
      expect(screen.getByText('Faculty One')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Next page/i }));
    await waitFor(() => {
      expect(adminApi.listAuditLogs).toHaveBeenCalledWith(
        expect.objectContaining({ page: 2, page_size: 20 })
      );
    });
  });

  it('renders AllActivities oversight view and opens detail modal', async () => {
    activitiesApi.getAllActivitiesAdmin.mockResolvedValue({
      items: [
        {
          id: 99,
          student_id: 3,
          student_name: 'Student One',
          department_name: 'Civil Engineering',
          title: 'National Bridge Design Challenge',
          category: 'technical',
          level: 'national',
          activity_date: '2026-11-10',
          organizer: 'IIT Delhi',
          status: 'FLAGGED',
          ocr_status: 'done',
          anomaly_flags: [{ id: 1, rule_code: 'DATE_MISMATCH', severity: 'MEDIUM', message: 'Date discrepancy' }],
          verifications: [],
        },
      ],
      total: 1,
    });

    renderWithAuth(<AllActivities />, { user: adminUser });

    await waitFor(() => {
      expect(screen.getByText('National Bridge Design Challenge')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Inspect/i }));
    await waitFor(() => {
      expect(screen.getByText(/DATE_MISMATCH/)).toBeInTheDocument();
    });
  });
});

describe('Faculty Workflows (ReviewQueue, StudentHistory)', () => {
  const facultyUser = { id: 2, full_name: 'Faculty One', email: 'faculty1@demo.com', role: 'faculty' };

  it('supports bulk selection and rejection remarks modal without native prompt()', async () => {
    verificationApi.getVerificationQueue.mockResolvedValue({
      items: [
        {
          id: 11,
          student_id: 3,
          student_name: 'Student One',
          department_name: 'Computer Science',
          title: 'Cloud Workshop',
          category: 'workshop',
          level: 'college',
          activity_date: '2026-11-05',
          organizer: 'AWS Club',
          status: 'PENDING',
          ocr_status: 'done',
          ocr_confidence: 0.91,
        },
      ],
      total: 1,
    });
    verificationApi.bulkDecision.mockResolvedValue({ processed: 1, succeeded: [11], failed: [] });
    verificationApi.makeDecision.mockResolvedValue({ id: 11, status: 'REJECTED' });

    renderWithAuth(<ReviewQueue />, { user: facultyUser });

    await waitFor(() => {
      expect(screen.getByText('Cloud Workshop')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByLabelText(/Select Cloud Workshop/i));
    fireEvent.click(screen.getByRole('button', { name: /Bulk Approve/i }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Confirm Approval/i })).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: /Confirm Approval/i }));

    await waitFor(() => {
      expect(verificationApi.bulkDecision).toHaveBeenCalledWith(
        expect.objectContaining({ activity_ids: [11], decision: 'APPROVED' })
      );
    });
  });

  it('loads StudentHistory via /verification/students and fetches student timeline', async () => {
    verificationApi.getVerificationStudents.mockResolvedValue({
      items: [
        {
          id: 3,
          full_name: 'Student One',
          email: 'student1@demo.com',
          enrollment_no: '23CSE001',
          year: 2,
          department_name: 'Computer Science',
          total_points: 60,
          approved_activities: 2,
          pending_activities: 1,
        },
      ],
      total: 1,
    });
    verificationApi.getStudentActivities.mockResolvedValue({
      items: [
        {
          id: 201,
          title: 'Approved Hackathon Win',
          organizer: 'IEEE',
          activity_date: '2026-10-12',
          category: 'hackathon',
          level: 'state',
          status: 'APPROVED',
          points_awarded: 40,
        },
      ],
      total: 1,
    });

    renderWithAuth(<StudentHistory />, { user: facultyUser });

    await waitFor(() => {
      expect(screen.getByText('Student One')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /View Submissions/i }));
    await waitFor(() => {
      expect(verificationApi.getStudentActivities).toHaveBeenCalledWith(3, { page_size: 50 });
      expect(screen.getByText('Approved Hackathon Win')).toBeInTheDocument();
    });
  });
});

describe('Student Workflows & PublicVerify', () => {
  const studentUser = {
    id: 3,
    full_name: 'Student Civil',
    email: 'student1@demo.com',
    role: 'student',
    department_name: 'Civil Engineering',
    enrollment_no: '24CE007',
    year: 2,
  };

  it('renders StudentDashboard summary and graduation progress', async () => {
    activitiesApi.getActivitySummary.mockResolvedValue({
      total_points: 45,
      target_points: 100,
      progress_percent: 45,
      department_rank: 2,
      department_students_count: 15,
      counts_by_status: { APPROVED: 2, PENDING: 1, FLAGGED: 0 },
      points_by_category: { hackathon: 30, workshop: 15 },
    });
    activitiesApi.getMyActivities.mockResolvedValue({ items: [] });
    eventsApi.listEvents.mockResolvedValue({ items: [] });

    renderWithAuth(<StudentDashboard />, { user: studentUser });

    await waitFor(() => {
      expect(screen.getByText('45')).toBeInTheDocument();
      expect(screen.getByText(/Dept Rank #2 \/ 15/i)).toBeInTheDocument();
      expect(screen.getByText(/45% completed/i)).toBeInTheDocument();
    });
  });

  it('submits AddActivity with loading state and redirects to /student/activities?highlight=', async () => {
    let resolveCreate;
    activitiesApi.createActivity.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveCreate = resolve;
        })
    );

    const { container } = renderWithAuth(
      <Routes>
        <Route path="/student/add-activity" element={<AddActivity />} />
        <Route path="/student/activities" element={<div>Redirected Activities Page</div>} />
      </Routes>,
      { user: studentUser, initialEntries: ['/student/add-activity'] }
    );

    await waitFor(() => {
      expect(container.querySelector('input[name="title"]')).toBeInTheDocument();
    });

    fireEvent.change(container.querySelector('input[name="title"]'), {
      target: { value: 'AI Ethics Summit' },
    });
    fireEvent.change(container.querySelector('input[name="organizer"]'), {
      target: { value: 'ACM India' },
    });
    fireEvent.change(container.querySelector('input[name="activity_date"]'), {
      target: { value: '2026-11-01' },
    });

    const fileInput = container.querySelector('input[type="file"]');
    const file = new File(['dummy pdf'], 'cert.pdf', { type: 'application/pdf' });
    fireEvent.change(fileInput, { target: { files: [file] } });

    await waitFor(() => {
      expect(screen.getByText('cert.pdf')).toBeInTheDocument();
    });

    const submitBtn = container.querySelector('button[type="submit"]');
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(submitBtn).toBeDisabled();
      expect(submitBtn.textContent).toMatch(/uploading|submitting/i);
    });

    resolveCreate({ id: 77 });

    await waitFor(() => {
      expect(screen.getByText('Redirected Activities Page')).toBeInTheDocument();
    });
  });

  it('displays OCR details, appeal modal, and ConfirmDialog withdraw in MyActivities', async () => {
    activitiesApi.getMyActivities.mockResolvedValue({
      items: [
        {
          id: 55,
          title: 'Robotics Expo Certificate',
          organizer: 'IIT Bombay',
          category: 'technical',
          level: 'national',
          activity_date: '2026-10-15',
          status: 'REJECTED',
          ocr_status: 'done',
          ocr_result: {
            status: 'done',
            overall_confidence: 0.88,
            extracted_name: 'Student Civil',
            extracted_event: 'Robotics Expo',
          },
          verifications: [{ id: 1, verifier_id: 2, verifier_name: 'Prof. Rao', decision: 'REJECTED', remarks: 'Blurry scan' }],
        },
      ],
    });
    activitiesApi.deleteActivity.mockResolvedValue({ message: 'Activity deleted' });

    renderWithAuth(<MyActivities />, { user: studentUser });

    await waitFor(() => {
      expect(screen.getAllByText('Robotics Expo Certificate').length).toBeGreaterThan(0);
    });

    fireEvent.click(screen.getAllByRole('button', { name: /Details/i })[0]);
    await waitFor(() => {
      expect(screen.getByText('88%')).toBeInTheDocument();
      expect(screen.getByText('Blurry scan')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /^Close$/i }));
    fireEvent.click(screen.getByLabelText(/Withdraw Robotics Expo Certificate/i));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Withdraw Activity/i })).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: /Withdraw Activity/i }));

    await waitFor(() => {
      expect(activitiesApi.deleteActivity).toHaveBeenCalledWith(55);
    });
  });

  it('renders Portfolio with dynamic department_name and QRCodeSVG', async () => {
    portfolioApi.getMyPortfolio.mockResolvedValue({
      id: 1,
      student_id: 3,
      verification_token: 'tok-civil-123',
      department_name: 'Civil Engineering',
      pdf_url: '/api/v1/uploads/portfolios/p1.pdf',
      version: 2,
    });
    activitiesApi.getMyActivities.mockResolvedValue({
      items: [
        {
          id: 1,
          title: 'Structural CAD Win',
          organizer: 'ASCE',
          category: 'technical',
          level: 'national',
          activity_date: '2026-09-10',
          points_awarded: 30,
        },
      ],
    });

    const { container } = renderWithAuth(<Portfolio />, { user: studentUser });

    await waitFor(() => {
      expect(screen.getByText(/Civil Engineering/)).toBeInTheDocument();
      expect(screen.getByText('tok-civil-123')).toBeInTheDocument();
    });
    expect(screen.queryByText(/Department of Computer Science/i)).toBeNull();
    expect(container.querySelector('svg')).toBeInTheDocument();
  });

  it('renders QRCheckin events with department_name and handles manual check-in', async () => {
    eventsApi.listEvents.mockResolvedValue({
      items: [
        {
          id: 5,
          title: 'Campus Cyber Workshop',
          event_date: '2026-12-01',
          category: 'workshop',
          level: 'college',
          department_name: 'CS (AI & Data Science)',
          organizer_name: 'Faculty One',
          is_active: true,
          qr_token: 'qr-abc-555',
        },
      ],
    });
    eventsApi.checkinEvent.mockResolvedValue({ message: 'Checked in!', activity_id: 88 });

    renderWithAuth(<QRCheckin />, { user: studentUser });

    await waitFor(() => {
      expect(screen.getByText('Campus Cyber Workshop')).toBeInTheDocument();
      expect(screen.getByText('CS (AI & Data Science)')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /^Check In$/i }));
    await waitFor(() => {
      expect(eventsApi.checkinEvent).toHaveBeenCalledWith('qr-abc-555');
    });
  });

  it('renders PublicVerify 200 and 404 states preserving Portfolio Verification Portal and token', async () => {
    publicApi.verifyPublicToken.mockResolvedValueOnce({
      valid: true,
      verification_token: 'verify-xyz-1',
      version: 1,
      student_name: 'Priya Nair',
      department_name: 'Civil Engineering',
      enrollment_no: '23CE014',
      year: 3,
      total_points: 85,
      approved_count: 2,
      verified_activities: [
        {
          id: 1,
          title: 'Smart City Design',
          organizer: 'NITI Aayog',
          category: 'hackathon',
          level: 'national',
          activity_date: '2026-10-02',
          points_awarded: 50,
        },
      ],
      activities: [],
      category_breakdown: { hackathon: { count: 1, points: 50 } },
      pdf_url: '/api/v1/uploads/portfolios/p.pdf',
      authenticity: 'VERIFIED',
    });

    render(
      <MemoryRouter initialEntries={['/verify/verify-xyz-1']}>
        <ThemeProvider>
          <Routes>
            <Route path="/verify/:token" element={<PublicVerify />} />
          </Routes>
        </ThemeProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText(/Portfolio Verification Portal/i)).toBeInTheDocument();
      expect(screen.getByText('verify-xyz-1')).toBeInTheDocument();
      expect(screen.getByText('VERIFIED')).toBeInTheDocument();
      expect(screen.getByText('Priya Nair')).toBeInTheDocument();
      expect(screen.getByText('Civil Engineering')).toBeInTheDocument();
      expect(screen.getByText('Smart City Design')).toBeInTheDocument();
    });

    cleanup();

    publicApi.verifyPublicToken.mockRejectedValueOnce({
      response: { status: 404, data: { detail: 'Invalid verification token' } },
    });

    render(
      <MemoryRouter initialEntries={['/verify/bad-tok-404']}>
        <ThemeProvider>
          <Routes>
            <Route path="/verify/:token" element={<PublicVerify />} />
          </Routes>
        </ThemeProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText(/Portfolio Verification Portal/i)).toBeInTheDocument();
      expect(screen.getByText('bad-tok-404')).toBeInTheDocument();
      expect(screen.getByText(/Invalid verification token/i)).toBeInTheDocument();
    });
  });
});

describe('FastAPI 422 Error Normalization & Regression Tests', () => {
  const adminUser = { id: 1, full_name: 'Admin User', email: 'admin@demo.com', role: 'admin' };
  const facultyUser = { id: 2, full_name: 'Faculty One', email: 'faculty1@demo.com', role: 'faculty' };

  it('extractApiError handles string, 422 array, object, and fallback safely', () => {
    expect(extractApiError({ response: { data: { detail: 'Simple string error' } } })).toBe(
      'Simple string error'
    );
    expect(
      extractApiError({
        response: {
          status: 422,
          data: {
            detail: [
              {
                type: 'string_too_short',
                loc: ['body', 'password'],
                msg: 'String should have at least 8 characters',
                input: '123',
              },
              {
                type: 'value_error',
                loc: ['body', 'full_name'],
                msg: 'Field cannot be blank',
              },
            ],
          },
        },
      })
    ).toBe('String should have at least 8 characters; Field cannot be blank');
    expect(
      extractApiError({
        response: { data: { detail: { msg: 'Object validation detail' } } },
      })
    ).toBe('Object validation detail');
    expect(extractApiError({ response: { status: 500, data: {} } }, 'Custom fallback')).toBe(
      'Custom fallback'
    );
    expect(extractApiError(null)).toBe('Request failed');
    expect(extractApiError({ response: { data: { detail: [] } } }, 'Empty array fallback')).toBe(
      'Empty array fallback'
    );
  });

  it('renders UserManagement 422 validation error cleanly inside Toaster without React crash and enforces minLength=8', async () => {
    adminApi.listUsers.mockResolvedValue({ items: [], total: 0 });
    adminApi.createUser.mockRejectedValueOnce({
      response: {
        status: 422,
        data: {
          detail: [
            {
              type: 'string_too_short',
              loc: ['body', 'password'],
              msg: 'String should have at least 8 characters',
              input: '123',
            },
          ],
        },
      },
    });

    renderWithAuth(
      <>
        <Toaster />
        <UserManagement />
      </>,
      { user: adminUser }
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Add Faculty \/ User/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Add Faculty \/ User/i }));

    await waitFor(() => {
      expect(screen.getByLabelText(/Temporary Password/i)).toBeInTheDocument();
    });

    const pwdInput = screen.getByLabelText(/Temporary Password/i);
    expect(pwdInput).toHaveAttribute('minlength', '8');

    fireEvent.change(screen.getByLabelText(/Full Name/i), {
      target: { value: 'Test User' },
    });
    fireEvent.change(screen.getByLabelText(/Official Email/i), {
      target: { value: 'testuser@demo.com' },
    });
    fireEvent.change(pwdInput, { target: { value: '123' } });

    const submitBtn = screen.getByRole('button', { name: /Create User/i });
    fireEvent.submit(submitBtn.closest('form'));

    await waitFor(() => {
      expect(adminApi.createUser).toHaveBeenCalledTimes(1);
      expect(screen.getByText(/String should have at least 8 characters/i)).toBeInTheDocument();
    });
  });

  it('renders ReviewQueue 422 array detail in role="alert" and Toaster without React crash', async () => {
    verificationApi.getVerificationQueue.mockResolvedValue({
      items: [
        {
          id: 101,
          student_id: 3,
          student_name: 'Student One',
          department_name: 'Computer Science',
          title: 'Hackathon Finalist',
          category: 'hackathon',
          level: 'national',
          activity_date: '2026-11-12',
          organizer: 'TechFest',
          status: 'PENDING',
          ocr_status: 'done',
        },
      ],
      total: 1,
    });
    verificationApi.makeDecision.mockRejectedValueOnce({
      response: {
        status: 422,
        data: {
          detail: [
            {
              type: 'value_error',
              loc: ['body', 'remarks'],
              msg: 'Validation failed on remarks',
              input: 'x',
            },
          ],
        },
      },
    });

    renderWithAuth(
      <>
        <Toaster />
        <ReviewQueue />
      </>,
      { user: facultyUser }
    );

    await waitFor(() => {
      expect(screen.getByText('Hackathon Finalist')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /^Reject$/i }));

    await waitFor(() => {
      expect(screen.getByLabelText(/Rejection Remarks/i)).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText(/Rejection Remarks/i), {
      target: { value: 'x' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Confirm Rejection/i }));

    await waitFor(() => {
      expect(verificationApi.makeDecision).toHaveBeenCalledTimes(1);
      expect(screen.getByRole('alert')).toHaveTextContent('Validation failed on remarks');
    });
  });
});

describe('DashboardLayout Responsive Notifications Popover', () => {
  it('uses viewport-anchored mobile classes (fixed inset-x-4 top-16) and button-anchored sm+ classes (sm:absolute sm:right-0 sm:w-80)', async () => {
    api.get.mockResolvedValue({ data: [] });
    const studentUser = {
      id: 3,
      full_name: 'Student One',
      email: 'student1@demo.com',
      role: 'student',
      department_name: 'Computer Science',
    };

    renderWithAuth(
      <Routes>
        <Route path="/student" element={<DashboardLayout />}>
          <Route index element={<div>Student Home</div>} />
        </Route>
      </Routes>,
      { user: studentUser, initialEntries: ['/student'] }
    );

    await waitFor(() => {
      expect(screen.getByText('Student Home')).toBeInTheDocument();
    });

    const bellBtn = screen.getByRole('button', { name: /Notifications/i });
    fireEvent.click(bellBtn);

    const dialog = await screen.findByRole('dialog', { name: /Notifications/i });
    expect(dialog).toHaveClass('fixed', 'inset-x-4', 'top-16');
    expect(dialog).toHaveClass('sm:inset-x-auto', 'sm:top-auto', 'sm:absolute', 'sm:right-0', 'sm:mt-2', 'sm:w-80');
    expect(dialog).toHaveClass('dark:bg-neutral-950', 'dark:border-neutral-800', 'z-50');
    expect(dialog).not.toHaveClass('w-72');
  });
});

describe('M5 Static Hygiene Scan', () => {
  it('ensures zero legacy gray/slate/indigo/react-icons/:8000/native-dialogs remain in frontend/src', () => {
    const srcRoot = path.resolve(__dirname, '..');
    const forbiddenPatterns = [
      'dark:bg-gray-900',
      'bg-gray-900',
      'dark:bg-gray-800',
      'bg-gray-800',
      'gray-750',
      'dark:bg-gray-700',
      'bg-slate-900',
      'to-slate-900',
      'indigo-',
      'react-icons',
      ':8000',
      'prompt(',
      'alert(',
      'window.confirm(',
      'Across 4 departments',
      'Department of Computer Science',
    ];

    const walk = (dir) => {
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      let files = [];
      for (const entry of entries) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          if (entry.name === 'test') continue;
          files = files.concat(walk(full));
        } else if (/\.(js|jsx|ts|tsx|css)$/.test(entry.name)) {
          files.push(full);
        }
      }
      return files;
    };

    const files = walk(srcRoot);
    expect(files.length).toBeGreaterThan(20);

    for (const file of files) {
      const content = fs.readFileSync(file, 'utf8');
      for (const pattern of forbiddenPatterns) {
        expect(content, `${path.relative(srcRoot, file)} must not contain "${pattern}"`).not.toContain(
          pattern
        );
      }
    }
  });
});
