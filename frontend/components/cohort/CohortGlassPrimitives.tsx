import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ThumbsUp } from 'lucide-react';

export const LIQUID_SPRING = {
  type: 'spring' as const,
  stiffness: 400,
  damping: 30,
};

export const TACTILE_SPRING = {
  type: 'spring' as const,
  stiffness: 480,
  damping: 26,
};

/**
 * Tracks pointer coordinates directly onto CSS custom properties (--gx, --gy)
 * without triggering React state updates, locking specular light play at 60-120fps.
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

interface GlassSurfaceProps {
  children: React.ReactNode;
  variant?: 'card' | 'floating' | 'well';
  interactive?: boolean;
  sheen?: boolean;
  className?: string;
  onClick?: (e: React.MouseEvent<HTMLDivElement>) => void;
  staggerIndex?: number;
}

export const GlassSurface: React.FC<GlassSurfaceProps> = ({
  children,
  variant = 'card',
  interactive = false,
  sheen = true,
  className = '',
  onClick,
  staggerIndex,
}) => {
  const { ref, onPointerMove, onPointerLeave } = useGlassPointerSheen<HTMLDivElement>();

  const tierClass =
    variant === 'floating'
      ? 'cohort-glass-floating'
      : variant === 'well'
        ? 'cohort-glass-well'
        : 'cohort-glass-card';

  const sheenClass = sheen ? 'cohort-sheen-target' : '';
  const interactiveClass = interactive ? 'is-interactive cursor-pointer' : '';

  const delay =
    typeof staggerIndex === 'number' ? Math.min(staggerIndex, 8) * 0.035 : 0;

  return (
    <motion.div
      ref={ref}
      onPointerMove={sheen ? onPointerMove : undefined}
      onPointerLeave={sheen ? onPointerLeave : undefined}
      onClick={onClick}
      initial={typeof staggerIndex === 'number' ? { opacity: 0, y: 10 } : false}
      animate={typeof staggerIndex === 'number' ? { opacity: 1, y: 0 } : undefined}
      transition={{ duration: 0.28, delay, ease: [0.22, 1, 0.36, 1] }}
      whileHover={interactive ? { y: -2 } : undefined}
      whileTap={interactive ? { scale: 0.992 } : undefined}
      className={`${tierClass} ${sheenClass} ${interactiveClass} ${className}`}
    >
      {children}
    </motion.div>
  );
};

export const GlassSquircle: React.FC<{
  children: React.ReactNode;
  size?: 'sm' | 'md' | 'lg';
  tone?: 'amber' | 'neutral';
  className?: string;
}> = ({ children, size = 'md', tone = 'amber', className = '' }) => {
  const dim =
    size === 'sm'
      ? 'w-8 h-8 rounded-[11px] text-xs'
      : size === 'lg'
        ? 'w-10 h-10 rounded-[14px] text-sm'
        : 'w-9 h-9 rounded-[12px] text-xs';

  const toneCls = tone === 'amber' ? 'cohort-squircle-amber text-[#F59E0B]' : 'cohort-squircle-neutral text-[#F4F4F5]';

  return (
    <span
      className={`inline-flex items-center justify-center font-semibold shrink-0 select-none ${dim} ${toneCls} ${className}`}
    >
      {children}
    </span>
  );
};

interface GlassSegmentedOption<T extends string> {
  id: T;
  label: string;
  icon?: React.ReactNode;
}

export function GlassSegmentedControl<T extends string>({
  options,
  value,
  onChange,
  layoutId,
  className = '',
}: {
  options: Array<GlassSegmentedOption<NoInfer<T>>>;
  value: T;
  onChange: (next: NoInfer<T>) => void;
  layoutId: string;
  className?: string;
}) {
  return (
    <div
      className={`inline-flex items-center rounded-full p-1 cohort-glass-well ${className}`}
      role="tablist"
    >
      {options.map((opt) => {
        const active = value === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(opt.id)}
            className={`relative px-3.5 py-1.5 rounded-full text-xs font-medium inline-flex items-center gap-1.5 transition-colors z-10 ${
              active ? 'text-[#F4F4F5]' : 'text-[#A1A1AA] hover:text-[#F4F4F5]'
            }`}
          >
            {active && (
              <motion.span
                layoutId={layoutId}
                transition={LIQUID_SPRING}
                className="absolute inset-0 rounded-full bg-white/[0.11] border border-white/[0.16] shadow-[inset_0_1px_0_rgba(255,255,255,0.22)] -z-10"
              />
            )}
            {opt.icon}
            <span>{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/**
 * Animated Like Button with spring bounce, subtle radial amber burst ring,
 * and smooth numeric pop.
 */
