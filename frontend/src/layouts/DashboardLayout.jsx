import { useState, useEffect, useMemo, useRef } from 'react';
import { Outlet, NavLink, useLocation } from 'react-router-dom';
import { AnimatePresence, LayoutGroup, motion } from 'framer-motion';
import toast from 'react-hot-toast';
import {
  LayoutDashboard,
  PlusCircle,
  ListChecks,
  QrCode,
  Award,
  ClipboardCheck,
  CalendarDays,
  Users,
  BarChart3,
  Building2,
  Sliders,
  FileSpreadsheet,
  ScrollText,
  Menu,
  X,
  Bell,
  Settings,
  LogOut,
  Sun,
  Moon,
  ShieldCheck,
  KeyRound,
  User,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import VerifiedLogo from '../components/VerifiedLogo';
import Modal from '../components/ui/Modal';
import api from '../api/axios';
import { authService } from '../api/auth';
import { extractApiError } from '../api/errors';

const roleNavigation = {
  student: [
    { name: 'Dashboard', href: '/student', icon: LayoutDashboard },
    { name: 'Add Activity', href: '/student/add-activity', icon: PlusCircle },
    { name: 'My Activities', href: '/student/activities', icon: ListChecks },
    { name: 'QR Check-in', href: '/student/qr', icon: QrCode },
    { name: 'Portfolio', href: '/student/portfolio', icon: Award },
  ],
  faculty: [
    { name: 'Review Queue', href: '/faculty', icon: ClipboardCheck },
    { name: 'Events', href: '/faculty/events', icon: CalendarDays },
    { name: 'Student History', href: '/faculty/history', icon: Users },
  ],
  admin: [
    { name: 'Analytics', href: '/admin', icon: BarChart3 },
    { name: 'Users', href: '/admin/users', icon: Users },
    { name: 'Departments', href: '/admin/departments', icon: Building2 },
    { name: 'Activities', href: '/admin/activities', icon: ListChecks },
    { name: 'Scoring Rules', href: '/admin/rules', icon: Sliders },
    { name: 'Reports', href: '/admin/reports', icon: FileSpreadsheet },
    { name: 'Audit Log', href: '/admin/audit', icon: ScrollText },
  ],
};

function SidebarLinks({ navigation, userRole, pillId, onNavigate }) {
  return (
    <LayoutGroup id={pillId}>
      <nav className="mt-6 flex-1 px-3 space-y-1">
        {navigation.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.href}
              to={item.href}
              end={item.href === `/${userRole}`}
              onClick={onNavigate}
              className={({ isActive }) =>
                `relative group flex items-center px-3 py-2.5 text-sm font-medium rounded-xl transition-colors ${
                  isActive
                    ? 'text-purple-700 dark:text-purple-300 font-semibold'
                    : 'text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-900 hover:text-neutral-950 dark:hover:text-white'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  {isActive && (
                    <motion.span
                      layoutId={pillId}
                      transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                      className="absolute inset-0 rounded-xl bg-purple-600/10 dark:bg-purple-500/15 border border-purple-500/25"
                    />
                  )}
                  <Icon
                    className={`relative z-10 mr-3 flex-shrink-0 h-5 w-5 transition-colors ${
                      isActive
                        ? 'text-purple-600 dark:text-purple-400'
                        : 'text-neutral-400 dark:text-neutral-500 group-hover:text-neutral-700 dark:group-hover:text-neutral-300'
                    }`}
                  />
                  <span className="relative z-10 truncate">{item.name}</span>
                </>
              )}
            </NavLink>
          );
        })}
      </nav>
    </LayoutGroup>
  );
}

export default function DashboardLayout() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const notificationsRef = useRef(null);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordLoading, setPasswordLoading] = useState(false);
  const [passwordError, setPasswordError] = useState('');
  const [passwordSuccess, setPasswordSuccess] = useState('');

  const { user, logout } = useAuth();
  const { toggleTheme, isDark } = useTheme();
  const location = useLocation();

  const navigation = useMemo(
    () => (user ? roleNavigation[user.role] || [] : []),
    [user]
  );

  const activeNavItem = useMemo(() => {
    const exact = navigation.find((item) => item.href === location.pathname);
    if (exact) return exact;
    return navigation.find(
      (item) => item.href !== `/${user?.role}` && location.pathname.startsWith(item.href)
    );
  }, [navigation, location.pathname, user?.role]);

  useEffect(() => {
    let mounted = true;
    const fetchNotifications = async () => {
      try {
        const res = await api.get('/notifications');
        if (!mounted) return;
        const items = Array.isArray(res.data)
          ? res.data
          : Array.isArray(res.data?.items)
            ? res.data.items
            : [];
        setNotifications(items);
      } catch {
        if (mounted) setNotifications([]);
      }
    };

    if (user) {
      fetchNotifications();
    }
    return () => {
      mounted = false;
    };
  }, [user]);

  useEffect(() => {
    if (!notificationsOpen) return undefined;

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setNotificationsOpen(false);
      }
    };

    const handleOutsideEvent = (e) => {
      if (notificationsRef.current && !notificationsRef.current.contains(e.target)) {
        setNotificationsOpen(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handleOutsideEvent);
    document.addEventListener('click', handleOutsideEvent);
    document.addEventListener('touchstart', handleOutsideEvent);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handleOutsideEvent);
      document.removeEventListener('click', handleOutsideEvent);
      document.removeEventListener('touchstart', handleOutsideEvent);
    };
  }, [notificationsOpen]);

  const resetPasswordForm = () => {
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setPasswordError('');
    setPasswordSuccess('');
  };

  const openSettings = () => {
    resetPasswordForm();
    setSettingsOpen(true);
  };

  const closeSettings = () => {
    resetPasswordForm();
    setSettingsOpen(false);
  };

  const handlePasswordChange = async (e) => {
    e.preventDefault();
    setPasswordError('');
    setPasswordSuccess('');

    if (newPassword.length < 6) {
      setPasswordError('New password must be at least 6 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('New password and confirmation do not match.');
      return;
    }

    setPasswordLoading(true);
    try {
      await authService.changePassword(currentPassword, newPassword);
      setPasswordSuccess('Password updated successfully.');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      toast.success('Password updated successfully');
    } catch (err) {
      const detail = extractApiError(err, 'Unable to update password right now.');
      setPasswordError(detail);
    } finally {
      setPasswordLoading(false);
    }
  };

  const unreadCount = notifications.filter((n) => !n.is_read).length;

  return (
    <div className="h-screen flex overflow-hidden bg-neutral-50 dark:bg-black text-neutral-950 dark:text-neutral-100 transition-colors duration-200">
      {/* Mobile Drawer */}
      <AnimatePresence>
        {sidebarOpen && (
          <div className="fixed inset-0 z-40 flex md:hidden">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="fixed inset-0 bg-black/75 backdrop-blur-sm"
              onClick={() => setSidebarOpen(false)}
            />
            <motion.aside
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'spring', stiffness: 360, damping: 34 }}
              className="relative z-10 flex-1 flex flex-col max-w-xs w-full bg-white dark:bg-neutral-950 border-r border-neutral-200 dark:border-neutral-800 shadow-2xl"
            >
              <div className="flex items-center justify-between px-4 pt-5 pb-2">
                <VerifiedLogo className="h-8 w-auto" subtitle="Activity Platform" />
                <button
                  type="button"
                  aria-label="Close navigation"
                  onClick={() => setSidebarOpen(false)}
                  className="p-2 rounded-xl text-neutral-500 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-900 transition-colors"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto pb-6">
                <SidebarLinks
                  navigation={navigation}
                  userRole={user?.role}
                  pillId="activeNavPillMobile"
                  onNavigate={() => setSidebarOpen(false)}
                />
              </div>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:flex-shrink-0">
        <div className="flex flex-col w-64 bg-white dark:bg-neutral-950 border-r border-neutral-200 dark:border-neutral-800 transition-colors">
          <div className="flex-1 flex flex-col pt-5 pb-4 overflow-y-auto">
            <div className="flex items-center flex-shrink-0 px-4 justify-between">
              <VerifiedLogo className="h-9 w-auto" subtitle="Activity Platform" />
            </div>
            <SidebarLinks
              navigation={navigation}
              userRole={user?.role}
              pillId="activeNavPillDesktop"
            />
          </div>

          <div className="p-4 border-t border-neutral-200 dark:border-neutral-800">
            <div className="rounded-xl bg-neutral-50 dark:bg-neutral-900/70 border border-neutral-200/80 dark:border-neutral-800 p-3">
              <p className="text-xs font-semibold text-neutral-900 dark:text-neutral-100 truncate">
                {user?.full_name || user?.email}
              </p>
              <div className="mt-1 flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold capitalize text-purple-600 dark:text-purple-400">
                  {user?.role}
                </span>
                {user?.department_name && (
                  <span className="text-[10px] text-neutral-500 dark:text-neutral-400 truncate">
                    {user.department_name}
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex flex-col w-0 flex-1 overflow-hidden">
        {/* Glassmorphic Topbar */}
        <header className="sticky top-0 z-20 flex-shrink-0 flex h-16 bg-white/80 dark:bg-black/80 backdrop-blur-xl border-b border-neutral-200 dark:border-neutral-800 transition-colors">
          <button
            type="button"
            aria-label="Open navigation"
            onClick={() => setSidebarOpen(true)}
            className="px-4 border-r border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-900 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-purple-500 md:hidden transition-colors"
          >
            <Menu className="h-5 w-5" />
          </button>

          <div className="flex-1 px-4 sm:px-6 flex justify-between items-center gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold capitalize bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border border-purple-200/70 dark:border-purple-800/50">
                {user?.role} Portal
              </span>
              {activeNavItem && (
                <span className="hidden sm:inline text-sm font-semibold text-neutral-900 dark:text-neutral-100 truncate">
                  {activeNavItem.name}
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2.5">
              <button
                onClick={toggleTheme}
                type="button"
                aria-label="Toggle Theme"
                title={isDark ? 'Switch to Light Mode' : 'Switch to True-Black Dark Mode'}
                className="p-2 rounded-xl text-neutral-500 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-900 focus:outline-none focus:ring-2 focus:ring-purple-500/40 transition-colors"
              >
                {isDark ? (
                  <Sun className="h-5 w-5 text-amber-400" />
                ) : (
                  <Moon className="h-5 w-5 text-neutral-700" />
                )}
              </button>

              <div className="relative" ref={notificationsRef}>
                <button
                  type="button"
                  aria-label="Notifications"
                  aria-expanded={notificationsOpen}
                  onClick={() => setNotificationsOpen((prev) => !prev)}
                  className="relative p-2 rounded-xl text-neutral-500 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-900 focus:outline-none focus:ring-2 focus:ring-purple-500/40 transition-colors"
                >
                  <Bell className="h-5 w-5" />
                  {unreadCount > 0 && (
                    <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-purple-500 ring-2 ring-white dark:ring-black" />
                  )}
                </button>

                <AnimatePresence>
                  {notificationsOpen && (
                    <motion.div
                      role="dialog"
                      aria-label="Notifications panel"
                      initial={{ opacity: 0, y: 6, scale: 0.98 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 6, scale: 0.98 }}
                      transition={{ duration: 0.16 }}
                      className="fixed inset-x-4 top-16 sm:inset-x-auto sm:top-auto sm:absolute sm:right-0 sm:mt-2 sm:w-80 rounded-2xl bg-white dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 shadow-2xl p-4 z-50"
                    >
                      <div className="flex items-center justify-between pb-2.5 border-b border-neutral-200 dark:border-neutral-800">
                        <span className="text-xs font-bold uppercase tracking-wider text-neutral-700 dark:text-neutral-300">
                          Notifications
                        </span>
                        <button
                          type="button"
                          onClick={() => setNotificationsOpen(false)}
                          className="text-xs text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200"
                        >
                          Close
                        </button>
                      </div>
                      <div className="mt-3 max-h-64 overflow-y-auto space-y-2">
                        {notifications.length === 0 ? (
                          <p className="py-6 text-center text-xs text-neutral-500 dark:text-neutral-400">
                            No recent notifications.
                          </p>
                        ) : (
                          notifications.slice(0, 6).map((notif, idx) => (
                            <div
                              key={notif.id || idx}
                              className="rounded-xl bg-neutral-50 dark:bg-neutral-900/70 border border-neutral-200/70 dark:border-neutral-800 p-2.5 text-xs"
                            >
                              <p className="font-semibold text-neutral-900 dark:text-neutral-100">
                                {notif.title || 'Activity Update'}
                              </p>
                              <p className="mt-0.5 text-neutral-500 dark:text-neutral-400">
                                {notif.message || notif.description}
                              </p>
                            </div>
                          ))
                        )}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              <button
                onClick={openSettings}
                type="button"
                aria-label="Open Settings"
                title="Account & System Settings"
                className="p-2 rounded-xl text-neutral-500 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-900 focus:outline-none focus:ring-2 focus:ring-purple-500/40 transition-colors"
              >
                <Settings className="h-5 w-5" />
              </button>

              <div className="flex items-center pl-2.5 border-l border-neutral-200 dark:border-neutral-800 gap-2.5">
                <div className="text-right hidden sm:block">
                  <div className="text-sm font-semibold text-neutral-900 dark:text-neutral-100 leading-tight">
                    {user?.full_name || user?.email}
                  </div>
                  <div className="flex items-center justify-end gap-1.5 mt-0.5">
                    <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold capitalize bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border border-purple-200/70 dark:border-purple-800/50">
                      {user?.role}
                    </span>
                    {user?.department_name && (
                      <span className="text-[10px] text-neutral-500 dark:text-neutral-400">
                        {user.department_name}
                      </span>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={logout}
                  aria-label="Logout"
                  title="Logout"
                  className="p-2 rounded-xl text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 focus:outline-none focus:ring-2 focus:ring-rose-500/40 transition-colors"
                >
                  <LogOut className="h-5 w-5" />
                </button>
              </div>
            </div>
          </div>
        </header>

        {/* Main Scrollable Canvas */}
        <main className="flex-1 relative z-0 overflow-y-auto focus:outline-none bg-neutral-50 dark:bg-black text-neutral-950 dark:text-neutral-100 transition-colors">
          <div className="py-6">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 md:px-8">
              <Outlet />
            </div>
          </div>
        </main>
      </div>

      {/* Settings Modal */}
      <Modal
        isOpen={settingsOpen}
        onClose={closeSettings}
        title="verifiED Settings"
        subtitle="Appearance preferences, account profile & security"
        icon={Settings}
        footer={
          <button
            type="button"
            onClick={closeSettings}
            className="px-4 py-2 text-sm font-semibold rounded-xl bg-purple-600 hover:bg-purple-500 text-white shadow-sm transition-colors"
          >
            Close Settings
          </button>
        }
      >
        <div className="space-y-6">
          <div>
            <label className="text-xs font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider block mb-2.5">
              Appearance Mode
            </label>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => !isDark && toggleTheme()}
                className={`flex items-center justify-center gap-2 px-4 py-3 rounded-xl border text-sm font-semibold transition-all ${
                  isDark
                    ? 'border-purple-500 bg-purple-950/40 text-purple-300 ring-2 ring-purple-500/30'
                    : 'border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-400 hover:bg-neutral-50 dark:hover:bg-neutral-900'
                }`}
              >
                <Moon className="h-4 w-4 text-purple-400" />
                True-Black Dark
              </button>

              <button
                type="button"
                onClick={() => isDark && toggleTheme()}
                className={`flex items-center justify-center gap-2 px-4 py-3 rounded-xl border text-sm font-semibold transition-all ${
                  !isDark
                    ? 'border-purple-600 bg-purple-50 text-purple-700 ring-2 ring-purple-500/30'
                    : 'border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-400 hover:bg-neutral-50 dark:hover:bg-neutral-900'
                }`}
              >
                <Sun className="h-4 w-4 text-amber-500" />
                Light Mode
              </button>
            </div>
          </div>

          <div className="border-t border-neutral-200 dark:border-neutral-800 pt-4">
            <label className="text-xs font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider block mb-3">
              Account Profile
            </label>
            <div className="bg-neutral-50 dark:bg-neutral-900 rounded-xl p-4 space-y-2.5 text-sm border border-neutral-200 dark:border-neutral-800">
              <div className="flex justify-between gap-4">
                <span className="text-neutral-500 dark:text-neutral-400 flex items-center gap-2">
                  <User className="h-4 w-4" /> Full Name
                </span>
                <span className="font-semibold text-neutral-950 dark:text-white text-right">
                  {user?.full_name || 'N/A'}
                </span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-neutral-500 dark:text-neutral-400">Email</span>
                <span className="font-mono text-xs text-neutral-700 dark:text-neutral-300 text-right">
                  {user?.email}
                </span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-neutral-500 dark:text-neutral-400 flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4" /> Assigned Role
                </span>
                <span className="capitalize font-bold text-purple-600 dark:text-purple-400">
                  {user?.role}
                </span>
              </div>
              {user?.department_name && (
                <div className="flex justify-between gap-4">
                  <span className="text-neutral-500 dark:text-neutral-400">Department</span>
                  <span className="font-semibold text-neutral-900 dark:text-neutral-100 text-right">
                    {user.department_name}
                  </span>
                </div>
              )}
              {user?.enrollment_no && (
                <div className="flex justify-between gap-4">
                  <span className="text-neutral-500 dark:text-neutral-400">Enrollment No.</span>
                  <span className="font-mono text-xs font-semibold text-neutral-900 dark:text-neutral-100">
                    {user.enrollment_no}
                  </span>
                </div>
              )}
              {user?.year && (
                <div className="flex justify-between gap-4">
                  <span className="text-neutral-500 dark:text-neutral-400">Academic Year</span>
                  <span className="font-semibold text-neutral-900 dark:text-neutral-100">
                    {user.year} Year
                  </span>
                </div>
              )}
            </div>
          </div>

          <form
            onSubmit={handlePasswordChange}
            className="border-t border-neutral-200 dark:border-neutral-800 pt-4 space-y-3"
          >
            <div className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-purple-600 dark:text-purple-400" />
              <span className="text-xs font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider">
                Change Password
              </span>
            </div>

            {passwordError && (
              <div className="flex items-start gap-2 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/50 p-3 text-xs text-rose-700 dark:text-rose-300">
                <AlertCircle className="h-4 w-4 flex-shrink-0 mt-0.5" />
                <span>{passwordError}</span>
              </div>
            )}

            {passwordSuccess && (
              <div className="flex items-start gap-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/50 p-3 text-xs text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="h-4 w-4 flex-shrink-0 mt-0.5" />
                <span>{passwordSuccess}</span>
              </div>
            )}

            <div className="grid grid-cols-1 gap-2.5">
              <input
                type="password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Current password"
                aria-label="Current password"
                className="input-field"
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="password"
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="New password"
                  aria-label="New password"
                  className="input-field"
                />
                <input
                  type="password"
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Confirm new password"
                  aria-label="Confirm new password"
                  className="input-field"
                />
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={passwordLoading}
                className="btn-primary"
              >
                {passwordLoading ? 'Updating...' : 'Update Password'}
              </button>
            </div>
          </form>

          <div className="rounded-xl bg-purple-50/70 dark:bg-purple-950/30 p-3.5 border border-purple-200/80 dark:border-purple-800/40 text-xs text-purple-800 dark:text-purple-300 flex items-start gap-2.5">
            <ShieldCheck className="h-4 w-4 mt-0.5 flex-shrink-0" />
            <span>
              All activity submissions are audited, cryptographically hashed with SHA-256, and cross-checked against OCR certificate parsing.
            </span>
          </div>
        </div>
      </Modal>
    </div>
  );
}