import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ChevronLeft,
  ChevronRight,
  Play,
  X,
  Target,
  Trophy,
  Flame,
  CheckSquare,
  Calendar as CalendarIcon,
  ListChecks,
  BookOpen,
  Mic,
  Headphones,
  Brain,
  PenTool,
  Library,
  Check,
  Pencil,
  Clock,
  Zap,
  Compass,
} from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';
import { StudyPlanOnboardingWizard } from './study-plan/StudyPlanOnboardingWizard';
import { API_BASE_URL } from '@/src/config/api';
import { getWorkspaceHeaders, getWorkspaceQueryParams } from '@/workspaceContext';
import {
  fetchAllStudentActivity,
  parseLocalIsoDate,
  subscribeToActivityUpdates,
} from '@/services/streakService';
import {
  STUDY_SPRING,
  STUDY_TAB_SPRING,
  StudyAmbientField,
  StudyGlassCard,
  StudySquircle,
  type StudySquircleTone,
} from './shared/StudyGlassPrimitives';

function cleanDisplayText(raw: string | undefined | null, fallback: string): string {
  if (!raw || typeof raw !== 'string') return fallback;
  const trimmed = raw.replace(/^```[a-zA-Z]*\s*/i, '').replace(/```/g, '').trim();
  if (!trimmed) return fallback;
  if ((trimmed.startsWith('{') && trimmed.endsWith('}')) || (trimmed.startsWith('[') && trimmed.endsWith(']'))) {
    return fallback;
  }
  if (/(\blorem\s+ipsum\b|\bplaceholder\b|\btbd\b|\btodo\b)/i.test(trimmed)) {
    return fallback;
  }
  return trimmed;
}

// ─── Types ───────────────────────────────────────────────────────────────────

export interface StudyPlanViewProps {
  userEmail: string;
  onNavigate?: (view: string) => void;
}

export type Skill = 'Reading' | 'Speaking' | 'Listening' | 'Grammar' | 'Writing' | 'Vocabulary';

export interface StudyPlanRecord {
  id: string;
  user_id: string;
  current_band: number;
  target_band: number;
  exam_type: string;
  duration_weeks: number;
  daily_minutes: number;
  exam_date?: string;
  weak_areas: string[];
  phase_name: string;
  is_active: boolean;
  created_at: string;
}

export interface StudyPlanTaskRecord {
  id: string;
  plan_id: string;
  user_id: string;
  scheduled_date: string;
  module: string;
  title: string;
  subtitle?: string;
  duration_minutes: number;
  xp_reward: number;
  task_type: string;
  notes_bangla?: string;
  video_url?: string;
  video_title?: string;
  action_route?: string;
  is_completed: boolean;
  completed_at?: string;
  created_at?: string;
}

export interface StudyPlanMetrics {
  completed_tasks: number;
  total_tasks: number;
  progress_percentage: number;
  day_streak: number;
}

// ─── Visual Constants & Helpers ──────────────────────────────────────────────

const SKILL_META: Record<
  Skill,
  {
    pill: string;
    text: string;
    tone: StudySquircleTone;
    icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  }
> = {
  Reading: {
    pill: 'border border-sky-500/35 bg-sky-500/12 text-sky-300',
    text: 'text-sky-300',
    tone: 'sky',
    icon: BookOpen,
  },
  Speaking: {
    pill: 'border border-slate-400/30 bg-slate-400/10 text-slate-200',
    text: 'text-slate-200',
    tone: 'slate',
    icon: Mic,
  },
  Listening: {
    pill: 'border border-amber-500/35 bg-amber-500/12 text-amber-300',
    text: 'text-amber-300',
    tone: 'amber',
    icon: Headphones,
  },
  Grammar: {
    pill: 'border border-slate-400/30 bg-slate-500/12 text-slate-300',
    text: 'text-slate-300',
    tone: 'slate',
    icon: Brain,
  },
  Writing: {
    pill: 'border border-emerald-500/35 bg-emerald-500/12 text-emerald-300',
    text: 'text-emerald-300',
    tone: 'emerald',
    icon: PenTool,
  },
  Vocabulary: {
    pill: 'border border-amber-400/30 bg-amber-400/10 text-amber-200',
    text: 'text-amber-200',
    tone: 'amber',
    icon: Library,
  },
};

const DAYS_OF_WEEK = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
const MONTH_NAMES = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

function normalizeSkill(raw: string): Skill {
  const lower = (raw || '').toLowerCase().trim();
  if (lower.startsWith('read')) return 'Reading';
  if (lower.startsWith('speak')) return 'Speaking';
  if (lower.startsWith('listen')) return 'Listening';
  if (lower.startsWith('writ')) return 'Writing';
  if (lower.startsWith('gram')) return 'Grammar';
  if (lower.startsWith('vocab')) return 'Vocabulary';
  return 'Reading';
}

