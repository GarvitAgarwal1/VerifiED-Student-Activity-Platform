import {
  CheckCircle2,
  Clock,
  AlertTriangle,
  XCircle,
  ShieldCheck,
  MinusCircle,
} from 'lucide-react';

const STATUS_CONFIG = {
  APPROVED: {
    label: 'Approved',
    icon: CheckCircle2,
    classes: 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60',
  },
  PENDING: {
    label: 'Pending',
    icon: Clock,
    classes: 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800/60',
  },
  FLAGGED: {
    label: 'Flagged',
    icon: AlertTriangle,
    classes: 'bg-orange-50 dark:bg-orange-950/60 text-orange-700 dark:text-orange-300 border-orange-200 dark:border-orange-800/60',
  },
  REJECTED: {
    label: 'Rejected',
    icon: XCircle,
    classes: 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800/60',
  },
  ACTIVE: {
    label: 'Active',
    icon: ShieldCheck,
    classes: 'bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border-purple-200 dark:border-purple-800/60',
  },
  INACTIVE: {
    label: 'Inactive',
    icon: MinusCircle,
    classes: 'bg-neutral-100 dark:bg-neutral-900 text-neutral-600 dark:text-neutral-400 border-neutral-200 dark:border-neutral-800',
  },
  DONE: {
    label: 'Completed',
    icon: CheckCircle2,
    classes: 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60',
  },
  UNAVAILABLE: {
    label: 'Unavailable',
    icon: AlertTriangle,
    classes: 'bg-neutral-100 dark:bg-neutral-900 text-neutral-600 dark:text-neutral-400 border-neutral-200 dark:border-neutral-800',
  },
  FAILED: {
    label: 'Failed',
    icon: XCircle,
    classes: 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800/60',
  },
};

export default function StatusBadge({ status, label, size = 'sm', className = '' }) {
  const key = String(status || 'PENDING').toUpperCase();
  const config = STATUS_CONFIG[key] || {
    label: status || 'Unknown',
    icon: Clock,
    classes: 'bg-neutral-100 dark:bg-neutral-900 text-neutral-700 dark:text-neutral-300 border-neutral-200 dark:border-neutral-800',
  };
  const Icon = config.icon;
  const sizeClass = size === 'md' ? 'px-3 py-1 text-xs gap-1.5' : 'px-2.5 py-0.5 text-[11px] gap-1';

  return (
    <span
      className={`inline-flex items-center font-semibold rounded-full border ${sizeClass} ${config.classes} ${className}`}
    >
      <Icon className={size === 'md' ? 'h-3.5 w-3.5' : 'h-3 w-3'} />
      <span>{label || config.label}</span>
    </span>
  );
}