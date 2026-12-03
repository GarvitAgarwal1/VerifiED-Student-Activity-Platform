import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

// jsdom polyfills for ThemeContext and Framer Motion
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
}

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
    interceptors: {
      request: { use: vi.fn() },
      response: { use: vi.fn() },
    },
  },
}));

import { authService } from '../api/auth';
import api from '../api/axios';
import { AuthProvider } from '../context/AuthContext';
import { ThemeProvider, useTheme } from '../context/ThemeContext';
import VerifiedLogo from '../components/VerifiedLogo';
import Login from '../pages/Login';
import App from '../App';
import DashboardLayout from '../layouts/DashboardLayout';
import { resolveApiUrl } from '../utils/url';
import {
  PageTransition,
  MotionCard,
  StatCard,
  Modal,
  ConfirmDialog,
  StatusBadge,
  EmptyState,
  SkeletonLoader,
} from '../components/ui';
import { Award } from 'lucide-react';

function renderWithProviders(ui, { initialEntries = ['/'] } = {}) {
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
  api.get.mockRejectedValue({ response: { status: 404 } });
});

afterEach(() => {
  cleanup();
});

describe('VerifiedLogo', () => {
  it('renders crisp inline SVG without any raster img tag and toggles wordmark', () => {
    const { container, rerender } = render(<VerifiedLogo showText />);
    expect(container.querySelectorAll('img')).toHaveLength(0);
    const svg = container.querySelector('svg');
    expect(svg).toBeInTheDocument();
    expect(svg.classList.contains('hidden')).toBe(false);
    expect(screen.getByText('Verifi')).toBeInTheDocument();
    expect(screen.getByText('ED')).toBeInTheDocument();

    rerender(<VerifiedLogo showText={false} />);
    expect(screen.queryByText('Verifi')).not.toBeInTheDocument();
    expect(container.querySelector('svg')).toBeInTheDocument();
  });

  it('scopes SVG gradient IDs uniquely across multiple logo instances', () => {
    const { container } = render(
      <div>
        <VerifiedLogo showText={false} />
        <VerifiedLogo showText={false} />
      </div>
    );
    const gradients = Array.from(container.querySelectorAll('linearGradient'));
    const ids = gradients.map((g) => g.getAttribute('id'));
    expect(ids.length).toBe(6);
    expect(new Set(ids).size).toBe(6);
  });
});

describe('Login page', () => {
  it('omits Register link and Quick Fill Demo controls, and toggles password visibility', () => {
    renderWithProviders(<Login />);

    expect(screen.queryByText(/Register here/i)).toBeNull();
    expect(screen.queryByText(/Quick Fill Demo Accounts/i)).toBeNull();
    expect(document.querySelector('a[href="/register"]')).toBeNull();

    const passwordInput = screen.getByLabelText(/^Password$/i);
    expect(passwordInput).toHaveAttribute('type', 'password');

    const toggleBtn = screen.getByRole('button', { name: /Show password/i });
    fireEvent.click(toggleBtn);
    expect(passwordInput).toHaveAttribute('type', 'text');

    fireEvent.click(screen.getByRole('button', { name: /Hide password/i }));
    expect(passwordInput).toHaveAttribute('type', 'password');
  });

  it('submits credentials via authService.login and displays server error on failure', async () => {
    authService.login.mockRejectedValueOnce({
      response: { data: { detail: 'Incorrect email or password' } },
    });

    renderWithProviders(<Login />);

    fireEvent.change(screen.getByLabelText(/Email Address/i), {
      target: { value: 'student1@demo.com' },
    });
    fireEvent.change(screen.getByLabelText(/^Password$/i), {
      target: { value: 'WrongPass' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Sign In/i }));

    await waitFor(() => {
      expect(authService.login).toHaveBeenCalledWith('student1@demo.com', 'WrongPass');
      expect(screen.getByRole('alert')).toHaveTextContent('Incorrect email or password');
    });
  });
});

