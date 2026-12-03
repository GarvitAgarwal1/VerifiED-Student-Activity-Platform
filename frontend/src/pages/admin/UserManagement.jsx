import { useState, useEffect, useCallback } from 'react';
import toast from 'react-hot-toast';
import {
  Users,
  UserPlus,
  Search,
  Upload,
  Pencil,
  Trash2,
  Download,
  ChevronLeft,
  ChevronRight,
  AlertTriangle,
} from 'lucide-react';
import {
  listUsers,
  createUser,
  updateUser,
  deleteUser,
  importUsersCsv,
} from '../../api/admin';
import { listDepartments } from '../../api/departments';
import { extractApiError } from '../../api/errors';
import {
  PageTransition,
  MotionCard,
  Modal,
  ConfirmDialog,
  StatusBadge,
  EmptyState,
  SkeletonLoader,
} from '../../components/ui';

export default function UserManagement() {
  const [users, setUsers] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const pageSize = 20;

  const [departments, setDepartments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [roleFilter, setRoleFilter] = useState('ALL');
  const [deptFilter, setDeptFilter] = useState('');
  const [activeFilter, setActiveFilter] = useState('ALL');
  const [search, setSearch] = useState('');

  // Add / Edit Modal
  const [showUserModal, setShowUserModal] = useState(false);
  const [editingUser, setEditingUser] = useState(null);
  const [savingUser, setSavingUser] = useState(false);
  const [userForm, setUserForm] = useState({
    full_name: '',
    email: '',
    password: '',
    role: 'faculty',
    department_id: '',
    enrollment_no: '',
    year: '1',
    is_active: true,
  });

  // CSV Import Modal
  const [showImportModal, setShowImportModal] = useState(false);
  const [csvFile, setCsvFile] = useState(null);
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState(null);

  // Delete / Deactivate ConfirmDialog
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [conflictFallback, setConflictFallback] = useState(false);

  useEffect(() => {
    listDepartments()
      .then((res) => {
        const items = res.items || [];
        setDepartments(items);
        if (items.length > 0) {
          setUserForm((prev) => ({
            ...prev,
            department_id: prev.department_id || String(items[0].id),
          }));
        }
      })
      .catch(() => {});
  }, []);

  const fetchUsers = useCallback(async () => {
    try {
      setLoading(true);
      const params = { page, page_size: pageSize };
      if (roleFilter !== 'ALL') params.role = roleFilter;
      if (deptFilter) params.department_id = deptFilter;
      if (activeFilter !== 'ALL') params.is_active = activeFilter === 'ACTIVE';
      if (search.trim()) params.search = search.trim();

      const res = await listUsers(params);
      setUsers(res.items || []);
      setTotal(res.total || 0);
    } catch (err) {
      toast.error(extractApiError(err, 'Failed to load users'));
    } finally {
      setLoading(false);
    }
  }, [page, roleFilter, deptFilter, activeFilter, search]);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  const openAddModal = () => {
    setEditingUser(null);
    setUserForm({
      full_name: '',
      email: '',
      password: '',
      role: 'faculty',
      department_id: departments[0]?.id ? String(departments[0].id) : '',
      enrollment_no: '',
      year: '1',
      is_active: true,
    });
    setShowUserModal(true);
  };

  const openEditModal = (u) => {
    setEditingUser(u);
    setUserForm({
      full_name: u.full_name || '',
      email: u.email || '',
      password: '',
      role: u.role || 'student',
      department_id: u.department_id ? String(u.department_id) : '',
      enrollment_no: u.enrollment_no || '',
      year: u.year ? String(u.year) : '1',
      is_active: u.is_active !== false,
    });
    setShowUserModal(true);
  };

  const handleSaveUser = async (e) => {
    e.preventDefault();
    if (editingUser && userForm.password && userForm.password.trim().length < 8) {
      toast.error('Password must be at least 8 characters');
      return;
    }
    setSavingUser(true);
    try {
      if (editingUser) {
        const payload = {
          full_name: userForm.full_name,
          role: userForm.role,
          department_id: userForm.department_id ? parseInt(userForm.department_id, 10) : null,
          enrollment_no: userForm.role === 'student' ? userForm.enrollment_no || null : null,
          year: userForm.role === 'student' ? parseInt(userForm.year, 10) : null,
          is_active: userForm.is_active,
        };
        if (userForm.password.trim()) {
          payload.password = userForm.password;
        }
        await updateUser(editingUser.id, payload);
        toast.success('User updated successfully');
      } else {
        const payload = {
          full_name: userForm.full_name,
          email: userForm.email,
          password: userForm.password,
          role: userForm.role,
          department_id: userForm.department_id ? parseInt(userForm.department_id, 10) : null,
          year: userForm.role === 'student' ? parseInt(userForm.year, 10) : null,
          enrollment_no: userForm.role === 'student' ? userForm.enrollment_no : null,
        };
        await createUser(payload);
        toast.success('User provisioned successfully');
      }
      setShowUserModal(false);
      await fetchUsers();
    } catch (err) {
      toast.error(extractApiError(err, 'Failed to save user'));
    } finally {
      setSavingUser(false);
    }
  };

  const handleImportCsv = async (e) => {
    e.preventDefault();
    if (!csvFile) {
      toast.error('Please select a CSV file');
      return;
    }
    setImporting(true);
    try {
      const fd = new FormData();
      fd.append('file', csvFile);
      const res = await importUsersCsv(fd);
      setImportResult(res);
      toast.success(`Imported ${res.created || 0} users (${res.skipped || 0} skipped)`);
      fetchUsers();
    } catch (err) {
      toast.error(extractApiError(err, 'CSV import failed'));
    } finally {
      setImporting(false);
    }
  };

  const downloadSampleCsv = () => {
    const csv =
      'email,full_name,role,department_code,enrollment_no,year,password\n' +
      'jane.doe@college.edu,Jane Doe,student,CSE,24CSE001,1,Welcome@123\n' +
      'prof.smith@college.edu,Dr. Alex Smith,faculty,CSE-AIDS,,,Faculty@123\n';
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'verified_users_import_template.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const openDeleteDialog = (u) => {
    setDeleteTarget(u);
    setConflictFallback(false);
  };

  const handleDeleteOrDeactivate = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      if (conflictFallback) {
        await updateUser(deleteTarget.id, { is_active: false });
        toast.success(`${deleteTarget.full_name} deactivated`);
        setDeleteTarget(null);
        setConflictFallback(false);
        fetchUsers();
      } else {
        await deleteUser(deleteTarget.id);
        toast.success(`${deleteTarget.full_name} deleted`);
        setDeleteTarget(null);
        fetchUsers();
      }
    } catch (err) {
      if (err.response?.status === 409) {
        setConflictFallback(true);
        toast.error('User has existing activity/event records. You can deactivate the account instead.');
      } else {
        toast.error(extractApiError(err, 'Failed to delete user'));
      }
    } finally {
      setDeleting(false);
    }
  };

  const getRoleBadge = (role) => {
    if (role === 'admin') {
      return (
        <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/50">
          Admin
        </span>
      );
    }
    if (role === 'faculty') {
      return (
        <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800/50">
          Faculty
        </span>
      );
    }
    return (
      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800/50">
        Student
      </span>
    );
  };

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <PageTransition className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-neutral-950 dark:text-white tracking-tight">
            Institutional User Management
          </h1>
          <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-1">
            Pre-provision student &amp; faculty accounts, bulk import rosters via CSV, and manage department access.
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={() => {
              setCsvFile(null);
              setImportResult(null);
              setShowImportModal(true);
            }}
            className="inline-flex items-center px-4 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 hover:bg-neutral-100 dark:hover:bg-neutral-900 text-xs font-semibold text-neutral-800 dark:text-neutral-200 transition-colors"
          >
            <Upload className="mr-2 h-4 w-4 text-purple-600 dark:text-purple-400" />
            Bulk CSV Import
          </button>

          <button type="button" onClick={openAddModal} className="btn-primary">
            <UserPlus className="mr-2 h-4 w-4" /> Add Faculty / User
          </button>
        </div>
      </div>

      {/* Filters */}
      <MotionCard hover={false} padding="p-4" className="space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <div className="relative md:col-span-2">
            <Search className="absolute left-3.5 top-2.5 h-4 w-4 text-neutral-400" />
            <input
              type="text"
              placeholder="Search by name, email, enrollment..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="input-field pl-10 py-2 text-xs"
            />
          </div>

          <select
            value={deptFilter}
            onChange={(e) => {
              setDeptFilter(e.target.value);
              setPage(1);
            }}
            aria-label="Filter users by department"
            className="input-field py-2 text-xs"
          >
            <option value="">All Departments</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name} ({d.code})
              </option>
            ))}
          </select>

          <select
            value={activeFilter}
            onChange={(e) => {
              setActiveFilter(e.target.value);
              setPage(1);
            }}
            aria-label="Filter users by account status"
            className="input-field py-2 text-xs"
          >
            <option value="ALL">All Statuses</option>
            <option value="ACTIVE">Active Only</option>
            <option value="INACTIVE">Inactive Only</option>
          </select>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {['ALL', 'faculty', 'student', 'admin'].map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => {
                setRoleFilter(r);
                setPage(1);
              }}
              className={`px-3 py-1.5 text-xs font-semibold rounded-xl transition-colors ${
                roleFilter === r
                  ? 'bg-purple-600 text-white shadow-sm'
                  : 'bg-neutral-100 dark:bg-neutral-900 text-neutral-600 dark:text-neutral-300 border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-800'
              }`}
            >
              {r === 'ALL' ? 'All Roles' : r.charAt(0).toUpperCase() + r.slice(1)}
            </button>
          ))}
        </div>
      </MotionCard>

      {/* Users Table */}
      <MotionCard hover={false} padding="p-0" className="overflow-hidden">
        {loading ? (
          <div className="p-5">
            <SkeletonLoader variant="table-row" count={5} />
          </div>
        ) : users.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={Users}
              title="No users found"
              description="Adjust your role/department filters or provision a new institutional account."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-neutral-200 dark:divide-neutral-800 text-left text-sm">
              <thead className="bg-neutral-50 dark:bg-neutral-900/70 text-[11px] font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                <tr>
                  <th className="px-6 py-4">User Details</th>
                  <th className="px-6 py-4">Role</th>
                  <th className="px-6 py-4">Department / Year</th>
                  <th className="px-6 py-4">Enrollment ID</th>
                  <th className="px-6 py-4">Status</th>
                  <th className="px-6 py-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
                {users.map((u) => (
                  <tr
                    key={u.id}
                    className="hover:bg-neutral-50 dark:hover:bg-neutral-900/50 transition-colors"
                  >
                    <td className="px-6 py-4">
                      <div className="font-semibold text-neutral-950 dark:text-white">
                        {u.full_name}
                      </div>
                      <div className="text-xs text-neutral-500 dark:text-neutral-400 font-mono">
                        {u.email}
                      </div>
                    </td>
                    <td className="px-6 py-4">{getRoleBadge(u.role)}</td>
                    <td className="px-6 py-4 text-xs text-neutral-700 dark:text-neutral-300">
                      <div className="font-medium">{u.department_name || 'Unassigned'}</div>
                      {u.year && (
                        <div className="text-neutral-500 dark:text-neutral-400">Year {u.year}</div>
                      )}
                    </td>
                    <td className="px-6 py-4 font-mono text-xs text-neutral-500 dark:text-neutral-400">
                      {u.enrollment_no || '—'}
                    </td>
                    <td className="px-6 py-4">
                      <StatusBadge status={u.is_active !== false ? 'ACTIVE' : 'INACTIVE'} />
                    </td>
                    <td className="px-6 py-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditModal(u)}
                          aria-label={`Edit ${u.full_name}`}
                          className="p-1.5 rounded-lg border border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-900"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openDeleteDialog(u)}
                          aria-label={`Delete ${u.full_name}`}
                          className="p-1.5 rounded-lg border border-rose-200 dark:border-rose-900/50 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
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
              Page {page} of {totalPages} ({total} users)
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

      {/* Add / Edit User Modal */}
      <Modal
        isOpen={showUserModal}
        onClose={() => setShowUserModal(false)}
        title={editingUser ? 'Edit Institutional Account' : 'Provision New Institutional Account'}
        icon={UserPlus}
      >
        <form onSubmit={handleSaveUser} className="space-y-4 text-xs">
          <div>
            <label
              htmlFor="user-fullname-input"
              className="block font-bold text-neutral-600 dark:text-neutral-400 uppercase tracking-wider mb-1"
            >
              Full Name *
            </label>
            <input
              id="user-fullname-input"
              type="text"
              required
              placeholder="e.g. Dr. Rajesh Sharma"
              value={userForm.full_name}
              onChange={(e) => setUserForm({ ...userForm, full_name: e.target.value })}
              className="input-field"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="user-email-input"
                className="block font-bold text-neutral-600 dark:text-neutral-400 uppercase tracking-wider mb-1"
              >
                Official Email *
              </label>
              <input
                id="user-email-input"
                type="email"
                required
                disabled={Boolean(editingUser)}
                placeholder="faculty@college.edu"
                value={userForm.email}
                onChange={(e) => setUserForm({ ...userForm, email: e.target.value })}
                className="input-field disabled:opacity-60"
              />
            </div>

            <div>
              <label
                htmlFor="user-password-input"
                className="block font-bold text-neutral-600 dark:text-neutral-400 uppercase tracking-wider mb-1"
              >
                {editingUser ? 'Reset Password (Optional)' : 'Temporary Password *'}
              </label>
              <input
                id="user-password-input"
                type="password"
                required={!editingUser}
                minLength={editingUser ? undefined : 8}
                placeholder="••••••••"
                value={userForm.password}
                onChange={(e) => setUserForm({ ...userForm, password: e.target.value })}
                className="input-field"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="user-role-select"
                className="block font-bold text-neutral-600 dark:text-neutral-400 uppercase tracking-wider mb-1"
              >
                Assigned Role
              </label>
              <select
                id="user-role-select"
                value={userForm.role}
                onChange={(e) => setUserForm({ ...userForm, role: e.target.value })}
                className="input-field"
              >
                <option value="faculty">Faculty / Department Reviewer</option>
                <option value="student">Student</option>
                <option value="admin">College Administrator</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="user-dept-select"
                className="block font-bold text-neutral-600 dark:text-neutral-400 uppercase tracking-wider mb-1"
              >
                Department
              </label>
              <select
                id="user-dept-select"
                value={userForm.department_id}
                onChange={(e) => setUserForm({ ...userForm, department_id: e.target.value })}
                className="input-field"
              >
                <option value="">None / Institutional</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} ({d.code})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {userForm.role === 'student' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="user-enrollment-input"
                  className="block font-bold text-neutral-600 dark:text-neutral-400 uppercase tracking-wider mb-1"
                >
                  Enrollment No.
                </label>
                <input
                  id="user-enrollment-input"
                  type="text"
                  placeholder="e.g. 24CSE045"
                  value={userForm.enrollment_no}
                  onChange={(e) => setUserForm({ ...userForm, enrollment_no: e.target.value })}
                  className="input-field"
                />
              </div>
              <div>
                <label
                  htmlFor="user-year-select"
                  className="block font-bold text-neutral-600 dark:text-neutral-400 uppercase tracking-wider mb-1"
                >
                  Year
                </label>
                <select
                  id="user-year-select"
                  value={userForm.year}
                  onChange={(e) => setUserForm({ ...userForm, year: e.target.value })}
                  className="input-field"
                >
                  <option value="1">1st Year</option>
                  <option value="2">2nd Year</option>
                  <option value="3">3rd Year</option>
                  <option value="4">4th Year</option>
                </select>
              </div>
            </div>
          )}

          {editingUser && (
            <label className="flex items-center gap-2 pt-1 font-semibold text-neutral-700 dark:text-neutral-300">
              <input
                type="checkbox"
                checked={userForm.is_active}
                onChange={(e) => setUserForm({ ...userForm, is_active: e.target.checked })}
                className="h-4 w-4 rounded border-neutral-300 text-purple-600 focus:ring-purple-500"
              />
              Account Active
            </label>
          )}

          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowUserModal(false)}
              className="px-4 py-2 rounded-xl border border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300 font-semibold"
            >
              Cancel
            </button>
            <button type="submit" disabled={savingUser} className="btn-primary">
              {savingUser ? 'Saving...' : editingUser ? 'Save Changes' : 'Create User'}
            </button>
          </div>
        </form>
      </Modal>

      {/* CSV Bulk Import Modal */}
      <Modal
        isOpen={showImportModal}
        onClose={() => setShowImportModal(false)}
        title="Bulk Import Users via CSV"
        subtitle="Pre-provision student and faculty accounts from a spreadsheet"
        icon={Upload}
        maxWidth="max-w-xl"
      >
        <form onSubmit={handleImportCsv} className="space-y-4 text-xs">
          <div className="rounded-xl bg-neutral-50 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-3.5 flex flex-wrap items-center justify-between gap-2">
            <span className="text-neutral-600 dark:text-neutral-300">
              Columns: <code>email, full_name, role, department_code, enrollment_no, year, password</code>
            </span>
            <button
              type="button"
              onClick={downloadSampleCsv}
              className="inline-flex items-center gap-1 font-semibold text-purple-600 dark:text-purple-400 hover:underline"
            >
              <Download className="h-3.5 w-3.5" /> Sample CSV
            </button>
          </div>

          <div>
            <label
              htmlFor="csv-import-file"
              className="block font-bold uppercase tracking-wider text-neutral-600 dark:text-neutral-400 mb-1"
            >
              Upload CSV File *
            </label>
            <input
              id="csv-import-file"
              type="file"
              accept=".csv,text/csv"
              onChange={(e) => setCsvFile(e.target.files?.[0] || null)}
              className="input-field"
            />
          </div>

          {importResult && (
            <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900 p-4 space-y-2">
              <div className="flex flex-wrap gap-3 font-bold">
                <span className="text-emerald-600 dark:text-emerald-400">
                  Created: {importResult.created ?? 0}
                </span>
                <span className="text-amber-600 dark:text-amber-400">
                  Skipped: {importResult.skipped ?? 0}
                </span>
                <span className="text-neutral-600 dark:text-neutral-300">
                  Total Rows: {importResult.total_rows ?? 0}
                </span>
              </div>

              {importResult.errors?.length > 0 && (
                <div className="max-h-36 overflow-y-auto space-y-1 text-[11px] text-rose-600 dark:text-rose-400">
                  {importResult.errors.map((errItem, idx) => (
                    <p key={idx}>
                      Row {errItem.row} ({errItem.email || 'unknown'}): {errItem.error}
                    </p>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowImportModal(false)}
              className="px-4 py-2 rounded-xl border border-neutral-200 dark:border-neutral-800 font-semibold text-neutral-700 dark:text-neutral-300"
            >
              Close
            </button>
            <button type="submit" disabled={importing} className="btn-primary">
              {importing ? 'Importing...' : 'Run Import'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Delete / Deactivate ConfirmDialog */}
      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        onClose={() => {
          setDeleteTarget(null);
          setConflictFallback(false);
        }}
        onConfirm={handleDeleteOrDeactivate}
        loading={deleting}
        variant={conflictFallback ? 'primary' : 'danger'}
        title={conflictFallback ? 'Deactivate Referenced User?' : 'Delete User Account'}
        message={
          conflictFallback
            ? `${deleteTarget?.full_name} has linked activity, verification, or event records and cannot be hard-deleted. Would you like to deactivate their account instead?`
            : `Are you sure you want to permanently delete "${deleteTarget?.full_name}" (${deleteTarget?.email})?`
        }
        confirmText={conflictFallback ? 'Deactivate Account' : 'Delete User'}
      >
        {conflictFallback && (
          <div className="rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/50 p-3 text-xs text-amber-800 dark:text-amber-300 flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 flex-shrink-0 mt-0.5" />
            <span>Deactivating preserves historical audit trails while blocking login access.</span>
          </div>
        )}
      </ConfirmDialog>
    </PageTransition>
  );
}
