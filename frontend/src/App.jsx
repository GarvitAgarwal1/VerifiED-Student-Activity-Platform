import { Routes, Route, Navigate } from 'react-router-dom';
import { useAuth } from './context/AuthContext';
import Login from './pages/Login';
import PublicVerify from './pages/PublicVerify';
import ProtectedRoute from './components/ProtectedRoute';
import LoadingSpinner from './components/LoadingSpinner';
import DashboardLayout from './layouts/DashboardLayout';

// Student Pages
import StudentDashboard from './pages/student/Dashboard';
import AddActivity from './pages/student/AddActivity';
import MyActivities from './pages/student/MyActivities';
import QRCheckin from './pages/student/QRCheckin';
import Portfolio from './pages/student/Portfolio';

// Faculty Pages
import FacultyReviewQueue from './pages/faculty/ReviewQueue';
import FacultyEvents from './pages/faculty/Events';
import StudentHistory from './pages/faculty/StudentHistory';

// Admin Pages
import AdminAnalytics from './pages/admin/AnalyticsDashboard';
import UserManagement from './pages/admin/UserManagement';
import Departments from './pages/admin/Departments';
import ScoringRules from './pages/admin/ScoringRules';
import Reports from './pages/admin/Reports';
import AuditLog from './pages/admin/AuditLog';
import AllActivities from './pages/admin/AllActivities';

function App() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-neutral-50 dark:bg-black transition-colors">
        <LoadingSpinner size="lg" />
      </div>
    );
  }

  const getHomeRoute = () => {
    if (!user) return '/login';
    if (user.role === 'student') return '/student';
    if (user.role === 'faculty') return '/faculty';
    if (user.role === 'admin') return '/admin';
    return '/login';
  };

  return (
    <Routes>
      <Route path="/" element={<Navigate to={getHomeRoute()} replace />} />
      <Route path="/login" element={!user ? <Login /> : <Navigate to={getHomeRoute()} replace />} />
      <Route path="/verify/:token" element={<PublicVerify />} />

      {/* Student Routes */}
      <Route path="/student" element={
        <ProtectedRoute allowedRoles={['student']}>
          <DashboardLayout />
        </ProtectedRoute>
      }>
        <Route index element={<StudentDashboard />} />
        <Route path="add-activity" element={<AddActivity />} />
        <Route path="activities" element={<MyActivities />} />
        <Route path="qr" element={<QRCheckin />} />
        <Route path="portfolio" element={<Portfolio />} />
      </Route>

      {/* Faculty Routes */}
      <Route path="/faculty" element={
        <ProtectedRoute allowedRoles={['faculty']}>
          <DashboardLayout />
        </ProtectedRoute>
      }>
        <Route index element={<FacultyReviewQueue />} />
        <Route path="events" element={<FacultyEvents />} />
        <Route path="history" element={<StudentHistory />} />
      </Route>

      {/* Admin Routes */}
      <Route path="/admin" element={
        <ProtectedRoute allowedRoles={['admin']}>
          <DashboardLayout />
        </ProtectedRoute>
      }>
        <Route index element={<AdminAnalytics />} />
        <Route path="users" element={<UserManagement />} />
        <Route path="departments" element={<Departments />} />
        <Route path="activities" element={<AllActivities />} />
        <Route path="rules" element={<ScoringRules />} />
        <Route path="reports" element={<Reports />} />
        <Route path="audit" element={<AuditLog />} />
      </Route>

      {/* Fallback route */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default App;