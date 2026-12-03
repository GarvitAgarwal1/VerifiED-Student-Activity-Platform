import { Inbox } from 'lucide-react';

export default function EmptyState({
  icon: Icon = Inbox,
  title = 'Nothing here yet',
  description,
  action,
  className = '',
}) {
  return (
    <div
      className={`rounded-2xl bg-white dark:bg-neutral-950 border border-dashed border-neutral-200 dark:border-neutral-800 p-10 text-center flex flex-col items-center justify-center ${className}`}
    >
      <div className="p-3.5 rounded-2xl bg-purple-50 dark:bg-purple-950/60 text-purple-600 dark:text-purple-400 border border-purple-200/70 dark:border-purple-800/50 mb-4">
        <Icon className="h-6 w-6" />
      </div>
      <h3 className="text-base font-bold text-neutral-950 dark:text-white">{title}</h3>
      {description && (
        <p className="mt-1.5 max-w-md text-sm text-neutral-500 dark:text-neutral-400">
          {description}
        </p>
      )}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}