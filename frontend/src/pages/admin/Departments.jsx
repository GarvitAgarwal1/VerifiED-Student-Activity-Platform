import { useState, useEffect } from 'react';
import toast from 'react-hot-toast';
import {
  Building2,
  PlusCircle,
  Users,
  Award,
  Pencil,
  Trash2,
  UserCheck,
  AlertTriangle,
} from 'lucide-react';
import {
  listDepartments,
  createDepartment,
  updateDepartment,
  deleteDepartment,
} from '../../api/departments';
import { extractApiError } from '../../api/errors';
import {
  PageTransition,
  MotionCard,
  Modal,
  ConfirmDialog,
  EmptyState,
  SkeletonLoader,
} from '../../components/ui';

export default function Departments() {
  const [departments, setDepartments] = useState([]);
  const [loading, setLoading] = useState(true);

  const [showModal, setShowModal] = useState(false);
  const [editingDept, setEditingDept] = useState(null);
  const [form, setForm] = useState({ name: '', code: '' });
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  useEffect(() => {
    fetchDepartments();
  }, []);

  const fetchDepartments = async () => {
    try {
      setLoading(true);
      const res = await listDepartments();
      setDepartments(res.items || []);
    } catch (err) {
      toast.error(extractApiError(err, 'Failed to load departments'));
    } finally {
      setLoading(false);
    }
  };

  const openCreateModal = () => {
    setEditingDept(null);
    setForm({ name: '', code: '' });
    setShowModal(true);
  };

  const openEditModal = (dept) => {
    setEditingDept(dept);
    setForm({ name: dept.name || '', code: dept.code || '' });
    setShowModal(true);
  };

  const handleSaveDept = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editingDept) {
        await updateDepartment(editingDept.id, form);
        toast.success('Department updated');
      } else {
        await createDepartment(form);
        toast.success('Department created');
      }
      setShowModal(false);
      await fetchDepartments();
    } catch (err) {
      toast.error(extractApiError(err, 'Failed to save department'));
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteDept = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setDeleteError('');
    try {
      await deleteDepartment(deleteTarget.id);
      toast.success(`Department ${deleteTarget.code} deleted`);
      setDeleteTarget(null);
      await fetchDepartments();
    } catch (err) {
      const detail = extractApiError(err, 'Failed to delete department');
      setDeleteError(detail);
      toast.error(detail);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <PageTransition className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-neutral-950 dark:text-white tracking-tight">
            Academic Departments
          </h1>
          <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-1">
            Configure institutional engineering branches, department codes, and track live membership counts.
          </p>
        </div>

        <button type="button" onClick={openCreateModal} className="btn-primary">
          <PlusCircle className="mr-2 h-4 w-4" /> Add Department
        </button>
      </div>

      {loading ? (
        <SkeletonLoader variant="card" count={3} />
      ) : departments.length === 0 ? (
        <EmptyState
          icon={Building2}
          title="No departments configured"
          description="Add your college engineering branches to organize students, faculty, and reports."
          action={
            <button type="button" onClick={openCreateModal} className="btn-primary">
              <PlusCircle className="mr-2 h-4 w-4" /> Add Department
            </button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {departments.map((dept) => (
            <MotionCard key={dept.id} className="flex flex-col justify-between space-y-4">
              <div className="space-y-3">
                <div className="flex justify-between items-start gap-2">
                  <div className="p-3 rounded-2xl bg-purple-50 dark:bg-purple-950/60 text-purple-600 dark:text-purple-400 border border-purple-200/70 dark:border-purple-800/50">
                    <Building2 className="h-5 w-5" />
                  </div>
                  <span className="font-mono text-xs font-black px-2.5 py-1 rounded-lg bg-neutral-100 dark:bg-neutral-900 text-neutral-800 dark:text-neutral-200 border border-neutral-200 dark:border-neutral-800">
                    {dept.code}
                  </span>
                </div>

                <div>
                  <h2 className="font-bold text-lg text-neutral-950 dark:text-white">
                    {dept.name}
                  </h2>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                    Code: <span className="font-mono font-semibold">{dept.code}</span>
                  </p>
                </div>

                <div className="pt-3 border-t border-neutral-200 dark:border-neutral-800 grid grid-cols-3 gap-2 text-xs">
                  <div className="bg-neutral-50 dark:bg-neutral-900 p-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800">
                    <span className="text-neutral-500 dark:text-neutral-400 flex items-center gap-1 text-[10px] uppercase font-bold">
                      <Users className="h-3 w-3 text-purple-500" /> Students
                    </span>
                    <span className="mt-1 block font-black text-neutral-950 dark:text-white text-sm tabular-nums">
                      {dept.student_count ?? 0}
                    </span>
                  </div>
                  <div className="bg-neutral-50 dark:bg-neutral-900 p-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800">
                    <span className="text-neutral-500 dark:text-neutral-400 flex items-center gap-1 text-[10px] uppercase font-bold">
                      <UserCheck className="h-3 w-3 text-emerald-500" /> Faculty
                    </span>
                    <span className="mt-1 block font-black text-neutral-950 dark:text-white text-sm tabular-nums">
                      {dept.faculty_count ?? 0}
                    </span>
                  </div>
                  <div className="bg-neutral-50 dark:bg-neutral-900 p-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800">
                    <span className="text-neutral-500 dark:text-neutral-400 flex items-center gap-1 text-[10px] uppercase font-bold">
                      <Award className="h-3 w-3 text-amber-500" /> Claims
                    </span>
                    <span className="mt-1 block font-black text-neutral-950 dark:text-white text-sm tabular-nums">
                      {dept.activity_count ?? 0}
                    </span>
                  </div>
                </div>
              </div>

              <div className="pt-2 border-t border-neutral-200 dark:border-neutral-800 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => openEditModal(dept)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-neutral-200 dark:border-neutral-800 text-xs font-semibold text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-900"
                >
                  <Pencil className="h-3.5 w-3.5" /> Edit
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDeleteTarget(dept);
                    setDeleteError('');
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-rose-200 dark:border-rose-900/50 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                >
                  <Trash2 className="h-3.5 w-3.5" /> Delete
                </button>
              </div>
            </MotionCard>
          ))}
        </div>
      )}

      {/* Add / Edit Modal */}
      <Modal
        isOpen={showModal}
        onClose={() => setShowModal(false)}
        title={editingDept ? 'Edit Academic Department' : 'Add Academic Department'}
        icon={Building2}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleSaveDept} className="space-y-4 text-xs">
          <div>
            <label
              htmlFor="dept-name-input"
              className="block font-bold text-neutral-600 dark:text-neutral-400 uppercase tracking-wider mb-1"
            >
              Department Full Name *
            </label>
            <input
              id="dept-name-input"
              type="text"
              required
              placeholder="e.g. Artificial Intelligence & Data Science"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="input-field"
            />
          </div>

          <div>
            <label
              htmlFor="dept-code-input"
              className="block font-bold text-neutral-600 dark:text-neutral-400 uppercase tracking-wider mb-1"
            >
              Department Code *
            </label>
            <input
              id="dept-code-input"
              type="text"
              required
              placeholder="e.g. AI-DS"
              value={form.code}
              onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
              className="input-field font-mono uppercase"
            />
          </div>

          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowModal(false)}
              className="px-4 py-2 rounded-xl border border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300 font-semibold"
            >
              Cancel
            </button>
            <button type="submit" disabled={saving} className="btn-primary">
              {saving ? 'Saving...' : editingDept ? 'Save Changes' : 'Create Department'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Delete ConfirmDialog */}
      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        onClose={() => {
          setDeleteTarget(null);
          setDeleteError('');
        }}
        onConfirm={handleDeleteDept}
        loading={deleting}
        title="Delete Department"
        message={`Are you sure you want to delete "${deleteTarget?.name}" (${deleteTarget?.code})?`}
        confirmText="Delete Department"
      >
        {deleteError && (
          <div
            role="alert"
            className="rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/50 p-3 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2"
          >
            <AlertTriangle className="h-4 w-4 flex-shrink-0 mt-0.5" />
            <span>{deleteError}</span>
          </div>
        )}
      </ConfirmDialog>
    </PageTransition>
  );
}
