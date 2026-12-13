import React, { useCallback, useEffect, useRef } from 'react';
import { AnimatePresence, motion } from 'framer-motion';

export const SETTINGS_SPRING = {
  type: 'spring' as const,
  stiffness: 400,
  damping: 32,
};

export type SquircleTone = 'amber' | 'emerald' | 'indigo' | 'sky' | 'rose' | 'neutral';

export function useSettingsPointerSheen<T extends HTMLElement>() {
  const ref = useRef<T | null>(null);

  const onPointerMove = useCallback((e: React.PointerEvent<T>) => {
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    el.style.setProperty('--gx', `${(e.clientX - rect.left).toFixed(1)}px`);
    el.style.setProperty('--gy', `${(e.clientY - rect.top).toFixed(1)}px`);
  }, []);

  const onPointerLeave = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    el.style.setProperty('--gx', '50%');
    el.style.setProperty('--gy', '0%');
  }, []);

  return { ref, onPointerMove, onPointerLeave };
}

export const GlassSquircleIcon: React.FC<{
  children: React.ReactNode;
  tone?: SquircleTone;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
}> = ({ children, tone = 'neutral', size = 'md', className = '' }) => {
  const sizeClass =
    size === 'xs'
      ? 'w-[26px] h-[26px] rounded-[8px]'
      : size === 'sm'
        ? 'w-8 h-8 rounded-[10px]'
        : size === 'lg'
          ? 'w-11 h-11 rounded-[14px]'
          : 'w-9 h-9 rounded-[11px]';

  const toneClass =
    tone === 'amber'
      ? 'settings-squircle-amber'
      : tone === 'emerald'
        ? 'settings-squircle-emerald'
        : tone === 'indigo'
          ? 'settings-squircle-indigo'
          : tone === 'sky'
            ? 'settings-squircle-sky'
            : tone === 'rose'
              ? 'settings-squircle-rose'
              : 'settings-squircle-neutral';

  return (
    <span
      className={`inline-flex items-center justify-center shrink-0 select-none ${sizeClass} ${toneClass} ${className}`}
    >
      {children}
    </span>
  );
};

export const SettingsGroupCard: React.FC<{
  title?: string;
  description?: string;
  rightSlot?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  noDivide?: boolean;
}> = ({ title, description, rightSlot, children, className = '', noDivide = false }) => {
  const { ref, onPointerMove, onPointerLeave } = useSettingsPointerSheen<HTMLDivElement>();

  return (
    <section className="space-y-2.5">
      {(title || description || rightSlot) && (
        <div className="flex items-end justify-between gap-3 px-1">
          <div>
            {title && (
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
                {title}
              </h3>
            )}
            {description && (
              <p className="text-xs text-[#71717A] mt-0.5 leading-relaxed">{description}</p>
            )}
          </div>
          {rightSlot && <div className="shrink-0">{rightSlot}</div>}
        </div>
      )}

      <div
        ref={ref}
        onPointerMove={onPointerMove}
        onPointerLeave={onPointerLeave}
        className={`rounded-[20px] settings-group-card settings-sheen overflow-hidden ${
          noDivide ? '' : 'divide-y divide-white/[0.06]'
        } ${className}`}
      >
        {children}
      </div>
    </section>
  );
};

export const SettingsRow: React.FC<{
  label: string;
  description?: string;
  badge?: React.ReactNode;
  control: React.ReactNode;
  className?: string;
}> = ({ label, description, badge, control, className = '' }) => {
  return (
    <div
      className={`px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${className}`}
    >
      <div className="min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-sm font-medium text-[#F4F4F5]">{label}</span>
          {badge}
        </div>
        {description && (
          <p className="text-xs text-[#71717A] mt-0.5 leading-relaxed">{description}</p>
        )}
      </div>
      <div className="shrink-0 flex items-center">{control}</div>
    </div>
  );
};

export const GlassToggleSwitch: React.FC<{
  checked: boolean;
  onChange: (next: boolean) => void;
  ariaLabel: string;
  tone?: 'amber' | 'emerald';
}> = ({ checked, onChange, ariaLabel, tone = 'amber' }) => {
  const activeBg =
    tone === 'emerald'
      ? 'bg-[#22C55E] border-[#4ADE80]/50'
      : 'bg-[#F59E0B] border-[#FBBF24]/50';

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      onClick={() => onChange(!checked)}
      className={`relative w-[46px] h-[26px] rounded-full border p-[2px] flex items-center transition-colors duration-200 cursor-pointer shrink-0 ${
        checked
          ? activeBg
          : 'bg-black/45 border-white/[0.12] hover:border-white/[0.2]'
      }`}
    >
      <motion.span
        layout
        transition={SETTINGS_SPRING}
        whileTap={{ width: 25 }}
        className={`w-[20px] h-[20px] rounded-full shadow-[0_2px_6px_rgba(0,0,0,0.45)] ${
          checked ? 'ml-auto bg-[#0B0C0F]' : 'bg-[#F4F4F5]'
        }`}
      />
    </button>
  );
};

export interface SegmentedOption<T extends string> {
  id: T;
  label: string;
}

export function GlassSegmentedControl<T extends string>({
  options,
  value,
  onChange,
  layoutId,
  className = '',
}: {
  options: Array<SegmentedOption<NoInfer<T>>>;
  value: T;
  onChange: (next: NoInfer<T>) => void;
  layoutId: string;
  className?: string;
}) {
  return (
    <div
      className={`inline-flex items-center rounded-full p-1 settings-glass-well flex-wrap ${className}`}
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
            className={`relative px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-colors z-10 ${
              active ? 'text-[#F4F4F5]' : 'text-[#A1A1AA] hover:text-[#F4F4F5]'
            }`}
          >
            {active && (
              <motion.span
                layoutId={layoutId}
                transition={SETTINGS_SPRING}
                className="absolute inset-0 rounded-full bg-white/[0.12] border border-white/[0.18] shadow-[inset_0_1px_0_rgba(255,255,255,0.22)] -z-10"
              />
            )}
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

export const SettingsSheetModal: React.FC<{
  open: boolean;
  onClose: () => void;
  maxWidthClass?: string;
  children: React.ReactNode;
}> = ({ open, onClose, maxWidthClass = 'max-w-md', children }) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={onClose}
          className="fixed inset-0 z-[70] bg-black/65 backdrop-blur-[10px] flex items-center justify-center p-4"
        >
          <motion.div
            onClick={(e) => e.stopPropagation()}
            initial={{ opacity: 0, scale: 0.95, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 10 }}
            transition={SETTINGS_SPRING}
            className={`w-full ${maxWidthClass} rounded-[24px] settings-glass-shell overflow-hidden`}
          >
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
