export default function SkeletonLoader({ variant = 'card', count = 1, className = '' }) {
  const items = Array.from({ length: count });

  if (variant === 'text') {
    return (
      <div className={`space-y-2.5 ${className}`}>
        {items.map((_, idx) => (
          <div
            key={idx}
            className="h-4 rounded-lg bg-neutral-200/80 dark:bg-neutral-900 animate-pulse"
          />
        ))}
      </div>
    );
  }

  if (variant === 'stat') {
    return (
      <div className={`grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 ${className}`}>
        {items.map((_, idx) => (
          <div
            key={idx}
            className="h-28 rounded-2xl bg-white dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 p-5 space-y-3"
          >
            <div className="h-3 w-24 rounded bg-neutral-200/80 dark:bg-neutral-900 animate-pulse" />
            <div className="h-7 w-16 rounded bg-neutral-200/80 dark:bg-neutral-900 animate-pulse" />
          </div>
        ))}
      </div>
    );
  }

  if (variant === 'table-row') {
    return (
      <div className={`space-y-2 ${className}`}>
        {items.map((_, idx) => (
          <div
            key={idx}
            className="h-12 rounded-xl bg-neutral-200/70 dark:bg-neutral-900 animate-pulse"
          />
        ))}
      </div>
    );
  }

  return (
    <div className={`space-y-4 ${className}`}>
      {items.map((_, idx) => (
        <div
          key={idx}
          className="h-32 rounded-2xl bg-white dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 p-5 space-y-3"
        >
          <div className="h-4 w-1/3 rounded bg-neutral-200/80 dark:bg-neutral-900 animate-pulse" />
          <div className="h-3 w-2/3 rounded bg-neutral-200/80 dark:bg-neutral-900 animate-pulse" />
          <div className="h-3 w-1/2 rounded bg-neutral-200/80 dark:bg-neutral-900 animate-pulse" />
        </div>
      ))}
    </div>
  );
}