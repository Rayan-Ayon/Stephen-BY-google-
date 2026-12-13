import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Play, Pause, Volume2 } from 'lucide-react';

export const CohortAvatar: React.FC<{
  initials: string;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  isInstructor?: boolean;
  isOnline?: boolean;
}> = ({ initials, size = 'md', isInstructor = false, isOnline = false }) => {
  const sizeClass =
    size === 'xs'
      ? 'w-6 h-6 text-[10px] rounded-full'
      : size === 'sm'
        ? 'w-8 h-8 text-xs rounded-full'
        : size === 'lg'
          ? 'w-12 h-12 text-sm rounded-[14px]'
          : 'w-9 h-9 text-xs rounded-[12px]';

  const toneClass = isInstructor
    ? 'cohort-squircle-amber text-[#F59E0B]'
    : 'bg-[#181B22] text-[#F4F4F5] border border-white/[0.1] shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]';

  return (
    <div className="relative inline-flex shrink-0">
      <div className={`${sizeClass} flex items-center justify-center font-semibold tracking-tight ${toneClass}`}>
        {initials}
      </div>
      {isOnline && (
        <span
          className="absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full bg-[#22C55E] ring-2 ring-[#121419]"
          aria-label="Online"
        />
      )}
    </div>
  );
};

export const CohortCoverGraphic: React.FC<{
  variant?: 'grid' | 'lines' | 'waves' | 'steps';
  label?: string;
  sublabel?: string;
}> = ({ variant = 'grid', label, sublabel }) => {
  return (
    <div className="relative w-full aspect-video bg-[#0F1116] border-b border-white/[0.06] overflow-hidden select-none">
      {variant === 'grid' && (
        <svg className="absolute inset-0 w-full h-full opacity-35" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <pattern id="cohortGrid" width="28" height="28" patternUnits="userSpaceOnUse">
              <path d="M 28 0 L 0 0 0 28" fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="1" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#cohortGrid)" />
          <line x1="0" y1="65%" x2="100%" y2="35%" stroke="rgba(245,158,11,0.38)" strokeWidth="1.25" />
          <circle cx="78%" cy="41%" r="4" fill="#F59E0B" />
        </svg>
      )}
      {variant === 'lines' && (
        <svg className="absolute inset-0 w-full h-full opacity-40" xmlns="http://www.w3.org/2000/svg">
          <line x1="12%" y1="0" x2="12%" y2="100%" stroke="rgba(255,255,255,0.06)" strokeWidth="1" />
          <line x1="36%" y1="0" x2="36%" y2="100%" stroke="rgba(255,255,255,0.06)" strokeWidth="1" />
          <line x1="60%" y1="0" x2="60%" y2="100%" stroke="rgba(255,255,255,0.06)" strokeWidth="1" />
          <line x1="84%" y1="0" x2="84%" y2="100%" stroke="rgba(255,255,255,0.06)" strokeWidth="1" />
          <rect x="36%" y="32%" width="24%" height="2" fill="rgba(245,158,11,0.55)" />
        </svg>
      )}
      {variant === 'waves' && (
        <svg className="absolute inset-0 w-full h-full opacity-40" viewBox="0 0 400 225" preserveAspectRatio="none">
          <path d="M0 150 Q100 105 200 140 T400 120" fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="1.2" />
          <path d="M0 175 Q120 130 240 165 T400 145" fill="none" stroke="rgba(245,158,11,0.42)" strokeWidth="1.4" />
        </svg>
      )}
      {variant === 'steps' && (
        <svg className="absolute inset-0 w-full h-full opacity-35" xmlns="http://www.w3.org/2000/svg">
          <rect x="12%" y="62%" width="18%" height="20%" fill="none" stroke="rgba(255,255,255,0.14)" strokeWidth="1" />
          <rect x="34%" y="48%" width="18%" height="34%" fill="none" stroke="rgba(255,255,255,0.14)" strokeWidth="1" />
          <rect x="56%" y="34%" width="18%" height="48%" fill="none" stroke="rgba(245,158,11,0.48)" strokeWidth="1.2" />
        </svg>
      )}
      {(label || sublabel) && (
        <div className="relative z-10 h-full flex flex-col justify-end p-4 bg-gradient-to-t from-[#0F1116] via-[#0F1116]/55 to-transparent">
          {sublabel && (
            <span className="text-[11px] font-medium text-[#A1A1AA] uppercase tracking-wider mb-0.5">
              {sublabel}
            </span>
          )}
          {label && (
            <span className="text-sm font-semibold text-[#F4F4F5] line-clamp-1">
              {label}
            </span>
          )}
        </div>
      )}
    </div>
  );
};

