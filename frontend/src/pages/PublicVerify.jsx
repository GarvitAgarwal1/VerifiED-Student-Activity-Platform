import { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import {
  ShieldCheck,
  Award,
  Calendar,
  Building2,
  Download,
  Sun,
  Moon,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Layers,
  GraduationCap,
} from 'lucide-react';
import { verifyPublicToken } from '../api/public';
import { extractApiError } from '../api/errors';
import VerifiedLogo from '../components/VerifiedLogo';
import { useTheme } from '../context/ThemeContext';
import { resolveApiUrl } from '../utils/url';
import { PageTransition, MotionCard, StatusBadge, SkeletonLoader } from '../components/ui';

export default function PublicVerify() {
  const { token } = useParams();
  const { isDark, toggleTheme } = useTheme();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    const loadVerification = async () => {
      if (!token) {
        if (active) {
          setError('Verification token is missing or invalid.');
          setLoading(false);
        }
        return;
      }
      try {
        setLoading(true);
        setError('');
        const res = await verifyPublicToken(token);
        if (!active) return;
        setData(res);
      } catch (err) {
        if (!active) return;
        setData(null);
        setError(
          extractApiError(
            err,
            'Credential not found. This verification token may be invalid, expired, or unavailable.'
          )
        );
      } finally {
        if (active) setLoading(false);
      }
    };

    loadVerification();
    return () => {
      active = false;
    };
  }, [token]);

  const activities = data?.verified_activities || data?.activities || [];
  const pdfHref = resolveApiUrl(data?.pdf_url || data?.file_path);
  const deptDisplay = data?.department_name || data?.department || 'Engineering Department';
  const categoryEntries = Object.entries(data?.category_breakdown || {});

  return (
    <div className="min-h-screen bg-neutral-50 dark:bg-black text-neutral-950 dark:text-neutral-100 transition-colors">
      {/* Top Bar */}
      <header className="sticky top-0 z-20 bg-white/85 dark:bg-black/85 backdrop-blur-xl border-b border-neutral-200 dark:border-neutral-800">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <VerifiedLogo className="h-8 w-auto" subtitle="Public Verification" />
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle Theme"
              title={isDark ? 'Switch to Light Mode' : 'Switch to True-Black Dark Mode'}
              className="p-2 rounded-xl text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 transition-colors"
            >
              {isDark ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4" />}
            </button>
            <Link
              to="/login"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-neutral-100 dark:bg-neutral-900 text-neutral-800 dark:text-neutral-200 hover:bg-neutral-200 dark:hover:bg-neutral-800 border border-neutral-200 dark:border-neutral-800 transition-colors"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Sign In
            </Link>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-8">
        <PageTransition className="space-y-6">
          {/* Persistent Portal Header + Token Card */}
          <MotionCard hover={false} className="overflow-hidden">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="min-w-0">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800/60 mb-2">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Credential Ledger
                </div>
                <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-neutral-950 dark:text-white">
                  Portfolio Verification Portal
                </h1>
                <p className="mt-1 text-xs sm:text-sm text-neutral-500 dark:text-neutral-400">
                  Cryptographically audited student co-curricular credential verification.
                </p>
              </div>

              <div className="min-w-0 rounded-xl bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 px-3.5 py-2.5">
                <span className="block text-[10px] font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                  Verification Token
                </span>
                <span className="mt-0.5 block font-mono text-xs font-semibold text-purple-600 dark:text-purple-400 break-all">
                  {token}
                </span>
              </div>
            </div>
          </MotionCard>

          {loading ? (
            <SkeletonLoader variant="card" count={2} />
          ) : error || !data ? (
            <MotionCard hover={false} className="text-center py-10">
              <div className="mx-auto mb-4 h-12 w-12 rounded-2xl bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-800/60 flex items-center justify-center">
                <AlertTriangle className="h-6 w-6" />
              </div>
              <h2 className="text-lg font-bold text-neutral-950 dark:text-white">
                Verification Record Not Found
              </h2>
              <p className="mt-2 max-w-md mx-auto text-sm text-neutral-600 dark:text-neutral-400">
                {error || 'Verification token is invalid or unavailable.'}
              </p>
              <div className="mt-6">
                <Link to="/login" className="btn-primary">
                  Back to Sign In
                </Link>
              </div>
            </MotionCard>
          ) : (
            <>
              {/* Verified Identity Banner */}
              <MotionCard
                hover={false}
                className="bg-gradient-to-br from-purple-950 via-purple-900 to-black text-white border-purple-500/30"
              >
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
                  <div className="space-y-2 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-400/40">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {data.authenticity || 'VERIFIED'}
                      </span>
                      <span className="text-xs text-purple-200/80 font-mono">
                        Version v{data.version || 1}
                      </span>
                    </div>

                    <h2 className="text-2xl sm:text-3xl font-black tracking-tight break-words">
                      {data.student_name}
                    </h2>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs sm:text-sm text-purple-100/90">
                      <span className="inline-flex items-center gap-1.5">
                        <Building2 className="h-4 w-4 text-purple-300" />
                        {deptDisplay}
                      </span>
                      {data.enrollment_no && (
                        <span className="font-mono bg-white/10 px-2 py-0.5 rounded-md">
                          {data.enrollment_no}
                        </span>
                      )}
                      {data.year && (
                        <span className="inline-flex items-center gap-1">
                          <GraduationCap className="h-4 w-4 text-purple-300" />
                          Year {data.year}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-4 bg-white/10 backdrop-blur-md rounded-2xl px-5 py-4 border border-white/15">
                    <div>
                      <p className="text-[11px] uppercase font-bold tracking-wider text-purple-200">
                        Accredited Points
                      </p>
                      <p className="text-2xl sm:text-3xl font-black text-amber-300 tabular-nums">
                        {data.total_points ?? 0} pts
                      </p>
                    </div>
                    <div className="h-10 w-px bg-white/20" />
                    <div>
                      <p className="text-[11px] uppercase font-bold tracking-wider text-purple-200">
                        Verified Records
                      </p>
                      <p className="text-2xl sm:text-3xl font-black text-white tabular-nums">
                        {data.approved_count ?? activities.length}
                      </p>
                    </div>
                  </div>
                </div>

                {pdfHref && (
                  <div className="mt-5 pt-4 border-t border-white/15 flex flex-wrap items-center justify-between gap-3">
                    <span className="text-xs text-purple-200/80">
                      {data.generated_at
                        ? `Issued on ${new Date(data.generated_at).toLocaleDateString()}`
                        : 'Official Institutional Transcript'}
                    </span>
                    <a
                      href={pdfHref}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white text-purple-900 hover:bg-purple-50 text-xs font-bold shadow-sm transition-colors"
                    >
                      <Download className="h-4 w-4" />
                      Download Official PDF
                    </a>
                  </div>
                )}
              </MotionCard>

              {/* Category Breakdown */}
              {categoryEntries.length > 0 && (
                <MotionCard hover={false}>
                  <div className="flex items-center gap-2 mb-4">
                    <Layers className="h-4 w-4 text-purple-600 dark:text-purple-400" />
                    <h3 className="text-sm font-bold text-neutral-950 dark:text-white">
                      Category Credit Summary
                    </h3>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                    {categoryEntries.map(([category, info]) => (
                      <div
                        key={category}
                        className="rounded-xl bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-3"
                      >
                        <p className="text-xs font-semibold capitalize text-neutral-700 dark:text-neutral-300 truncate">
                          {category.replace(/_/g, ' ')}
                        </p>
                        <p className="mt-1 text-lg font-extrabold text-purple-600 dark:text-purple-400 tabular-nums">
                          +{info?.points ?? 0} pts
                        </p>
                        <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                          {info?.count ?? 0} {info?.count === 1 ? 'activity' : 'activities'}
                        </p>
                      </div>
                    ))}
                  </div>
                </MotionCard>
              )}

              {/* Verified Activities */}
              <MotionCard hover={false}>
                <div className="flex items-center justify-between gap-3 mb-4">
                  <div className="flex items-center gap-2">
                    <Award className="h-5 w-5 text-purple-600 dark:text-purple-400" />
                    <h3 className="text-base font-bold text-neutral-950 dark:text-white">
                      Verified Co-Curricular Achievements
                    </h3>
                  </div>
                  <StatusBadge status="APPROVED" label={`${activities.length} Verified`} />
                </div>

                {activities.length === 0 ? (
                  <p className="py-8 text-center text-sm text-neutral-500 dark:text-neutral-400">
                    No approved activities recorded on this portfolio snapshot.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {activities.map((act, idx) => (
                      <div
                        key={act.id || idx}
                        className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-neutral-900/60 p-4 flex items-start justify-between gap-3 min-w-0"
                      >
                        <div className="min-w-0 flex-1">
                          <h4 className="font-bold text-sm text-neutral-950 dark:text-white break-words">
                            {act.title}
                          </h4>
                          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5 break-words">
                            {act.organizer}
                          </p>
                          <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px]">
                            <span className="capitalize font-semibold px-2 py-0.5 rounded-md bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border border-purple-200/70 dark:border-purple-800/50">
                              {String(act.category || '').replace(/_/g, ' ')}
                            </span>
                            <span className="uppercase font-bold text-neutral-500 dark:text-neutral-400">
                              {act.level}
                            </span>
                            {act.position_or_result && (
                              <span className="text-neutral-600 dark:text-neutral-300 font-medium">
                                • {act.position_or_result}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="text-right flex-shrink-0">
                          <span className="block font-black text-emerald-600 dark:text-emerald-400 text-sm tabular-nums">
                            +{act.points_awarded ?? act.points ?? 0} pts
                          </span>
                          <span className="mt-1 inline-flex items-center text-[11px] text-neutral-500 dark:text-neutral-400">
                            <Calendar className="mr-1 h-3 w-3" />
                            {act.activity_date || act.date}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </MotionCard>
            </>
          )}
        </PageTransition>
      </main>
    </div>
  );
}