describe('App routing & public verification', () => {
  it('redirects /register away to /login when unauthenticated', async () => {
    renderWithProviders(<App />, { initialEntries: ['/register'] });
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Sign In/i })).toBeInTheDocument();
    });
    expect(screen.queryByText(/Register here/i)).toBeNull();
  });

  it('renders /verify/:token placeholder cleanly without redirecting to /login', async () => {
    renderWithProviders(<App />, { initialEntries: ['/verify/abc-token-999'] });
    await waitFor(() => {
      expect(screen.getByText(/Portfolio Verification Portal/i)).toBeInTheDocument();
      expect(screen.getByText('abc-token-999')).toBeInTheDocument();
    });
  });
});

describe('ThemeContext', () => {
  function ThemeProbe() {
    const { theme, isDark, toggleTheme, setTheme } = useTheme();
    return (
      <div>
        <span data-testid="theme-val">{theme}</span>
        <span data-testid="is-dark">{String(isDark)}</span>
        <button type="button" onClick={toggleTheme}>Toggle</button>
        <button type="button" onClick={() => setTheme('light')}>Set Light</button>
        <button type="button" onClick={() => setTheme('dark')}>Set Dark</button>
        <button type="button" onClick={() => setTheme('invalid')}>Set Invalid</button>
      </div>
    );
  }

  it('toggles .dark on html element, validates setTheme, and persists theme to localStorage', () => {
    render(
      <ThemeProvider>
        <ThemeProbe />
      </ThemeProvider>
    );

    expect(screen.getByTestId('theme-val')).toHaveTextContent('light');
    expect(document.documentElement.classList.contains('dark')).toBe(false);

    fireEvent.click(screen.getByText('Set Invalid'));
    expect(screen.getByTestId('theme-val')).toHaveTextContent('light');
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(localStorage.getItem('theme')).toBe('light');

    fireEvent.click(screen.getByText('Toggle'));
    expect(screen.getByTestId('theme-val')).toHaveTextContent('dark');
    expect(screen.getByTestId('is-dark')).toHaveTextContent('true');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(localStorage.getItem('theme')).toBe('dark');

    fireEvent.click(screen.getByText('Set Invalid'));
    expect(screen.getByTestId('theme-val')).toHaveTextContent('dark');
    expect(screen.getByTestId('is-dark')).toHaveTextContent('true');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(localStorage.getItem('theme')).toBe('dark');

    fireEvent.click(screen.getByText('Set Light'));
    expect(screen.getByTestId('theme-val')).toHaveTextContent('light');
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(localStorage.getItem('theme')).toBe('light');

    fireEvent.click(screen.getByText('Set Dark'));
    expect(screen.getByTestId('theme-val')).toHaveTextContent('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
  });
});

describe('resolveApiUrl', () => {
  it('normalizes bare filenames, uploads paths, and local origins while preserving external URLs', () => {
    expect(resolveApiUrl('')).toBe('');
    expect(resolveApiUrl(null)).toBe('');
    expect(resolveApiUrl('cert.pdf')).toBe('/api/v1/uploads/cert.pdf');
    expect(resolveApiUrl('/uploads/cert.pdf')).toBe('/api/v1/uploads/cert.pdf');
    expect(resolveApiUrl('uploads/cert.pdf')).toBe('/api/v1/uploads/cert.pdf');
    expect(resolveApiUrl('/api/v1/uploads/cert.pdf')).toBe('/api/v1/uploads/cert.pdf');
    expect(resolveApiUrl('http://localhost:8000/api/v1/uploads/cert.pdf')).toBe('/api/v1/uploads/cert.pdf');
    expect(resolveApiUrl('http://127.0.0.1:8000/uploads/cert.pdf')).toBe('/api/v1/uploads/cert.pdf');
    expect(resolveApiUrl('https://cdn.example.com/photo.jpg')).toBe('https://cdn.example.com/photo.jpg');
    expect(resolveApiUrl('data:image/png;base64,abc')).toBe('data:image/png;base64,abc');
  });

  it('handles localhost authority boundaries, bare origins, and Windows backslashes safely', () => {
    expect(resolveApiUrl('http://localhost.evil.com/uploads/a.pdf')).toBe(
      'http://localhost.evil.com/uploads/a.pdf'
    );
    expect(resolveApiUrl('https://127.0.0.1.evil.test/uploads/a.pdf')).toBe(
      'https://127.0.0.1.evil.test/uploads/a.pdf'
    );
    expect(resolveApiUrl('http://localhost:8000')).toBe('');
    expect(resolveApiUrl('http://localhost:8000/')).toBe('');
    expect(resolveApiUrl('http://127.0.0.1:8000')).toBe('');
    expect(resolveApiUrl('uploads\\a.pdf')).toBe('/api/v1/uploads/a.pdf');
    expect(resolveApiUrl('.\\uploads\\a.pdf')).toBe('/api/v1/uploads/a.pdf');
    expect(resolveApiUrl('http://localhost:8000/uploads\\a.pdf')).toBe('/api/v1/uploads/a.pdf');
  });
});

describe('Shared UI primitives', () => {
  it('renders PageTransition, MotionCard, StatCard, StatusBadge, EmptyState, SkeletonLoader', () => {
    render(
      <PageTransition>
        <MotionCard>Card Body</MotionCard>
        <StatCard title="Approved Points" value={120} subtitle="This semester" trend="+15%" icon={Award} />
        <StatusBadge status="APPROVED" />
        <StatusBadge status="FLAGGED" />
        <EmptyState title="No Activities" description="Submit your first certificate." />
        <SkeletonLoader variant="stat" count={2} />
      </PageTransition>
    );

    expect(screen.getByText('Card Body')).toBeInTheDocument();
    expect(screen.getByText('Approved Points')).toBeInTheDocument();
    expect(screen.getByText('120')).toBeInTheDocument();
    expect(screen.getByText('Approved')).toBeInTheDocument();
    expect(screen.getByText('Flagged')).toBeInTheDocument();
    expect(screen.getByText('No Activities')).toBeInTheDocument();
  });

  it('handles Modal close and ConfirmDialog confirmation', () => {
    const onClose = vi.fn();
    const onConfirm = vi.fn();
    render(
      <>
        <Modal isOpen title="Preview Modal" onClose={onClose}>
          <p>Modal content</p>
        </Modal>
        <ConfirmDialog
          isOpen
          title="Delete Item"
          message="Are you sure?"
          onClose={onClose}
          onConfirm={onConfirm}
        />
      </>
    );

    expect(screen.getByText('Preview Modal')).toBeInTheDocument();
    expect(screen.getByText('Modal content')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Confirm/i }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalled();
  });
});

describe('DashboardLayout', () => {
  it('renders student navigation, tolerates 404 notifications, and submits changePassword in Settings', async () => {
    localStorage.setItem('access_token', 'test-jwt');
    authService.getMe.mockResolvedValueOnce({
      id: 1,
      full_name: 'Alex Student',
      email: 'student1@demo.com',
      role: 'student',
      department_name: 'Computer Science',
    });
    authService.changePassword.mockResolvedValueOnce({ message: 'Password updated' });

    render(
      <MemoryRouter initialEntries={['/student']}>
        <ThemeProvider>
          <AuthProvider>
            <Routes>
              <Route path="/student" element={<DashboardLayout />}>
                <Route index element={<div>Student Home</div>} />
              </Route>
            </Routes>
          </AuthProvider>
        </ThemeProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Student Home')).toBeInTheDocument();
      expect(screen.getByText('Add Activity')).toBeInTheDocument();
      expect(screen.getByText('Portfolio')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Open Settings/i }));
    await waitFor(() => {
      expect(screen.getByText('verifiED Settings')).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText('Current password'), { target: { value: 'Student@123' } });
    fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'NewPass@123' } });
    fireEvent.change(screen.getByLabelText('Confirm new password'), { target: { value: 'NewPass@123' } });
    fireEvent.click(screen.getByRole('button', { name: /Update Password/i }));

    await waitFor(() => {
      expect(authService.changePassword).toHaveBeenCalledWith('Student@123', 'NewPass@123');
      expect(screen.getByText(/Password updated successfully/i)).toBeInTheDocument();
    });
  });

  it('dismisses notifications popover on Escape and outside click', async () => {
    localStorage.setItem('access_token', 'test-jwt');
    authService.getMe.mockResolvedValueOnce({
      id: 1,
      full_name: 'Alex Student',
      email: 'student1@demo.com',
      role: 'student',
      department_name: 'Computer Science',
    });

    render(
      <MemoryRouter initialEntries={['/student']}>
        <ThemeProvider>
          <AuthProvider>
            <Routes>
              <Route path="/student" element={<DashboardLayout />}>
                <Route index element={<div>Student Home</div>} />
              </Route>
            </Routes>
          </AuthProvider>
        </ThemeProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Student Home')).toBeInTheDocument();
    });

    const bellBtn = screen.getByRole('button', { name: /Notifications/i });
    fireEvent.click(bellBtn);
    await waitFor(() => {
      expect(screen.getByText('No recent notifications.')).toBeInTheDocument();
    });

    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByText('No recent notifications.')).not.toBeInTheDocument();
    });

    fireEvent.click(bellBtn);
    await waitFor(() => {
      expect(screen.getByText('No recent notifications.')).toBeInTheDocument();
    });

    fireEvent.mouseDown(document.body);
    await waitFor(() => {
      expect(screen.queryByText('No recent notifications.')).not.toBeInTheDocument();
    });
  });

  it('resets password form and error message when Settings modal closes', async () => {
    localStorage.setItem('access_token', 'test-jwt');
    authService.getMe.mockResolvedValueOnce({
      id: 1,
      full_name: 'Alex Student',
      email: 'student1@demo.com',
      role: 'student',
      department_name: 'Computer Science',
    });

    render(
      <MemoryRouter initialEntries={['/student']}>
        <ThemeProvider>
          <AuthProvider>
            <Routes>
              <Route path="/student" element={<DashboardLayout />}>
                <Route index element={<div>Student Home</div>} />
              </Route>
            </Routes>
          </AuthProvider>
        </ThemeProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Student Home')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Open Settings/i }));
    await waitFor(() => {
      expect(screen.getByText('verifiED Settings')).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText('Current password'), { target: { value: 'OldPass' } });
    fireEvent.change(screen.getByLabelText('New password'), { target: { value: '123' } });
    fireEvent.change(screen.getByLabelText('Confirm new password'), { target: { value: '123' } });
    fireEvent.click(screen.getByRole('button', { name: /Update Password/i }));

    await waitFor(() => {
      expect(screen.getByText('New password must be at least 6 characters.')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Close Settings/i }));
    await waitFor(() => {
      expect(screen.queryByText('verifiED Settings')).not.toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Open Settings/i }));
    await waitFor(() => {
      expect(screen.getByText('verifiED Settings')).toBeInTheDocument();
    });

    expect(screen.queryByText('New password must be at least 6 characters.')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Current password')).toHaveValue('');
    expect(screen.getByLabelText('New password')).toHaveValue('');
    expect(screen.getByLabelText('Confirm new password')).toHaveValue('');
  });
});

