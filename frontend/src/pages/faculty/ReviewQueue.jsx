import { useState, useEffect, useCallback } from 'react';
import toast from 'react-hot-toast';
import {
  CheckCircle2,
  XCircle,
  AlertTriangle,
  FileText,
  RefreshCw,
  Search,
  Eye,
  Sparkles,
  ExternalLink,
  CheckSquare,
  History,
  ClipboardCheck,
} from 'lucide-react';
import {
  getVerificationQueue,
  getVerificationHistory,
  makeDecision,
  bulkDecision,
} from '../../api/verification';
import { extractApiError } from '../../api/errors';
import { resolveApiUrl } from '../../utils/url';
import {
  PageTransition,
  MotionCard,
  Modal,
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

function isImagePath(path) {
  return /\.(png|jpe?g|webp|gif)$/i.test(path || '');
}

export default function ReviewQueue() {
  const [activeTab, setActiveTab] = useState('queue'); // 'queue' | 'history'
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [categoryFilter, setCategoryFilter] = useState('ALL');

  const [selectedIds, setSelectedIds] = useState([]);
  const [inspectActivity, setInspectActivity] = useState(null);

  // Decision Modal state (handles both single and bulk)
  const [decisionModal, setDecisionModal] = useState(null); // { mode: 'single'|'bulk', activityIds: number[], decision: 'APPROVED'|'REJECTED', title: string }
  const [remarks, setRemarks] = useState('');
  const [remarksError, setRemarksError] = useState('');
  const [submittingDecision, setSubmittingDecision] = useState(false);

  const fetchData = useCallback(async () => {
    try {
      setLoading(true);
      const params = {};
      if (search.trim()) params.search = search.trim();
      if (statusFilter !== 'ALL') params.status = statusFilter;
      if (categoryFilter !== 'ALL') params.category = categoryFilter;

      const data =
        activeTab === 'queue'
          ? await getVerificationQueue(params)
          : await getVerificationHistory(params);

      setItems(data.items || (Array.isArray(data) ? data : []));
      setSelectedIds([]);
    } catch (error) {
      toast.error(extractApiError(error, 'Failed to load verification records'));
    } finally {
      setLoading(false);
    }
  }, [activeTab, search, statusFilter, categoryFilter]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const handleTabChange = (tab) => {
    setActiveTab(tab);
    setStatusFilter('ALL');
    setSelectedIds([]);
  };

  const toggleSelect = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleSelectAll = () => {
    if (selectedIds.length === items.length && items.length > 0) {
      setSelectedIds([]);
    } else {
      setSelectedIds(items.map((a) => a.id));
    }
  };

  const openDecisionModal = ({ mode, activityIds, decision, title }) => {
    setDecisionModal({ mode, activityIds, decision, title });
    setRemarks(decision === 'APPROVED' ? 'Verified and approved by faculty.' : '');
    setRemarksError('');
  };

  const handleConfirmDecision = async (e) => {
    e.preventDefault();
    if (!decisionModal) return;

    const trimmed = remarks.trim();
    if (decisionModal.decision === 'REJECTED' && !trimmed) {
      setRemarksError('Rejection remarks are required.');
      return;
    }

    setSubmittingDecision(true);
    setRemarksError('');
    try {
      if (decisionModal.mode === 'single') {
        await makeDecision(decisionModal.activityIds[0], {
          decision: decisionModal.decision,
          remarks: trimmed || 'Approved by faculty',
        });
        toast.success(`Activity ${decisionModal.decision.toLowerCase()} successfully`);
      } else {
        const res = await bulkDecision({
          activity_ids: decisionModal.activityIds,
          decision: decisionModal.decision,
          remarks: trimmed || 'Bulk approved by faculty',
        });
        const okCount = res?.succeeded?.length ?? decisionModal.activityIds.length;
        const failCount = res?.failed?.length ?? 0;
        if (failCount > 0) {
          toast.error(`Processed ${okCount} succeeded, ${failCount} failed`);
        } else {
          toast.success(`${okCount} activities ${decisionModal.decision.toLowerCase()} successfully`);
        }
      }
      setDecisionModal(null);
      setInspectActivity(null);
      await fetchData();
    } catch (error) {
      const msg = extractApiError(error, 'Decision failed');
      setRemarksError(msg);
      toast.error(msg);
    } finally {
      setSubmittingDecision(false);
    }
  };

  const inspectProofUrl = inspectActivity ? resolveApiUrl(inspectActivity.proof_file_path) : '';

  return (
    <PageTransition className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-neutral-950 dark:text-white tracking-tight">
            Faculty Verification Queue
          </h1>
          <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-1">
            Review student submissions side-by-side with certificate proofs, OCR matching scores, and anomaly flags.
          </p>
        </div>

        <button
          type="button"
          onClick={fetchData}
          disabled={loading}
          className="inline-flex items-center px-4 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 text-xs font-semibold text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-900 transition-colors"
        >
          <RefreshCw className={`mr-2 h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {/* Tabs + Filters */}
      <MotionCard hover={false} padding="p-4" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-200 dark:border-neutral-800 pb-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleTabChange('queue')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors ${
                activeTab === 'queue'
                  ? 'bg-purple-600 text-white shadow-sm'
                  : 'bg-neutral-100 dark:bg-neutral-900 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-200 dark:hover:bg-neutral-800'
              }`}
            >
              <ClipboardCheck className="h-4 w-4" />
              Pending &amp; Flagged Queue
            </button>
            <button
              type="button"
              onClick={() => handleTabChange('history')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors ${
                activeTab === 'history'
                  ? 'bg-purple-600 text-white shadow-sm'
                  : 'bg-neutral-100 dark:bg-neutral-900 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-200 dark:hover:bg-neutral-800'
              }`}
            >
              <History className="h-4 w-4" />
              Reviewed History
            </button>
          </div>

          {activeTab === 'queue' && items.length > 0 && (
            <button
              type="button"
              onClick={toggleSelectAll}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-purple-600 dark:text-purple-400 hover:underline"
            >
              <CheckSquare className="h-4 w-4" />
              {selectedIds.length === items.length ? 'Clear Selection' : 'Select All'}
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="relative">
            <Search className="absolute left-3.5 top-2.5 h-4 w-4 text-neutral-400" />
            <input
              type="text"
              placeholder="Search title, student, organizer..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="input-field pl-10 py-2 text-xs"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter by status"
            className="input-field py-2 text-xs"
          >
            <option value="ALL">All Statuses</option>
            {activeTab === 'queue' ? (
              <>
                <option value="PENDING">Pending</option>
                <option value="FLAGGED">Flagged</option>
              </>
            ) : (
              <>
                <option value="APPROVED">Approved</option>
                <option value="REJECTED">Rejected</option>
              </>
            )}
          </select>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label="Filter by category"
            className="input-field py-2 text-xs"
          >
            <option value="ALL">All Categories</option>
            {CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat.replace(/_/g, ' ').toUpperCase()}
              </option>
            ))}
          </select>
        </div>
      </MotionCard>

      {/* Bulk Action Bar */}
      {activeTab === 'queue' && selectedIds.length > 0 && (
        <MotionCard
          hover={false}
          padding="p-3.5"
          className="bg-purple-50 dark:bg-purple-950/40 border-purple-300 dark:border-purple-800 flex flex-wrap items-center justify-between gap-3"
        >
          <span className="text-xs font-bold text-purple-900 dark:text-purple-200">
            {selectedIds.length} {selectedIds.length === 1 ? 'activity' : 'activities'} selected
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                openDecisionModal({
                  mode: 'bulk',
                  activityIds: selectedIds,
                  decision: 'APPROVED',
                  title: `Bulk Approve ${selectedIds.length} Activities`,
                })
              }
              className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <CheckCircle2 className="h-3.5 w-3.5" /> Bulk Approve
            </button>
            <button
              type="button"
              onClick={() =>
                openDecisionModal({
                  mode: 'bulk',
                  activityIds: selectedIds,
                  decision: 'REJECTED',
                  title: `Bulk Reject ${selectedIds.length} Activities`,
                })
              }
              className="px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <XCircle className="h-3.5 w-3.5" /> Bulk Reject
            </button>
          </div>
        </MotionCard>
      )}

      {/* List */}
      {loading ? (
        <SkeletonLoader variant="card" count={3} />
      ) : items.length === 0 ? (
        <EmptyState
          icon={CheckCircle2}
          title={activeTab === 'queue' ? 'All caught up!' : 'No reviewed records yet'}
          description={
            activeTab === 'queue'
              ? 'There are currently no pending or flagged submissions matching your filters.'
              : 'Approved and rejected faculty decisions will appear here.'
          }
        />
      ) : (
        <div className="space-y-3">
          {items.map((activity) => {
            const isChecked = selectedIds.includes(activity.id);
            const proofUrl = resolveApiUrl(activity.proof_file_path);
            const latestVerif = activity.verifications?.[activity.verifications.length - 1];
            const ocrStatus = activity.ocr_status || activity.ocr_result?.status || 'pending';
            const ocrConf =
              activity.ocr_result?.overall_confidence ?? activity.ocr_confidence ?? null;

            return (
              <MotionCard key={activity.id} hover={false} className="space-y-3">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    {activeTab === 'queue' && (
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => toggleSelect(activity.id)}
                        aria-label={`Select ${activity.title}`}
                        className="mt-1 h-4 w-4 rounded border-neutral-300 dark:border-neutral-700 text-purple-600 focus:ring-purple-500"
                      />
                    )}

                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-bold text-neutral-950 dark:text-white break-words">
                          {activity.title}
                        </h3>
                        <StatusBadge status={activity.status} />
                        <StatusBadge
                          status={ocrStatus.toUpperCase()}
                          label={
                            ocrConf != null
                              ? `OCR: ${Math.round(ocrConf * 100)}%`
                              : `OCR: ${ocrStatus}`
                          }
                        />
                      </div>

                      <div className="text-xs text-neutral-500 dark:text-neutral-400 flex flex-wrap gap-x-4 gap-y-1">
                        <span>
                          <strong className="text-neutral-700 dark:text-neutral-300">Student:</strong>{' '}
                          {activity.student_name || `ID #${activity.student_id}`}
                        </span>
                        {activity.department_name && (
                          <span>
                            <strong className="text-neutral-700 dark:text-neutral-300">Dept:</strong>{' '}
                            {activity.department_name}
                          </span>
                        )}
                        <span>
                          <strong className="text-neutral-700 dark:text-neutral-300">Date:</strong>{' '}
                          {activity.activity_date}
                        </span>
                        <span className="capitalize">
                          <strong className="text-neutral-700 dark:text-neutral-300">Category:</strong>{' '}
                          {String(activity.category || '').replace(/_/g, ' ')} ({activity.level})
                        </span>
                        <span>
                          <strong className="text-neutral-700 dark:text-neutral-300">Organizer:</strong>{' '}
                          {activity.organizer}
                        </span>
                      </div>

                      {activity.anomaly_flags?.length > 0 && (
                        <div className="p-2.5 rounded-xl bg-orange-50 dark:bg-orange-950/40 border border-orange-200 dark:border-orange-900/50 text-xs text-orange-800 dark:text-orange-300 flex items-start gap-2">
                          <AlertTriangle className="h-4 w-4 flex-shrink-0 mt-0.5" />
                          <span>
                            <strong>Anomaly Flags:</strong>{' '}
                            {activity.anomaly_flags.map((f) => f.message || f.rule_code).join('; ')}
                          </span>
                        </div>
                      )}

                      {activeTab === 'history' && latestVerif && (
                        <div className="text-xs text-neutral-600 dark:text-neutral-300 bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl p-2.5">
                          <strong>Reviewed by {latestVerif.verifier_name || 'Faculty'}:</strong>{' '}
                          {latestVerif.remarks || 'No remarks'}
                          {activity.points_awarded ? (
                            <span className="ml-2 font-bold text-emerald-600 dark:text-emerald-400">
                              (+{activity.points_awarded} pts)
                            </span>
                          ) : null}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 self-end lg:self-center flex-shrink-0">
                    <button
                      type="button"
                      onClick={() => setInspectActivity(activity)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900 text-xs font-semibold text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors"
                    >
                      <Eye className="h-3.5 w-3.5" /> Inspect &amp; OCR
                    </button>

                    {proofUrl && (
                      <a
                        href={proofUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-purple-200 dark:border-purple-800/50 bg-purple-50 dark:bg-purple-950/50 text-xs font-semibold text-purple-700 dark:text-purple-300 hover:bg-purple-100 dark:hover:bg-purple-900/50 transition-colors"
                      >
                        <FileText className="h-3.5 w-3.5" /> Proof
                      </a>
                    )}

                    {activeTab === 'queue' && (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            openDecisionModal({
                              mode: 'single',
                              activityIds: [activity.id],
                              decision: 'APPROVED',
                              title: `Approve: ${activity.title}`,
                            })
                          }
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-500 shadow-sm transition-colors"
                        >
                          <CheckCircle2 className="h-4 w-4" /> Approve
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            openDecisionModal({
                              mode: 'single',
                              activityIds: [activity.id],
                              decision: 'REJECTED',
                              title: `Reject: ${activity.title}`,
                            })
                          }
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-white bg-rose-600 hover:bg-rose-500 shadow-sm transition-colors"
                        >
                          <XCircle className="h-4 w-4" /> Reject
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </MotionCard>
            );
          })}
        </div>
      )}

      {/* Side-by-Side Certificate & OCR Inspection Modal */}
      <Modal
        isOpen={Boolean(inspectActivity)}
        onClose={() => setInspectActivity(null)}
        title={inspectActivity?.title || 'Inspect Activity'}
        subtitle={
          inspectActivity
            ? `${inspectActivity.student_name || `Student #${inspectActivity.student_id}`} • ${inspectActivity.organizer}`
            : ''
        }
        icon={Sparkles}
        maxWidth="max-w-4xl"
        footer={
          inspectActivity && (
            <div className="flex flex-wrap items-center justify-end gap-2">
              {activeTab === 'queue' && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      openDecisionModal({
                        mode: 'single',
                        activityIds: [inspectActivity.id],
                        decision: 'REJECTED',
                        title: `Reject: ${inspectActivity.title}`,
                      })
                    }
                    className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold"
                  >
                    Reject with Remarks
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      openDecisionModal({
                        mode: 'single',
                        activityIds: [inspectActivity.id],
                        decision: 'APPROVED',
                        title: `Approve: ${inspectActivity.title}`,
                      })
                    }
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold"
                  >
                    Approve Activity
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => setInspectActivity(null)}
                className="px-4 py-2 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 text-xs font-semibold text-neutral-700 dark:text-neutral-300"
              >
                Close
              </button>
            </div>
          )
        }
      >
        {inspectActivity && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 text-xs">
            {/* Left: Certificate Proof */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                  Certificate Preview
                </span>
                {inspectProofUrl && (
                  <a
                    href={inspectProofUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-purple-600 dark:text-purple-400 hover:underline"
                  >
                    Open Full File <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                )}
              </div>

              {inspectProofUrl ? (
                isImagePath(inspectActivity.proof_file_path) ? (
                  <img
                    src={inspectProofUrl}
                    alt="Certificate Proof"
                    className="w-full max-h-80 object-contain rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900"
                  />
                ) : (
                  <iframe
                    src={inspectProofUrl}
                    title="Certificate PDF Preview"
                    className="w-full h-80 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white"
                  />
                )
              ) : (
                <div className="h-48 rounded-xl border border-dashed border-neutral-300 dark:border-neutral-800 flex items-center justify-center text-neutral-500">
                  No proof file attached
                </div>
              )}
            </div>

            {/* Right: OCR & Metadata */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                  OCR Verification Report
                </span>
                <StatusBadge
                  status={(inspectActivity.ocr_status || inspectActivity.ocr_result?.status || 'pending').toUpperCase()}
                  label={inspectActivity.ocr_status || inspectActivity.ocr_result?.status || 'pending'}
                />
              </div>

              <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900 p-4 space-y-2">
                <p>
                  <span className="text-neutral-500 dark:text-neutral-400">Confidence: </span>
                  <span className="font-bold text-neutral-950 dark:text-white">
                    {inspectActivity.ocr_result?.overall_confidence != null
                      ? `${Math.round(inspectActivity.ocr_result.overall_confidence * 100)}%`
                      : 'N/A'}
                  </span>
                </p>
                {inspectActivity.ocr_result?.extracted_name && (
                  <p>
                    <span className="text-neutral-500 dark:text-neutral-400">Extracted Name: </span>
                    <span className="font-semibold">{inspectActivity.ocr_result.extracted_name}</span>
                  </p>
                )}
                {inspectActivity.ocr_result?.extracted_event && (
                  <p>
                    <span className="text-neutral-500 dark:text-neutral-400">Extracted Event: </span>
                    <span className="font-semibold">{inspectActivity.ocr_result.extracted_event}</span>
                  </p>
                )}
                {inspectActivity.ocr_result?.extracted_date && (
                  <p>
                    <span className="text-neutral-500 dark:text-neutral-400">Extracted Date: </span>
                    <span className="font-semibold">{inspectActivity.ocr_result.extracted_date}</span>
                  </p>
                )}
                {inspectActivity.ocr_result?.error_message && (
                  <p className="text-amber-600 dark:text-amber-400">
                    {inspectActivity.ocr_result.error_message}
                  </p>
                )}
                {inspectActivity.ocr_result?.extracted_text && (
                  <div className="pt-2 border-t border-neutral-200 dark:border-neutral-800">
                    <span className="text-[11px] font-bold uppercase text-neutral-500 dark:text-neutral-400 block mb-1">
                      Extracted Raw Text
                    </span>
                    <pre className="whitespace-pre-wrap break-words max-h-36 overflow-y-auto text-[11px] text-neutral-700 dark:text-neutral-300 font-mono">
                      {inspectActivity.ocr_result.extracted_text}
                    </pre>
                  </div>
                )}
              </div>

              {inspectActivity.anomaly_flags?.length > 0 && (
                <div className="rounded-xl bg-orange-50 dark:bg-orange-950/40 border border-orange-200 dark:border-orange-900/50 p-3 text-orange-800 dark:text-orange-300 space-y-1">
                  <p className="font-bold">Anomaly Flags</p>
                  {inspectActivity.anomaly_flags.map((f, i) => (
                    <p key={f.id || i}>• {f.rule_code}: {f.message}</p>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Decision Remarks Modal */}
      <Modal
        isOpen={Boolean(decisionModal)}
        onClose={() => setDecisionModal(null)}
        title={decisionModal?.title || 'Confirm Verification Decision'}
        icon={decisionModal?.decision === 'REJECTED' ? XCircle : CheckCircle2}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleConfirmDecision} className="space-y-4 text-xs">
          <div>
            <label
              htmlFor="decision-remarks-input"
              className="block font-bold uppercase tracking-wider text-neutral-600 dark:text-neutral-400 mb-1.5"
            >
              {decisionModal?.decision === 'REJECTED'
                ? 'Rejection Remarks (Required)'
                : 'Verification Remarks (Optional)'}
            </label>
            <textarea
              id="decision-remarks-input"
              rows={3}
              required={decisionModal?.decision === 'REJECTED'}
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              placeholder={
                decisionModal?.decision === 'REJECTED'
                  ? 'Provide clear reason for rejection so the student can appeal...'
                  : 'Optional approval note...'
              }
              className="input-field"
            />
            {remarksError && (
              <p role="alert" className="mt-1.5 text-rose-600 dark:text-rose-400 font-semibold">
                {remarksError}
              </p>
            )}
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setDecisionModal(null)}
              disabled={submittingDecision}
              className="px-4 py-2 rounded-xl border border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300 font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submittingDecision}
              className={`px-4 py-2 rounded-xl text-white font-semibold ${
                decisionModal?.decision === 'REJECTED'
                  ? 'bg-rose-600 hover:bg-rose-500'
                  : 'bg-emerald-600 hover:bg-emerald-500'
              }`}
            >
              {submittingDecision
                ? 'Submitting...'
                : decisionModal?.decision === 'REJECTED'
                  ? 'Confirm Rejection'
                  : 'Confirm Approval'}
            </button>
          </div>
        </form>
      </Modal>
    </PageTransition>
  );
}
