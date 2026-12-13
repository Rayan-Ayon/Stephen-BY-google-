import React, { useCallback, useRef } from 'react';
import { motion } from 'framer-motion';
import './studyGlass.css';

export const STUDY_SPRING = {
  type: 'spring' as const,
  stiffness: 400,
  damping: 32,
};

export const STUDY_TAB_SPRING = {
  type: 'spring' as const,
  stiffness: 400,
  damping: 30,
};

/**
 * Tracks pointer coordinates directly onto CSS custom properties (--gx, --gy)
 * without triggering React re-renders, locking specular glass sheen at 60fps.
 */
export function useStudyPointerSheen<T extends HTMLElement>() {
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

export const StudyAmbientField: React.FC = () => (
  <div className="study-ambient-backdrop" aria-hidden="true">
    <div className="study-ambient-orb-warm" />
    <div className="study-ambient-orb-cool" />
  </div>
);

interface StudyGlassCardProps {
  children: React.ReactNode;
  variant?: 'card' | 'floating' | 'well';
  interactive?: boolean;
  sheen?: boolean;
  staggerIndex?: number;
  className?: string;
  onClick?: (e: React.MouseEvent<HTMLDivElement>) => void;
  title?: string;
}

/**
 * Tier 2 concentric Liquid Glass content card (`rounded-[22px]` default) with
 * pointer-reactive `--gx/--gy` radial sheen, optional `40ms` staggered spring entrance,
 * and optional `-2px` hover lift.
 */
export const StudyGlassCard: React.FC<StudyGlassCardProps> = ({
  children,
  variant = 'card',
  interactive = false,
  sheen = true,
  staggerIndex,
  className = '',
  onClick,
  title,
}) => {
  const { ref, onPointerMove, onPointerLeave } = useStudyPointerSheen<HTMLDivElement>();
  const delay = typeof staggerIndex === 'number' ? Math.min(staggerIndex, 10) * 0.04 : 0;

  const tierClass =
    variant === 'floating'
      ? 'study-glass-floating'
      : variant === 'well'
        ? 'study-glass-well'
        : 'study-glass-card';

  return (
    <motion.div
      ref={ref}
      onPointerMove={sheen ? onPointerMove : undefined}
      onPointerLeave={sheen ? onPointerLeave : undefined}
      onClick={onClick}
      title={title}
      initial={typeof staggerIndex === 'number' ? { opacity: 0, y: 10 } : false}
      animate={typeof staggerIndex === 'number' ? { opacity: 1, y: 0 } : undefined}
      transition={{ ...STUDY_SPRING, delay }}
      whileHover={interactive ? { y: -2 } : undefined}
      whileTap={interactive && onClick ? { scale: 0.992 } : undefined}
      className={`${tierClass} rounded-[22px] ${sheen && variant !== 'well' ? 'study-sheen-target' : ''} ${
        interactive ? 'is-interactive' : ''
      } ${className}`}
    >
      {children}
    </motion.div>
  );
};

export type StudySquircleTone = 'amber' | 'sky' | 'emerald' | 'slate' | 'rose' | 'neutral';

const SQUIRCLE_TONE_CLASS: Record<StudySquircleTone, string> = {
  amber: 'study-squircle-amber',
  sky: 'study-squircle-sky',
  emerald: 'study-squircle-emerald',
  slate: 'study-squircle-slate',
  rose: 'study-squircle-rose',
  neutral: 'study-squircle-neutral',
};

/**
 * Tinted iOS 26 layered translucent squircle icon badge (`rounded-[12px]` default).
 */
export const StudySquircle: React.FC<{
  children: React.ReactNode;
  tone?: StudySquircleTone;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}> = ({ children, tone = 'neutral', size = 'md', className = '' }) => {
  const dim =
    size === 'sm'
      ? 'w-8 h-8 rounded-[10px]'
      : size === 'lg'
        ? 'w-11 h-11 rounded-[14px]'
        : 'w-9 h-9 rounded-[12px]';

  return (
    <span
      className={`inline-flex items-center justify-center shrink-0 select-none ${dim} ${SQUIRCLE_TONE_CLASS[tone]} ${className}`}
    >
      {children}
    </span>
  );
};
