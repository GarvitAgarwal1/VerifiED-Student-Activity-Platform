import { useState, useEffect, useCallback } from 'react';
import toast from 'react-hot-toast';
import {
  ListChecks,
  Search,
  Eye,
  ExternalLink,
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Award,
} from 'lucide-react';
import { getAllActivitiesAdmin } from '../../api/activities';
import { listDepartments } from '../../api/departments';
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
  'social_service',
  'certification',
  'internship',
  'publication',
  'workshop',
  'other',
];

const LEVELS = ['college', 'state', 'national', 'international'];

export default function AllActivities() {
  const [activities, setActivities] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const pageSize = 20;

  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [levelFilter, setLevelFilter] = useState('');
  const [deptFilter, setDeptFilter] = useState('');

  const [selectedActivity, setSelectedActivity] = useState(null);

  useEffect(() => {
    listDepartments()
      .then((res) => setDepartments(res.items || []))
      .catch(() => {});
  }, []);

  const fetchActivities = useCallback(async () => {
    try {
      setLoading(true);
      const params = { page, page_size: pageSize };
      if (statusFilter) params.status = statusFilter;
      if (categoryFilter) params.category = categoryFilter;
      if (levelFilter) params.level = levelFilter;
      if (deptFilter) params.department_id = deptFilter;
      if (search.trim()) params.search = search.trim();

      const res = await getAllActivitiesAdmin(params);
      setActivities(res.items || []);
      setTotal(res.total || 0);
    } catch (err) {
      toast.error(extractApiError(err, 'Failed to load institutional activities'));
    } finally {
      setLoading(false);
    }
  }, [page, statusFilter, categoryFilter, levelFilter, deptFilter, search]);

  useEffect(() => {
    fetchActivities();
  }, [fetchActivities]);

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <PageTransition className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-neutral-950 dark:text-white tracking-tight">
          Institutional Activity Oversight
        </h1>
        <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-1">
          Inspect all student submissions across departments, OCR confidence scores, anomaly flags, and verification logs.
        </p>
      </div>

      {/* Filters */}
      <MotionCard hover={false} padding="p-4" className="space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="relative">
            <Search className="absolute left-3.5 top-2.5 h-4 w-4 text-neutral-400" />
            <input
              type="text"
              placeholder="Search title or organizer..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="input-field pl-10 py-2 text-xs"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by status"
            className="input-field py-2 text-xs"
          >
            <option value="">All Statuses</option>
            <option value="APPROVED">Approved</option>
            <option value="PENDING">Pending</option>
            <option value="FLAGGED">Flagged</option>
            <option value="REJECTED">Rejected</option>
          </select>

          <select
            value={categoryFilter}
            onChange={(e) => {
              setCategoryFilter(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by category"
            className="input-field py-2 text-xs"
          >
            <option value="">All Categories</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c.replace(/_/g, ' ').toUpperCase()}
              </option>
            ))}
          </select>

          <select
            value={levelFilter}
            onChange={(e) => {
              setLevelFilter(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by level"
            className="input-field py-2 text-xs"
          >
            <option value="">All Levels</option>
            {LEVELS.map((l) => (
              <option key={l} value={l}>
                {l.toUpperCase()}
              </option>
            ))}
          </select>

          <select
            value={deptFilter}
            onChange={(e) => {
              setDeptFilter(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by department"
            className="input-field py-2 text-xs"
          >
            <option value="">All Departments</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name} ({d.code})
              </option>
            ))}
          </select>
        </div>
      </MotionCard>

      {/* Activities Table */}
      <MotionCard hover={false} padding="p-0" className="overflow-hidden">
        {loading ? (
          <div className="p-5">
            <SkeletonLoader variant="table-row" count={5} />
          </div>
        ) : activities.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={ListChecks}
              title="No activities found"
              description="No submissions match the selected filters."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-neutral-200 dark:divide-neutral-800 text-left text-xs">
              <thead className="bg-neutral-50 dark:bg-neutral-900/70 uppercase font-bold text-neutral-500 dark:text-neutral-400">
                <tr>
                  <th className="px-6 py-3.5">Activity &amp; Organizer</th>
                  <th className="px-6 py-3.5">Student &amp; Dept</th>
                  <th className="px-6 py-3.5">Category &amp; Level</th>
                  <th className="px-6 py-3.5">Status &amp; OCR</th>
                  <th className="px-6 py-3.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
                {activities.map((act) => {
                  const ocrStatus = act.ocr_status || act.ocr_result?.status || 'pending';
                  return (
                    <tr
                      key={act.id}
                      className="hover:bg-neutral-50 dark:hover:bg-neutral-900/50 transition-colors"
                    >
                      <td className="px-6 py-4 max-w-xs">
                        <div className="font-bold text-neutral-950 dark:text-white break-words">
                          {act.title}
                        </div>
                        <div className="text-neutral-500 dark:text-neutral-400">
                          {act.organizer} • {act.activity_date}
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <div className="font-semibold text-neutral-900 dark:text-neutral-100">
                          {act.student_name || `Student #${act.student_id}`}
                        </div>
                        <div className="text-neutral-500 dark:text-neutral-400">
                          {act.department_name || 'Unassigned'}
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <span className="capitalize font-medium">
                          {String(act.category || '').replace(/_/g, ' ')}
                        </span>
                        <span className="block uppercase text-[10px] font-bold text-neutral-500">
                          {act.level}
                        </span>
                      </td>
                      <td className="px-6 py-4">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <StatusBadge status={act.status} />
                          <StatusBadge status={ocrStatus.toUpperCase()} label={`OCR: ${ocrStatus}`} />
                        </div>
                      </td>
                      <td className="px-6 py-4 text-right">
                        <button
                          type="button"
                          onClick={() => setSelectedActivity(act)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-neutral-200 dark:border-neutral-800 text-xs font-semibold text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-900"
                        >
                          <Eye className="h-3.5 w-3.5" /> Inspect
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {total > pageSize && (
          <div className="px-6 py-3 border-t border-neutral-200 dark:border-neutral-800 flex items-center justify-between text-xs text-neutral-500 dark:text-neutral-400">
            <span>
              Page {page} of {totalPages} ({total} activities)
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="p-1.5 rounded-lg border border-neutral-200 dark:border-neutral-800 disabled:opacity-40"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="p-1.5 rounded-lg border border-neutral-200 dark:border-neutral-800 disabled:opacity-40"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}
      </MotionCard>

      {/* Activity Detail Modal */}
      <Modal
        isOpen={Boolean(selectedActivity)}
        onClose={() => setSelectedActivity(null)}
        title={selectedActivity?.title || 'Activity Inspection'}
        subtitle={
          selectedActivity
            ? `${selectedActivity.student_name || ''} • ${selectedActivity.department_name || ''}`
            : ''
        }
        icon={Award}
        maxWidth="max-w-2xl"
        footer={
          <button
            type="button"
            onClick={() => setSelectedActivity(null)}
            className="px-4 py-2 rounded-xl border border-neutral-200 dark:border-neutral-800 text-xs font-semibold text-neutral-700 dark:text-neutral-300"
          >
            Close
          </button>
        }
      >
        {selectedActivity && (
          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={selectedActivity.status} size="md" />
              <StatusBadge
                status={(selectedActivity.ocr_status || selectedActivity.ocr_result?.status || 'pending').toUpperCase()}
                label={`OCR: ${selectedActivity.ocr_status || selectedActivity.ocr_result?.status || 'pending'}`}
                size="md"
              />
              {selectedActivity.points_awarded ? (
                <span className="font-bold text-emerald-600 dark:text-emerald-400">
                  +{selectedActivity.points_awarded} pts
                </span>
              ) : null}
            </div>

            {selectedActivity.anomaly_flags?.length > 0 && (
              <div className="rounded-xl bg-orange-50 dark:bg-orange-950/40 border border-orange-200 dark:border-orange-900/50 p-3 text-orange-800 dark:text-orange-300 space-y-1">
                <p className="font-bold inline-flex items-center gap-1">
                  <AlertTriangle className="h-4 w-4" /> Anomaly Flags
                </p>
                {selectedActivity.anomaly_flags.map((f, i) => (
                  <p key={f.id || i}>• {f.rule_code}: {f.message}</p>
                ))}
              </div>
            )}

            {selectedActivity.verifications?.length > 0 && (
              <div className="space-y-2">
                <p className="font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                  Verification History
                </p>
                {selectedActivity.verifications.map((v, i) => (
                  <div
                    key={v.id || i}
                    className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900 p-3 flex justify-between gap-2"
                  >
                    <div>
                      <p className="font-semibold">{v.verifier_name || `Faculty #${v.verifier_id}`}</p>
                      <p className="text-neutral-500 dark:text-neutral-400">{v.remarks || '—'}</p>
                    </div>
                    <StatusBadge status={v.decision} />
                  </div>
                ))}
              </div>
            )}

            {selectedActivity.proof_file_path && (
              <a
                href={resolveApiUrl(selectedActivity.proof_file_path)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800/50 font-semibold"
              >
                <ExternalLink className="h-4 w-4" /> Open Certificate Proof
              </a>
            )}
          </div>
        )}
      </Modal>
    </PageTransition>
  );
}
