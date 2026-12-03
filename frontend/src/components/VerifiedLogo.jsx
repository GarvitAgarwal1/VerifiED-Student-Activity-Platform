import { useId } from 'react';

const SIZE_CLASSES = {
  sm: 'h-7 w-7',
  md: 'h-9 w-9',
  lg: 'h-12 w-12',
  xl: 'h-16 w-16',
};

export default function VerifiedLogo({
  className,
  showText = true,
  subtitle = 'Student Activity Platform',
  textClassName = '',
  size = 'md',
}) {
  const rawId = useId();
  const uid = rawId.replace(/:/g, '');
  const headId = `verified-head-${uid}`;
  const leftId = `verified-left-${uid}`;
  const rightId = `verified-right-${uid}`;
  const svgSizeClass = className || SIZE_CLASSES[size] || SIZE_CLASSES.md;

  return (
    <div className={`group inline-flex items-center space-x-2.5 ${textClassName}`}>
      <div className="relative flex-shrink-0 flex items-center justify-center">
        <svg
          viewBox="0 0 100 100"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          role="img"
          aria-label="verifiED Logo"
          className={`${svgSizeClass} shrink-0 transition-transform duration-200 group-hover:scale-105`}
        >
          <defs>
            <linearGradient id={headId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#c084fc" />
              <stop offset="100%" stopColor="#a855f7" />
            </linearGradient>
            <linearGradient id={leftId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#9333ea" />
              <stop offset="100%" stopColor="#6b21a8" />
            </linearGradient>
            <linearGradient id={rightId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#c084fc" />
              <stop offset="55%" stopColor="#a855f7" />
              <stop offset="100%" stopColor="#9333ea" />
            </linearGradient>
          </defs>
          <circle cx="50" cy="22" r="13" fill={`url(#${headId})`} />
          <path
            d="M 48 88 C 40 74 22 56 14 42 C 10 35 15 30 24 33 C 34 38 44 54 48 72 Z"
            fill={`url(#${leftId})`}
          />
          <path
            d="M 46 90 C 52 90 56 82 62 70 C 72 50 82 38 88 33 C 94 29 98 34 92 42 C 82 56 62 76 46 90 Z"
            fill={`url(#${rightId})`}
          />
        </svg>
      </div>

      {showText && (
        <div className="flex flex-col">
          <div className="flex items-center">
            <span className="text-xl font-bold tracking-tight text-neutral-950 dark:text-white font-sans">
              Verifi
            </span>
            <span className="text-xl font-extrabold tracking-tight text-purple-600 dark:text-purple-400 font-sans">
              ED
            </span>
            <span className="ml-1.5 text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-purple-50 dark:bg-purple-950/70 text-purple-700 dark:text-purple-300 border border-purple-200/70 dark:border-purple-800/50">
              v1.0
            </span>
          </div>
          {subtitle && (
            <span className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
              {subtitle}
            </span>
          )}
        </div>
      )}
    </div>
  );
}