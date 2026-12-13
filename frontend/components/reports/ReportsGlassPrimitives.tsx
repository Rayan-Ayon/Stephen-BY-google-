import React, { useCallback, useRef } from 'react';
import { motion } from 'framer-motion';

export const REPORTS_SPRING = {
  type: 'spring' as const,
  stiffness: 400,
  damping: 32,
};

export const REPORTS_TAB_SPRING = {
  type: 'spring' as const,
  stiffness: 400,
  damping: 30,
};

export const REPORTS_EASE = [0.22, 1, 0.36, 1] as const;

/**
 * Tracks pointer coordinates directly onto CSS custom properties (--gx, --gy)
 * without triggering React re-renders.
 */
export function useGlassPointerSheen<T extends HTMLElement>() {
  const ref = useRef<T | null>(null);

  const onPointerMove = useCallback((e: React.PointerEvent<T>) => {
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    el.style.setProperty('--gx', `${x.toFixed(1)}px`);
    el.style.setProperty('--gy', `${y.toFixed(1)}px`);
  }, []);

  const onPointerLeave = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    el.style.setProperty('--gx', '50%');
    el.style.setProperty('--gy', '0%');
  }, []);

  return { ref, onPointerMove, onPointerLeave };
}

interface ReportsGlassCardProps {
  children: React.ReactNode;
  interactive?: boolean;
  sheen?: boolean;
  className?: string;
  staggerIndex?: number;
  onClick?: (e: React.MouseEvent<HTMLDivElement>) => void;
}

/**
 * Tier 2 concentric Liquid Glass content card (`rounded-[22px]`) with
 * pointer-reactive specular sheen and optional staggered spring entrance.
 */
export const ReportsGlassCard: React.FC<ReportsGlassCardProps> = ({
  children,
  interactive = false,
  sheen = true,
  className = '',
  staggerIndex,
  onClick,
}) => {
  const { ref, onPointerMove, onPointerLeave } = useGlassPointerSheen<HTMLDivElement>();
  const delay = typeof staggerIndex === 'number' ? Math.min(staggerIndex, 8) * 0.04 : 0;

  return (
    <motion.div
      ref={ref}
      onPointerMove={sheen ? onPointerMove : undefined}
      onPointerLeave={sheen ? onPointerLeave : undefined}
      onClick={onClick}
      initial={typeof staggerIndex === 'number' ? { opacity: 0, y: 10 } : false}
      animate={typeof staggerIndex === 'number' ? { opacity: 1, y: 0 } : undefined}
      transition={{ ...REPORTS_SPRING, delay }}
      whileHover={interactive ? { y: -2 } : undefined}
      className={`reports-glass-card rounded-[22px] ${sheen ? 'reports-sheen-target' : ''} ${
        interactive ? 'is-interactive' : ''
      } ${className}`}
    >
      {children}
    </motion.div>
  );
};

export type SquircleTone = 'rose' | 'blue' | 'amber' | 'emerald' | 'violet' | 'neutral';

const SQUIRCLE_TONE_CLASS: Record<SquircleTone, string> = {
  rose: 'reports-squircle-rose text-rose-400',
  blue: 'reports-squircle-blue text-sky-400',
  amber: 'reports-squircle-amber text-amber-400',
  emerald: 'reports-squircle-emerald text-emerald-400',
  violet: 'reports-squircle-violet text-violet-400',
  neutral: 'reports-squircle-neutral text-zinc-200',
};

/**
 * Layered iOS 26 tinted squircle badge for KPI and skill icons.
 */
export const ReportsSquircle: React.FC<{
  children: React.ReactNode;
  tone?: SquircleTone;
  size?: 'sm' | 'md';
  className?: string;
}> = ({ children, tone = 'neutral', size = 'md', className = '' }) => {
  const sizeClass = size === 'sm' ? 'w-8 h-8 rounded-[10px]' : 'w-10 h-10 rounded-[12px]';
  return (
    <div
      className={`inline-flex items-center justify-center shrink-0 ${sizeClass} ${SQUIRCLE_TONE_CLASS[tone]} ${className}`}
    >
      {children}
    </div>
  );
};
