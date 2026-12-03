import { useState, useEffect } from 'react';
import {
  Users,
  CheckSquare,
  AlertTriangle,
  Award,
  TrendingUp,
  Layers,
  Shield,
  Building2,
  Trophy,
  RefreshCw,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import toast from 'react-hot-toast';
import { getAnalyticsOverview } from '../../api/admin';
import { extractApiError } from '../../api/errors';
import {
  PageTransition,
  MotionCard,
  StatCard,
  EmptyState,
  SkeletonLoader,
} from '../../components/ui';

export default function AnalyticsDashboard() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchOverview();
  }, []);

  const fetchOverview = async () => {
    try {
      setLoading(true);
      const res = await getAnalyticsOverview();
      setData(res);
    } catch (err) {
      toast.error(extractApiError(err, 'Failed to load analytics overview'));
    } finally {
      setLoading(false);
    }
  };

  const departments = data?.department_breakdown || [];
  const monthlyTrends = data?.monthly_trends || [];
  const categoryDist = data?.category_distribution || [];
  const topStudents = data?.top_students || [];
  const maxDeptActivities = Math.max(
    1,
    ...departments.map((d) => d.total_activities || d.approved_count || 0)
  );

  return (
    <PageTransition className="space-y-6">
      {/* Title */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-neutral-950 dark:text-white tracking-tight">
            Institution Analytics &amp; Accreditation
          </h1>
          <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-1">
            Real-time verification overview, NAAC/NIRF activity tracking, and cross-department metrics.
          </p>
        </div>

        <button
          type="button"
          onClick={fetchOverview}
          disabled={loading}
          className="inline-flex items-center px-4 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 text-xs font-semibold text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-900 transition-colors"
        >
          <RefreshCw className={`mr-2 h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          Refresh Analytics
        </button>
      </div>

      {/* KPI Cards */}
      {loading ? (
        <SkeletonLoader variant="stat" count={4} />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard
            title="Total Submissions"
            value={data?.total_submissions ?? data?.total_activities ?? 0}
            subtitle={`${data?.pending_count ?? 0} pending review`}
            icon={Layers}
            accent="purple"
            delay={0.02}
          />
          <StatCard
            title="Verified & Approved"
            value={data?.approved_count ?? 0}
            trend={`${Math.round(data?.approval_rate ?? 0)}% rate`}
            subtitle={`${data?.total_points_awarded ?? 0} pts awarded`}
            icon={CheckSquare}
            accent="emerald"
            delay={0.06}
          />
          <StatCard
            title="Anomaly Flags"
            value={data?.anomaly_flags_count ?? 0}
            subtitle={`${data?.flagged_count ?? 0} flagged claims`}
            icon={AlertTriangle}
            accent="orange"
            delay={0.1}
          />
          <StatCard
            title="Enrolled Students"
            value={data?.total_students ?? 0}
            subtitle={`Across ${data?.total_departments ?? departments.length} departments`}
            icon={Users}
            accent="blue"
            delay={0.14}
          />
        </div>
      )}

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <MotionCard hover={false}>
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-purple-600 dark:text-purple-400" />
              <h2 className="text-base font-bold text-neutral-950 dark:text-white">
                Monthly Submission Trends
              </h2>
            </div>
            <span className="text-xs text-neutral-500 dark:text-neutral-400">
              Total vs Approved
            </span>
          </div>

          {monthlyTrends.length === 0 ? (
            <EmptyState
              icon={TrendingUp}
              title="No trend data yet"
              description="Monthly activity metrics will populate as submissions arrive."
            />
          ) : (
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={monthlyTrends} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                  <defs>
                    <linearGradient id="purpleTrendFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#9333ea" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#9333ea" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#525252" opacity={0.2} />
                  <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#a3a3a3' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: '#a3a3a3' }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0a0a0a',
                      borderColor: '#262626',
                      borderRadius: '12px',
                      fontSize: '12px',
                      color: '#fff',
                    }}
                  />
                  <Area type="monotone" dataKey="total" stroke="#9333ea" fill="url(#purpleTrendFill)" strokeWidth={2} />
                  <Area type="monotone" dataKey="approved" stroke="#10b981" fill="transparent" strokeWidth={2} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </MotionCard>

        <MotionCard hover={false}>
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <Award className="h-4 w-4 text-purple-600 dark:text-purple-400" />
              <h2 className="text-base font-bold text-neutral-950 dark:text-white">
                Category Distribution
              </h2>
            </div>
            <span className="text-xs text-neutral-500 dark:text-neutral-400">
              Submissions per category
            </span>
          </div>

          {categoryDist.length === 0 ? (
            <EmptyState
              icon={Award}
              title="No category distribution yet"
              description="Approved and pending category counts will appear here."
            />
          ) : (
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={categoryDist.map((c) => ({
                    ...c,
                    label: String(c.category || '').replace(/_/g, ' '),
                  }))}
                  margin={{ top: 8, right: 12, left: -16, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#525252" opacity={0.2} />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#a3a3a3' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: '#a3a3a3' }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0a0a0a',
                      borderColor: '#262626',
                      borderRadius: '12px',
                      fontSize: '12px',
                      color: '#fff',
                    }}
                  />
                  <Bar dataKey="count" fill="#a855f7" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </MotionCard>
      </div>

      {/* Department Breakdown & Top Students */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <MotionCard hover={false} className="lg:col-span-7">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div className="flex items-center gap-2">
              <Building2 className="h-4 w-4 text-purple-600 dark:text-purple-400" />
              <h2 className="text-base font-bold text-neutral-950 dark:text-white">
                Department Accreditation Breakdown
              </h2>
            </div>
            <span className="text-xs font-semibold text-purple-600 dark:text-purple-400">
              {departments.length} Departments
            </span>
          </div>

          {departments.length === 0 ? (
            <EmptyState
              icon={Building2}
              title="No departments configured"
              description="Add departments to track branch-wise accreditation metrics."
            />
          ) : (
            <div className="space-y-3.5">
              {departments.map((dept) => {
                const count = dept.total_activities ?? 0;
                const pct = Math.round((count / maxDeptActivities) * 100);
                return (
                  <div key={dept.id || dept.code} className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold">
                      <span className="text-neutral-900 dark:text-neutral-100">
                        {dept.name || dept.department_name}{' '}
                        <span className="font-mono text-purple-600 dark:text-purple-400">
                          ({dept.code})
                        </span>
                      </span>
                      <span className="text-neutral-500 dark:text-neutral-400">
                        {dept.approved_count ?? 0} approved • {dept.total_points ?? 0} pts •{' '}
                        {dept.student_count ?? 0} students
                      </span>
                    </div>
                    <div className="w-full bg-neutral-100 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-full h-2 overflow-hidden">
                      <div
                        className="bg-gradient-to-r from-purple-600 to-fuchsia-500 h-full rounded-full transition-all"
                        style={{ width: `${Math.max(count > 0 ? 6 : 0, pct)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </MotionCard>

        <MotionCard hover={false} className="lg:col-span-5 space-y-5">
          <div>
            <div className="flex items-center gap-2 mb-3">
              <Trophy className="h-4 w-4 text-amber-500" />
              <h2 className="text-base font-bold text-neutral-950 dark:text-white">
                Top Accredited Students
              </h2>
            </div>
            {topStudents.length === 0 ? (
              <p className="text-xs text-neutral-500 dark:text-neutral-400 py-4">
                Leaderboard will populate once student submissions are approved.
              </p>
            ) : (
              <div className="space-y-2.5">
                {topStudents.slice(0, 5).map((st, idx) => (
                  <div
                    key={st.id}
                    className="rounded-xl bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-3 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-neutral-950 dark:text-white truncate">
                        #{idx + 1} {st.full_name}
                      </p>
                      <p className="text-neutral-500 dark:text-neutral-400 truncate">
                        {st.department_name || 'N/A'} {st.enrollment_no ? `• ${st.enrollment_no}` : ''}
                      </p>
                    </div>
                    <div className="text-right flex-shrink-0">
                      <span className="font-black text-purple-600 dark:text-purple-400 block">
                        {st.total_points ?? 0} pts
                      </span>
                      <span className="text-[11px] text-neutral-500 dark:text-neutral-400">
                        {st.approved_count ?? 0} feats
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="pt-4 border-t border-neutral-200 dark:border-neutral-800 space-y-2.5 text-xs">
            <h3 className="font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
              Platform Integrity
            </h3>
            <div className="p-3 rounded-xl bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 flex items-center justify-between">
              <span className="text-neutral-600 dark:text-neutral-300 flex items-center gap-2">
                <Shield className="h-4 w-4 text-emerald-500" /> SHA-256 Proof Hashing
              </span>
              <span className="font-bold text-emerald-600 dark:text-emerald-400">Active</span>
            </div>
            <div className="p-3 rounded-xl bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 flex items-center justify-between">
              <span className="text-neutral-600 dark:text-neutral-300 flex items-center gap-2">
                <Award className="h-4 w-4 text-purple-500" /> Active Faculty Reviewers
              </span>
              <span className="font-bold text-purple-600 dark:text-purple-400">
                {data?.total_faculty ?? 0}
              </span>
            </div>
          </div>
        </MotionCard>
      </div>
    </PageTransition>
  );
}
