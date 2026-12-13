import React, { useMemo } from 'react';
import { motion } from 'framer-motion';
import { ArrowUpRight, CheckCircle2, Minus, Plus, User } from 'lucide-react';
import {
  ExplanationHintMode,
  IeltsModuleTrack,
  SettingsState,
} from './settingsTypes';
import {
  GlassSegmentedControl,
  GlassSquircleIcon,
  SettingsGroupCard,
  SettingsRow,
} from './SettingsPrimitives';

interface GeneralSettingsTabProps {
  general: SettingsState['general'];
  userEmail?: string;
  onUpdate: (patch: Partial<SettingsState['general']>) => void;
  onOpenProfileWorkspace?: () => void;
}

const TIMEZONE_OPTIONS = [
  'Asia/Dhaka',
  'Asia/Kolkata',
  'Asia/Dubai',
  'Europe/London',
  'America/New_York',
  'America/Toronto',
  'Australia/Melbourne',
  'UTC',
];

export const GeneralSettingsTab: React.FC<GeneralSettingsTabProps> = ({
  general,
  userEmail,
  onUpdate,
  onOpenProfileWorkspace,
}) => {
  const emailDisplay = userEmail || 'ayonburg@gmail.com';
  const initials = useMemo(() => {
    const src = general.displayName || emailDisplay;
    const parts = src.trim().split(/[\s.@_-]+/).filter(Boolean);
    if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
    return src.slice(0, 2).toUpperCase() || 'ID';
  }, [general.displayName, emailDisplay]);

  const daysRemaining = useMemo(() => {
    if (!general.targetExamDate) return null;
    const targetMs = Date.parse(`${general.targetExamDate}T00:00:00`);
    if (Number.isNaN(targetMs)) return null;
    const diff = Math.ceil((targetMs - Date.now()) / 86_400_000);
    return diff;
  }, [general.targetExamDate]);

  const adjustBand = (delta: number) => {
    const next = Math.max(6.0, Math.min(9.0, Math.round((general.targetBand + delta) * 2) / 2));
    onUpdate({ targetBand: next });
  };

  const timezoneChoices = TIMEZONE_OPTIONS.includes(general.timezone)
    ? TIMEZONE_OPTIONS
    : [general.timezone, ...TIMEZONE_OPTIONS];

  return (
    <div className="space-y-6">
      {/* Identity Banner Card */}
      <SettingsGroupCard title="Candidate Identity">
        <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <GlassSquircleIcon tone="amber" size="lg" className="text-sm font-bold">
              {initials}
            </GlassSquircleIcon>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <p className="text-sm font-semibold text-[#F4F4F5] truncate">
                  {general.displayName || 'Candidate'}
                </p>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/12 border border-emerald-500/25 text-[11px] font-medium text-emerald-300">
                  <CheckCircle2 className="w-3 h-3" strokeWidth={2} />
                  <span>{emailDisplay}</span>
                </span>
              </div>
              <p className="text-xs text-[#71717A] mt-1">
                Verified Google Sign-In · IELTS Dynasty Candidate Record
              </p>
            </div>
          </div>

          {onOpenProfileWorkspace && (
            <motion.button
              type="button"
              whileTap={{ scale: 0.96 }}
              onClick={onOpenProfileWorkspace}
              className="h-9 px-3.5 rounded-full settings-glass-well hover:border-white/[0.2] text-xs font-medium text-[#F4F4F5] inline-flex items-center gap-1.5 shrink-0 transition-colors"
            >
              <User className="w-3.5 h-3.5 text-[#F59E0B]" strokeWidth={1.75} />
              <span>Profile Workspace</span>
              <ArrowUpRight className="w-3.5 h-3.5 text-[#71717A]" strokeWidth={1.75} />
            </motion.button>
          )}
        </div>

        <SettingsRow
          label="Display Name"
          description="Shown in cohort discussions, study plans, and teacher evaluation cards."
          control={
            <input
              type="text"
              value={general.displayName}
              onChange={(e) => onUpdate({ displayName: e.target.value })}
              placeholder="Your full name"
              className="w-56 h-9 px-3 rounded-[10px] settings-glass-well text-xs font-medium text-[#F4F4F5] placeholder:text-[#71717A] focus:outline-none focus:border-white/[0.2]"
            />
          }
        />
      </SettingsGroupCard>

      {/* IELTS Exam Target Group */}
      <SettingsGroupCard
        title="IELTS Exam Target"
        description="Calibrates rubric benchmarks, Study Plan pacing, and diagnostic gaps."
      >
        <SettingsRow
          label="IELTS Module Track"
          description="Switches Task 1 prompts & Reading passages between Academic and General Training."
          control={
            <GlassSegmentedControl<IeltsModuleTrack>
              value={general.moduleTrack}
              onChange={(moduleTrack) => onUpdate({ moduleTrack })}
              layoutId="settingsModuleTrackPill"
              options={[
                { id: 'Academic', label: 'Academic' },
                { id: 'General Training', label: 'General Training' },
              ]}
            />
          }
        />

        <SettingsRow
          label="Target Overall Band"
          description="Adjusted in official 0.5 IELTS band increments (6.0 to 9.0)."
          control={
            <div className="inline-flex items-center gap-2 rounded-full p-1 settings-glass-well">
              <motion.button
                type="button"
                whileTap={{ scale: 0.9 }}
                disabled={general.targetBand <= 6.0}
                onClick={() => adjustBand(-0.5)}
                className="w-7 h-7 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-[#F4F4F5] flex items-center justify-center disabled:opacity-35 transition-colors"
                aria-label="Decrease target band"
              >
                <Minus className="w-3.5 h-3.5" strokeWidth={2} />
              </motion.button>
              <span className="w-12 text-center text-sm font-semibold tabular-nums text-[#F59E0B]">
                {general.targetBand.toFixed(1)}
              </span>
              <motion.button
                type="button"
                whileTap={{ scale: 0.9 }}
                disabled={general.targetBand >= 9.0}
                onClick={() => adjustBand(0.5)}
                className="w-7 h-7 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-[#F4F4F5] flex items-center justify-center disabled:opacity-35 transition-colors"
                aria-label="Increase target band"
              >
                <Plus className="w-3.5 h-3.5" strokeWidth={2} />
              </motion.button>
            </div>
          }
        />

        <SettingsRow
          label="Target Exam Date"
          description="Used to pace Study Plan weekly hours and mock exam countdowns."
          badge={
            daysRemaining !== null && (
              <span className="px-2 py-0.5 rounded-full bg-[rgba(245,158,11,0.12)] border border-[#F59E0B]/30 text-[11px] font-medium tabular-nums text-[#F59E0B]">
                {daysRemaining > 0
                  ? `${daysRemaining} days remaining`
                  : daysRemaining === 0
                    ? 'Exam day today'
                    : 'Date passed'}
              </span>
            )
          }
          control={
            <input
              type="date"
              value={general.targetExamDate}
              onChange={(e) => onUpdate({ targetExamDate: e.target.value })}
              className="h-9 px-3 rounded-[10px] settings-glass-well text-xs font-medium text-[#F4F4F5] focus:outline-none focus:border-white/[0.2] [color-scheme:dark]"
            />
          }
        />

        <SettingsRow
          label="Region & Timezone"
          description="Aligns daily study streaks, live classes, and calendar reminders to local midnight."
          control={
            <select
              value={general.timezone}
              onChange={(e) => onUpdate({ timezone: e.target.value })}
              className="h-9 px-3 rounded-[10px] settings-glass-well text-xs font-medium text-[#F4F4F5] focus:outline-none focus:border-white/[0.2]"
            >
              {timezoneChoices.map((tz) => (
                <option key={tz} value={tz} className="bg-[#121419]">
                  {tz === 'Asia/Dhaka' ? 'Asia/Dhaka (GMT+6)' : tz}
                </option>
              ))}
            </select>
          }
        />

        <SettingsRow
          label="Explanation Language Hint"
          description="Optional secondary clarifications for vocabulary & grammar notes inside AI reviews."
          control={
            <select
              value={general.explanationHint}
              onChange={(e) =>
                onUpdate({ explanationHint: e.target.value as ExplanationHintMode })
              }
              className="h-9 px-3 rounded-[10px] settings-glass-well text-xs font-medium text-[#F4F4F5] focus:outline-none focus:border-white/[0.2]"
            >
              <option value="English Only" className="bg-[#121419]">English Only</option>
              <option value="English + Bengali hints" className="bg-[#121419]">
                English + Bengali hints
              </option>
              <option value="English + Hindi hints" className="bg-[#121419]">
                English + Hindi hints
              </option>
            </select>
          }
        />
      </SettingsGroupCard>
    </div>
  );
};