const WAVEFORM_BARS = [9, 14, 11, 18, 13, 21, 15, 10, 17, 22, 14, 19, 12, 16, 20, 13, 17, 11, 15, 9];

export const CohortVoicePlayer: React.FC<{
  title: string;
  durationLabel?: string;
  durationSeconds?: number;
  transcriptSnippet?: string;
}> = ({ title, durationLabel = '2:15', durationSeconds = 135, transcriptSnippet }) => {
  const [playing, setPlaying] = useState(false);
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => {
      setElapsed((prev) => {
        if (prev + 1 >= durationSeconds) {
          setPlaying(false);
          return 0;
        }
        return prev + 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [playing, durationSeconds]);

  const pct = durationSeconds > 0 ? Math.min(100, (elapsed / durationSeconds) * 100) : 0;
  const fmtTime = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
  };

  const handleScrub = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
    setElapsed(Math.round(ratio * durationSeconds));
  };

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className="rounded-[14px] cohort-glass-well p-3.5 space-y-2.5"
    >
      <div className="flex items-center gap-3">
        <motion.button
          type="button"
          whileTap={{ scale: 0.9 }}
          onClick={() => setPlaying((p) => !p)}
          className="w-9 h-9 rounded-full bg-[#F59E0B] hover:bg-[#D97706] text-[#0B0C0F] flex items-center justify-center shrink-0 shadow-[inset_0_1px_0_rgba(255,255,255,0.45)] transition-colors"
          aria-label={playing ? 'Pause voice note' : 'Play voice note'}
        >
          {playing ? (
            <Pause className="w-3.5 h-3.5" strokeWidth={2.2} />
          ) : (
            <Play className="w-3.5 h-3.5 ml-0.5" strokeWidth={2.2} />
          )}
        </motion.button>

        <div className="flex-1 min-w-0 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[#F4F4F5] truncate">{title}</span>
            <span className="text-[11px] font-mono tabular-nums text-[#A1A1AA] shrink-0">
              {playing || elapsed > 0 ? fmtTime(elapsed) : durationLabel}
            </span>
          </div>

          {/* 20-bar animated liquid equalizer + scrubbable track */}
          <div
            onClick={handleScrub}
            role="slider"
            aria-label="Audio timeline"
            aria-valuemin={0}
            aria-valuemax={durationSeconds}
            aria-valuenow={elapsed}
            tabIndex={0}
            className="cursor-pointer space-y-1.5"
          >
            <div className="flex items-end gap-1 h-5">
              {WAVEFORM_BARS.map((h, idx) => {
                const barPct = ((idx + 1) / WAVEFORM_BARS.length) * 100;
                const active = barPct <= pct;
                const dur = 520 + (idx % 5) * 90;
                const delay = (idx % 4) * 65;
                return (
                  <span
                    key={idx}
                    className={`flex-1 rounded-full cohort-eq-bar ${playing ? 'is-playing' : ''} ${
                      active ? 'bg-[#F59E0B]' : playing ? 'bg-white/35' : 'bg-white/15'
                    }`}
                    style={
                      {
                        height: `${Math.round((h / 22) * 100)}%`,
                        '--eq-dur': `${dur}ms`,
                        '--eq-delay': `${delay}ms`,
                      } as React.CSSProperties
                    }
                  />
                );
              })}
            </div>
            <div className="h-1 w-full rounded-full bg-white/[0.08] overflow-hidden">
              <div
                className="h-full bg-[#F59E0B] transition-all duration-200"
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        </div>

        <Volume2 className="w-4 h-4 text-[#71717A] shrink-0" strokeWidth={1.75} />
      </div>

      {transcriptSnippet && (
        <p className="text-xs text-[#A1A1AA] leading-relaxed pl-12">
          &ldquo;{transcriptSnippet}&rdquo;
        </p>
      )}
    </div>
  );
};

export function formatCountdownParts(totalSeconds: number): {
  hours: string;
  minutes: string;
  seconds: string;
} {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  return {
    hours: String(h).padStart(2, '0'),
    minutes: String(m).padStart(2, '0'),
    seconds: String(s).padStart(2, '0'),
  };
}
