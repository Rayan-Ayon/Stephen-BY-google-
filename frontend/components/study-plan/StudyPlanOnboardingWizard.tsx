import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, GraduationCap, Briefcase, Target, Clock, Sparkles, Check } from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';
import { API_BASE_URL, parseApiError } from '@/src/config/api';
import { getActiveWorkspaceTag, getWorkspaceHeaders } from '@/workspaceContext';
import { STUDY_SPRING, STUDY_TAB_SPRING, StudySquircle } from '../shared/StudyGlassPrimitives';

interface WizardProps {
  onPlanCreated: () => void;
  onCancel?: () => void;
  initialValues?: {
    current_band?: number;
    target_band?: number;
    duration_weeks?: number;
    daily_minutes?: number;
    exam_type?: string;
    weak_areas?: string[];
  };
}

export const StudyPlanOnboardingWizard: React.FC<WizardProps> = ({
  onPlanCreated,
  onCancel,
  initialValues,
}) => {
  const [step, setStep] = useState(1);
  const [currentBand, setCurrentBand] = useState<number>(initialValues?.current_band ?? 6.0);
  const [targetBand, setTargetBand] = useState<number>(initialValues?.target_band ?? 7.5);
  const [examType, setExamType] = useState<string>(initialValues?.exam_type ?? 'academic');
  const [durationWeeks, setDurationWeeks] = useState<number>(initialValues?.duration_weeks ?? 4);
  const [targetExamDate, setTargetExamDate] = useState<string>('');
  const [dailyMinutes, setDailyMinutes] = useState<number>(initialValues?.daily_minutes ?? 45);
  const [weakAreas, setWeakAreas] = useState<string[]>(
    initialValues?.weak_areas && initialValues.weak_areas.length > 0
      ? initialValues.weak_areas
      : ['Writing', 'Speaking']
  );
  const [isGenerating, setIsGenerating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const toggleWeakArea = (area: string) => {
    setWeakAreas((prev) =>
      prev.includes(area) ? prev.filter((a) => a !== area) : [...prev, area]
    );
  };

  const handleGenerate = async () => {
    setIsGenerating(true);
    setErrorMsg(null);
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();

      const res = await fetch(`${API_BASE_URL}/api/study-plan/generate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getWorkspaceHeaders(),
          Authorization: `Bearer ${session?.access_token || ''}`,
        },
        body: JSON.stringify({
          current_band: currentBand,
          target_band: targetBand,
          exam_type: examType,
          duration_weeks: durationWeeks,
          daily_minutes: dailyMinutes,
          target_exam_date: targetExamDate || null,
          weak_areas: weakAreas,
          tz_offset_minutes: new Date().getTimezoneOffset(),
          ...getActiveWorkspaceTag(),
        }),
      });

      if (!res.ok) {
        const parsed = await parseApiError(res, 'Failed to generate study plan');
        throw new Error(parsed.message);
      }

      onPlanCreated();
    } catch (e: any) {
      console.error('[STUDY_PLAN_WIZARD]', e);
      setErrorMsg(e?.message || 'Error generating plan. Please try again.');
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 bg-[#090A0E]/80 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto"
      onClick={onCancel}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 14 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 14 }}
        transition={STUDY_SPRING}
        onClick={(e) => e.stopPropagation()}
        className="study-glass-floating rounded-[22px] max-w-lg w-full p-6 relative my-8"
      >
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="absolute top-4 right-4 text-zinc-400 hover:text-white transition-colors p-1.5 rounded-[10px] hover:bg-white/[0.06] cursor-pointer"
            aria-label="Close"
          >
            <X className="w-4 h-4" strokeWidth={1.75} />
          </button>
        )}

        {/* Step Progress Indicator */}
        {!isGenerating && (
          <div className="flex items-center gap-1.5 mb-5 pr-8">
            {[1, 2, 3].map((s) => (
              <div key={s} className="flex-1 h-1 rounded-full study-glass-well overflow-hidden">
                <motion.div
                  className="h-full rounded-full bg-[#F59E0B]"
                  initial={false}
                  animate={{ width: step >= s ? '100%' : '0%' }}
                  transition={STUDY_SPRING}
                />
              </div>
            ))}
          </div>
        )}

        {isGenerating ? (
          <div className="py-12 flex flex-col items-center justify-center text-center">
            <div className="w-12 h-12 rounded-full border-2 border-amber-500/30 border-t-amber-400 animate-spin mb-4" />
            <h3 className="text-base font-semibold text-white">
              Synthesizing Your Cambridge Study Plan...
            </h3>
            <p className="text-xs text-zinc-400 mt-2 max-w-xs leading-relaxed">
              Calculating daily targets, sequencing foundational exercises, and constructing daily missions.
            </p>
          </div>
        ) : (
          <AnimatePresence mode="wait">
            {/* Step 1: Band Goals & Exam Type */}
            {step === 1 && (
              <motion.div
                key="step-1"
                initial={{ opacity: 0, x: 10 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -10 }}
                transition={STUDY_SPRING}
              >
                <div className="flex items-center gap-2.5 mb-1">
                  <StudySquircle tone="amber" size="sm">
                    <Target className="w-4 h-4" strokeWidth={1.75} />
                  </StudySquircle>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-amber-400 tabular-nums">
                    Step 1 of 3 · Target Calibration
                  </span>
                </div>
                <h2 className="text-lg font-bold text-white mt-2">What are your Band Goals?</h2>

                {/* Exam Type Segmented Toggle */}
                <div className="study-glass-well flex p-1 rounded-[14px] mt-4 mb-4">
                  {[
                    { id: 'academic', label: 'IELTS Academic', icon: GraduationCap },
                    { id: 'general', label: 'General Training', icon: Briefcase },
                  ].map((opt) => {
                    const Icon = opt.icon;
                    const active = examType === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setExamType(opt.id)}
                        className={`relative flex-1 py-2 text-xs font-semibold rounded-[10px] transition-colors flex items-center justify-center gap-1.5 cursor-pointer z-10 ${
                          active ? 'text-[#090A0E]' : 'text-zinc-400 hover:text-white'
                        }`}
                      >
                        {active && (
                          <motion.span
                            layoutId="wizardExamTypePill"
                            transition={STUDY_TAB_SPRING}
                            className="absolute inset-0 rounded-[10px] bg-[#FAFAFA] shadow-sm -z-10"
                          />
                        )}
                        <Icon className="w-3.5 h-3.5" strokeWidth={1.75} />
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="grid grid-cols-2 gap-3.5 my-4">
                  <div className="study-glass-well p-4 rounded-[14px]">
                    <label className="text-xs text-zinc-400 block">Current Starting Band</label>
                    <select
                      value={currentBand}
                      onChange={(e) => setCurrentBand(parseFloat(e.target.value))}
                      className="w-full mt-2 bg-[#13151B] text-white p-2.5 rounded-[10px] border border-white/10 text-sm font-semibold tabular-nums focus:outline-none focus:border-amber-500/60"
                    >
                      {[4.0, 4.5, 5.0, 5.5, 6.0, 6.5, 7.0, 7.5, 8.0].map((b) => (
                        <option key={b} value={b}>
                          Band {b.toFixed(1)}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="study-glass-well p-4 rounded-[14px]">
                    <label className="text-xs text-zinc-400 block">Target Band Score</label>
                    <select
                      value={targetBand}
                      onChange={(e) => setTargetBand(parseFloat(e.target.value))}
                      className="w-full mt-2 bg-[#13151B] text-amber-400 p-2.5 rounded-[10px] border border-amber-500/40 text-sm font-semibold tabular-nums focus:outline-none focus:border-amber-400"
                    >
                      {[6.0, 6.5, 7.0, 7.5, 8.0, 8.5, 9.0].map((b) => (
                        <option key={b} value={b}>
                          Band {b.toFixed(1)}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <motion.button
                  type="button"
                  whileTap={{ scale: 0.98 }}
                  transition={STUDY_SPRING}
                  onClick={() => setStep(2)}
                  className="w-full py-2.5 rounded-[14px] bg-[#FAFAFA] text-[#090A0E] font-semibold text-xs hover:bg-white transition-colors shadow-sm cursor-pointer"
                >
                  Next: Time Commitment →
                </motion.button>
              </motion.div>
            )}

            {/* Step 2: Time & Duration */}
            {step === 2 && (
              <motion.div
                key="step-2"
                initial={{ opacity: 0, x: 10 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -10 }}
                transition={STUDY_SPRING}
              >
                <div className="flex items-center gap-2.5 mb-1">
                  <StudySquircle tone="amber" size="sm">
                    <Clock className="w-4 h-4" strokeWidth={1.75} />
                  </StudySquircle>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-amber-400 tabular-nums">
                    Step 2 of 3 · Timeline &amp; Budget
                  </span>
                </div>
                <h2 className="text-lg font-bold text-white mt-2">When is your exam?</h2>

                <div className="space-y-4 my-5">
                  <div>
                    <label className="text-xs text-zinc-400 mb-2 block">Preparation Duration</label>
                    <div className="grid grid-cols-4 gap-2">
                      {[
                        { label: '2 Weeks', val: 2 },
                        { label: '1 Month', val: 4 },
                        { label: '2 Months', val: 8 },
                        { label: '3 Months', val: 12 },
                      ].map((d) => {
                        const active = durationWeeks === d.val && !targetExamDate;
                        return (
                          <button
                            key={d.val}
                            type="button"
                            onClick={() => {
                              setDurationWeeks(d.val);
                              setTargetExamDate('');
                            }}
                            className={`py-2 text-xs font-semibold rounded-[12px] border transition-colors cursor-pointer tabular-nums ${
                              active
                                ? 'bg-amber-500/18 border-amber-500/50 text-amber-300'
                                : 'study-glass-well text-zinc-400 hover:text-zinc-100'
                            }`}
                          >
                            {d.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <div>
                    <label className="text-xs text-zinc-400 mb-2 block">
                      Target Exam Date <span className="text-zinc-500">(optional)</span>
                    </label>
                    <input
                      type="date"
                      value={targetExamDate}
                      min={(() => {
                        const now = new Date();
                        return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
                      })()}
                      onChange={(e) => {
                        const val = e.target.value;
                        setTargetExamDate(val);
                        if (val) {
                          const [y, m, day] = val.split('-').map(Number);
                          const targetDt = new Date(y, m - 1, day);
                          const todayDt = new Date();
                          todayDt.setHours(0, 0, 0, 0);
                          const diffDays = Math.ceil((targetDt.getTime() - todayDt.getTime()) / (1000 * 60 * 60 * 24));
                          if (diffDays > 0) {
                            setDurationWeeks(Math.min(24, Math.max(1, Math.ceil(diffDays / 7))));
                          }
                        }
                      }}
                      className="study-glass-well w-full py-2.5 px-3 text-xs rounded-[12px] text-zinc-200 focus:outline-none focus:border-amber-500/50 tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-zinc-400 mb-2 block">
                      Daily Available Study Time
                    </label>
                    <div className="grid grid-cols-4 gap-2">
                      {[
                        { label: '30 mins', val: 30 },
                        { label: '45 mins', val: 45 },
                        { label: '1.5 hrs', val: 90 },
                        { label: '2+ hrs', val: 120 },
                      ].map((t) => {
                        const active = dailyMinutes === t.val;
                        return (
                          <button
                            key={t.val}
                            type="button"
                            onClick={() => setDailyMinutes(t.val)}
                            className={`py-2 text-xs font-semibold rounded-[12px] border transition-colors cursor-pointer tabular-nums ${
                              active
                                ? 'bg-amber-500/18 border-amber-500/50 text-amber-300'
                                : 'study-glass-well text-zinc-400 hover:text-zinc-100'
                            }`}
                          >
                            {t.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
                <div className="flex gap-2.5">
                  <button
                    type="button"
                    onClick={() => setStep(1)}
                    className="study-glass-well py-2.5 px-4 rounded-[14px] text-xs font-semibold text-zinc-300 hover:text-white transition-colors cursor-pointer"
                  >
                    Back
                  </button>
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.98 }}
                    transition={STUDY_SPRING}
                    onClick={() => setStep(3)}
                    className="flex-1 py-2.5 rounded-[14px] bg-[#FAFAFA] text-[#090A0E] font-semibold text-xs hover:bg-white transition-colors shadow-sm cursor-pointer"
                  >
                    Next: Focus Areas →
                  </motion.button>
                </div>
              </motion.div>
            )}

            {/* Step 3: Priority Focus */}
            {step === 3 && (
              <motion.div
                key="step-3"
                initial={{ opacity: 0, x: 10 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -10 }}
                transition={STUDY_SPRING}
              >
                <div className="flex items-center gap-2.5 mb-1">
                  <StudySquircle tone="amber" size="sm">
                    <Sparkles className="w-4 h-4" strokeWidth={1.75} />
                  </StudySquircle>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-amber-400 tabular-nums">
                    Step 3 of 3 · Focus Strategy
                  </span>
                </div>
                <h2 className="text-lg font-bold text-white mt-2">Select your Weakest Modules</h2>
                <p className="text-xs text-zinc-400 mt-1">
                  We&apos;ll dedicate extra missions and priority diagnostics to these areas.
                </p>
                <div className="grid grid-cols-2 gap-2.5 my-5">
                  {['Writing', 'Speaking', 'Reading', 'Listening', 'Grammar', 'Vocabulary'].map(
                    (mod) => {
                      const active = weakAreas.includes(mod);
                      return (
                        <motion.button
                          key={mod}
                          type="button"
                          whileTap={{ scale: 0.97 }}
                          transition={STUDY_SPRING}
                          onClick={() => toggleWeakArea(mod)}
                          className={`p-3 rounded-[14px] border text-xs font-semibold text-left transition-colors flex items-center justify-between cursor-pointer ${
                            active
                              ? 'bg-amber-500/15 border-amber-500/45 text-amber-200'
                              : 'study-glass-well text-zinc-400 hover:text-zinc-100'
                          }`}
                        >
                          <span>{mod}</span>
                          {active ? (
                            <span className="inline-flex items-center gap-1 text-[10px] text-amber-300">
                              <Check className="w-3 h-3" strokeWidth={2.5} /> Priority
                            </span>
                          ) : (
                            <span className="text-zinc-500">+</span>
                          )}
                        </motion.button>
                      );
                    }
                  )}
                </div>

                {errorMsg && (
                  <div className="mb-4 p-2.5 rounded-[12px] bg-rose-500/12 border border-rose-500/30 text-rose-300 text-xs text-center">
                    {errorMsg}
                  </div>
                )}

                <div className="flex gap-2.5">
                  <button
                    type="button"
                    onClick={() => setStep(2)}
                    className="study-glass-well py-2.5 px-4 rounded-[14px] text-xs font-semibold text-zinc-300 hover:text-white transition-colors cursor-pointer"
                  >
                    Back
                  </button>
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.98 }}
                    transition={STUDY_SPRING}
                    onClick={handleGenerate}
                    className="flex-1 py-2.5 rounded-[14px] bg-[#FAFAFA] text-[#090A0E] font-semibold text-xs hover:bg-white transition-colors shadow-sm cursor-pointer"
                  >
                    Generate My Personalized Plan
                  </motion.button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        )}
      </motion.div>
    </motion.div>
  );
};