describe('axios concurrent 401 refresh lock', () => {
  it('sends POST /api/v1/auth/refresh only once across concurrent 401 responses and retries all requests', async () => {
    const { default: realAxios } = await vi.importActual('axios');
    const { default: realApi } = await vi.importActual('../api/axios');

    localStorage.setItem('access_token', 'expired-access');
    localStorage.setItem('refresh_token', 'single-use-refresh-1');

    const seenAuthHeaders = [];
    const originalAdapter = realApi.defaults.adapter;
    realApi.defaults.adapter = async (config) => {
      const auth = config.headers?.Authorization || config.headers?.get?.('Authorization');
      seenAuthHeaders.push({ url: config.url, auth });
      if (auth === 'Bearer expired-access') {
        const err = new Error('Unauthorized');
        err.config = config;
        err.response = { status: 401, config, data: { detail: 'Token expired' } };
        throw err;
      }
      return {
        status: 200,
        statusText: 'OK',
        headers: {},
        config,
        data: { ok: true, url: config.url },
      };
    };

    const postSpy = vi.spyOn(realAxios, 'post').mockImplementation(async (url, body) => {
      expect(url).toBe('/api/v1/auth/refresh');
      expect(body).toEqual({ refresh_token: 'single-use-refresh-1' });
      await new Promise((resolve) => setTimeout(resolve, 15));
      return {
        data: {
          access_token: 'fresh-access-2',
          refresh_token: 'fresh-refresh-2',
        },
      };
    });

    try {
      const [notifRes, mineRes] = await Promise.all([
        realApi.get('/notifications'),
        realApi.get('/activities/mine'),
      ]);

      expect(postSpy).toHaveBeenCalledTimes(1);
      expect(notifRes.data).toEqual({ ok: true, url: '/notifications' });
      expect(mineRes.data).toEqual({ ok: true, url: '/activities/mine' });
      expect(localStorage.getItem('access_token')).toBe('fresh-access-2');
      expect(localStorage.getItem('refresh_token')).toBe('fresh-refresh-2');
      expect(
        seenAuthHeaders.filter((h) => h.auth === 'Bearer fresh-access-2')
      ).toHaveLength(2);
    } finally {
      realApi.defaults.adapter = originalAdapter;
      postSpy.mockRestore();
    }
  });

  it('clears tokens once when concurrent 401 refresh fails and guards /verify/ routes from redirect', async () => {
    const { default: realAxios } = await vi.importActual('axios');
    const { default: realApi } = await vi.importActual('../api/axios');

    localStorage.setItem('access_token', 'expired-access');
    localStorage.setItem('refresh_token', 'bad-refresh');

    const originalAdapter = realApi.defaults.adapter;
    realApi.defaults.adapter = async (config) => {
      const err = new Error('Unauthorized');
      err.config = config;
      err.response = { status: 401, config, data: { detail: 'Expired' } };
      throw err;
    };

    const postSpy = vi.spyOn(realAxios, 'post').mockRejectedValue(new Error('Refresh failed'));
    const originalLocation = window.location;
    delete window.location;
    window.location = { pathname: '/verify/abc', href: 'http://localhost/verify/abc' };

    try {
      const results = await Promise.allSettled([
        realApi.get('/notifications'),
        realApi.get('/activities/mine'),
      ]);

      expect(postSpy).toHaveBeenCalledTimes(1);
      expect(results[0].status).toBe('rejected');
      expect(results[1].status).toBe('rejected');
      expect(localStorage.getItem('access_token')).toBeNull();
      expect(localStorage.getItem('refresh_token')).toBeNull();
      expect(window.location.href).toBe('http://localhost/verify/abc');
    } finally {
      window.location = originalLocation;
      realApi.defaults.adapter = originalAdapter;
      postSpy.mockRestore();
    }
  });
});

describe('M4 static hygiene', () => {
  it('confirms Register.jsx is deleted and zero forbidden classes/strings remain in M4-owned files', () => {
    const frontendRoot = path.resolve(__dirname, '../..');
    expect(fs.existsSync(path.join(frontendRoot, 'src/pages/Register.jsx'))).toBe(false);

    const m4Files = [
      'index.html',
      'src/index.css',
      'src/App.jsx',
      'src/components/VerifiedLogo.jsx',
      'src/components/ProtectedRoute.jsx',
      'src/components/LoadingSpinner.jsx',
      'src/layouts/DashboardLayout.jsx',
      'src/pages/Login.jsx',
      'src/utils/url.js',
    ];

    const forbidden = [
      'bg-gray-900',
      'dark:bg-gray-800',
      'gray-750',
      'bg-slate-900',
      'indigo-',
      'verified-icon.png',
      'Register here',
      'Quick Fill Demo',
    ];

    for (const relPath of m4Files) {
      const content = fs.readFileSync(path.join(frontendRoot, relPath), 'utf8');
      for (const token of forbidden) {
        expect(content, `${relPath} should not contain "${token}"`).not.toContain(token);
      }
    }
  });
});