export const AnimatedLikeButton: React.FC<{
  count: number;
  liked?: boolean;
  suffix?: string;
  onClick: (e: React.MouseEvent<HTMLButtonElement>) => void;
}> = ({ count, liked = false, suffix = '', onClick }) => {
  const [burstKey, setBurstKey] = useState(0);

  const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (!liked) {
      setBurstKey((k) => k + 1);
    }
    onClick(e);
  };

  return (
    <motion.button
      type="button"
      onClick={handleClick}
      whileTap={{ scale: 0.9 }}
      className={`relative inline-flex items-center gap-1.5 text-xs font-medium tabular-nums transition-colors ${
        liked ? 'text-[#F59E0B]' : 'text-[#71717A] hover:text-[#F4F4F5]'
      }`}
    >
      <span className="relative inline-flex items-center justify-center">
        {burstKey > 0 && liked && (
          <motion.span
            key={burstKey}
            initial={{ scale: 0.5, opacity: 0.8 }}
            animate={{ scale: 2.1, opacity: 0 }}
            transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
            className="absolute inset-0 rounded-full border border-[#F59E0B]/70 pointer-events-none"
          />
        )}
        <motion.span
          key={liked ? 'liked' : 'idle'}
          initial={liked ? { scale: 1 } : false}
          animate={liked ? { scale: [1, 1.32, 0.94, 1] } : { scale: 1 }}
          transition={{ duration: 0.36, ease: [0.22, 1, 0.36, 1] }}
          className="inline-flex"
        >
          <ThumbsUp className="w-4 h-4" strokeWidth={1.75} />
        </motion.span>
      </span>
      <motion.span
        key={count}
        initial={{ y: -3, opacity: 0.6 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 0.2 }}
      >
        {count}
        {suffix ? ` ${suffix}` : ''}
      </motion.span>
    </motion.button>
  );
};

/**
 * Reusable iOS 26 Liquid Glass Modal with Pointer Event vertical drag-to-dismiss
 * on the top grabber bar (>100px closes cleanly; <100px snaps back elastically).
 */
export const GlassDraggableModal: React.FC<{
  open: boolean;
  onClose: () => void;
  maxWidthClass?: string;
  children: React.ReactNode;
}> = ({ open, onClose, maxWidthClass = 'max-w-lg', children }) => {
  const [dragY, setDragY] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const startYRef = useRef<number | null>(null);

  useEffect(() => {
    if (!open) {
      setDragY(0);
      setIsDragging(false);
      startYRef.current = null;
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const handleGrabberPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    startYRef.current = e.clientY;
    setIsDragging(true);
  };

  const handleGrabberPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging || startYRef.current === null) return;
    const delta = Math.max(0, e.clientY - startYRef.current);
    setDragY(delta);
  };

  const handleGrabberPointerUp = () => {
    if (!isDragging) return;
    setIsDragging(false);
    startYRef.current = null;
    if (dragY > 100) {
      onClose();
    } else {
      setDragY(0);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          onClick={onClose}
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-[10px] flex items-center justify-center p-4"
        >
          <motion.div
            onClick={(e) => e.stopPropagation()}
            initial={{ opacity: 0, scale: 0.95, y: 16 }}
            animate={{
              opacity: Math.max(0.45, 1 - dragY / 360),
              scale: 1,
              y: dragY,
            }}
            exit={{ opacity: 0, scale: 0.96, y: 18 }}
            transition={
              isDragging
                ? { duration: 0 }
                : { type: 'spring', stiffness: 420, damping: 32 }
            }
            className={`w-full ${maxWidthClass} rounded-[24px] cohort-glass-floating overflow-hidden max-h-[90vh] flex flex-col`}
          >
            {/* iOS Glass Grabber Handle (drag downward > 100px to dismiss) */}
            <div
              onPointerDown={handleGrabberPointerDown}
              onPointerMove={handleGrabberPointerMove}
              onPointerUp={handleGrabberPointerUp}
              onPointerCancel={handleGrabberPointerUp}
              className="pt-2.5 pb-1 flex justify-center cursor-grab active:cursor-grabbing touch-none select-none shrink-0"
              title="Drag down to close"
            >
              <span className="w-10 h-1 rounded-full bg-white/25" />
            </div>

            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
