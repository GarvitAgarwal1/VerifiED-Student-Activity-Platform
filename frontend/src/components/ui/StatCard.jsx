import MotionCard from './MotionCard';

const ACCENT_STYLES = {
  purple: 'bg-purple-50 dark:bg-purple-950/60 text-purple-600 dark:text-purple-400 border-purple-200/70 dark:border-purple-800/50',
  emerald: 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 border-emerald-200/70 dark:border-emerald-800/50',
  amber: 'bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 border-amber-200/70 dark:border-amber-800/50',
  orange: 'bg-orange-50 dark:bg-orange-950/60 text-orange-600 dark:text-orange-400 border-orange-200/70 dark:border-orange-800/50',
  rose: 'bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 border-rose-200/70 dark:border-rose-800/50',
  blue: 'bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 border-blue-200/70 dark:border-blue-800/50',
};

export default function StatCard({
  title,
  value,
  subtitle,
  icon: Icon,
  trend,
  accent = 'purple',
  delay = 0,
  className = '',
}) {
  const accentClass = ACCENT_STYLES[accent] || ACCENT_STYLES.purple;

  return (
    <MotionCard delay={delay} className={`flex items-start justify-between gap-4 ${className}`}>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-400 truncate">
          {title}
        </p>
        <p className="mt-2 text-2xl sm:text-3xl font-bold tracking-tight text-neutral-950 dark:text-white tabular-nums">
          {value}
        </p>
        {(subtitle || trend) && (
          <div className="mt-2 flex items-center gap-2 flex-wrap">
            {trend && (
              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border border-purple-200/70 dark:border-purple-800/50">
                {trend}
              </span>
            )}
            {subtitle && (
              <span className="text-xs text-neutral-500 dark:text-neutral-400">
                {subtitle}
              </span>
            )}
          </div>
        )}
      </div>

      {Icon && (
        <div className={`flex-shrink-0 p-3 rounded-xl border ${accentClass}`}>
          <Icon className="h-5 w-5" />
        </div>
      )}
    </MotionCard>
  );
}