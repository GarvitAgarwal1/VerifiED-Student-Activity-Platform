import { useState, useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  Award,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Plus,
  Calendar,
  Search,
  ExternalLink,
  QrCode,
  FileBadge2,
  Trophy,
  BarChart3,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import toast from 'react-hot-toast';
import { useAuth } from '../../context/AuthContext';
import { getMyActivities, getActivitySummary } from '../../api/activities';
import { listEvents } from '../../api/events';
import { resolveApiUrl } from '../../utils/url';
import {
  PageTransition,
  MotionCard,
  StatCard,
  StatusBadge,
  EmptyState,
  SkeletonLoader,
} from '../../components/ui';

export default function StudentDashboard() {
  const { user } = useAuth();
  const [activities, setActivities] = useState([]);
  const [summary, setSummary] = useState(null);
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filterStatus, setFilterStatus] = useState('ALL');
  const [searchTerm, setSearchTerm] = useState('');

  useEffect(() => {
    fetchDashboard();
  }, []);

  const fetchDashboard = async () => {
    try {
      setLoading(true);
      const [sumRes, actRes, evRes] = await Promise.allSettled([
        getActivitySummary(),
        getMyActivities({ page_size: 50 }),
        listEvents({ is_active: true }),
      ]);

      if (sumRes.status === 'fulfilled') {
        setSummary(sumRes.value);
      }

      if (actRes.status === 'fulfilled') {
        const items = actRes.value?.items || (Array.isArray(actRes.value) ? actRes.value : []);
        setActivities(items);
      } else {
        toast.error('Could not load your activities');
      }

      if (evRes.status === 'fulfilled') {
        setEvents(evRes.value?.items || []);
      }
    } finally {
      setLoading(false);
    }
  };

  const fallbackPoints = activities
    .filter((a) => a.status === 'APPROVED')
    .reduce((sum, a) => sum + (a.points_awarded || 0), 0);

  const totalPoints = summary?.total_points ?? summary?.total_approved_points ?? fallbackPoints;
  const targetPoints = summary?.target_points ?? 100;
  const progressPercent = Math.min(
    100,
    Math.round(summary?.progress_percent ?? (targetPoints > 0 ? (totalPoints / targetPoints) * 100 : 0))
  );

  const approvedCount =
    summary?.counts_by_status?.APPROVED ?? activities.filter((a) => a.status === 'APPROVED').length;
  const pendingCount =
    summary?.counts_by_status?.PENDING ?? activities.filter((a) => a.status === 'PENDING').length;
  const flaggedCount =
    summary?.counts_by_status?.FLAGGED ?? activities.filter((a) => a.status === 'FLAGGED').length;

  const categoryChartData = useMemo(() => {
    const map = summary?.points_by_category;
    if (map && Object.keys(map).length > 0) {
      return Object.entries(map).map(([cat, pts]) => ({
        category: cat.replace(/_/g, ' '),
        points: pts,
      }));
    }
    const localMap = {};
    activities
      .filter((a) => a.status === 'APPROVED')
      .forEach((a) => {
        localMap[a.category] = (localMap[a.category] || 0) + (a.points_awarded || 0);
      });
    return Object.entries(localMap).map(([cat, pts]) => ({
      category: cat.replace(/_/g, ' '),
      points: pts,
    }));
  }, [summary, activities]);

  const filteredActivities = activities.filter((item) => {
    const matchesStatus = filterStatus === 'ALL' || item.status === filterStatus;
    const q = searchTerm.toLowerCase();
    const matchesSearch =
      !q ||
      item.title?.toLowerCase().includes(q) ||
      item.organizer?.toLowerCase().includes(q) ||
      item.category?.toLowerCase().includes(q);
    return matchesStatus && matchesSearch;
  });

  return (
    <PageTransition className="space-y-6">
      {/* Welcome Hero */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-purple-700 via-purple-600 to-fuchsia-700 dark:from-purple-950 dark:via-purple-900 dark:to-neutral-950 border border-purple-500/30 p-6 sm:p-8 text-white shadow-lg">
        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
          <div className="space-y-2 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              {user?.department_name && (
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-white/15 text-white border border-white/20">
                  {user.department_name}
                </span>
              )}
              {summary?.department_rank && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-400/20 text-amber-200 border border-amber-300/30">
                  <Trophy className="h-3.5 w-3.5" />
                  Dept Rank #{summary.department_rank}
                  {summary.department_students_count ? ` / ${summary.department_students_count}` : ''}
                </span>
              )}
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
              Welcome back, {user?.full_name || 'Student'}
            </h1>
            <p className="text-purple-100 text-sm sm:text-base max-w-2xl">
              Track your verified academic accomplishments, live OCR parsing status, and graduation accreditation credits.
            </p>
          </div>

          <div className="flex flex-wrap gap-2.5">
            <Link
              to="/student/add-activity"
              className="inline-flex items-center px-4 py-2.5 rounded-xl text-sm font-bold bg-white text-purple-700 hover:bg-purple-50 shadow-sm transition-all"
            >
              <Plus className="mr-1.5 h-4 w-4" /> Submit Activity
            </Link>
            <Link
              to="/student/qr"
              className="inline-flex items-center px-4 py-2.5 rounded-xl text-sm font-semibold bg-white/15 hover:bg-white/25 text-white border border-white/20 transition-all"
            >
              <QrCode className="mr-1.5 h-4 w-4" /> QR Check-in
            </Link>
            <Link
              to="/student/portfolio"
              className="inline-flex items-center px-4 py-2.5 rounded-xl text-sm font-semibold bg-white/15 hover:bg-white/25 text-white border border-white/20 transition-all"
            >
              <FileBadge2 className="mr-1.5 h-4 w-4" /> Portfolio
            </Link>
          </div>
        </div>
        <div className="absolute -right-10 -bottom-10 w-52 h-52 bg-white/10 rounded-full blur-2xl pointer-events-none" />
      </div>

      {/* Stat Cards */}
      {loading ? (
        <SkeletonLoader variant="stat" count={4} />
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard
            title="Accreditation Points"
            value={totalPoints}
            subtitle={`Target: ${targetPoints} pts`}
            trend={`${progressPercent}%`}
            icon={Award}
            accent="purple"
            delay={0.02}
          />
          <StatCard
            title="Approved Records"
            value={approvedCount}
            subtitle="Faculty verified"
            icon={CheckCircle2}
            accent="emerald"
            delay={0.06}
          />
          <StatCard
            title="Under Review"
            value={pendingCount}
            subtitle="Awaiting faculty"
            icon={Clock}
            accent="amber"
            delay={0.1}
          />
          <StatCard
            title="Flagged Claims"
            value={flaggedCount}
            subtitle="Needs attention"
            icon={AlertTriangle}
            accent="orange"
            delay={0.14}
          />
        </div>
      )}

      {/* Progress & Category Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <MotionCard className="lg:col-span-5 flex flex-col justify-between" delay={0.08}>
          <div>
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-neutral-950 dark:text-white">
                Graduation Credit Progress
              </h2>
              <span className="text-xs font-bold text-purple-600 dark:text-purple-400 tabular-nums">
                {totalPoints} / {targetPoints} pts
              </span>
            </div>
            <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
              Accumulate verified co-curricular credits toward your institutional milestone.
            </p>

            <div className="mt-4 w-full h-3 rounded-full bg-neutral-100 dark:bg-neutral-900 overflow-hidden border border-neutral-200 dark:border-neutral-800">
              <div
                className="h-full rounded-full bg-gradient-to-r from-purple-600 to-fuchsia-500 transition-all duration-500"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
            <div className="mt-2 flex items-center justify-between text-xs text-neutral-500 dark:text-neutral-400">
              <span>{progressPercent}% completed</span>
              <span>{Math.max(0, targetPoints - totalPoints)} pts remaining</span>
            </div>
          </div>

          <div className="mt-6 pt-4 border-t border-neutral-200 dark:border-neutral-800">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                Active Campus Events
              </span>
              <Link
                to="/student/qr"
                className="text-xs font-semibold text-purple-600 dark:text-purple-400 hover:underline"
              >
                View All
              </Link>
            </div>
            {events.length === 0 ? (
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                No active events open for QR check-in right now.
              </p>
            ) : (
              <div className="space-y-2">
                {events.slice(0, 2).map((ev) => (
                  <div
                    key={ev.id}
                    className="flex items-center justify-between gap-2 rounded-xl bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-neutral-900 dark:text-white truncate">
                        {ev.title}
                      </p>
                      <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                        {ev.event_date}
                      </p>
                    </div>
                    <Link
                      to="/student/qr"
                      className="flex-shrink-0 px-2.5 py-1 rounded-lg bg-purple-600 hover:bg-purple-500 text-white font-semibold"
                    >
                      Check In
                    </Link>
                  </div>
                ))}
              </div>
            )}
          </div>
        </MotionCard>

        <MotionCard className="lg:col-span-7" delay={0.12}>
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-purple-600 dark:text-purple-400" />
              <h2 className="text-base font-bold text-neutral-950 dark:text-white">
                Points by Category
              </h2>
            </div>
            <span className="text-xs text-neutral-500 dark:text-neutral-400">
              Approved submissions
            </span>
          </div>

          {categoryChartData.length === 0 ? (
            <div className="h-52 flex items-center justify-center text-xs text-neutral-500 dark:text-neutral-400">
              Approved category points will appear here once faculty verifies a submission.
            </div>
          ) : (
            <div className="h-52 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={categoryChartData} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#525252" opacity={0.2} />
                  <XAxis
                    dataKey="category"
                    tick={{ fontSize: 11, fill: '#a3a3a3' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#a3a3a3' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0a0a0a',
                      borderColor: '#262626',
                      borderRadius: '12px',
                      fontSize: '12px',
                      color: '#fff',
                    }}
                  />
                  <Bar dataKey="points" fill="#9333ea" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </MotionCard>
      </div>

      {/* Recent Submissions */}
      <MotionCard hover={false} padding="p-0" className="overflow-hidden">
        <div className="p-5 border-b border-neutral-200 dark:border-neutral-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-neutral-950 dark:text-white">
              Your Submitted Activities
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              Verified with human review and automated OCR cross-checking.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-neutral-400" />
              <input
                type="text"
                placeholder="Search activities..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="input-field pl-9 py-2 text-xs sm:w-52"
              />
            </div>

            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              aria-label="Filter activities by status"
              className="input-field py-2 text-xs sm:w-40"
            >
              <option value="ALL">All Statuses</option>
              <option value="APPROVED">Approved</option>
              <option value="PENDING">Pending</option>
              <option value="FLAGGED">Flagged</option>
              <option value="REJECTED">Rejected</option>
            </select>
          </div>
        </div>

        {loading ? (
          <div className="p-5">
            <SkeletonLoader variant="table-row" count={4} />
          </div>
        ) : filteredActivities.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title="No activities found"
              description={
                activities.length === 0
                  ? 'Submit your first co-curricular certificate to start earning accreditation points.'
                  : 'No activities match your current search or status filter.'
              }
              action={
                activities.length === 0 ? (
                  <Link to="/student/add-activity" className="btn-primary">
                    <Plus className="mr-1.5 h-4 w-4" /> Submit Activity
                  </Link>
                ) : null
              }
            />
          </div>
        ) : (
          <>
            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-neutral-200 dark:divide-neutral-800">
              {filteredActivities.map((act) => {
                const proofUrl = resolveApiUrl(act.proof_file_path);
                return (
                  <div key={act.id} className="p-4 space-y-2.5 min-w-0">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold text-sm text-neutral-950 dark:text-white break-words">
                          {act.title}
                        </p>
                        <p className="text-xs text-neutral-500 dark:text-neutral-400 break-words">
                          {act.organizer || 'Internal Event'}
                        </p>
                      </div>
                      <StatusBadge status={act.status} />
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="text-neutral-500 dark:text-neutral-400 flex items-center gap-1">
                        <Calendar className="h-3.5 w-3.5" />
                        {act.activity_date}
                      </span>
                      <div className="flex items-center gap-2">
                        <StatusBadge
                          status={(act.ocr_status || 'pending').toUpperCase()}
                          label={`OCR: ${act.ocr_status || 'pending'}`}
                        />
                        {act.status === 'APPROVED' && (
                          <span className="font-bold text-emerald-600 dark:text-emerald-400">
                            +{act.points_awarded || 0} pts
                          </span>
                        )}
                      </div>
                    </div>
                    {proofUrl && (
                      <a
                        href={proofUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-semibold text-purple-600 dark:text-purple-400 hover:underline"
                      >
                        <ExternalLink className="h-3.5 w-3.5" /> View Proof
                      </a>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="min-w-full divide-y divide-neutral-200 dark:divide-neutral-800 text-left">
                <thead className="bg-neutral-50 dark:bg-neutral-900/70 text-[11px] font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                  <tr>
                    <th className="px-6 py-3.5">Activity</th>
                    <th className="px-6 py-3.5">Category & Level</th>
                    <th className="px-6 py-3.5">Date</th>
                    <th className="px-6 py-3.5">Status & OCR</th>
                    <th className="px-6 py-3.5 text-right">Points</th>
                    <th className="px-6 py-3.5 text-right">Certificate</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800 text-sm">
                  {filteredActivities.map((act) => {
                    const proofUrl = resolveApiUrl(act.proof_file_path);
                    return (
                      <tr
                        key={act.id}
                        className="hover:bg-neutral-50 dark:hover:bg-neutral-900/50 transition-colors"
                      >
                        <td className="px-6 py-4 max-w-xs">
                          <div className="font-semibold text-neutral-950 dark:text-white break-words">
                            {act.title}
                          </div>
                          <div className="text-xs text-neutral-500 dark:text-neutral-400 truncate">
                            {act.organizer || 'Organized internally'}
                          </div>
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            <span className="capitalize text-xs font-medium px-2 py-0.5 rounded-md bg-neutral-100 dark:bg-neutral-900 text-neutral-700 dark:text-neutral-300 border border-neutral-200 dark:border-neutral-800">
                              {String(act.category || '').replace(/_/g, ' ')}
                            </span>
                            <span className="capitalize text-xs font-semibold px-2 py-0.5 rounded-md bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border border-purple-200/70 dark:border-purple-800/50">
                              {act.level}
                            </span>
                          </div>
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-xs text-neutral-500 dark:text-neutral-400">
                          <span className="inline-flex items-center gap-1.5">
                            <Calendar className="h-3.5 w-3.5" />
                            {act.activity_date}
                          </span>
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <StatusBadge status={act.status} />
                            <StatusBadge
                              status={(act.ocr_status || 'pending').toUpperCase()}
                              label={`OCR: ${act.ocr_status || 'pending'}`}
                            />
                          </div>
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-right font-mono font-bold">
                          {act.status === 'APPROVED' ? (
                            <span className="text-emerald-600 dark:text-emerald-400">
                              +{act.points_awarded || 0} pts
                            </span>
                          ) : (
                            <span className="text-neutral-400 text-xs">--</span>
                          )}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-right text-xs">
                          {proofUrl ? (
                            <a
                              href={proofUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 font-semibold text-purple-600 dark:text-purple-400 hover:underline"
                            >
                              View Proof <ExternalLink className="h-3.5 w-3.5" />
                            </a>
                          ) : (
                            <span className="text-neutral-400">None</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </MotionCard>
    </PageTransition>
  );
}
