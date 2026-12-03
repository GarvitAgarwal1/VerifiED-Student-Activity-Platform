import { useState, useEffect, useCallback } from 'react';
import toast from 'react-hot-toast';
import {
  Users,
  Search,
  FileText,
  Award,
  ExternalLink,
  History,
  Building2,
} from 'lucide-react';
import {
  getVerificationStudents,
  getStudentActivities,
  getVerificationHistory,
} from '../../api/verification';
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

export default function StudentHistory() {
  const [activeTab, setActiveTab] = useState('directory'); // 'directory' | 'audit'
  const [students, setStudents] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [departmentId, setDepartmentId] = useState('');

  const [selectedStudent, setSelectedStudent] = useState(null);
  const [studentActivities, setStudentActivities] = useState([]);
  const [loadingActivities, setLoadingActivities] = useState(false);

  const [historyItems, setHistoryItems] = useState([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  useEffect(() => {
    listDepartments()
      .then((res) => setDepartments(res.items || []))
      .catch(() => {});
  }, []);

  const fetchStudents = useCallback(async () => {
    try {
      setLoading(true);
      const params = { page_size: 50 };
      if (departmentId) params.department_id = departmentId;
      if (search.trim()) params.search = search.trim();
      const res = await getVerificationStudents(params);
      setStudents(res.items || []);
    } catch (err) {
      console.error('Failed to load students:', err);
      toast.error(extractApiError(err, 'Failed to load student directory'));
    } finally {
      setLoading(false);
    }
  }, [departmentId, search]);

  const fetchAuditHistory = useCallback(async () => {
    try {
      setLoadingHistory(true);
      const res = await getVerificationHistory({ page_size: 50 });
      setHistoryItems(res.items || []);
    } catch (err) {
      toast.error(extractApiError(err, 'Failed to load review history'));
    } finally {
      setLoadingHistory(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab === 'directory') {
      fetchStudents();
    } else {
      fetchAuditHistory();
    }
  }, [activeTab, fetchStudents, fetchAuditHistory]);

  const handleSelectStudent = async (student) => {
    setSelectedStudent(student);
    try {
      setLoadingActivities(true);
      const res = await getStudentActivities(student.id, { page_size: 50 });
      setStudentActivities(res.items || []);
    } catch (err) {
      console.error('Failed to load student activities:', err);
      toast.error('Could not load student activity timeline');
      setStudentActivities([]);
    } finally {
      setLoadingActivities(false);
    }
  };

  return (
    <PageTransition className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-neutral-950 dark:text-white tracking-tight">
          Student Activity History &amp; Profiles
        </h1>
        <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-1">
          Inspect full student achievement track records across all statuses and audit past faculty decisions.
        </p>
      </div>

      {/* Tabs & Filters */}
      <MotionCard hover={false} padding="p-4" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-200 dark:border-neutral-800 pb-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('directory')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors ${
                activeTab === 'directory'
                  ? 'bg-purple-600 text-white shadow-sm'
                  : 'bg-neutral-100 dark:bg-neutral-900 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-200 dark:hover:bg-neutral-800'
              }`}
            >
              <Users className="h-4 w-4" />
              Student Directory &amp; Activity History
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('audit')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors ${
                activeTab === 'audit'
                  ? 'bg-purple-600 text-white shadow-sm'
                  : 'bg-neutral-100 dark:bg-neutral-900 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-200 dark:hover:bg-neutral-800'
              }`}
            >
              <History className="h-4 w-4" />
              Review Audit History
            </button>
          </div>
          {activeTab === 'directory' && (
            <span className="text-xs font-semibold text-neutral-500 dark:text-neutral-400">
              {students.length} Students Listed
            </span>
          )}
        </div>

        {activeTab === 'directory' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="relative">
              <Search className="absolute left-3.5 top-2.5 h-4 w-4 text-neutral-400" />
              <input
                type="text"
                placeholder="Search by student name, enrollment no, or email..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="input-field pl-10 py-2 text-xs"
              />
            </div>

            <select
              value={departmentId}
              onChange={(e) => setDepartmentId(e.target.value)}
              aria-label="Filter students by department"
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
        )}
      </MotionCard>

      {activeTab === 'directory' ? (
        <MotionCard hover={false} padding="p-0" className="overflow-hidden">
          {loading ? (
            <div className="p-5">
              <SkeletonLoader variant="table-row" count={4} />
            </div>
          ) : students.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={Users}
                title="No students found"
                description="No student accounts match your current search or department filter."
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-neutral-200 dark:divide-neutral-800 text-left">
                <thead className="bg-neutral-50 dark:bg-neutral-900/70 text-[11px] font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                  <tr>
                    <th className="px-6 py-4">Student Details</th>
                    <th className="px-6 py-4">Department</th>
                    <th className="px-6 py-4">Enrollment / Year</th>
                    <th className="px-6 py-4">Points &amp; Counts</th>
                    <th className="px-6 py-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800 text-sm">
                  {students.map((st) => (
                    <tr
                      key={st.id}
                      className="hover:bg-neutral-50 dark:hover:bg-neutral-900/50 transition-colors"
                    >
                      <td className="px-6 py-4">
                        <div className="font-semibold text-neutral-950 dark:text-white">
                          {st.full_name}
                        </div>
                        <div className="text-xs text-neutral-500 dark:text-neutral-400 font-mono">
                          {st.email}
                        </div>
                      </td>
                      <td className="px-6 py-4 text-xs text-neutral-700 dark:text-neutral-300">
                        <span className="inline-flex items-center gap-1.5">
                          <Building2 className="h-3.5 w-3.5 text-purple-500" />
                          {st.department_name || 'Unassigned'}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-xs">
                        <div className="font-mono font-semibold text-neutral-800 dark:text-neutral-200">
                          {st.enrollment_no || 'N/A'}
                        </div>
                        <div className="text-neutral-500 dark:text-neutral-400">
                          {st.year ? `Year ${st.year}` : 'N/A'}
                        </div>
                      </td>
                      <td className="px-6 py-4 text-xs">
                        <span className="font-bold text-purple-600 dark:text-purple-400 block">
                          {st.total_points ?? 0} pts
                        </span>
                        <span className="text-neutral-500 dark:text-neutral-400">
                          {st.approved_activities ?? 0} approved • {st.pending_activities ?? 0} pending
                        </span>
                      </td>
                      <td className="px-6 py-4 text-right">
                        <button
                          type="button"
                          onClick={() => handleSelectStudent(st)}
                          className="text-xs font-semibold px-3 py-1.5 rounded-xl bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border border-purple-200/70 dark:border-purple-800/50 hover:bg-purple-100 dark:hover:bg-purple-900/50 transition-colors inline-flex items-center gap-1.5"
                        >
                          <FileText className="h-3.5 w-3.5" /> View Submissions
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </MotionCard>
      ) : (
        <MotionCard hover={false} padding="p-0" className="overflow-hidden">
          {loadingHistory ? (
            <div className="p-5">
              <SkeletonLoader variant="table-row" count={4} />
            </div>
          ) : historyItems.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={History}
                title="No reviewed activities yet"
                description="Reviewed faculty decisions across student submissions will appear here."
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-neutral-200 dark:divide-neutral-800 text-left text-xs">
                <thead className="bg-neutral-50 dark:bg-neutral-900/70 uppercase font-bold text-neutral-500 dark:text-neutral-400">
                  <tr>
                    <th className="px-6 py-3.5">Activity</th>
                    <th className="px-6 py-3.5">Student</th>
                    <th className="px-6 py-3.5">Decision</th>
                    <th className="px-6 py-3.5">Reviewer &amp; Remarks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
                  {historyItems.map((act) => {
                    const lastVerif = act.verifications?.[act.verifications.length - 1];
                    return (
                      <tr key={act.id} className="hover:bg-neutral-50 dark:hover:bg-neutral-900/50">
                        <td className="px-6 py-4">
                          <div className="font-bold text-neutral-950 dark:text-white">{act.title}</div>
                          <div className="text-neutral-500 dark:text-neutral-400">
                            {act.organizer} • {act.activity_date}
                          </div>
                        </td>
                        <td className="px-6 py-4">
                          <div className="font-semibold">{act.student_name}</div>
                          <div className="text-neutral-500 dark:text-neutral-400">{act.department_name}</div>
                        </td>
                        <td className="px-6 py-4">
                          <StatusBadge status={act.status} />
                          {act.points_awarded ? (
                            <span className="ml-2 font-bold text-emerald-600 dark:text-emerald-400">
                              +{act.points_awarded} pts
                            </span>
                          ) : null}
                        </td>
                        <td className="px-6 py-4">
                          <div className="font-semibold text-neutral-800 dark:text-neutral-200">
                            {lastVerif?.verifier_name || 'Faculty'}
                          </div>
                          <div className="text-neutral-500 dark:text-neutral-400">
                            {lastVerif?.remarks || 'No remarks'}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </MotionCard>
      )}

      {/* Student Activity Timeline Modal */}
      <Modal
        isOpen={Boolean(selectedStudent)}
        onClose={() => setSelectedStudent(null)}
        title={selectedStudent ? `${selectedStudent.full_name} — Activity Timeline` : 'Student Timeline'}
        subtitle={selectedStudent?.department_name || selectedStudent?.email}
        icon={Award}
        maxWidth="max-w-2xl"
        footer={
          <button
            type="button"
            onClick={() => setSelectedStudent(null)}
            className="px-4 py-2 rounded-xl border border-neutral-200 dark:border-neutral-800 text-xs font-semibold text-neutral-700 dark:text-neutral-300"
          >
            Close
          </button>
        }
      >
        {selectedStudent && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-neutral-50 dark:bg-neutral-900 p-3.5 rounded-xl text-xs border border-neutral-200 dark:border-neutral-800">
              <div>
                <span className="text-neutral-500 dark:text-neutral-400 block">Enrollment No.</span>
                <span className="font-semibold text-neutral-900 dark:text-white">
                  {selectedStudent.enrollment_no || 'N/A'}
                </span>
              </div>
              <div>
                <span className="text-neutral-500 dark:text-neutral-400 block">Department</span>
                <span className="font-semibold text-neutral-900 dark:text-white">
                  {selectedStudent.department_name || 'N/A'}
                </span>
              </div>
              <div>
                <span className="text-neutral-500 dark:text-neutral-400 block">Total Approved Points</span>
                <span className="font-bold text-purple-600 dark:text-purple-400">
                  {selectedStudent.total_points ?? 0} pts
                </span>
              </div>
            </div>

            <h4 className="text-xs font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
              All Activity Records ({studentActivities.length})
            </h4>

            {loadingActivities ? (
              <SkeletonLoader variant="table-row" count={3} />
            ) : studentActivities.length === 0 ? (
              <EmptyState
                icon={FileText}
                title="No activity submissions"
                description="This student has not submitted any activities yet."
              />
            ) : (
              <div className="space-y-2.5 max-h-80 overflow-y-auto">
                {studentActivities.map((act) => {
                  const proofUrl = resolveApiUrl(act.proof_file_path);
                  return (
                    <div
                      key={act.id}
                      className="p-3.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-neutral-900/60 flex flex-wrap justify-between items-center gap-3 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="font-bold text-neutral-950 dark:text-white break-words">
                          {act.title}
                        </p>
                        <p className="text-neutral-500 dark:text-neutral-400 mt-0.5">
                          {act.organizer} • {act.activity_date} • {act.category} ({act.level})
                        </p>
                      </div>
                      <div className="flex items-center gap-2 flex-shrink-0">
                        <StatusBadge status={act.status} />
                        {act.points_awarded ? (
                          <span className="font-bold text-emerald-600 dark:text-emerald-400">
                            +{act.points_awarded} pts
                          </span>
                        ) : null}
                        {proofUrl && (
                          <a
                            href={proofUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="p-1.5 rounded-lg border border-neutral-200 dark:border-neutral-800 text-purple-600 dark:text-purple-400 hover:bg-purple-50 dark:hover:bg-purple-950/40"
                            title="Open Certificate"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </Modal>
    </PageTransition>
  );
}
