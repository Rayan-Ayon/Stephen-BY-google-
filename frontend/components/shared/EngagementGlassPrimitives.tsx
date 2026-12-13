import React, { useCallback, useEffect, useRef } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';
import './engagementGlass.css';

export const ENGAGEMENT_SPRING = {
  type: 'spring' as const,
  stiffness: 400,
  damping: 32,
};

export const ENGAGEMENT_TAB_SPRING = {
  type: 'spring' as const,
  stiffness: 440,
  damping: 34,
};

/**
 * 60fps pointer-reactive specular sheen coordinates (--gx, --gy)
 * without triggering React state updates.
 */
export function useEngagementPointerSheen<T extends HTMLElement>() {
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

/**
 * Ambient light field for the #090A0E canvas.
 */
export const EngagementAmbientField: React.FC = () => (
  <div className="eg-ambient-backdrop" aria-hidden="true">
    <div className="eg-ambient-orb-warm" />
    <div className="eg-ambient-orb-cool" />
  </div>
);

interface EngagementGlassCardProps {
  children: React.ReactNode;
  variant?: 'card' | 'floating' | 'well';
  interactive?: boolean;
  sheen?: boolean;
  staggerIndex?: number;
  className?: string;
  onClick?: (e: React.MouseEvent<HTMLDivElement>) => void;
  id?: string;
}

export const EngagementGlassCard: React.FC<EngagementGlassCardProps> = ({
  children,
  variant = 'card',
  interactive = false,
  sheen = true,
  staggerIndex,
  className = '',
  onClick,
  id,
}) => {
  const { ref, onPointerMove, onPointerLeave } = useEngagementPointerSheen<HTMLDivElement>();

  const tierClass =
    variant === 'floating'
      ? 'eg-glass-floating'
      : variant === 'well'
        ? 'eg-glass-well'
        : 'eg-glass-card';

  const sheenClass = sheen && variant !== 'well' ? 'eg-sheen-target' : '';
  const interactiveClass = interactive ? 'is-interactive cursor-pointer' : '';
  const delay = typeof staggerIndex === 'number' ? Math.min(staggerIndex, 10) * 0.035 : 0;

  return (
    <motion.div
      ref={ref}
      id={id}
      onPointerMove={sheen && variant !== 'well' ? onPointerMove : undefined}
      onPointerLeave={sheen && variant !== 'well' ? onPointerLeave : undefined}
      onClick={onClick}
      initial={typeof staggerIndex === 'number' ? { opacity: 0, y: 10, scale: 0.99 } : false}
      animate={typeof staggerIndex === 'number' ? { opacity: 1, y: 0, scale: 1 } : undefined}
      transition={
        typeof staggerIndex === 'number'
          ? { ...ENGAGEMENT_SPRING, delay }
          : undefined
      }
      whileHover={interactive ? { y: -2 } : undefined}
      whileTap={interactive ? { scale: 0.992 } : undefined}
      className={`${tierClass} ${sheenClass} ${interactiveClass} ${className}`}
    >
      {children}
    </motion.div>
  );
};

export type EngagementSquircleTone =
  | 'amber'
  | 'neutral'
  | 'gold'
  | 'silver'
  | 'bronze'
  | 'emerald'
  | 'sky';

const SQUIRCLE_TONE_CLASS: Record<EngagementSquircleTone, string> = {
  amber: 'eg-squircle-amber text-[#F59E0B]',
  neutral: 'eg-squircle-neutral text-[#F4F4F5]',
  gold: 'eg-squircle-gold text-[#FBBF24]',
  silver: 'eg-squircle-silver text-zinc-200',
  bronze: 'eg-squircle-bronze text-amber-500',
  emerald: 'eg-squircle-emerald text-emerald-300',
  sky: 'eg-squircle-sky text-sky-300',
};

export const EngagementSquircle: React.FC<{
  children: React.ReactNode;
  tone?: EngagementSquircleTone;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}> = ({ children, tone = 'neutral', size = 'md', className = '' }) => {
  const sizeClass = {
    xs: 'w-7 h-7 rounded-[9px]',
    sm: 'w-8 h-8 rounded-[10px]',
    md: 'w-9 h-9 rounded-[12px]',
    lg: 'w-11 h-11 rounded-[14px]',
    xl: 'w-14 h-14 rounded-[18px]',
  }[size];

  return (
    <span
      className={`inline-flex items-center justify-center shrink-0 select-none ${sizeClass} ${SQUIRCLE_TONE_CLASS[tone]} ${className}`}
    >
      {children}
    </span>
  );
};

/**
 * Frosted Tier 1 Liquid Glass Modal with backdrop-blur-[12px] and Esc key close.
 */
export const EngagementGlassModal: React.FC<{
  open: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  maxWidthClass?: string;
  headerRight?: React.ReactNode;
  children: React.ReactNode;
}> = ({
  open,
  onClose,
  title,
  subtitle,
  maxWidthClass = 'max-w-4xl',
  headerRight,
  children,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-black/65 backdrop-blur-[12px]"
          role="dialog"
          aria-modal="true"
        >
          <motion.div
            initial={{ opacity: 0, y: 18, scale: 0.975 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.98 }}
            transition={ENGAGEMENT_SPRING}
            onClick={(e) => e.stopPropagation()}
            className={`eg-glass-floating w-full ${maxWidthClass} max-h-[88vh] rounded-[24px] flex flex-col overflow-hidden`}
          >
            {(title || subtitle || headerRight) && (
              <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-white/[0.08] shrink-0">
                <div className="min-w-0">
                  {title && (
                    <h3 className="text-base font-semibold text-zinc-100 truncate tracking-[-0.01em]">
                      {title}
                    </h3>
                  )}
                  {subtitle && (
                    <p className="text-xs text-zinc-400 truncate mt-0.5">{subtitle}</p>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {headerRight}
                  <button
                    type="button"
                    onClick={onClose}
                    aria-label="Close modal"
                    className="w-8 h-8 rounded-[11px] bg-white/[0.07] hover:bg-white/[0.13] border border-white/[0.10] text-zinc-300 hover:text-white inline-flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <X className="w-4 h-4" strokeWidth={1.75} />
                  </button>
                </div>
              </div>
            )}
            <div className="flex-1 overflow-y-auto eg-scroll p-5 sm:p-6">{children}</div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
