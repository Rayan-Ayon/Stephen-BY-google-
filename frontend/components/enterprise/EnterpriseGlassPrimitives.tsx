import React, { useCallback, useEffect } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import './enterpriseLiquidGlass.css';

export const LIQUID_SPRING = {
  type: 'spring' as const,
  stiffness: 400,
  damping: 32,
};

/**
 * Updates --gx / --gy CSS variables for pointer-reactive Tier 2 glass sheen.
 */
export function useLiquidSheen() {
  const prefersReduced = useReducedMotion();

  return useCallback(
    (e: React.MouseEvent<HTMLElement>) => {
      if (prefersReduced) return;
      const rect = e.currentTarget.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      e.currentTarget.style.setProperty('--gx', `${x}px`);
      e.currentTarget.style.setProperty('--gy', `${y}px`);
    },
    [prefersReduced]
  );
}

/**
 * Fixed ambient light field rendered behind the #090A0E enterprise console canvas.
 */
export const LiquidAmbientField: React.FC = () => (
  <div className="lg-ambient-field" aria-hidden="true">
    <div className="lg-ambient-orb-amber" />
    <div className="lg-ambient-orb-slate" />
  </div>
);

interface LiquidGlassCardProps extends React.HTMLAttributes<HTMLDivElement> {
  interactive?: boolean;
  inner?: boolean;
  children: React.ReactNode;
}

/**
 * Tier 2 Concentric Glass Card (rounded-[22px] outer / rounded-[14px] inner).
 * Never uses backdrop-filter so it never nests blur inside Tier 1 sheets/sidebars.
 */
export const LiquidGlassCard: React.FC<LiquidGlassCardProps> = ({
  interactive = false,
  inner = false,
  className = '',
  onMouseMove,
  children,
  ...rest
}) => {
  const handleSheen = useLiquidSheen();

  const handleMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!inner) handleSheen(e);
    onMouseMove?.(e);
  };

  return (
    <div
      onMouseMove={handleMove}
      className={`${inner ? 'lg-card-inner' : 'lg-card'} ${
        interactive && !inner ? 'lg-card-interactive cursor-pointer' : ''
      } ${className}`}
      {...rest}
    >
      {children}
    </div>
  );
};

export type SquircleTone = 'amber' | 'neutral' | 'emerald' | 'crimson' | 'sky';

interface SquircleIconProps {
  tone?: SquircleTone;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
  children: React.ReactNode;
}

const SQUIRCLE_SIZE: Record<NonNullable<SquircleIconProps['size']>, string> = {
  xs: 'w-7 h-7 rounded-[9px]',
  sm: 'w-8 h-8 rounded-[10px]',
  md: 'w-9 h-9 rounded-[12px]',
  lg: 'w-12 h-12 rounded-[14px]',
};

/**
 * Tinted iOS Squircle icon container with specular top rim.
 */
export const SquircleIcon: React.FC<SquircleIconProps> = ({
  tone = 'neutral',
  size = 'md',
  className = '',
  children,
}) => (
  <span className={`lg-squircle lg-squircle-${tone} ${SQUIRCLE_SIZE[size]} ${className}`}>
    {children}
  </span>
);

interface LiquidTabPanelProps {
  tabKey: string;
  className?: string;
  children: React.ReactNode;
}

/**
 * Blur-to-sharp tab transition container used inside <AnimatePresence mode="wait">.
 */
export const LiquidTabPanel: React.FC<LiquidTabPanelProps> = ({
  tabKey,
  className = '',
  children,
}) => {
  const prefersReduced = useReducedMotion();

  if (prefersReduced) {
    return (
      <div key={tabKey} className={className}>
        {children}
      </div>
    );
  }

  return (
    <motion.div
      key={tabKey}
      initial={{ opacity: 0, y: 6, filter: 'blur(6px)' }}
      animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
      exit={{ opacity: 0, y: -4, filter: 'blur(4px)' }}
      transition={LIQUID_SPRING}
      className={className}
    >
      {children}
    </motion.div>
  );
};

interface LiquidGlassModalProps {
  open: boolean;
  onClose: () => void;
  maxWidthClass?: string;
  className?: string;
  children: React.ReactNode;
}

/**
 * Tier 1 Floating Liquid Glass Modal Sheet with frosted backdrop overlay.
 */
export const LiquidGlassModal: React.FC<LiquidGlassModalProps> = ({
  open,
  onClose,
  maxWidthClass = 'max-w-md',
  className = '',
  children,
}) => {
  const prefersReduced = useReducedMotion();

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={prefersReduced ? { opacity: 1 } : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={prefersReduced ? { opacity: 0 } : { opacity: 0 }}
          transition={{ duration: 0.18 }}
          onClick={onClose}
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-[12px] flex items-center justify-center p-4"
        >
          <motion.div
            initial={
              prefersReduced
                ? { opacity: 1 }
                : { opacity: 0, scale: 0.96, y: 10 }
            }
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={
              prefersReduced
                ? { opacity: 0 }
                : { opacity: 0, scale: 0.97, y: 6 }
            }
            transition={LIQUID_SPRING}
            onClick={(e) => e.stopPropagation()}
            className={`w-full ${maxWidthClass} lg-sheet ${className}`}
          >
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
