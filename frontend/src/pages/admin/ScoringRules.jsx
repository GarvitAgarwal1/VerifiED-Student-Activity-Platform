import { useState, useEffect } from 'react';
import toast from 'react-hot-toast';
import { Award, PlusCircle, Pencil, Sliders } from 'lucide-react';
import { listRules, createRule, updateRule } from '../../api/admin';
import { extractApiError } from '../../api/errors';
import {
  PageTransition,
  MotionCard,
  Modal,
  StatusBadge,
  EmptyState,
  SkeletonLoader,
} from '../../components/ui';

const ALL_CATEGORIES = [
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

const DEFAULT_MULTIPLIERS = { college: 1.0, state: 1.5, national: 2.0, international: 3.0 };
const DEFAULT_BONUSES = { winner: 5, 'runner-up': 3, participant: 0 };

export default function ScoringRules() {
  const [rules, setRules] = useState([]);
  const [loading, setLoading] = useState(true);

  const [showModal, setShowModal] = useState(false);
  const [editingRule, setEditingRule] = useState(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    category: 'technical',
    base_points: 10,
    level_multiplier: { ...DEFAULT_MULTIPLIERS },
    position_bonus: { ...DEFAULT_BONUSES },
    active: true,
  });

  useEffect(() => {
    fetchRules();
  }, []);

  const fetchRules = async () => {
    try {
      setLoading(true);
      const res = await listRules();
      setRules(res.items || []);
    } catch (err) {
      toast.error(extractApiError(err, 'Failed to load scoring rules'));
    } finally {
      setLoading(false);
    }
  };

  const existingCategories = new Set(rules.map((r) => r.category));
  const missingCategories = ALL_CATEGORIES.filter((c) => !existingCategories.has(c));

  const openCreateModal = () => {
    setEditingRule(null);
    setForm({
      category: missingCategories[0] || 'other',
      base_points: 10,
      level_multiplier: { ...DEFAULT_MULTIPLIERS },
      position_bonus: { ...DEFAULT_BONUSES },
      active: true,
    });
    setShowModal(true);
  };

  const openEditModal = (rule) => {
    setEditingRule(rule);
    setForm({
      category: rule.category,
      base_points: rule.base_points ?? 10,
      level_multiplier: { ...DEFAULT_MULTIPLIERS, ...(rule.level_multiplier || {}) },
      position_bonus: { ...DEFAULT_BONUSES, ...(rule.position_bonus || {}) },
      active: rule.active !== false,
    });
    setShowModal(true);
  };

  const handleSaveRule = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        base_points: Number(form.base_points),
        level_multiplier: {
          college: Number(form.level_multiplier.college),
          state: Number(form.level_multiplier.state),
          national: Number(form.level_multiplier.national),
          international: Number(form.level_multiplier.international),
        },
        position_bonus: {
          winner: parseInt(form.position_bonus.winner, 10) || 0,
          'runner-up': parseInt(form.position_bonus['runner-up'], 10) || 0,
          participant: parseInt(form.position_bonus.participant, 10) || 0,
        },
        active: Boolean(form.active),
      };

      if (editingRule) {
        await updateRule(editingRule.id, payload);
        toast.success(`Updated rule for ${editingRule.category}`);
      } else {
        await createRule({ category: form.category, ...payload });
        toast.success(`Created rule for ${form.category}`);
      }
      setShowModal(false);
      await fetchRules();
    } catch (err) {
      toast.error(extractApiError(err, 'Failed to save scoring rule'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <PageTransition className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-neutral-950 dark:text-white tracking-tight">
            Accreditation Scoring Rules &amp; Point Weights
          </h1>
          <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-1">
            Configure base points, level multipliers, and position bonuses applied upon faculty approval.
          </p>
        </div>

        {missingCategories.length > 0 && (
          <button type="button" onClick={openCreateModal} className="btn-primary">
            <PlusCircle className="mr-2 h-4 w-4" /> Add Scoring Rule
          </button>
        )}
      </div>

      {/* Multipliers Reference */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        {[
          { level: 'College Level', mult: '1.0x Base', desc: 'Internal campus events' },
          { level: 'State Level', mult: '1.5x Base', desc: 'Inter-college / State' },
          { level: 'National Level', mult: '2.0x Base', desc: 'National competitions' },
          { level: 'International', mult: '3.0x Base', desc: 'Global symposiums / fests' },
        ].map((item) => (
          <MotionCard key={item.level} padding="p-4">
            <span className="text-[10px] font-bold uppercase tracking-wider text-purple-600 dark:text-purple-400 block">
              {item.level}
            </span>
            <span className="text-xl font-black text-neutral-950 dark:text-white mt-0.5 block">
              {item.mult}
            </span>
            <span className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-1 block">
              {item.desc}
            </span>
          </MotionCard>
        ))}
      </div>

      {/* Rules Table */}
      <MotionCard hover={false} padding="p-0" className="overflow-hidden">
        <div className="p-4 bg-neutral-50 dark:bg-neutral-900/70 border-b border-neutral-200 dark:border-neutral-800 flex flex-wrap justify-between items-center gap-2">
          <h2 className="font-bold text-sm text-neutral-950 dark:text-white flex items-center gap-2">
            <Award className="h-4 w-4 text-purple-600 dark:text-purple-400" />
            Category Point Matrices ({rules.length})
          </h2>
          <span className="text-xs text-neutral-500 dark:text-neutral-400">
            Formula: base_points × level_multiplier + position_bonus
          </span>
        </div>

        {loading ? (
          <div className="p-5">
            <SkeletonLoader variant="table-row" count={5} />
          </div>
        ) : rules.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={Sliders}
              title="No scoring rules found"
              description="Create your first category scoring matrix to calculate points automatically."
              action={
                <button type="button" onClick={openCreateModal} className="btn-primary">
                  <PlusCircle className="mr-2 h-4 w-4" /> Add Scoring Rule
                </button>
              }
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-neutral-200 dark:divide-neutral-800 text-left text-sm">
              <thead className="bg-neutral-50 dark:bg-neutral-900/50 text-[11px] font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                <tr>
                  <th className="px-6 py-4">Category</th>
                  <th className="px-6 py-4">Base Points</th>
                  <th className="px-6 py-4">Level Multipliers</th>
                  <th className="px-6 py-4">Position Bonuses</th>
                  <th className="px-6 py-4">Status</th>
                  <th className="px-6 py-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
                {rules.map((r) => (
                  <tr
                    key={r.id}
                    className="hover:bg-neutral-50 dark:hover:bg-neutral-900/50 transition-colors"
                  >
                    <td className="px-6 py-4 font-semibold capitalize text-neutral-950 dark:text-white">
                      {String(r.category || '').replace(/_/g, ' ')}
                    </td>
                    <td className="px-6 py-4 font-bold text-purple-600 dark:text-purple-400 tabular-nums">
                      +{r.base_points} pts
                    </td>
                    <td className="px-6 py-4 text-xs text-neutral-600 dark:text-neutral-300 font-mono">
                      C:{r.level_multiplier?.college ?? 1}x • S:{r.level_multiplier?.state ?? 1.5}x •
                      N:{r.level_multiplier?.national ?? 2}x • I:{r.level_multiplier?.international ?? 3}x
                    </td>
                    <td className="px-6 py-4 text-xs text-neutral-600 dark:text-neutral-300 font-mono">
                      W:+{r.position_bonus?.winner ?? 0} • R:+{r.position_bonus?.['runner-up'] ?? 0} •
                      P:+{r.position_bonus?.participant ?? 0}
                    </td>
                    <td className="px-6 py-4">
                      <StatusBadge status={r.active !== false ? 'ACTIVE' : 'INACTIVE'} />
                    </td>
                    <td className="px-6 py-4 text-right">
                      <button
                        type="button"
                        onClick={() => openEditModal(r)}
                        aria-label={`Edit rule ${r.category}`}
                        className="px-3 py-1.5 rounded-xl border border-neutral-200 dark:border-neutral-800 text-xs font-semibold text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-900 inline-flex items-center gap-1"
                      >
                        <Pencil className="h-3.5 w-3.5" /> Edit
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </MotionCard>

      {/* Create / Edit Rule Modal */}
      <Modal
        isOpen={showModal}
        onClose={() => setShowModal(false)}
        title={
          editingRule
            ? `Edit Scoring Rule — ${String(editingRule.category || '').replace(/_/g, ' ')}`
            : 'Create Scoring Rule'
        }
        icon={Sliders}
      >
        <form onSubmit={handleSaveRule} className="space-y-4 text-xs">
          {!editingRule && (
            <div>
              <label
                htmlFor="rule-category-select"
                className="block font-bold uppercase tracking-wider text-neutral-600 dark:text-neutral-400 mb-1"
              >
                Activity Category
              </label>
              <select
                id="rule-category-select"
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                className="input-field"
              >
                {missingCategories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat.replace(/_/g, ' ').toUpperCase()}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label
              htmlFor="rule-base-points"
              className="block font-bold uppercase tracking-wider text-neutral-600 dark:text-neutral-400 mb-1"
            >
              Base Points (0 - 1000)
            </label>
            <input
              id="rule-base-points"
              type="number"
              min="0"
              max="1000"
              required
              value={form.base_points}
              onChange={(e) => setForm({ ...form, base_points: e.target.value })}
              className="input-field"
            />
          </div>

          <div>
            <span className="block font-bold uppercase tracking-wider text-neutral-600 dark:text-neutral-400 mb-1.5">
              Level Multipliers
            </span>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {['college', 'state', 'national', 'international'].map((lvl) => (
                <div key={lvl}>
                  <label className="block text-[11px] capitalize text-neutral-500 dark:text-neutral-400 mb-0.5">
                    {lvl}
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    required
                    aria-label={`${lvl} multiplier`}
                    value={form.level_multiplier[lvl]}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        level_multiplier: { ...form.level_multiplier, [lvl]: e.target.value },
                      })
                    }
                    className="input-field py-1.5 text-xs"
                  />
                </div>
              ))}
            </div>
          </div>

          <div>
            <span className="block font-bold uppercase tracking-wider text-neutral-600 dark:text-neutral-400 mb-1.5">
              Position Bonuses
            </span>
            <div className="grid grid-cols-3 gap-2">
              {['winner', 'runner-up', 'participant'].map((pos) => (
                <div key={pos}>
                  <label className="block text-[11px] capitalize text-neutral-500 dark:text-neutral-400 mb-0.5">
                    {pos}
                  </label>
                  <input
                    type="number"
                    min="0"
                    required
                    aria-label={`${pos} bonus`}
                    value={form.position_bonus[pos]}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        position_bonus: { ...form.position_bonus, [pos]: e.target.value },
                      })
                    }
                    className="input-field py-1.5 text-xs"
                  />
                </div>
              ))}
            </div>
          </div>

          <label className="flex items-center gap-2 font-semibold text-neutral-700 dark:text-neutral-300">
            <input
              type="checkbox"
              checked={form.active}
              onChange={(e) => setForm({ ...form, active: e.target.checked })}
              className="h-4 w-4 rounded border-neutral-300 text-purple-600 focus:ring-purple-500"
            />
            Rule Active
          </label>

          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowModal(false)}
              className="px-4 py-2 rounded-xl border border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300 font-semibold"
            >
              Cancel
            </button>
            <button type="submit" disabled={saving} className="btn-primary">
              {saving ? 'Saving...' : 'Save Rule'}
            </button>
          </div>
        </form>
      </Modal>
    </PageTransition>
  );
}
