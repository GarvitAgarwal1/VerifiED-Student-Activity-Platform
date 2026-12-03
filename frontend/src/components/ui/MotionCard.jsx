import { motion } from 'framer-motion';

export default function MotionCard({
  children,
  className = '',
  hover = true,
  delay = 0,
  padding = 'p-5',
  ...props
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, delay, ease: 'easeOut' }}
      whileHover={hover ? { y: -2 } : undefined}
      className={`rounded-2xl bg-white dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 shadow-sm transition-colors ${padding} ${className}`}
      {...props}
    >
      {children}
    </motion.div>
  );
}