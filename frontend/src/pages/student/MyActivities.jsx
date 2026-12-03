import { useState, useEffect, useRef } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  PlusCircle,
  Search,
  FileText,
  ExternalLink,
  Calendar,
  Award,
  Pencil,
  RotateCcw,
  Trash2,
  AlertTriangle,
  Sparkles,
  CheckCircle2,
} from 'lucide-react';
import {
  getMyActivities,
  getActivity,
  updateActivity,
  resubmitActivity,
  deleteActivity,
} from '../../api/activities';
import { extractApiError } from '../../api/errors';
import { resolveApiUrl } from '../../utils/url';
import {
  PageTransition,
  MotionCard,
  Modal,
  ConfirmDialog,
  StatusBadge,
  EmptyState,
  SkeletonLoader,
} from '../../components/ui';

const CATEGORIES = [
  'technical',
  'hackathon',
  'sports',
  'cultural',
  'ncc_nss',
  'certification',
  'internship',
  'publication',
  'workshop',
  'social_service',
  'other',
];

const LEVELS = ['college', 'state', 'national', 'international'];

export default function MyActivities() {
  const [searchParams] = useSearchParams();
  const highlightId = searchParams.get('highlight');

  const [activities, setActivities] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filterStatus, setFilterStatus] = useState('ALL');
  const [filterCategory, setFilterCategory] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  const [selectedActivity, setSelectedActivity] = useState(null);
  const [editingActivity, setEditingActivity] = useState(null);
  const [editForm, setEditForm] = useState({});
  const [editSaving, setEditSaving] = useState(false);

  const [appealActivity, setAppealActivity] = useState(null);
  const [appealNote, setAppealNote] = useState('');
  const [appealFile, setAppealFile] = useState(null);
  const [appealSaving, setAppealSaving] = useState(false);

  const [withdrawTarget, setWithdrawTarget] = useState(null);
  const [withdrawing, setWithdrawing] = useState(false);

  const pollCountRef = useRef(0);

  useEffect(() => {
    fetchActivities();
  }, []);

  const fetchActivities = async () => {
    try {
      setLoading(true);
      const res = await getMyActivities({ page_size: 50 });
      const items = res.items || (Array.isArray(res) ? res : []);
      setActivities(items);
      if (highlightId) {
        const match = items.find((a) => String(a.id) === String(highlightId));
        if (match) setSelectedActivity(match);
      }
    } catch (err) {
      console.error('Failed to fetch activities:', err);
      toast.error('Failed to load activities');
    } finally {
      setLoading(false);
    }
  };

  // Live 1s OCR polling while any activity has ocr_status === 'pending' (bounded to ~15 polls)
  const hasPendingOcr = activities.some((a) => (a.ocr_status || a.ocr_result?.status) === 'pending');

  useEffect(() => {
    if (!hasPendingOcr) {
      pollCountRef.current = 0;
      return undefined;
    }

    const timer = setInterval(async () => {
      if (pollCountRef.current >= 15) {
        clearInterval(timer);
        return;
      }
      pollCountRef.current += 1;
      try {
        const pendingItems = activities.filter(
          (a) => (a.ocr_status || a.ocr_result?.status) === 'pending'
        );
        const updates = await Promise.all(
          pendingItems.slice(0, 5).map((item) => getActivity(item.id).catch(() => null))
        );
        const validUpdates = updates.filter(Boolean);
        if (validUpdates.length > 0) {
          setActivities((prev) =>
            prev.map((act) => validUpdates.find((u) => u.id === act.id) || act)
          );
          setSelectedActivity((prev) =>
            prev ? validUpdates.find((u) => u.id === prev.id) || prev : null
          );
        }
      } catch {
        // Ignore transient poll errors
      }
    }, 1000);

    return () => clearInterval(timer);
  }, [hasPendingOcr, activities]);

  const openEditModal = (act) => {
    setEditingActivity(act);
    setEditForm({
      title: act.title || '',
      organizer: act.organizer || '',
      category: act.category || 'technical',
      level: act.level || 'college',
      activity_date: act.activity_date || '',
      position_or_result: act.position_or_result || '',
      description: act.description || '',
    });
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editingActivity) return;
    setEditSaving(true);
    try {
      const updated = await updateActivity(editingActivity.id, editForm);
      setActivities((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
      if (selectedActivity?.id === updated.id) setSelectedActivity(updated);
      setEditingActivity(null);
      toast.success('Activity updated');
    } catch (err) {
      toast.error(extractApiError(err, 'Failed to update activity'));
    } finally {
      setEditSaving(false);
    }
  };

  const openAppealModal = (act) => {
    setAppealActivity(act);
    setAppealNote('');
    setAppealFile(null);
  };

  const handleResubmit = async (e) => {
    e.preventDefault();
    if (!appealActivity) return;
    setAppealSaving(true);
    try {
      let payload;
      if (appealFile) {
        const fd = new FormData();
        fd.append('file', appealFile);
        if (appealNote.trim()) fd.append('note', appealNote.trim());
        payload = fd;
      } else {
        payload = appealNote.trim() ? { note: appealNote.trim() } : {};
      }
      const updated = await resubmitActivity(appealActivity.id, payload);
      setActivities((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
      if (selectedActivity?.id === updated.id) setSelectedActivity(updated);
      setAppealActivity(null);
      pollCountRef.current = 0;
      toast.success('Activity resubmitted for verification');
    } catch (err) {
      toast.error(extractApiError(err, 'Failed to resubmit activity'));
    } finally {
      setAppealSaving(false);
    }
  };

  const handleWithdraw = async () => {
    if (!withdrawTarget) return;
    setWithdrawing(true);
    try {
      await deleteActivity(withdrawTarget.id);
      setActivities((prev) => prev.filter((a) => a.id !== withdrawTarget.id));
      if (selectedActivity?.id === withdrawTarget.id) setSelectedActivity(null);
      setWithdrawTarget(null);
      toast.success('Activity withdrawn');
    } catch (err) {
      toast.error(extractApiError(err, 'Failed to withdraw activity'));
    } finally {
      setWithdrawing(false);
    }
  };

  const filtered = activities.filter((act) => {
    const matchesStatus = filterStatus === 'ALL' || act.status === filterStatus;
    const matchesCategory = filterCategory === 'ALL' || act.category === filterCategory;
    const q = searchQuery.toLowerCase();
    const matchesSearch =
      !q ||
      act.title?.toLowerCase().includes(q) ||
      act.organizer?.toLowerCase().includes(q) ||
      act.category?.toLowerCase().includes(q);
    return matchesStatus && matchesCategory && matchesSearch;
  });

  return (
    <PageTransition className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-neutral-950 dark:text-white tracking-tight">
            My Activities
          </h1>
          <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-1">
            Track live OCR extraction, inspect verification feedback, edit pending claims, or appeal decisions.
          </p>
        </div>

        <Link to="/student/add-activity" className="btn-primary">
          <PlusCircle className="mr-2 h-4 w-4" /> Add New Activity
        </Link>
      </div>

      {/* Filters */}
      <MotionCard hover={false} padding="p-4" className="space-y-3">
        <div className="flex flex-col lg:flex-row gap-3 justify-between lg:items-center">
          <div className="flex flex-col sm:flex-row gap-2.5 flex-1">
            <div className="relative flex-1 sm:max-w-xs">
              <Search className="absolute left-3.5 top-3 h-4 w-4 text-neutral-400" />
              <input
                type="text"
                placeholder="Search by title, organizer..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="input-field pl-10 py-2 text-xs"
              />
            </div>

            <select
              value={filterCategory}
              onChange={(e) => setFilterCategory(e.target.value)}
              aria-label="Filter by category"
              className="input-field py-2 text-xs sm:w-44"
            >
              <option value="ALL">All Categories</option>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c.replace(/_/g, ' ').toUpperCase()}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {['ALL', 'APPROVED', 'PENDING', 'FLAGGED', 'REJECTED'].map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setFilterStatus(st)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-xl transition-colors ${
                  filterStatus === st
                    ? 'bg-purple-600 text-white shadow-sm'
                    : 'bg-neutral-100 dark:bg-neutral-900 text-neutral-600 dark:text-neutral-300 border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-800'
                }`}
              >
                {st === 'ALL' ? 'All' : st.charAt(0) + st.slice(1).toLowerCase()}
              </button>
            ))}
          </div>
        </div>
      </MotionCard>

      {/* List */}
      <MotionCard hover={false} padding="p-0" className="overflow-hidden">
        {loading ? (
          <div className="p-5">
            <SkeletonLoader variant="table-row" count={5} />
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title="No activities found"
              description={
                searchQuery || filterStatus !== 'ALL' || filterCategory !== 'ALL'
                  ? 'Try clearing your search query or filters.'
                  : 'You have not submitted any activities yet.'
              }
              action={
                !searchQuery && filterStatus === 'ALL' ? (
                  <Link to="/student/add-activity" className="btn-primary">
                    <PlusCircle className="mr-2 h-4 w-4" /> Submit Activity
                  </Link>
                ) : null
              }
            />
          </div>
        ) : (
          <>
            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-neutral-200 dark:divide-neutral-800">
              {filtered.map((act) => {
                const ocrStatus = act.ocr_status || act.ocr_result?.status || 'pending';
                const canEdit = act.status === 'PENDING' || act.status === 'FLAGGED';
                const canAppeal = act.status === 'REJECTED' || act.status === 'FLAGGED';
                const canWithdraw = act.status !== 'APPROVED';
                return (
                  <div
                    key={act.id}
                    className={`p-4 space-y-3 min-w-0 ${
                      String(highlightId) === String(act.id)
                        ? 'bg-purple-50/60 dark:bg-purple-950/20'
                        : ''
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2 min-w-0">
                      <div className="min-w-0 flex-1">
                        <h3 className="font-bold text-sm text-neutral-950 dark:text-white break-words">
                          {act.title}
                        </h3>
                        <p className="text-xs text-neutral-500 dark:text-neutral-400 break-words">
                          {act.organizer}
                        </p>
                      </div>
                      <StatusBadge status={act.status} />
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs text-neutral-500 dark:text-neutral-400">
                      <span className="capitalize font-medium">{String(act.category || '').replace(/_/g, ' ')}</span>
                      <span>•</span>
                      <span className="uppercase">{act.level}</span>
                      <span>•</span>
                      <span>{act.activity_date}</span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <StatusBadge status={ocrStatus.toUpperCase()} label={`OCR: ${ocrStatus}`} />
                      {act.points_awarded ? (
                        <span className="font-black text-purple-600 dark:text-purple-400 text-xs">
                          +{act.points_awarded} pts
                        </span>
                      ) : null}
                    </div>

                    <div className="flex flex-wrap gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setSelectedActivity(act)}
                        className="px-3 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-800 text-xs font-semibold text-neutral-700 dark:text-neutral-300"
                      >
                        Details
                      </button>
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => openEditModal(act)}
                          className="px-3 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-800 text-xs font-semibold text-purple-600 dark:text-purple-400"
                        >
                          Edit
                        </button>
                      )}
                      {canAppeal && (
                        <button
                          type="button"
                          onClick={() => openAppealModal(act)}
                          className="px-3 py-1.5 rounded-lg bg-purple-600 text-white text-xs font-semibold"
                        >
                          Appeal
                        </button>
                      )}
                      {canWithdraw && (
                        <button
                          type="button"
                          onClick={() => setWithdrawTarget(act)}
                          className="px-3 py-1.5 rounded-lg text-xs font-semibold text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-900/50"
                        >
                          Withdraw
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="min-w-full divide-y divide-neutral-200 dark:divide-neutral-800 text-left">
                <thead className="bg-neutral-50 dark:bg-neutral-900/70 text-[11px] font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                  <tr>
                    <th className="px-6 py-4">Activity Title</th>
                    <th className="px-6 py-4">Category & Level</th>
                    <th className="px-6 py-4">Date</th>
                    <th className="px-6 py-4">Status & OCR</th>
                    <th className="px-6 py-4">Points</th>
                    <th className="px-6 py-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800 text-sm">
                  {filtered.map((act) => {
                    const ocrStatus = act.ocr_status || act.ocr_result?.status || 'pending';
                    const canEdit = act.status === 'PENDING' || act.status === 'FLAGGED';
                    const canAppeal = act.status === 'REJECTED' || act.status === 'FLAGGED';
                    const canWithdraw = act.status !== 'APPROVED';
                    return (
                      <tr
                        key={act.id}
                        className={`hover:bg-neutral-50 dark:hover:bg-neutral-900/50 transition-colors ${
                          String(highlightId) === String(act.id)
                            ? 'bg-purple-50/50 dark:bg-purple-950/20'
                            : ''
                        }`}
                      >
                        <td className="px-6 py-4 max-w-xs min-w-0">
                          <div className="font-semibold text-neutral-950 dark:text-white break-words">
                            {act.title}
                          </div>
                          <div className="text-xs text-neutral-500 dark:text-neutral-400 break-words">
                            {act.organizer}
                          </div>
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap">
                          <span className="capitalize font-medium text-neutral-800 dark:text-neutral-200">
                            {String(act.category || '').replace(/_/g, ' ')}
                          </span>
                          <span className="block text-[11px] uppercase text-neutral-500 dark:text-neutral-400 font-semibold">
                            {act.level}
                          </span>
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-xs text-neutral-500 dark:text-neutral-400">
                          <span className="inline-flex items-center gap-1.5">
                            <Calendar className="h-3.5 w-3.5" />
                            {act.activity_date}
                          </span>
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap">
                          <div className="flex flex-col items-start gap-1">
                            <StatusBadge status={act.status} />
                            <StatusBadge
                              status={ocrStatus.toUpperCase()}
                              label={`OCR: ${ocrStatus}`}
                            />
                          </div>
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap">
                          {act.points_awarded ? (
                            <span className="font-black text-purple-600 dark:text-purple-400">
                              +{act.points_awarded} pts
                            </span>
                          ) : (
                            <span className="text-xs text-neutral-400">--</span>
                          )}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setSelectedActivity(act)}
                              className="px-2.5 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-900 text-xs font-semibold text-neutral-700 dark:text-neutral-300 inline-flex items-center gap-1"
                            >
                              <FileText className="h-3.5 w-3.5" /> Details
                            </button>
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => openEditModal(act)}
                                aria-label={`Edit ${act.title}`}
                                className="p-1.5 rounded-lg border border-neutral-200 dark:border-neutral-800 hover:bg-purple-50 dark:hover:bg-purple-950/40 text-purple-600 dark:text-purple-400"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                            )}
                            {canAppeal && (
                              <button
                                type="button"
                                onClick={() => openAppealModal(act)}
                                className="px-2.5 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold inline-flex items-center gap-1"
                              >
                                <RotateCcw className="h-3.5 w-3.5" /> Appeal
                              </button>
                            )}
                            {canWithdraw && (
                              <button
                                type="button"
                                onClick={() => setWithdrawTarget(act)}
                                aria-label={`Withdraw ${act.title}`}
                                className="p-1.5 rounded-lg border border-rose-200 dark:border-rose-900/50 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-rose-600 dark:text-rose-400"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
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

      {/* Detail Modal */}
      <Modal
        isOpen={Boolean(selectedActivity)}
        onClose={() => setSelectedActivity(null)}
        title="Activity Overview & OCR Verification"
        subtitle={selectedActivity?.organizer}
        icon={Award}
        maxWidth="max-w-2xl"
        footer={
          selectedActivity && (
            <div className="flex flex-wrap items-center justify-end gap-2">
              {(selectedActivity.status === 'REJECTED' || selectedActivity.status === 'FLAGGED') && (
                <button
                  type="button"
                  onClick={() => {
                    const target = selectedActivity;
                    setSelectedActivity(null);
                    openAppealModal(target);
                  }}
                  className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold"
                >
                  Appeal / Resubmit
                </button>
              )}
              <button
                type="button"
                onClick={() => setSelectedActivity(null)}
                className="px-4 py-2 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 text-xs font-semibold text-neutral-700 dark:text-neutral-300"
              >
                Close
              </button>
            </div>
          )
        }
      >
        {selectedActivity && (
          <div className="space-y-4 text-sm">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <h4 className="text-base font-bold text-neutral-950 dark:text-white break-words">
                {selectedActivity.title}
              </h4>
              <StatusBadge status={selectedActivity.status} size="md" />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-neutral-50 dark:bg-neutral-900 p-3.5 rounded-xl border border-neutral-200 dark:border-neutral-800 text-xs">
              <div>
                <span className="text-neutral-500 dark:text-neutral-400 block">Category</span>
                <span className="font-semibold capitalize">{String(selectedActivity.category || '').replace(/_/g, ' ')}</span>
              </div>
              <div>
                <span className="text-neutral-500 dark:text-neutral-400 block">Level</span>
                <span className="font-semibold capitalize">{selectedActivity.level}</span>
              </div>
              <div>
                <span className="text-neutral-500 dark:text-neutral-400 block">Date</span>
                <span className="font-semibold">{selectedActivity.activity_date}</span>
              </div>
              <div>
                <span className="text-neutral-500 dark:text-neutral-400 block">Points</span>
                <span className="font-bold text-purple-600 dark:text-purple-400">
                  {selectedActivity.points_awarded ? `${selectedActivity.points_awarded} pts` : 'Pending'}
                </span>
              </div>
            </div>

            {selectedActivity.description && (
              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400 block mb-1">
                  Description
                </span>
                <p className="text-xs text-neutral-700 dark:text-neutral-300 bg-neutral-50 dark:bg-neutral-900 p-3 rounded-xl border border-neutral-200 dark:border-neutral-800">
                  {selectedActivity.description}
                </p>
              </div>
            )}

            {/* OCR Details */}
            <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900/70 p-4 space-y-2.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400 inline-flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5 text-purple-500" />
                  OCR Verification Telemetry
                </span>
                <StatusBadge
                  status={(selectedActivity.ocr_status || selectedActivity.ocr_result?.status || 'pending').toUpperCase()}
                  label={selectedActivity.ocr_status || selectedActivity.ocr_result?.status || 'pending'}
                />
              </div>

              {selectedActivity.ocr_result ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                  <div>
                    <span className="text-neutral-500 dark:text-neutral-400">Confidence: </span>
                    <span className="font-bold text-neutral-900 dark:text-white">
                      {selectedActivity.ocr_result.overall_confidence != null
                        ? `${Math.round(selectedActivity.ocr_result.overall_confidence * 100)}%`
                        : 'N/A'}
                    </span>
                  </div>
                  {selectedActivity.ocr_result.extracted_name && (
                    <div>
                      <span className="text-neutral-500 dark:text-neutral-400">Extracted Name: </span>
                      <span className="font-semibold">{selectedActivity.ocr_result.extracted_name}</span>
                    </div>
                  )}
                  {selectedActivity.ocr_result.extracted_event && (
                    <div>
                      <span className="text-neutral-500 dark:text-neutral-400">Extracted Event: </span>
                      <span className="font-semibold">{selectedActivity.ocr_result.extracted_event}</span>
                    </div>
                  )}
                  {selectedActivity.ocr_result.extracted_date && (
                    <div>
                      <span className="text-neutral-500 dark:text-neutral-400">Extracted Date: </span>
                      <span className="font-semibold">{selectedActivity.ocr_result.extracted_date}</span>
                    </div>
                  )}
                  {selectedActivity.ocr_result.error_message && (
                    <div className="sm:col-span-2 text-amber-600 dark:text-amber-400">
                      Note: {selectedActivity.ocr_result.error_message}
                    </div>
                  )}
                </div>
              ) : (
                <p className="text-neutral-500 dark:text-neutral-400">
                  OCR extraction is queued or in progress.
                </p>
              )}
            </div>

            {/* Anomaly Flags */}
            {selectedActivity.anomaly_flags?.length > 0 && (
              <div className="rounded-xl bg-orange-50 dark:bg-orange-950/40 border border-orange-200 dark:border-orange-900/50 p-3.5 text-xs text-orange-800 dark:text-orange-300 space-y-1">
                <div className="font-bold inline-flex items-center gap-1.5">
                  <AlertTriangle className="h-4 w-4" /> Anomaly Flags
                </div>
                {selectedActivity.anomaly_flags.map((flag, i) => (
                  <p key={flag.id || i}>
                    • <span className="font-semibold">{flag.rule_code}</span>: {flag.message}
                  </p>
                ))}
              </div>
            )}

            {/* Faculty Verifications */}
            {selectedActivity.verifications?.length > 0 && (
              <div className="space-y-2">
                <span className="text-xs font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400 block">
                  Faculty Review Decisions
                </span>
                {selectedActivity.verifications.map((v, i) => (
                  <div
                    key={v.id || i}
                    className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900 p-3 text-xs flex items-start justify-between gap-2"
                  >
                    <div>
                      <p className="font-semibold text-neutral-900 dark:text-white inline-flex items-center gap-1">
                        <CheckCircle2 className="h-3.5 w-3.5 text-purple-500" />
                        {v.verifier_name || `Faculty #${v.verifier_id}`}
                      </p>
                      {v.remarks && (
                        <p className="mt-1 text-neutral-600 dark:text-neutral-300">{v.remarks}</p>
                      )}
                    </div>
                    <StatusBadge status={v.decision} />
                  </div>
                ))}
              </div>
            )}

            {selectedActivity.proof_file_path && (
              <div>
                <a
                  href={resolveApiUrl(selectedActivity.proof_file_path)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-purple-50 dark:bg-purple-950/50 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800/50 text-xs font-semibold hover:bg-purple-100 dark:hover:bg-purple-900/50 transition-colors"
                >
                  <ExternalLink className="h-4 w-4" /> Open Certificate File
                </a>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Edit Modal */}
      <Modal
        isOpen={Boolean(editingActivity)}
        onClose={() => setEditingActivity(null)}
        title="Edit Pending Activity"
        icon={Pencil}
      >
        <form onSubmit={handleSaveEdit} className="space-y-4 text-xs">
          <div>
            <label className="block font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400 mb-1">
              Title
            </label>
            <input
              type="text"
              required
              value={editForm.title || ''}
              onChange={(e) => setEditForm({ ...editForm, title: e.target.value })}
              className="input-field"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400 mb-1">
                Organizer
              </label>
              <input
                type="text"
                required
                value={editForm.organizer || ''}
                onChange={(e) => setEditForm({ ...editForm, organizer: e.target.value })}
                className="input-field"
              />
            </div>
            <div>
              <label className="block font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400 mb-1">
                Date
              </label>
              <input
                type="date"
                required
                value={editForm.activity_date || ''}
                onChange={(e) => setEditForm({ ...editForm, activity_date: e.target.value })}
                className="input-field"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400 mb-1">
                Category
              </label>
              <select
                value={editForm.category || 'technical'}
                onChange={(e) => setEditForm({ ...editForm, category: e.target.value })}
                className="input-field"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c.replace(/_/g, ' ')}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400 mb-1">
                Level
              </label>
              <select
                value={editForm.level || 'college'}
                onChange={(e) => setEditForm({ ...editForm, level: e.target.value })}
                className="input-field"
              >
                {LEVELS.map((l) => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setEditingActivity(null)}
              className="px-4 py-2 rounded-xl border border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300 font-semibold"
            >
              Cancel
            </button>
            <button type="submit" disabled={editSaving} className="btn-primary">
              {editSaving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Appeal / Resubmit Modal */}
      <Modal
        isOpen={Boolean(appealActivity)}
        onClose={() => setAppealActivity(null)}
        title="Appeal & Resubmit Activity"
        subtitle={appealActivity?.title}
        icon={RotateCcw}
      >
        <form onSubmit={handleResubmit} className="space-y-4 text-xs">
          <div>
            <label className="block font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400 mb-1">
              Appeal Explanation / Note
            </label>
            <textarea
              rows={3}
              value={appealNote}
              onChange={(e) => setAppealNote(e.target.value)}
              placeholder="Explain any corrections or provide verification context for faculty..."
              className="input-field"
            />
          </div>
          <div>
            <label className="block font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400 mb-1">
              Replacement Certificate File (Optional)
            </label>
            <input
              type="file"
              accept=".png,.jpg,.jpeg,.pdf"
              onChange={(e) => setAppealFile(e.target.files?.[0] || null)}
              className="input-field"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setAppealActivity(null)}
              className="px-4 py-2 rounded-xl border border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300 font-semibold"
            >
              Cancel
            </button>
            <button type="submit" disabled={appealSaving} className="btn-primary">
              {appealSaving ? 'Resubmitting...' : 'Resubmit for Review'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Withdraw ConfirmDialog */}
      <ConfirmDialog
        isOpen={Boolean(withdrawTarget)}
        onClose={() => setWithdrawTarget(null)}
        onConfirm={handleWithdraw}
        loading={withdrawing}
        title="Withdraw Activity Submission"
        message={`Are you sure you want to withdraw "${withdrawTarget?.title}"? This removes the submission and its uploaded proof file.`}
        confirmText="Withdraw Activity"
      />
    </PageTransition>
  );
}