function SkillPill({ skill, size = 'xs' }: { skill: Skill; size?: 'xs' | 'sm' }) {
  const meta = SKILL_META[skill] || SKILL_META.Reading;
  const Icon = meta.icon;
  const sizeClasses = size === 'xs' ? 'text-[10px] px-2 py-0.5' : 'text-xs px-3 py-1';
  return (
    <span className={`${meta.pill} ${sizeClasses} rounded-full font-medium inline-flex items-center gap-1 max-w-full`}>
      <Icon className="w-3 h-3 shrink-0" strokeWidth={1.75} />
      <span className="truncate">{skill}</span>
    </span>
  );
}

function ElasticCheckBadge({ checked }: { checked: boolean }) {
  return (
    <AnimatePresence mode="wait">
      {checked && (
        <motion.span
          key="checked"
          initial={{ scale: 0.4, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          exit={{ scale: 0.4, opacity: 0 }}
          transition={{ type: 'spring', stiffness: 520, damping: 20 }}
          className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-emerald-500/20 border border-emerald-500/45 text-emerald-300 shrink-0"
        >
          <Check className="w-3 h-3" strokeWidth={2.5} />
        </motion.span>
      )}
    </AnimatePresence>
  );
}

function buildMonthGrid(year: number, monthIndex: number): (number | null)[][] {
  const firstDay = new Date(year, monthIndex, 1);
  const startDayOfWeek = firstDay.getDay();
  const totalDays = new Date(year, monthIndex + 1, 0).getDate();

  const grid: (number | null)[][] = [];
  let dayCounter = 1;

  for (let row = 0; row < 6; row++) {
    const week: (number | null)[] = [];
    for (let col = 0; col < 7; col++) {
      const cellIndex = row * 7 + col;
      if (cellIndex < startDayOfWeek || dayCounter > totalDays) {
        week.push(null);
      } else {
        week.push(dayCounter);
        dayCounter++;
      }
    }
    grid.push(week);
    if (dayCounter > totalDays) break;
  }
  return grid;
}

// ─── Main Component ──────────────────────────────────────────────────────────

export default function StudyPlanView({ userEmail, onNavigate }: StudyPlanViewProps) {
  const [loading, setLoading] = useState(true);
  const [hasPlan, setHasPlan] = useState<boolean>(false);
  const [plan, setPlan] = useState<StudyPlanRecord | null>(null);
  const [tasks, setTasks] = useState<StudyPlanTaskRecord[]>([]);
  const [metrics, setMetrics] = useState<StudyPlanMetrics>({
    completed_tasks: 0,
    total_tasks: 0,
    progress_percentage: 0,
    day_streak: 0,
  });

  const [viewMode, setViewMode] = useState<'calendar' | 'weekly'>('calendar');
  const [showWizard, setShowWizard] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [selectedTask, setSelectedTask] = useState<StudyPlanTaskRecord | null>(null);
  const [isToggling, setIsToggling] = useState(false);

  // Calendar View State: Year and Month
  const todayDate = useMemo(() => new Date(), []);
  const [currentYear, setCurrentYear] = useState<number>(todayDate.getFullYear());
  const [currentMonth, setCurrentMonth] = useState<number>(todayDate.getMonth());

  // Fetch active plan
  const fetchActivePlan = useCallback(async () => {
    setLoading(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const tzOffset = new Date().getTimezoneOffset();
      const [planRes, activityRes] = await Promise.allSettled([
        fetch(`${API_BASE_URL}/api/study-plan/active?tz_offset_minutes=${tzOffset}&${getWorkspaceQueryParams()}`, {
          headers: {
            ...getWorkspaceHeaders(),
            Authorization: `Bearer ${session?.access_token || ''}`,
          },
        }),
        fetchAllStudentActivity(),
      ]);

      const clientStreak = activityRes.status === 'fulfilled'
        ? activityRes.value.summary.currentStreak
        : 0;

      if (planRes.status !== 'fulfilled' || !planRes.value.ok) {
        setHasPlan(false);
        setPlan(null);
        setTasks([]);
        setMetrics(prev => ({ ...prev, day_streak: clientStreak }));
        return;
      }

      const data = await planRes.value.json();
      if (data?.has_plan && data.plan) {
        setHasPlan(true);
        setPlan({
          ...data.plan,
          phase_name: cleanDisplayText(data.plan.phase_name, `Roadmap to Band ${data.plan.target_band || 7.5}`),
        });
        const taskList: StudyPlanTaskRecord[] = (data.tasks || []).map((t: StudyPlanTaskRecord) => ({
          ...t,
          title: cleanDisplayText(t.title, `${normalizeSkill(t.module)} Focused Practice`),
          subtitle: cleanDisplayText(t.subtitle, `Target Band ${data.plan.target_band || 7.5}`),
          notes_bangla: cleanDisplayText(t.notes_bangla, `${normalizeSkill(t.module)} মডিউলের ভুল বিশ্লেষণ ও অনুশীলন।`),
          video_title: cleanDisplayText(t.video_title, `IELTS ${normalizeSkill(t.module)} Strategy`),
        }));
        setTasks(taskList);
        const backendStreak = Number(data.metrics?.day_streak || 0);
        setMetrics({
          completed_tasks: data.metrics?.completed_tasks ?? 0,
          total_tasks: data.metrics?.total_tasks ?? taskList.length,
          progress_percentage: data.metrics?.progress_percentage ?? 0,
          day_streak: Math.max(backendStreak, clientStreak),
        });

        // Set calendar to first task date or today in local timezone
        if (taskList.length > 0) {
          const firstDateStr = taskList[0].scheduled_date;
          const firstD = parseLocalIsoDate(firstDateStr);
          if (firstD && !isNaN(firstD.getTime())) {
            setCurrentYear(firstD.getFullYear());
            setCurrentMonth(firstD.getMonth());
          }
        }
      } else {
        setHasPlan(false);
        setPlan(null);
        setTasks([]);
      }
    } catch (e) {
      console.error('[STUDY_PLAN] fetch error:', e);
      setHasPlan(false);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchActivePlan();
    return subscribeToActivityUpdates(() => {
      fetchActivePlan();
    });
  }, [fetchActivePlan]);

  // Tasks grouped by "YYYY-MM-DD"
  const tasksByDate = useMemo(() => {
    const map: Record<string, StudyPlanTaskRecord[]> = {};
    for (const t of tasks) {
      const d = (t.scheduled_date || '').split('T')[0];
      if (!map[d]) map[d] = [];
      map[d].push(t);
    }
    return map;
  }, [tasks]);

  // Weekly Schedule Modules (grouped into 7-day blocks)
  const weeklyModules = useMemo(() => {
    const sorted = [...tasks].sort((a, b) =>
      (a.scheduled_date || '').localeCompare(b.scheduled_date || '')
    );
    const weeks: Array<{ weekIndex: number; tasks: StudyPlanTaskRecord[]; completed: number }> = [];
    for (let i = 0; i < sorted.length; i += 7) {
      const slice = sorted.slice(i, i + 7);
      weeks.push({
        weekIndex: weeks.length + 1,
        tasks: slice,
        completed: slice.filter((t) => t.is_completed).length,
      });
    }
    return weeks;
  }, [tasks]);

  // Tasks indexed by day of current month (e.g., 1..31)
  const tasksByDayOfMonth = useMemo(() => {
    const map: Record<number, StudyPlanTaskRecord> = {};
    for (const t of tasks) {
      const d = (t.scheduled_date || '').split('T')[0];
      const [yStr, mStr, dayStr] = d.split('-');
      const y = parseInt(yStr, 10);
      const m = parseInt(mStr, 10) - 1;
      const day = parseInt(dayStr, 10);
      if (y === currentYear && m === currentMonth) {
        if (!map[day]) {
          map[day] = t;
        }
      }
    }
    return map;
  }, [tasks, currentYear, currentMonth]);

  // Today's Mission Task
  const todayIso = useMemo(() => {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }, []);

  const todaysMission = useMemo(() => {
    if (tasks.length === 0) return null;
    const matchToday = tasks.find((t) => (t.scheduled_date || '').split('T')[0] === todayIso);
    if (matchToday) return matchToday;
    const firstPending = tasks.find((t) => !t.is_completed);
    return firstPending || tasks[0];
  }, [tasks, todayIso]);

  // Focus counts for the current week / entire plan
  const focusCounts = useMemo(() => {
    const counts: Record<Skill, number> = {
      Reading: 0,
      Speaking: 0,
      Listening: 0,
      Grammar: 0,
      Writing: 0,
      Vocabulary: 0,
    };
    for (const t of tasks) {
      const skill = normalizeSkill(t.module);
      counts[skill] = (counts[skill] || 0) + 1;
    }
    return counts;
  }, [tasks]);

  // Calendar month grid
  const monthGrid = useMemo(() => {
    return buildMonthGrid(currentYear, currentMonth);
  }, [currentYear, currentMonth]);

  const handlePrevMonth = () => {
    if (currentMonth === 0) {
      setCurrentYear((y) => y - 1);
      setCurrentMonth(11);
    } else {
      setCurrentMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (currentMonth === 11) {
      setCurrentYear((y) => y + 1);
      setCurrentMonth(0);
    } else {
      setCurrentMonth((m) => m + 1);
    }
  };

  // Click on a calendar day
  const handleDayClick = (dayNumber: number) => {
    const task = tasksByDayOfMonth[dayNumber];
    if (task) {
      setSelectedTask(task);
      setShowModal(true);
    }
  };

  // Toggle Task Completion
  const handleToggleTask = async (taskId: string, newCompleted: boolean) => {
    setIsToggling(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const tzOffset = new Date().getTimezoneOffset();
      const res = await fetch(`${API_BASE_URL}/api/study-plan/tasks/${taskId}/toggle?tz_offset_minutes=${tzOffset}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...getWorkspaceHeaders(),
          Authorization: `Bearer ${session?.access_token || ''}`,
        },
        body: JSON.stringify({ is_completed: newCompleted }),
      });

      if (res.ok) {
        const resData = await res.json();
        const updatedTask = resData.task;

        setTasks((prev) =>
          prev.map((t) => (t.id === taskId ? { ...t, ...updatedTask } : t))
        );
        if (selectedTask && selectedTask.id === taskId) {
          setSelectedTask((prev) => (prev ? { ...prev, ...updatedTask } : null));
        }

        setMetrics((prev) => {
          const delta = newCompleted ? 1 : -1;
          const newCompletedCount = Math.max(0, prev.completed_tasks + delta);
          const total = prev.total_tasks || 1;
          return {
            ...prev,
            completed_tasks: newCompletedCount,
            progress_percentage: Math.round((newCompletedCount / total) * 100 * 10) / 10,
            day_streak: typeof resData.day_streak === 'number'
              ? resData.day_streak
              : Math.max(prev.day_streak, newCompleted ? 1 : prev.day_streak),
          };
        });

        window.dispatchEvent(new CustomEvent('stephen_activity_updated', {
          detail: { taskId, is_completed: newCompleted },
        }));
      }
    } catch (e) {
      console.error('[STUDY_PLAN] Error toggling task:', e);
    } finally {
      setIsToggling(false);
    }
  };

  // Open action route
  const handleLaunchTaskRoute = (actionRoute?: string) => {
    setShowModal(false);
    if (!actionRoute) return;

    if (onNavigate) {
      const route = actionRoute.toLowerCase();
      if (route.includes('full-mock') || route.includes('full_mock')) onNavigate('full_cambridge_mock');
      else if (route.includes('spaced')) onNavigate('spaced_repetition');
      else if (route.includes('listening')) onNavigate('listening_engine');
      else if (route.includes('reading')) onNavigate('reading_hub');
      else if (route.includes('speaking-partner') || route.includes('speaking_partner') || route.includes('partner')) onNavigate('ai_speaking_partner');
      else if (route.includes('speaking')) onNavigate('speaking_studio');
      else if (route.includes('rewriter')) onNavigate('ai_rewriter');
      else if (route.includes('writing')) onNavigate('writing_lab');
      else if (route.includes('practice') || route.includes('part')) onNavigate('part_practice');
      else onNavigate(actionRoute.replace(/^\//, ''));
    } else {
      window.location.href = actionRoute;
    }
  };

  // Loading skeleton screen
  if (loading) {
    return (
      <div className="study-shell min-h-screen p-8 flex flex-col items-center justify-center">
        <StudyAmbientField />
        <div className="relative z-10 flex flex-col items-center">
          <div className="w-10 h-10 border-2 border-amber-500/30 border-t-amber-400 rounded-full animate-spin mb-4" />
          <p className="text-xs text-zinc-400 font-semibold tracking-wider uppercase">
            Hydrating Personalized Study Plan...
          </p>
        </div>
      </div>
    );
  }

  // 1. Empty / Diagnostic Gate (If no active plan exists)
  if (!hasPlan || !plan) {
    return (
      <div className="study-shell min-h-screen flex flex-col items-center justify-center p-6 text-center">
        <StudyAmbientField />
        <StudyGlassCard staggerIndex={0} className="relative z-10 max-w-lg w-full p-8 flex flex-col items-center">
          <StudySquircle tone="amber" size="lg" className="mb-4">
            <CalendarIcon className="w-5 h-5" strokeWidth={1.75} />
          </StudySquircle>
          <h1 className="text-xl font-bold text-white">Personalized Cambridge Study Plan</h1>
          <p className="text-xs text-zinc-400 max-w-md mt-2 mb-6 leading-relaxed">
            Stop guessing what to practice every day. Activate your personalized IELTS roadmap calibrated to your target band and daily schedule.
          </p>
          <motion.button
            type="button"
            whileTap={{ scale: 0.97 }}
            transition={STUDY_SPRING}
            onClick={() => setShowWizard(true)}
            className="px-6 py-3 rounded-[14px] bg-[#FAFAFA] text-[#090A0E] text-xs font-bold hover:bg-white transition-colors shadow-sm flex items-center gap-2 cursor-pointer"
          >
            <span>Take 2-Minute Diagnostic &amp; Activate Plan →</span>
          </motion.button>
        </StudyGlassCard>

        <AnimatePresence>
          {showWizard && (
            <StudyPlanOnboardingWizard
              onPlanCreated={() => {
                setShowWizard(false);
                fetchActivePlan();
              }}
              onCancel={() => setShowWizard(false)}
            />
          )}
        </AnimatePresence>
      </div>
    );
  }

  // 2. Active Dashboard View
  const todayMonth = todayDate.getMonth();
  const todayYear = todayDate.getFullYear();
  const todayDayNum = todayDate.getDate();

  return (
    <div className="study-shell min-h-screen p-4 sm:p-6 lg:p-8">
      <StudyAmbientField />

      <div className="relative z-10 max-w-7xl mx-auto space-y-6">
        {/* ── Header ──────────────────────────────────────────────── */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">Study Plan</h1>
            <span className="study-glass-well inline-flex items-center gap-1.5 mt-2 text-amber-300 px-3 py-1 text-xs rounded-full font-medium">
              <Compass className="w-3.5 h-3.5 text-amber-400" strokeWidth={1.75} />
              <span>{plan.phase_name || `Phase 1: Foundation to Band ${plan.target_band}`}</span>
            </span>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            {/* Calendar / Weekly Schedule Segmented Toggle */}
            <div className="study-glass-well p-1 rounded-full inline-flex items-center gap-1" role="tablist">
              {[
                { id: 'calendar' as const, label: 'Calendar', icon: CalendarIcon },
                { id: 'weekly' as const, label: 'Weekly Modules', icon: ListChecks },
              ].map((tab) => {
                const Icon = tab.icon;
                const active = viewMode === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setViewMode(tab.id)}
                    className={`relative px-3.5 py-1.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer z-10 ${
                      active ? 'text-[#090A0E]' : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="studyPlanTabPill"
                        transition={STUDY_TAB_SPRING}
                        className="absolute inset-0 rounded-full bg-[#FAFAFA] shadow-sm -z-10"
                      />
                    )}
                    <Icon className="w-3.5 h-3.5" strokeWidth={1.75} />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setShowWizard(true)}
              className="study-glass-well hover:border-white/15 text-zinc-200 hover:text-white rounded-[14px] px-3.5 py-2 text-xs font-semibold transition-colors flex items-center gap-1.5 cursor-pointer"
            >
              <Pencil className="w-3.5 h-3.5 text-amber-400" strokeWidth={1.75} />
              <span>Edit plan</span>
            </button>

            <div className="study-glass-well rounded-[14px] px-3 py-1.5 text-xs text-zinc-200 flex items-center gap-2.5">
              <button
                type="button"
                onClick={handlePrevMonth}
                className="text-zinc-400 hover:text-white transition-colors p-0.5 cursor-pointer"
                aria-label="Previous Month"
              >
                <ChevronLeft className="w-4 h-4" strokeWidth={1.75} />
              </button>
              <span className="font-semibold whitespace-nowrap tabular-nums">
                {MONTH_NAMES[currentMonth]} {currentYear}
              </span>
              <button
                type="button"
                onClick={handleNextMonth}
                className="text-zinc-400 hover:text-white transition-colors p-0.5 cursor-pointer"
                aria-label="Next Month"
              >
                <ChevronRight className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>
          </div>
        </div>

        {/* ── Metric Cards ────────────────────────────────────────── */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[
            { label: 'Current Band', value: plan.current_band.toFixed(1), sub: 'Starting point', icon: Target, tone: 'slate' as StudySquircleTone },
            { label: 'Target Band', value: plan.target_band.toFixed(1), sub: 'Your goal', icon: Trophy, tone: 'amber' as StudySquircleTone },
            { label: 'Day Streak', value: `${metrics.day_streak}`, sub: metrics.day_streak > 0 ? 'Momentum active' : 'Start today', icon: Flame, tone: 'amber' as StudySquircleTone, suffix: ' days' },
            { label: 'Progress', value: `${metrics.completed_tasks}/${metrics.total_tasks}`, sub: `${metrics.progress_percentage}% complete`, icon: CheckSquare, tone: 'emerald' as StudySquircleTone, pct: metrics.progress_percentage },
          ].map((m, i) => {
            const Icon = m.icon;
            return (
              <StudyGlassCard key={m.label} staggerIndex={i} className="p-5 flex flex-col justify-between min-h-[112px]">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-[11px] text-zinc-400 uppercase tracking-wider font-semibold mb-1.5">
                      {m.label}
                    </p>
                    <p className="text-2xl sm:text-3xl font-extrabold text-white tabular-nums tracking-tight">
                      {m.value}
                      {m.suffix && <span className="text-xs font-medium text-zinc-400">{m.suffix}</span>}
                    </p>
                  </div>
                  <StudySquircle tone={m.tone} size="sm">
                    <Icon className="w-4 h-4" strokeWidth={1.75} />
                  </StudySquircle>
                </div>
                <div className="mt-3">
                  {typeof m.pct === 'number' && (
                    <div className="study-glass-well h-1.5 rounded-full overflow-hidden mb-1.5">
                      <motion.div
                        className="h-full rounded-full bg-emerald-400"
                        initial={{ width: 0 }}
                        animate={{ width: `${Math.min(100, Math.max(0, m.pct))}%` }}
                        transition={STUDY_SPRING}
                      />
                    </div>
                  )}
                  <p className="text-xs text-zinc-400 tabular-nums">{m.sub}</p>
                </div>
              </StudyGlassCard>
            );
          })}
        </div>

        {/* ── Today's Mission Hero Card ───────────────────────────── */}
        {todaysMission && (
          <StudyGlassCard staggerIndex={4} className="p-6 relative overflow-hidden">
            <div
              className="pointer-events-none absolute inset-0"
              style={{
                background:
                  'radial-gradient(460px circle at 8% 20%, rgba(245, 158, 11, 0.12), transparent 68%)',
              }}
            />
            <div className="relative z-10 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
              <div>
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[11px] font-semibold uppercase tracking-wider">
                  <Target className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>Today&apos;s Mission</span>
                </div>
                <h2 className="text-2xl font-bold text-white mt-2 capitalize">{todaysMission.module}</h2>
                <p className="text-zinc-300 mt-1 text-sm">
                  {todaysMission.title} {todaysMission.subtitle ? `— ${todaysMission.subtitle}` : ''}
                </p>
                <div className="flex items-center gap-4 mt-4 text-xs text-zinc-300 tabular-nums">
                  <span className="inline-flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-zinc-400" strokeWidth={1.75} />
                    {todaysMission.duration_minutes} min
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-amber-300 font-semibold">
                    <Zap className="w-3.5 h-3.5" strokeWidth={1.75} />
                    +{todaysMission.xp_reward} XP
                  </span>
                  {todaysMission.is_completed && (
                    <span className="inline-flex items-center gap-1 bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 px-2.5 py-0.5 rounded-full text-xs font-semibold">
                      <Check className="w-3 h-3" strokeWidth={2.5} /> Done
                    </span>
                  )}
                </div>
              </div>

              <motion.button
                type="button"
                whileHover={{ y: -1 }}
                whileTap={{ scale: 0.97 }}
                transition={STUDY_SPRING}
                onClick={() => {
                  setSelectedTask(todaysMission);
                  setShowModal(true);
                }}
                className="bg-[#FAFAFA] hover:bg-white text-[#090A0E] font-semibold px-5 py-2.5 rounded-full shadow-sm flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current" strokeWidth={1.75} />
                <span>Start</span>
              </motion.button>
            </div>
          </StudyGlassCard>
        )}

        {/* ── This Week's Focus ───────────────────────────────────── */}
        <StudyGlassCard className="p-5">
          <p className="text-[11px] text-zinc-400 uppercase tracking-wider font-semibold mb-3">
            This Week&apos;s Focus
          </p>
          <div className="flex flex-wrap gap-2 mb-3.5">
            {(['Reading', 'Speaking', 'Listening', 'Grammar', 'Writing', 'Vocabulary'] as Skill[])
              .filter((s) => focusCounts[s] > 0)
              .map((skill) => {
                const meta = SKILL_META[skill];
                const Icon = meta.icon;
                return (
                  <span
                    key={skill}
                    className={`${meta.pill} px-3 py-1 rounded-full text-xs font-medium inline-flex items-center gap-1.5 tabular-nums`}
                  >
                    <Icon className="w-3.5 h-3.5" strokeWidth={1.75} />
                    <span>{skill} ×{focusCounts[skill]}</span>
                  </span>
                );
              })}
          </div>
          <div className="study-glass-well rounded-[14px] px-4 py-3 text-xs text-zinc-300 tabular-nums">
            Overall Curriculum: <strong className="text-white">{metrics.completed_tasks}/{metrics.total_tasks}</strong> tasks done ·{' '}
            <strong className="text-amber-300">{Math.round((metrics.completed_tasks * (plan.daily_minutes || 30)) / 60)} hours</strong> completed
          </div>
        </StudyGlassCard>

        {/* ── Calendar Grid OR Weekly Schedule Modules ────────────── */}
        <AnimatePresence mode="wait">
          {viewMode === 'calendar' ? (
            <motion.div
              key="calendar-view"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={STUDY_SPRING}
            >
              <StudyGlassCard className="p-4 sm:p-5">
                <div className="grid grid-cols-7 gap-1.5 mb-2">
                  {DAYS_OF_WEEK.map((d) => (
                    <div key={d} className="text-center text-[10px] uppercase tracking-wider text-zinc-500 font-semibold py-1">
                      {d}
                    </div>
                  ))}
                </div>
                <div className="grid grid-cols-7 gap-1.5">
                  {monthGrid.map((week, ri) =>
                    week.map((day, ci) => {
                      if (day === null) {
                        return <div key={`empty-${ri}-${ci}`} className="min-h-[92px]" />;
                      }
                      const taskData = tasksByDayOfMonth[day];
                      const isToday =
                        currentYear === todayYear &&
                        currentMonth === todayMonth &&
                        day === todayDayNum;

                      const cellDate = new Date(currentYear, currentMonth, day);
                      const isPast = cellDate < new Date(todayYear, todayMonth, todayDayNum);
                      const isOverdue = isPast && taskData && !taskData.is_completed;
                      const skillName = taskData ? normalizeSkill(taskData.module) : null;

                      return (
                        <motion.div
                          key={day}
                          whileHover={taskData ? { y: -2 } : undefined}
                          transition={STUDY_SPRING}
                          onClick={() => handleDayClick(day)}
                          className={`rounded-[16px] p-2.5 sm:p-3 min-h-[92px] transition-colors relative flex flex-col justify-between ${
                            isToday
                              ? 'bg-amber-500/15 border border-amber-400/60 ring-1 ring-amber-400/40 text-white cursor-pointer'
                              : taskData
                                ? 'study-glass-well hover:border-white/20 cursor-pointer'
                                : isPast
                                  ? 'bg-white/[0.015] border border-white/[0.04] opacity-45'
                                  : 'bg-white/[0.02] border border-white/[0.05]'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span
                              className={`text-xs font-semibold tabular-nums ${
                                isToday ? 'text-amber-300' : isPast ? 'text-zinc-500' : 'text-zinc-300'
                              }`}
                            >
                              {day}
                            </span>

                            {taskData?.is_completed ? (
                              <ElasticCheckBadge checked={true} />
                            ) : isOverdue ? (
                              <span
                                className="w-2 h-2 rounded-full bg-amber-400 ring-2 ring-amber-400/25"
                                title="Overdue / Incomplete"
                              />
                            ) : null}
                          </div>

                          {taskData && skillName && (
                            <div className="mt-1.5 flex flex-col gap-1">
                              <SkillPill skill={skillName} size="xs" />
                              {isOverdue && !isToday && (
                                <span className="text-[9px] text-amber-400 font-medium">Overdue</span>
                              )}
                            </div>
                          )}
                        </motion.div>
                      );
                    })
                  )}
                </div>
              </StudyGlassCard>
            </motion.div>
          ) : (
            <motion.div
              key="weekly-view"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={STUDY_SPRING}
              className="space-y-4"
            >
              {weeklyModules.map((wk, wIdx) => {
                const pct = wk.tasks.length ? Math.round((wk.completed / wk.tasks.length) * 100) : 0;
                return (
                  <StudyGlassCard key={wk.weekIndex} staggerIndex={wIdx} className="p-5 space-y-3.5">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <h3 className="text-sm font-bold text-white tabular-nums">
                          Week {wk.weekIndex} Module
                        </h3>
                        <p className="text-xs text-zinc-400 tabular-nums">
                          {wk.completed}/{wk.tasks.length} missions completed ({pct}%)
                        </p>
                      </div>
                      <div className="w-32 study-glass-well h-1.5 rounded-full overflow-hidden">
                        <motion.div
                          className="h-full rounded-full bg-[#F59E0B]"
                          initial={{ width: 0 }}
                          animate={{ width: `${pct}%` }}
                          transition={STUDY_SPRING}
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                      {wk.tasks.map((t) => {
                        const skill = normalizeSkill(t.module);
                        const meta = SKILL_META[skill];
                        const Icon = meta.icon;
                        return (
                          <div
                            key={t.id}
                            onClick={() => {
                              setSelectedTask(t);
                              setShowModal(true);
                            }}
                            className="study-glass-well hover:border-white/20 rounded-[14px] p-3.5 flex items-center justify-between gap-3 cursor-pointer transition-colors"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <StudySquircle tone={meta.tone} size="sm">
                                <Icon className="w-4 h-4" strokeWidth={1.75} />
                              </StudySquircle>
                              <div className="min-w-0">
                                <p className="text-xs font-semibold text-white truncate">{t.title}</p>
                                <p className="text-[11px] text-zinc-400 tabular-nums">
                                  {(t.scheduled_date || '').split('T')[0]} · {t.duration_minutes} min
                                </p>
                              </div>
                            </div>
                            {t.is_completed ? (
                              <ElasticCheckBadge checked={true} />
                            ) : (
                              <span className="text-[11px] text-amber-400 font-semibold shrink-0 tabular-nums">
                                +{t.xp_reward} XP
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </StudyGlassCard>
                );
              })}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* ── Day Detail Modal ────────────────────────────────────── */}
      <AnimatePresence>
        {showModal && selectedTask && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-[#090A0E]/80 backdrop-blur-md z-50 flex items-center justify-center p-4"
            onClick={() => setShowModal(false)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 16 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 16 }}
              transition={STUDY_SPRING}
              className="study-glass-floating rounded-[22px] max-w-lg w-full p-6 text-zinc-100 relative"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Close Button */}
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="absolute top-4 right-4 text-zinc-400 hover:text-white p-1.5 rounded-[10px] hover:bg-white/[0.06] transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" strokeWidth={1.75} />
              </button>

              {(() => {
                const sDate = parseLocalIsoDate(selectedTask.scheduled_date);
                const dayName = !sDate || isNaN(sDate.getTime()) ? '' : sDate.toLocaleDateString('en-US', { weekday: 'long' });
                const dateStr = !sDate || isNaN(sDate.getTime()) ? selectedTask.scheduled_date : sDate.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
                const skill = normalizeSkill(selectedTask.module);
                const meta = SKILL_META[skill];
                const SkillIcon = meta.icon;

                return (
                  <>
                    <div className="flex items-start justify-between mb-5 pr-8">
                      <div>
                        <h3 className="text-lg font-bold text-white">{dayName}</h3>
                        <p className="text-xs text-zinc-400 mt-0.5 tabular-nums">{dateStr}</p>
                      </div>
                      <div className="text-right">
                        <p className="text-amber-400 font-bold text-sm tabular-nums">{selectedTask.duration_minutes} min</p>
                        <p className="text-[10px] text-zinc-500 uppercase tracking-wider">EST. TIME</p>
                      </div>
                    </div>

                    {/* Main Subject Panel */}
                    <div className="study-glass-well rounded-[14px] p-4 mb-3">
                      <div className="flex items-center justify-between gap-3 mb-2">
                        <div className="flex items-center gap-3">
                          <StudySquircle tone={meta.tone} size="sm">
                            <SkillIcon className="w-4 h-4" strokeWidth={1.75} />
                          </StudySquircle>
                          <span className={`text-sm font-semibold ${meta.text}`}>{skill}</span>
                        </div>
                        <ElasticCheckBadge checked={selectedTask.is_completed} />
                      </div>
                      <p className="text-sm font-medium text-white mb-3">{selectedTask.title}</p>
                      <div className="flex flex-wrap gap-2">
                        <span className="bg-white/[0.05] text-zinc-300 text-[10px] px-2.5 py-0.5 rounded-full border border-white/10">
                          {selectedTask.task_type === 'drill' ? 'Drill' : 'Video Lesson'}
                        </span>
                        <span className="bg-white/[0.05] text-zinc-300 text-[10px] px-2.5 py-0.5 rounded-full border border-white/10">
                          {plan.phase_name || 'Phase 1 - Foundation'}
                        </span>
                        <span className="bg-amber-500/15 text-amber-300 text-[10px] px-2.5 py-0.5 rounded-full border border-amber-500/30 tabular-nums">
                          +{selectedTask.xp_reward} XP
                        </span>
                      </div>
                    </div>

                    {/* Note Item in Bangla */}
                    <div className="study-glass-well rounded-[14px] p-3 flex items-center justify-between mb-3">
                      <div className="flex items-center gap-3">
                        <StudySquircle tone="sky" size="sm">
                          <BookOpen className="w-4 h-4" strokeWidth={1.75} />
                        </StudySquircle>
                        <div>
                          <p className="text-sm font-medium text-white">
                            {selectedTask.subtitle || 'Instructional Note'}
                          </p>
                          <p className="text-[11px] text-zinc-400">
                            {selectedTask.notes_bangla || `${skill} Module · Note in Bangla`}
                          </p>
                        </div>
                      </div>
                      <ChevronRight className="w-4 h-4 text-zinc-500 shrink-0" strokeWidth={1.75} />
                    </div>

                    {/* YouTube Video Item */}
                    {selectedTask.video_title && (
                      <a
                        href={selectedTask.video_url || `https://www.youtube.com/results?search_query=${encodeURIComponent(selectedTask.video_title)}`}
                        target="_blank"
                        rel="noreferrer"
                        className="study-glass-well hover:border-white/20 rounded-[14px] p-3 flex items-center justify-between transition-colors mb-3 block"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <StudySquircle tone="amber" size="sm">
                            <Play className="w-3.5 h-3.5" strokeWidth={1.75} />
                          </StudySquircle>
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-white truncate">{selectedTask.video_title}</p>
                            <p className="text-[11px] text-zinc-400 truncate">Educational Lesson · YouTube video</p>
                          </div>
                        </div>
                        <Play className="w-4 h-4 text-zinc-400 shrink-0" strokeWidth={1.75} />
                      </a>
                    )}

                    {/* Primary Footer Button */}
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.98 }}
                      transition={STUDY_SPRING}
                      onClick={() => handleLaunchTaskRoute(selectedTask.action_route)}
                      className="bg-[#FAFAFA] hover:bg-white text-[#090A0E] font-semibold py-3 rounded-[14px] w-full text-center flex items-center justify-center gap-2 shadow-sm mt-4 transition-colors cursor-pointer"
                    >
                      <Play className="w-4 h-4 fill-current" strokeWidth={1.75} />
                      <span>Open lesson / Launch Practice</span>
                    </motion.button>

                    {/* Completion Toggle Button */}
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.98 }}
                      transition={STUDY_SPRING}
                      disabled={isToggling}
                      onClick={() => handleToggleTask(selectedTask.id, !selectedTask.is_completed)}
                      className={`w-full mt-3 py-2.5 rounded-[14px] text-xs font-bold border transition-colors flex items-center justify-center gap-2 cursor-pointer ${
                        selectedTask.is_completed
                          ? 'bg-emerald-500/18 text-emerald-300 border-emerald-500/40'
                          : 'study-glass-well text-zinc-200 hover:border-white/20'
                      }`}
                    >
                      {selectedTask.is_completed && (
                        <motion.span
                          initial={{ scale: 0.5 }}
                          animate={{ scale: 1 }}
                          transition={{ type: 'spring', stiffness: 520, damping: 18 }}
                        >
                          <Check className="w-3.5 h-3.5" strokeWidth={2.5} />
                        </motion.span>
                      )}
                      <span>{selectedTask.is_completed ? 'Completed (Click to Undo)' : 'Mark as Completed'}</span>
                    </motion.button>
                  </>
                );
              })()}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Edit Plan Wizard Modal ─────────────────────────────── */}
      <AnimatePresence>
        {showWizard && (
          <StudyPlanOnboardingWizard
            initialValues={{
              current_band: plan.current_band,
              target_band: plan.target_band,
              duration_weeks: plan.duration_weeks,
              daily_minutes: plan.daily_minutes,
              exam_type: plan.exam_type,
              weak_areas: plan.weak_areas,
            }}
            onPlanCreated={() => {
              setShowWizard(false);
              fetchActivePlan();
            }}
            onCancel={() => setShowWizard(false)}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
