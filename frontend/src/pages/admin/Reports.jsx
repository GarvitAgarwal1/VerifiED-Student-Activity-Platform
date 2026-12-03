import { useState, useEffect, useCallback } from 'react';
import toast from 'react-hot-toast';
import {
  Download,
  CheckCircle2,
  Filter,
  Award,
  Printer,
  FileText,
  FileJson,
} from 'lucide-react';
import {
  listReports,
  previewReport,
  generateReport,
  downloadReportBlob,
} from '../../api/admin';
import { listDepartments } from '../../api/departments';
import { extractApiError } from '../../api/errors';
import {
  PageTransition,
  MotionCard,
  StatCard,
  EmptyState,
  SkeletonLoader,
} from '../../components/ui';

export default function Reports() {
  const [reportType, setReportType] = useState('naac-5.3.1');
  const [selectedYear, setSelectedYear] = useState('2026-2027');
  const [selectedDept, setSelectedDept] = useState('');
  const [departments, setDepartments] = useState([]);

  const [preview, setPreview] = useState(null);
  const [reportsList, setReportsList] = useState([]);
  const [loadingPreview, setLoadingPreview] = useState(true);
  const [generating, setGenerating] = useState(false);

  useEffect(() => {
    listDepartments()
      .then((res) => setDepartments(res.items || []))
      .catch(() => {});
    fetchReportsHistory();
  }, []);

  const fetchReportsHistory = async () => {
    try {
      const res = await listReports();
      setReportsList(res.items || []);
    } catch {
      // Ignore if none yet
    }
  };

  const fetchPreview = useCallback(async () => {
    try {
      setLoadingPreview(true);
      const params = {
        academic_year: selectedYear,
        report_type: reportType,
      };
      if (selectedDept) params.department_id = Number(selectedDept);
      const res = await previewReport(params);
      setPreview(res);
    } catch (err) {
      toast.error(extractApiError(err, 'Failed to load report preview'));
    } finally {
      setLoadingPreview(false);
    }
  }, [selectedYear, reportType, selectedDept]);

  useEffect(() => {
    fetchPreview();
  }, [fetchPreview]);

  const triggerBlobDownload = (blob, filename) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleDownloadFile = async (filename) => {
    try {
      const blob = await downloadReportBlob(filename);
      triggerBlobDownload(blob, filename);
      toast.success(`Downloaded ${filename}`);
    } catch (err) {
      toast.error(extractApiError(err, 'Failed to download report'));
    }
  };

  const handleGenerate = async (format) => {
    setGenerating(true);
    try {
      const payload = {
        academic_year: selectedYear,
        department_id: selectedDept ? Number(selectedDept) : null,
        format,
        report_type: reportType,
      };
      const res = await generateReport(payload);
      toast.success(`Generated ${res.filename}`);
      await fetchReportsHistory();
      if (res.filename) {
        await handleDownloadFile(res.filename);
      }
    } catch (err) {
      toast.error(extractApiError(err, `Failed to generate ${format.toUpperCase()} report`));
    } finally {
      setGenerating(false);
    }
  };

  const previewRecords = preview?.preview_records || [];

  return (
    <PageTransition className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-neutral-950 dark:text-white tracking-tight">
            Institutional Accreditation &amp; Compliance Reports
          </h1>
          <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-1">
            Generate audited NAAC, NBA, NIRF, and IQAC compliance packages directly from verified records.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => handleGenerate('csv')}
            disabled={generating}
            className="inline-flex items-center px-3.5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 hover:bg-neutral-100 dark:hover:bg-neutral-900 text-neutral-800 dark:text-neutral-200 text-xs font-semibold transition-colors"
          >
            <Download className="mr-1.5 h-4 w-4 text-purple-600 dark:text-purple-400" />
            Export CSV Data
          </button>
          <button
            type="button"
            onClick={() => handleGenerate('json')}
            disabled={generating}
            className="inline-flex items-center px-3.5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 hover:bg-neutral-100 dark:hover:bg-neutral-900 text-neutral-800 dark:text-neutral-200 text-xs font-semibold transition-colors"
          >
            <FileJson className="mr-1.5 h-4 w-4 text-purple-600 dark:text-purple-400" />
            Export JSON
          </button>
          <button
            type="button"
            onClick={() => handleGenerate('pdf')}
            disabled={generating}
            className="btn-primary text-xs"
          >
            <Printer className="mr-1.5 h-4 w-4" />
            {generating ? 'Generating...' : 'Generate Official PDF'}
          </button>
        </div>
      </div>

      {/* Report Configuration */}
      <MotionCard hover={false} className="space-y-4">
        <h2 className="font-bold text-sm text-neutral-950 dark:text-white flex items-center gap-2">
          <Filter className="h-4 w-4 text-purple-600 dark:text-purple-400" />
          Report Parameters
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
          <div>
            <label
              htmlFor="report-type-select"
              className="block font-bold text-neutral-600 dark:text-neutral-400 uppercase tracking-wider mb-1.5"
            >
              Accreditation Template
            </label>
            <select
              id="report-type-select"
              value={reportType}
              onChange={(e) => setReportType(e.target.value)}
              className="input-field text-xs"
            >
              <option value="naac-5.3.1">NAAC 5.3.1 — Awards &amp; Medals</option>
              <option value="naac-5.3.2">NAAC 5.3.2 — Event Participation</option>
              <option value="nba-metric">NBA Co-Curricular Attainment</option>
              <option value="nirf-metric">NIRF Outreach &amp; Co-curricular Index</option>
              <option value="iqac-audit">Annual Institutional IQAC Ledger</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="report-year-select"
              className="block font-bold text-neutral-600 dark:text-neutral-400 uppercase tracking-wider mb-1.5"
            >
              Academic Year
            </label>
            <select
              id="report-year-select"
              value={selectedYear}
              onChange={(e) => setSelectedYear(e.target.value)}
              className="input-field text-xs"
            >
              <option value="2026-2027">2026 - 2027 (Current)</option>
              <option value="2025-2026">2025 - 2026</option>
              <option value="2024-2025">2024 - 2025</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="report-dept-select"
              className="block font-bold text-neutral-600 dark:text-neutral-400 uppercase tracking-wider mb-1.5"
            >
              Department Filter
            </label>
            <select
              id="report-dept-select"
              value={selectedDept}
              onChange={(e) => setSelectedDept(e.target.value)}
              className="input-field text-xs"
            >
              <option value="">All Departments (Consolidated)</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name} ({d.code})
                </option>
              ))}
            </select>
          </div>
        </div>
      </MotionCard>

      {/* Summary Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard
          title="Audited Approved Claims"
          value={preview?.total_records ?? 0}
          subtitle={preview?.department_name || 'All Departments'}
          icon={CheckCircle2}
          accent="emerald"
        />
        <StatCard
          title="Participating Students"
          value={preview?.unique_students ?? 0}
          subtitle={`Academic year ${selectedYear}`}
          icon={Award}
          accent="purple"
        />
        <StatCard
          title="Total Accredited Points"
          value={preview?.total_points ?? 0}
          subtitle="Verified points sum"
          icon={FileText}
          accent="amber"
        />
      </div>

      {/* Live Preview Table */}
      <MotionCard hover={false} padding="p-0" className="overflow-hidden">
        <div className="p-4 bg-neutral-50 dark:bg-neutral-900/70 border-b border-neutral-200 dark:border-neutral-800 flex flex-wrap justify-between items-center gap-2">
          <h2 className="font-bold text-sm text-neutral-950 dark:text-white flex items-center gap-2">
            <Award className="h-4 w-4 text-purple-600 dark:text-purple-400" />
            Live Report Data Preview ({previewRecords.length} records)
          </h2>
          <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/50">
            Audited Scope
          </span>
        </div>

        {loadingPreview ? (
          <div className="p-5">
            <SkeletonLoader variant="table-row" count={4} />
          </div>
        ) : previewRecords.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={FileText}
              title="No approved records in this scope"
              description="Adjust the academic year or department filter, or approve activities first."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-neutral-200 dark:divide-neutral-800 text-left text-xs">
              <thead className="bg-neutral-50 dark:bg-neutral-900/50 uppercase font-bold text-neutral-500 dark:text-neutral-400">
                <tr>
                  <th className="px-6 py-3.5">Activity Title</th>
                  <th className="px-6 py-3.5">Student &amp; Dept</th>
                  <th className="px-6 py-3.5">Category &amp; Level</th>
                  <th className="px-6 py-3.5">Date</th>
                  <th className="px-6 py-3.5 text-right">Points</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
                {previewRecords.map((row, idx) => (
                  <tr
                    key={row.activity_id || idx}
                    className="hover:bg-neutral-50 dark:hover:bg-neutral-900/50"
                  >
                    <td className="px-6 py-3.5 font-bold text-neutral-950 dark:text-white">
                      {row.title}
                      {row.position_or_result && (
                        <span className="block text-[11px] font-normal text-emerald-600 dark:text-emerald-400">
                          {row.position_or_result}
                        </span>
                      )}
                    </td>
                    <td className="px-6 py-3.5">
                      <div className="font-semibold text-neutral-900 dark:text-neutral-100">
                        {row.student_name}
                      </div>
                      <div className="text-neutral-500 dark:text-neutral-400 font-mono">
                        {row.enrollment_no || '—'} • {row.department_name || 'N/A'}
                      </div>
                    </td>
                    <td className="px-6 py-3.5">
                      <span className="capitalize font-medium">
                        {String(row.category || '').replace(/_/g, ' ')}
                      </span>{' '}
                      <span className="uppercase text-[10px] font-bold text-neutral-500">
                        ({row.level})
                      </span>
                    </td>
                    <td className="px-6 py-3.5 text-neutral-500 dark:text-neutral-400">
                      {row.activity_date}
                    </td>
                    <td className="px-6 py-3.5 text-right font-bold text-purple-600 dark:text-purple-400">
                      +{row.points_awarded ?? 0} pts
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </MotionCard>

      {/* Generated Reports Archive */}
      <MotionCard hover={false} padding="p-0" className="overflow-hidden">
        <div className="p-4 bg-neutral-50 dark:bg-neutral-900/70 border-b border-neutral-200 dark:border-neutral-800">
          <h2 className="font-bold text-sm text-neutral-950 dark:text-white">
            Generated Reports Archive ({reportsList.length})
          </h2>
        </div>

        {reportsList.length === 0 ? (
          <div className="p-6 text-center text-xs text-neutral-500 dark:text-neutral-400">
            No generated report files stored yet. Click Generate Official PDF or Export CSV above.
          </div>
        ) : (
          <div className="divide-y divide-neutral-200 dark:divide-neutral-800">
            {reportsList.map((item) => (
              <div
                key={item.filename}
                className="px-6 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-mono font-bold text-neutral-950 dark:text-white break-all">
                    {item.filename}
                  </p>
                  <p className="text-neutral-500 dark:text-neutral-400 mt-0.5">
                    {String(item.format || '').toUpperCase()} •{' '}
                    {item.size_bytes ? `${(item.size_bytes / 1024).toFixed(1)} KB` : ''} •{' '}
                    {item.created_at ? new Date(item.created_at).toLocaleString() : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleDownloadFile(item.filename)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800/50 font-semibold hover:bg-purple-100 dark:hover:bg-purple-900/50"
                >
                  <Download className="h-3.5 w-3.5" /> Download
                </button>
              </div>
            ))}
          </div>
        )}
      </MotionCard>
    </PageTransition>
  );
}
