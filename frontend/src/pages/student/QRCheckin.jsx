import { useState, useEffect, useRef } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import toast from 'react-hot-toast';
import {
  CheckSquare,
  Camera,
  CameraOff,
  CheckCircle2,
  AlertCircle,
  Calendar,
  Building2,
  ArrowRight,
  UserCheck,
} from 'lucide-react';
import { listEvents, checkinEvent } from '../../api/events';
import { extractApiError } from '../../api/errors';
import { PageTransition, MotionCard, StatusBadge, EmptyState, SkeletonLoader } from '../../components/ui';

export default function QRCheckin() {
  const [token, setToken] = useState('');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState(null);
  const [error, setError] = useState(null);
  const [events, setEvents] = useState([]);
  const [loadingEvents, setLoadingEvents] = useState(true);
  const [scannerActive, setScannerActive] = useState(false);
  const [scannerError, setScannerError] = useState('');
  const scannerRef = useRef(null);

  useEffect(() => {
    fetchEvents();
    return () => {
      stopScanner();
    };
  }, []);

  const fetchEvents = async () => {
    try {
      setLoadingEvents(true);
      const res = await listEvents();
      setEvents(res.items || []);
    } catch (err) {
      console.error('Failed to load events:', err);
    } finally {
      setLoadingEvents(false);
    }
  };

  const stopScanner = async () => {
    const instance = scannerRef.current;
    scannerRef.current = null;
    setScannerActive(false);
    if (instance) {
      try {
        await instance.stop();
      } catch {
        // Ignore stop errors if scanner wasn't running
      }
      try {
        instance.clear();
      } catch {
        // Ignore clear errors
      }
    }
  };

  const startScanner = async () => {
    setScannerError('');
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function'
    ) {
      setScannerError('Camera access is not supported in this browser environment. Please enter the QR passcode manually.');
      return;
    }

    try {
      setScannerActive(true);
      // Wait for DOM node #qr-reader to mount
      await new Promise((resolve) => setTimeout(resolve, 50));
      const scanner = new Html5Qrcode('qr-reader');
      scannerRef.current = scanner;
      await scanner.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 220, height: 220 } },
        async (decodedText) => {
          await stopScanner();
          setToken(decodedText);
          handleCheckin(decodedText);
        },
        () => {}
      );
    } catch (err) {
      await stopScanner();
      setScannerError(err?.message || 'Unable to access camera. Please paste the event QR token manually.');
    }
  };

  const handleCheckin = async (qrTokenToUse) => {
    const finalToken = qrTokenToUse || token;
    if (!finalToken.trim()) {
      setError('Please enter or scan a valid event QR token.');
      return;
    }

    setError(null);
    setMessage(null);
    setLoading(true);

    try {
      const res = await checkinEvent(finalToken.trim());
      const msg = res.message || 'Check-in verified successfully! Activity recorded.';
      setMessage(msg);
      toast.success(msg);
      setToken('');
      fetchEvents();
    } catch (err) {
      const detail = extractApiError(
        err,
        'Failed to check in with this token. It may be expired or already used.'
      );
      setError(detail);
      toast.error(detail);
    } finally {
      setLoading(false);
    }
  };

  return (
    <PageTransition className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-neutral-950 dark:text-white tracking-tight">
          QR Event Check-in
        </h1>
        <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-1">
          Scan the QR code projected at campus events or enter the event token to record verified attendance.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Scanner & Manual Token */}
        <div className="lg:col-span-6 space-y-5">
          <MotionCard hover={false} className="space-y-4">
            <div className="flex items-center gap-3 pb-3 border-b border-neutral-200 dark:border-neutral-800">
              <div className="p-2.5 rounded-xl bg-purple-50 dark:bg-purple-950/60 text-purple-600 dark:text-purple-400 border border-purple-200/70 dark:border-purple-800/50">
                <CheckSquare className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-neutral-950 dark:text-white">
                  Instant Event Check-in
                </h2>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  Enter passcode token or launch camera QR scanner
                </p>
              </div>
            </div>

            {message && (
              <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/50 text-xs text-emerald-800 dark:text-emerald-300 flex items-start gap-2">
                <CheckCircle2 className="h-4 w-4 mt-0.5 flex-shrink-0" />
                <span className="font-semibold">{message}</span>
              </div>
            )}

            {error && (
              <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/50 text-xs text-rose-800 dark:text-rose-300 flex items-start gap-2">
                <AlertCircle className="h-4 w-4 mt-0.5 flex-shrink-0" />
                <span className="font-semibold">{error}</span>
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleCheckin();
              }}
              className="space-y-4"
            >
              <div>
                <label
                  htmlFor="qr-token-input"
                  className="block text-xs font-bold uppercase tracking-wider text-neutral-600 dark:text-neutral-400 mb-1.5"
                >
                  Event QR Token / Passcode
                </label>
                <input
                  id="qr-token-input"
                  type="text"
                  placeholder="Paste or enter event token..."
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                  className="input-field font-mono"
                />
              </div>

              <button
                type="submit"
                disabled={loading || !token.trim()}
                className="btn-primary w-full"
              >
                {loading ? 'Verifying...' : 'Verify & Check In'}
              </button>
            </form>

            <div className="pt-2 border-t border-neutral-200 dark:border-neutral-800 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                  Camera QR Scanner
                </span>
                <button
                  type="button"
                  onClick={scannerActive ? stopScanner : startScanner}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800/50 hover:bg-purple-100 dark:hover:bg-purple-900/50 transition-colors"
                >
                  {scannerActive ? (
                    <>
                      <CameraOff className="h-3.5 w-3.5" /> Stop Camera Scanner
                    </>
                  ) : (
                    <>
                      <Camera className="h-3.5 w-3.5" /> Start Camera Scanner
                    </>
                  )}
                </button>
              </div>

              {scannerError && (
                <p className="text-xs text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/50 rounded-xl p-3">
                  {scannerError}
                </p>
              )}

              {scannerActive ? (
                <div
                  id="qr-reader"
                  className="w-full rounded-xl overflow-hidden border border-neutral-200 dark:border-neutral-800 bg-black min-h-[220px]"
                />
              ) : (
                <div className="rounded-xl border border-dashed border-neutral-300 dark:border-neutral-800 p-5 text-center bg-neutral-50 dark:bg-neutral-900/40">
                  <Camera className="h-7 w-7 mx-auto text-purple-600 dark:text-purple-400 mb-2" />
                  <p className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                    Camera scanner is idle
                  </p>
                  <p className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-1">
                    Click &ldquo;Start Camera Scanner&rdquo; or choose an active campus event on the right.
                  </p>
                </div>
              )}
            </div>
          </MotionCard>
        </div>

        {/* Events List */}
        <div className="lg:col-span-6">
          <MotionCard hover={false} className="space-y-4">
            <div>
              <h2 className="text-base font-bold text-neutral-950 dark:text-white">
                Ongoing & Upcoming Campus Events
              </h2>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                Events published by faculty with QR attendance verification.
              </p>
            </div>

            {loadingEvents ? (
              <SkeletonLoader variant="card" count={2} />
            ) : events.length === 0 ? (
              <EmptyState
                icon={Calendar}
                title="No active events"
                description="No campus events are currently open for QR check-in."
              />
            ) : (
              <div className="space-y-3">
                {events.map((ev) => (
                  <div
                    key={ev.id}
                    className="p-4 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-neutral-900/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-bold text-sm text-neutral-950 dark:text-white break-words">
                          {ev.title}
                        </h3>
                        <StatusBadge status={ev.is_active ? 'ACTIVE' : 'INACTIVE'} />
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-neutral-500 dark:text-neutral-400">
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="h-3 w-3" /> {ev.event_date}
                        </span>
                        {ev.department_name && (
                          <span className="inline-flex items-center gap-1">
                            <Building2 className="h-3 w-3" /> {ev.department_name}
                          </span>
                        )}
                        {ev.organizer_name && (
                          <span className="inline-flex items-center gap-1">
                            <UserCheck className="h-3 w-3" /> {ev.organizer_name}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2 pt-0.5">
                        <span className="capitalize px-2 py-0.5 rounded-md bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 font-semibold text-[10px]">
                          {String(ev.category || '').replace(/_/g, ' ')}
                        </span>
                        <span className="uppercase text-[10px] font-bold text-neutral-500 dark:text-neutral-400">
                          {ev.level}
                        </span>
                      </div>
                    </div>

                    {ev.qr_token && ev.is_active !== false && (
                      <button
                        type="button"
                        disabled={loading}
                        onClick={() => handleCheckin(ev.qr_token)}
                        className="flex-shrink-0 px-3.5 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                      >
                        Check In <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </MotionCard>
        </div>
      </div>
    </PageTransition>
  );
}
