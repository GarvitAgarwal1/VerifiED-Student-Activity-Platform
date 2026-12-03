import { useState, useEffect, useCallback } from 'react';
import toast from 'react-hot-toast';
import {
  Shield,
  CheckCircle2,
  Search,
  ChevronLeft,
  ChevronRight,
  ScrollText,
} from 'lucide-react';
import { listAuditLogs } from '../../api/admin';
import { extractApiError } from '../../api/errors';
import {
  PageTransition,
  MotionCard,
  EmptyState,
  SkeletonLoader,
} from '../../components/ui';

const ACTIONS = [
  'ALL',
  'ACTIVITY_SUBMITTED',
  'ACTIVITY_APPROVED',
  'ACTIVITY_REJECTED',
  'QR_CHECKIN',
  'USER_CREATED',
  'PORTFOLIO_GENERATED',
  'REPORT_GENERATED',
];

const ENTITY_TYPES = ['ALL', 'ACTIVITY', 'USER', 'DEPARTMENT', 'EVENT', 'SCORE_RULE', 'PORTFOLIO', 'REPORT'];

export default function AuditLog() {
  const [logs, setLogs] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const pageSize = 20;

  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [actionFilter, setActionFilter] = useState('ALL');
  const [entityFilter, setEntityFilter] = useState('ALL');

  const fetchLogs = useCallback(async () => {
    try {
      setLoading(true);
      const params = { page, page_size: pageSize };
      if (actionFilter !== 'ALL') params.action = actionFilter;
      if (entityFilter !== 'ALL') params.entity_type = entityFilter;
      if (search.trim()) params.search = search.trim();

      const res = await listAuditLogs(params);
      setLogs(res.items || []);
      setTotal(res.total || 0);
    } catch (err) {
      toast.error(extractApiError(err, 'Failed to load audit logs'));
    } finally {
      setLoading(false);
    }
  }, [page, actionFilter, entityFilter, search]);

  useEffect(() => {
    fetchLogs();
  }, [fetchLogs]);

  const getActionBadge = (action) => {
    const val = String(action || '');
    if (val.includes('APPROVED')) {
      return (
        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/50">
          {val}
        </span>
      );
    }
    if (val.includes('REJECTED') || val.includes('DELETED')) {
      return (
        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/50">
          {val}
        </span>
      );
    }
    if (val.includes('SUBMITTED') || val.includes('CREATED')) {
      return (
        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800/50">
          {val}
        </span>
      );
    }
    return (
      <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-neutral-100 dark:bg-neutral-900 text-neutral-700 dark:text-neutral-300 border border-neutral-200 dark:border-neutral-800">
        {val}
      </span>
    );
  };

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <PageTransition className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-neutral-950 dark:text-white tracking-tight">
          System Security &amp; Audit Trail
        </h1>
        <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-1">
          Append-only institutional event log recording every mutation across users, activities, rules, and reports.
        </p>
      </div>

      {/* Security Banner */}
      <MotionCard hover={false} className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div className="flex items-center gap-3">
          <div className="p-3 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 border border-emerald-200/70 dark:border-emerald-800/50">
            <Shield className="h-5 w-5" />
          </div>
          <div>
            <h2 className="font-bold text-sm text-neutral-950 dark:text-white">
              Tamper-Evident Append-Only Ledger
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              All administrative and verification actions are timestamped and immutable.
            </p>
          </div>
        </div>
        <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-bold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/50">
          <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" /> {total} Recorded Events
        </span>
      </MotionCard>

      {/* Filters */}
      <MotionCard hover={false} padding="p-4" className="space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="relative">
            <Search className="absolute left-3.5 top-2.5 h-4 w-4 text-neutral-400" />
            <input
              type="text"
              placeholder="Search actor, action, entity..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="input-field pl-10 py-2 text-xs"
            />
          </div>

          <select
            value={actionFilter}
            onChange={(e) => {
              setActionFilter(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by action"
            className="input-field py-2 text-xs"
          >
            {ACTIONS.map((act) => (
              <option key={act} value={act}>
                {act === 'ALL' ? 'All Actions' : act}
              </option>
            ))}
          </select>

          <select
            value={entityFilter}
            onChange={(e) => {
              setEntityFilter(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by entity type"
            className="input-field py-2 text-xs"
          >
            {ENTITY_TYPES.map((ent) => (
              <option key={ent} value={ent}>
                {ent === 'ALL' ? 'All Entity Types' : ent}
              </option>
            ))}
          </select>
        </div>
      </MotionCard>

      {/* Audit Log Table */}
      <MotionCard hover={false} padding="p-0" className="overflow-hidden">
        {loading ? (
          <div className="p-5">
            <SkeletonLoader variant="table-row" count={5} />
          </div>
        ) : logs.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={ScrollText}
              title="No audit events match your filter"
              description="Try clearing your search or action/entity filters."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-neutral-200 dark:divide-neutral-800 text-left text-xs">
              <thead className="bg-neutral-50 dark:bg-neutral-900/70 uppercase font-bold text-neutral-500 dark:text-neutral-400">
                <tr>
                  <th className="px-6 py-3.5">Timestamp</th>
                  <th className="px-6 py-3.5">Action Event</th>
                  <th className="px-6 py-3.5">Actor</th>
                  <th className="px-6 py-3.5">Target Entity</th>
                  <th className="px-6 py-3.5">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
                {logs.map((l) => (
                  <tr
                    key={l.id}
                    className="hover:bg-neutral-50 dark:hover:bg-neutral-900/50 transition-colors"
                  >
                    <td className="px-6 py-3.5 font-mono text-neutral-500 dark:text-neutral-400 whitespace-nowrap">
                      {l.created_at ? new Date(l.created_at).toLocaleString() : '—'}
                    </td>
                    <td className="px-6 py-3.5 whitespace-nowrap">{getActionBadge(l.action)}</td>
                    <td className="px-6 py-3.5">
                      <div className="font-semibold text-neutral-950 dark:text-white">
                        {l.actor_name || (l.actor_id ? `User #${l.actor_id}` : 'System')}
                      </div>
                      {l.actor_email && (
                        <div className="text-[11px] font-mono text-neutral-500 dark:text-neutral-400">
                          {l.actor_email}
                        </div>
                      )}
                    </td>
                    <td className="px-6 py-3.5 font-bold text-purple-600 dark:text-purple-400 whitespace-nowrap">
                      {l.entity_type} {l.entity_id ? `#${l.entity_id}` : ''}
                    </td>
                    <td className="px-6 py-3.5 font-mono text-[11px] text-neutral-600 dark:text-neutral-300 max-w-xs truncate">
                      {l.details ? JSON.stringify(l.details) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {total > pageSize && (
          <div className="px-6 py-3 border-t border-neutral-200 dark:border-neutral-800 flex items-center justify-between text-xs text-neutral-500 dark:text-neutral-400">
            <span>
              Page {page} of {totalPages} ({total} entries)
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                aria-label="Previous page"
                className="p-1.5 rounded-lg border border-neutral-200 dark:border-neutral-800 disabled:opacity-40"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
                aria-label="Next page"
                className="p-1.5 rounded-lg border border-neutral-200 dark:border-neutral-800 disabled:opacity-40"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}
      </MotionCard>
    </PageTransition>
  );
}
