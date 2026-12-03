import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Sun,
  Moon,
  ShieldCheck,
  Mail,
  Lock,
  Eye,
  EyeOff,
  ArrowRight,
  FileCheck2,
  ScanSearch,
  GlobeLock,
  AlertCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import VerifiedLogo from '../components/VerifiedLogo';
import campusBackdrop from '../assets/campus-backdrop.jpg?inline';

const TRUST_PILLARS = [
  {
    icon: FileCheck2,
    title: 'SHA-256 Proof Integrity',
    desc: 'Every uploaded credential is cryptographically hashed and anchored to an immutable audit trail.',
  },
  {
    icon: ScanSearch,
    title: 'Automated OCR Audit',
    desc: 'Certificate metadata and event timelines are cross-verified automatically prior to faculty sign-off.',
  },
  {
    icon: GlobeLock,
    title: 'Instant Public Ledger',
    desc: 'Share verifiable student activity portfolios with employers and accreditors via signed tokens.',
  },
];

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [imgError, setImgError] = useState(false);

  const { login } = useAuth();
  const { toggleTheme, isDark } = useTheme();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      await login(email, password);
    } catch (err) {
      setError(err.response?.data?.detail || 'Invalid email or password');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-neutral-50 dark:bg-black text-neutral-950 dark:text-neutral-100 overflow-x-hidden transition-colors duration-200">
      {/* Left Editorial Visual Panel */}
      <aside className="hidden lg:flex lg:col-span-7 relative flex-col justify-between p-12 bg-neutral-950 text-white overflow-hidden border-r border-neutral-800/80">
        {/* Layer 1: Radial purple mesh */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-28 -left-24 h-[28rem] w-[28rem] rounded-full bg-purple-600/25 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-32 right-0 h-[26rem] w-[26rem] rounded-full bg-purple-500/20 blur-3xl"
        />

        {/* Layer 2: Crisp inline architectural SVG grid */}
        <svg
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full opacity-25"
          xmlns="http://www.w3.org/2000/svg"
        >
          <defs>
            <pattern id="login-arch-grid" width="44" height="44" patternUnits="userSpaceOnUse">
              <path
                d="M 44 0 L 0 0 0 44"
                fill="none"
                stroke="rgba(168, 85, 247, 0.25)"
                strokeWidth="0.75"
              />
              <circle cx="0" cy="0" r="1.5" fill="rgba(192, 132, 252, 0.45)" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#login-arch-grid)" />
        </svg>

        {/* Layer 3: Campus architectural photography */}
        {!imgError && (
          <img
            src={campusBackdrop}
            alt="University campus architecture"
            onError={() => setImgError(true)}
            className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-20 mix-blend-luminosity"
          />
        )}

        {/* Scrim */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black via-black/65 to-purple-950/35"
        />

        {/* Top Brand Header */}
        <div className="relative z-10 flex items-center justify-between">
          <VerifiedLogo
            className="h-10 w-auto"
            subtitle="Institutional Credential Layer"
            textClassName="[&_span:first-child]:text-white"
          />
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-white/5 border border-white/10 text-purple-200 backdrop-blur-md">
            <ShieldCheck className="h-3.5 w-3.5 text-purple-400" />
            Verified Campus Edition
          </span>
        </div>

        {/* Center Headline */}
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: 'easeOut' }}
          className="relative z-10 max-w-2xl my-auto py-12"
        >
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-purple-400 mb-4">
            Co-Curricular Verification Infrastructure
          </p>
          <h2 className="text-4xl xl:text-5xl font-extrabold tracking-tight leading-[1.1] text-white">
            Cryptographic Trust for{' '}
            <span className="bg-gradient-to-r from-purple-400 via-fuchsia-300 to-purple-200 bg-clip-text text-transparent">
              Student Achievements.
            </span>
          </h2>
          <p className="mt-5 text-base text-neutral-300 leading-relaxed max-w-xl">
            Streamline certificate validation, faculty sign-off, department analytics, and tamper-evident student portfolios inside one unified academic portal.
          </p>

          <div className="mt-10 grid grid-cols-1 gap-4">
            {TRUST_PILLARS.map((pillar, index) => {
              const Icon = pillar.icon;
              return (
                <motion.div
                  key={pillar.title}
                  initial={{ opacity: 0, x: -12 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ duration: 0.35, delay: 0.12 + index * 0.08 }}
                  className="flex items-start gap-4 rounded-2xl bg-white/[0.04] backdrop-blur-md border border-white/10 p-4"
                >
                  <div className="flex-shrink-0 p-2.5 rounded-xl bg-purple-500/15 border border-purple-400/25 text-purple-300">
                    <Icon className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-white">{pillar.title}</h3>
                    <p className="mt-0.5 text-xs text-neutral-400 leading-relaxed">
                      {pillar.desc}
                    </p>
                  </div>
                </motion.div>
              );
            })}
          </div>
        </motion.div>

        {/* Bottom Footer */}
        <div className="relative z-10 flex items-center justify-between text-xs text-neutral-400 border-t border-white/10 pt-5">
          <span>verifiED Academic Ledger</span>
          <span>SHA-256 &bull; OCR Audit &bull; RBAC</span>
        </div>
      </aside>

      {/* Right Authentication Column */}
      <main className="lg:col-span-5 relative flex flex-col justify-center items-center px-4 py-10 sm:px-8">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-0 inset-x-0 h-72 bg-gradient-to-b from-purple-600/10 via-purple-500/5 to-transparent dark:from-purple-600/20 dark:via-purple-900/5"
        />

        <div className="absolute top-5 right-5 z-20">
          <button
            onClick={toggleTheme}
            type="button"
            aria-label="Toggle Theme"
            title={isDark ? 'Switch to Light Mode' : 'Switch to True-Black Dark Mode'}
            className="p-2.5 rounded-xl bg-white/90 dark:bg-neutral-950/90 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 shadow-sm backdrop-blur-md transition-colors focus:outline-none focus:ring-2 focus:ring-purple-500/40"
          >
            {isDark ? (
              <Sun className="h-5 w-5 text-amber-400" />
            ) : (
              <Moon className="h-5 w-5 text-neutral-700" />
            )}
          </button>
        </div>

        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, ease: 'easeOut' }}
          className="relative z-10 w-full max-w-md space-y-6"
        >
          <div className="text-center">
            <div className="flex justify-center mb-4">
              <VerifiedLogo className="h-14 w-auto" showText={false} />
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-neutral-950 dark:text-white">
              Sign in to <span className="text-neutral-950 dark:text-white">Verifi</span>
              <span className="text-purple-600 dark:text-purple-400">ED</span>
            </h1>
            <p className="mt-2 text-xs sm:text-sm text-neutral-500 dark:text-neutral-400">
              Student Activity Platform &amp; Credential Layer
            </p>
            <div className="mt-3.5 inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border border-purple-200/80 dark:border-purple-800/50">
              <ShieldCheck className="h-3.5 w-3.5" />
              Student, Faculty &amp; Admin Portal
            </div>
          </div>

          <form
            onSubmit={handleSubmit}
            className="space-y-5 rounded-2xl bg-white/85 dark:bg-neutral-950/85 backdrop-blur-xl border border-neutral-200/80 dark:border-neutral-800 p-6 sm:p-8 shadow-xl shadow-purple-950/5 dark:shadow-glow transition-colors"
          >
            <AnimatePresence mode="wait">
              {error && (
                <motion.div
                  key="login-error"
                  role="alert"
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.18 }}
                  className="flex items-start gap-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/50 p-3.5 text-xs text-rose-700 dark:text-rose-300 font-medium"
                >
                  <AlertCircle className="h-4 w-4 flex-shrink-0 mt-0.5" />
                  <span>{error}</span>
                </motion.div>
              )}
            </AnimatePresence>

            <div>
              <label
                htmlFor="email-address"
                className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 uppercase tracking-wider mb-1.5"
              >
                Email Address
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-neutral-400 dark:text-neutral-500" />
                <input
                  id="email-address"
                  name="email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@institution.edu"
                  className="block w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 text-neutral-950 dark:text-white placeholder-neutral-400 dark:placeholder-neutral-500 text-sm focus:outline-none focus:ring-2 focus:ring-purple-500/40 focus:border-purple-500 transition-colors"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="password"
                className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 uppercase tracking-wider mb-1.5"
              >
                Password
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-neutral-400 dark:text-neutral-500" />
                <input
                  id="password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="block w-full pl-10 pr-11 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 text-neutral-950 dark:text-white placeholder-neutral-400 dark:placeholder-neutral-500 text-sm focus:outline-none focus:ring-2 focus:ring-purple-500/40 focus:border-purple-500 transition-colors"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 transition-colors focus:outline-none focus:ring-2 focus:ring-purple-500/40"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <motion.button
              type="submit"
              disabled={loading}
              whileHover={loading ? undefined : { scale: 1.01 }}
              whileTap={loading ? undefined : { scale: 0.99 }}
              className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl text-sm font-bold text-white bg-gradient-to-r from-purple-600 to-purple-500 hover:from-purple-500 hover:to-purple-400 shadow-lg shadow-purple-600/25 focus:outline-none focus:ring-2 focus:ring-purple-500 focus:ring-offset-2 dark:focus:ring-offset-black disabled:opacity-50 disabled:cursor-not-allowed transition-all"
            >
              <span>{loading ? 'Authenticating...' : 'Sign In'}</span>
              {!loading && <ArrowRight className="h-4 w-4" />}
            </motion.button>

            <div className="pt-3 border-t border-neutral-200/80 dark:border-neutral-800/80">
              <p className="text-[11px] leading-relaxed text-center text-neutral-500 dark:text-neutral-400">
                Access is restricted to institution-provisioned accounts. Contact your department administrator for credentials.
              </p>
            </div>
          </form>
        </motion.div>
      </main>
    </div>
  );
}