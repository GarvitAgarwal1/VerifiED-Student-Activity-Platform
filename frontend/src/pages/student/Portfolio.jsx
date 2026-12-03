import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import toast from 'react-hot-toast';
import {
  Download,
  RefreshCw,
  CheckCircle2,
  ExternalLink,
  Share2,
  Award,
  Shield,
  Calendar,
  Copy,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { getMyPortfolio, generatePortfolio } from '../../api/portfolio';
import { getMyActivities } from '../../api/activities';
import { extractApiError } from '../../api/errors';
import { resolveApiUrl } from '../../utils/url';
import { PageTransition, MotionCard, EmptyState, SkeletonLoader } from '../../components/ui';

export default function Portfolio() {
  const { user } = useAuth();
  const [portfolio, setPortfolio] = useState(null);
  const [activities, setActivities] = useState([]);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    fetchPortfolioData();
  }, []);

  const fetchPortfolioData = async () => {
    try {
      setLoading(true);
      const [portRes, actRes] = await Promise.allSettled([
        getMyPortfolio({ allowMissing: true }),
        getMyActivities({ status: 'APPROVED', page_size: 50 }),
      ]);

      if (portRes.status === 'fulfilled') {
        setPortfolio(portRes.value || null);
      } else {
        setPortfolio(null);
      }

      if (actRes.status === 'fulfilled') {
        setActivities(actRes.value?.items || []);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleGenerate = async () => {
    try {
      setGenerating(true);
      const created = await generatePortfolio();
      setPortfolio(created);
      toast.success('Portfolio successfully generated and compiled!');
      const actRes = await getMyActivities({ status: 'APPROVED', page_size: 50 }).catch(() => null);
      if (actRes?.items) setActivities(actRes.items);
    } catch (err) {
      toast.error(extractApiError(err, 'Failed to compile portfolio PDF.'));
    } finally {
      setGenerating(false);
    }
  };

  const verifyPath = portfolio?.verification_token
    ? `/verify/${portfolio.verification_token}`
    : '';
  const verifyUrl = verifyPath ? `${window.location.origin}${verifyPath}` : '';

  const copyVerifyLink = async () => {
    if (!verifyUrl) return;
    if (!navigator.clipboard?.writeText) {
      toast.error('Clipboard unavailable');
      return;
    }
    try {
      await navigator.clipboard.writeText(verifyUrl);
      setCopied(true);
      toast.success('Verification link copied');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error('Unable to copy to clipboard');
    }
  };

  const totalPoints = activities.reduce((acc, curr) => acc + (curr.points_awarded || 0), 0);
  const departmentLabel =
    portfolio?.department_name || user?.department_name || 'Department Not Assigned';
  const pdfDownloadUrl = resolveApiUrl(
    portfolio?.pdf_url || portfolio?.pdf_file_path || portfolio?.file_path
  );

  return (
    <PageTransition className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-neutral-950 dark:text-white tracking-tight">
            verifiED Student Portfolio
          </h1>
          <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-1">
            Compile, verify, and download your officially accredited co-curricular transcript.
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={handleGenerate}
            disabled={generating}
            className="btn-primary"
          >
            <RefreshCw className={`mr-2 h-4 w-4 ${generating ? 'animate-spin' : ''}`} />
            {generating ? 'Compiling PDF...' : 'Generate New PDF'}
          </button>

          {pdfDownloadUrl && (
            <a
              href={pdfDownloadUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-sm shadow-sm transition-colors"
            >
              <Download className="mr-2 h-4 w-4" /> Download Official PDF
            </a>
          )}
        </div>
      </div>

      {/* Portfolio Showcase Card */}
      <MotionCard
        hover={false}
        padding="p-6 sm:p-8"
        className="bg-gradient-to-br from-purple-950 via-purple-900 to-black text-white border-purple-500/30 relative overflow-hidden"
      >
        <div className="absolute right-0 top-0 translate-x-12 -translate-y-12 w-64 h-64 bg-purple-500/15 rounded-full blur-3xl pointer-events-none" />

        <div className="relative z-10 flex flex-col lg:flex-row justify-between items-start lg:items-center gap-6">
          <div className="space-y-2 min-w-0">
            <div className="inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold bg-white/10 text-purple-200 border border-white/15">
              <Shield className="mr-1.5 h-3.5 w-3.5 text-purple-300" />
              Authenticated Academic Record
            </div>
            <h2 className="text-2xl sm:text-3xl font-black tracking-tight break-words">
              {portfolio?.student_name || user?.full_name}
            </h2>
            <p className="text-sm text-purple-100/90">
              {user?.enrollment_no ? `Enrollment: ${user.enrollment_no} • ` : ''}
              {user?.year ? `Year ${user.year} • ` : ''}
              {departmentLabel}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-4 bg-white/10 backdrop-blur-md px-5 py-4 rounded-2xl border border-white/15">
              <div>
                <p className="text-[11px] uppercase font-bold text-purple-200 tracking-wider">
                  Accredited Score
                </p>
                <p className="text-2xl sm:text-3xl font-black text-amber-300 mt-0.5 tabular-nums">
                  {totalPoints} pts
                </p>
              </div>
              <div className="h-10 w-px bg-white/20" />
              <div>
                <p className="text-[11px] uppercase font-bold text-purple-200 tracking-wider">
                  Approved Feats
                </p>
                <p className="text-2xl sm:text-3xl font-black text-white mt-0.5 tabular-nums">
                  {activities.length}
                </p>
              </div>
            </div>

            {portfolio?.verification_token && (
              <div className="bg-white p-2.5 rounded-2xl shadow-lg flex-shrink-0">
                <QRCodeSVG
                  value={verifyUrl}
                  size={88}
                  level="M"
                  bgColor="#ffffff"
                  fgColor="#111111"
                />
              </div>
            )}
          </div>
        </div>

        {/* Public Verification Share Bar */}
        {portfolio?.verification_token && (
          <div className="relative z-10 mt-6 pt-5 border-t border-white/15 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-2 text-purple-100 min-w-0">
              <Share2 className="h-4 w-4 text-purple-300 flex-shrink-0" />
              <span>Verification Token:</span>
              <code className="font-mono bg-black/40 px-2.5 py-1 rounded-lg text-purple-200 font-bold break-all">
                {portfolio.verification_token}
              </code>
              {portfolio.version && (
                <span className="text-purple-200/80 font-mono">v{portfolio.version}</span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={copyVerifyLink}
                className="px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white font-semibold transition-colors inline-flex items-center gap-1.5"
              >
                <Copy className="h-3.5 w-3.5" />
                {copied ? 'Copied Link!' : 'Copy Shareable Link'}
              </button>
              <Link
                to={verifyPath}
                className="px-3 py-1.5 rounded-xl bg-white text-purple-900 hover:bg-purple-50 font-semibold transition-colors inline-flex items-center gap-1.5"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Open Public Verify
              </Link>
            </div>
          </div>
        )}
      </MotionCard>

      {/* Verified Activities Included */}
      <MotionCard hover={false} className="space-y-4">
        <div className="flex flex-wrap justify-between items-center gap-2">
          <div>
            <h3 className="text-base font-bold text-neutral-950 dark:text-white">
              Included Verified Achievements
            </h3>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
              Only faculty-approved activities are incorporated into your official PDF portfolio.
            </p>
          </div>
          <span className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/50">
            <CheckCircle2 className="h-3.5 w-3.5" />
            {activities.length} Verified Entries
          </span>
        </div>

        {loading ? (
          <SkeletonLoader variant="card" count={2} />
        ) : activities.length === 0 ? (
          <EmptyState
            icon={Award}
            title="No approved activities yet"
            description="Once faculty reviews and approves your submitted activities, they will automatically appear here and in your PDF portfolio."
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
            {activities.map((act) => (
              <div
                key={act.id}
                className="p-4 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-neutral-900/60 flex justify-between items-start gap-3 min-w-0"
              >
                <div className="min-w-0">
                  <h4 className="font-bold text-sm text-neutral-950 dark:text-white break-words">
                    {act.title}
                  </h4>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5 break-words">
                    {act.organizer}
                  </p>
                  <div className="flex items-center gap-2 text-xs mt-2">
                    <span className="capitalize font-semibold text-purple-600 dark:text-purple-400">
                      {String(act.category || '').replace(/_/g, ' ')}
                    </span>
                    <span className="text-neutral-400">•</span>
                    <span className="uppercase text-[10px] text-neutral-500 dark:text-neutral-400 font-bold">
                      {act.level}
                    </span>
                  </div>
                </div>
                <div className="text-right flex-shrink-0">
                  <span className="font-black text-emerald-600 dark:text-emerald-400 text-sm block tabular-nums">
                    +{act.points_awarded || 0} pts
                  </span>
                  <span className="text-[10px] text-neutral-500 dark:text-neutral-400 inline-flex items-center mt-1">
                    <Calendar className="mr-1 h-3 w-3" /> {act.activity_date}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </MotionCard>
    </PageTransition>
  );
}
