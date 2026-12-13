import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
    Flame,
    RotateCw,
    ChevronLeft,
    ChevronRight,
    Target,
    BarChart3,
    Trophy,
    Clock,
    BookOpen,
    Lock,
    Play,
    Sparkles,
    Calendar,
    TrendingUp,
    Check,
    Snowflake,
    PieChart,
    Award,
    Star,
} from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';
import {
    ActivityEvent,
    addDaysToKey,
    computeStreakMetrics,
    fetchAllStudentActivity,
    saveFreezeState,
    subscribeToActivityUpdates,
    toLocalDateKey,
} from '@/services/streakService';
import {
    EngagementAmbientField,
    EngagementGlassCard,
    EngagementSquircle,
    ENGAGEMENT_SPRING,
    ENGAGEMENT_TAB_SPRING,
} from './shared/EngagementGlassPrimitives';

// ── Types ──

type ScoreFilter = 'overall' | 'reading' | 'writing' | 'speaking' | 'listening';
type TimeFilter = 'week' | 'month' | 'all';

// ── Helper: SVG Ring Donut (Liquid Glass Dark Track) ──

const DonutRing = ({
    value,
    max,
    color,
    label,
}: {
    value: number;
    max: number;
    color: string;
    label: string;
}) => {
    const size = 62;
    const stroke = 5;
    const radius = (size - stroke) / 2;
    const circumference = 2 * Math.PI * radius;
    const pct = Math.min(value / max, 1);

    return (
        <div className="flex flex-col items-center gap-2">
            <div className="relative" style={{ width: size, height: size }}>
                <svg width={size} height={size} className="-rotate-90">
                    <circle
                        cx={size / 2}
                        cy={size / 2}
                        r={radius}
                        fill="none"
                        stroke="rgba(255, 255, 255, 0.08)"
                        strokeWidth={stroke}
                    />
                    <circle
                        cx={size / 2}
                        cy={size / 2}
                        r={radius}
                        fill="none"
                        stroke={color}
                        strokeWidth={stroke}
                        strokeLinecap="round"
                        strokeDasharray={circumference}
                        strokeDashoffset={circumference * (1 - pct)}
                        className="transition-all duration-700"
                    />
                </svg>
                <div className="absolute inset-0 flex items-center justify-center">
                    <span className="text-xs font-bold text-zinc-100 tabular-nums">{value}</span>
                </div>
            </div>
            <div className="text-center">
                <p className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider">{label}</p>
                <p className="text-[10px] text-zinc-500 tabular-nums">Goal {max}</p>
            </div>
        </div>
    );
};

// ── Tinted Milestone Squircle Badge ──

const AchievementBadge = ({ name, unlocked }: { name: string; unlocked: boolean }) => (
    <div
        className={`flex flex-col items-center gap-2.5 p-3.5 rounded-[16px] border transition-all ${
            unlocked
                ? 'bg-[#F59E0B]/[0.07] border-[#F59E0B]/30 shadow-[inset_0_1px_0_rgba(245,158,11,0.18)]'
                : 'eg-glass-well opacity-60'
        }`}
    >
        <EngagementSquircle tone={unlocked ? 'amber' : 'neutral'} size="md">
            {unlocked ? (
                <Trophy className="w-4 h-4" strokeWidth={1.75} />
            ) : (
                <Lock className="w-3.5 h-3.5 text-zinc-500" strokeWidth={1.75} />
            )}
        </EngagementSquircle>
        <p
            className={`text-[11px] font-semibold text-center leading-tight ${
                unlocked ? 'text-zinc-100' : 'text-zinc-500'
            }`}
        >
            {name}
        </p>
    </div>
);

// ── Main Component ──

interface StreaksViewProps {
    userEmail?: string;
}

const StreaksView: React.FC<StreaksViewProps> = ({ userEmail: _userEmail }) => {
    const [activeScoreFilter, setActiveScoreFilter] = useState<ScoreFilter>('overall');
    const [activeTimeFilter, setActiveTimeFilter] = useState<TimeFilter>('week');
    const [events, setEvents] = useState<ActivityEvent[]>([]);
    const [isRefreshing, setIsRefreshing] = useState(false);
    const [showHeatmap, setShowHeatmap] = useState(false);
    const [activeUserId, setActiveUserId] = useState<string | undefined>(undefined);
    const [frozenDates, setFrozenDates] = useState<string[]>([]);
    const [freezesLeft, setFreezesLeft] = useState<number>(1);
    const [viewMonth, setViewMonth] = useState<Date>(() => {
        const now = new Date();
        return new Date(now.getFullYear(), now.getMonth(), 1);
    });

    const loadActivity = useCallback(async () => {
        setIsRefreshing(true);
        try {
            const res = await fetchAllStudentActivity();
            setActiveUserId(res.userId);
            setFrozenDates(res.frozenDates);
            setFreezesLeft(res.freezesLeft);
            setEvents(res.events);
        } finally {
            setIsRefreshing(false);
        }
    }, []);

    useEffect(() => {
        loadActivity();
        const {
            data: { subscription },
        } = supabase.auth.onAuthStateChange(() => {
            loadActivity();
        });
        const unsubActivity = subscribeToActivityUpdates(() => {
            loadActivity();
        });
        return () => {
            subscription.unsubscribe();
            unsubActivity();
        };
    }, [loadActivity]);

    const streakSummary = useMemo(
        () => computeStreakMetrics(events, frozenDates),
        [events, frozenDates]
    );
    const { todayKey, yesterdayKey, dayCounts, activeDateSet, currentStreak, bestStreak } = streakSummary;

    // Calendar month grid + monthDays count
    const viewYear = viewMonth.getFullYear();
    const viewMonthIdx = viewMonth.getMonth();
    const monthPrefix = `${viewYear}-${String(viewMonthIdx + 1).padStart(2, '0')}`;
    const monthDays = useMemo(
        () => Array.from(activeDateSet).filter((k) => k.startsWith(monthPrefix)).length,
        [activeDateSet, monthPrefix]
    );
    const monthLabel = viewMonth.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
    const firstWeekday = new Date(viewYear, viewMonthIdx, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonthIdx + 1, 0).getDate();
    const calendarDays = Array.from({ length: daysInMonth }, (_, i) => i + 1);

    // Current week Monday..Sunday tracker pills
    const weekDays = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
    const currentWeekKeys = useMemo(() => {
        const now = new Date();
        const jsDay = now.getDay(); // 0=Sun..6=Sat
        const mondayOffset = jsDay === 0 ? -6 : 1 - jsDay;
        return Array.from({ length: 7 }, (_, i) => {
            const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + mondayOffset + i);
            return toLocalDateKey(d) || '';
        });
    }, [todayKey]);

    // 180-day heatmap cells
    const heatmap180 = useMemo(() => {
        const cells: { key: string; count: number }[] = [];
        for (let i = 179; i >= 0; i--) {
            const key = addDaysToKey(todayKey, -i);
            cells.push({ key, count: dayCounts.get(key) || 0 });
        }
        return cells;
    }, [todayKey, dayCounts]);
    const active180Days = heatmap180.filter((c) => c.count > 0 || frozenDates.includes(c.key)).length;

    const handleUseFreeze = () => {
        if (freezesLeft <= 0) return;
        if (activeDateSet.has(yesterdayKey) || activeDateSet.size === 0) return;
        const nextFrozen = [...frozenDates, yesterdayKey];
        const nextLeft = freezesLeft - 1;
        setFrozenDates(nextFrozen);
        setFreezesLeft(nextLeft);
        saveFreezeState(nextFrozen, nextLeft, activeUserId);
    };

    // Today's metrics
    const todayEvents = useMemo(() => events.filter((e) => e.dateKey === todayKey), [events, todayKey]);
    const todayMinutes = todayEvents.reduce((s, e) => s + e.minutes, 0);
    const todayQuestions = todayEvents.reduce((s, e) => s + e.questions, 0);
    const todayTasks = todayEvents.length;

    // Score Trend series
    const scoreTrendPoints = useMemo(() => {
        return events
            .filter((e) => e.isTest && e.band != null && e.band > 0)
            .filter((e) => activeScoreFilter === 'overall' || e.module === activeScoreFilter)
            .sort((a, b) => a.timestampMs - b.timestampMs);
    }, [events, activeScoreFilter]);

    // Summary & Practice Mix filtered by activeTimeFilter
    const summaryStats = useMemo(() => {
        const cutoffKey =
            activeTimeFilter === 'week'
                ? addDaysToKey(todayKey, -6)
                : activeTimeFilter === 'month'
                ? addDaysToKey(todayKey, -29)
                : '';
        const scoped = cutoffKey ? events.filter((e) => e.dateKey >= cutoffKey) : events;
        const totalMinutes = scoped.reduce((s, e) => s + e.minutes, 0);
        const testEvents = scoped.filter((e) => e.isTest);
        const totalQuestions = scoped.reduce((s, e) => s + e.questions, 0);
        const scored = testEvents.filter((e) => e.band != null && e.band > 0);
        const avgBand =
            scored.length > 0
                ? (scored.reduce((s, e) => s + (e.band || 0), 0) / scored.length).toFixed(1)
                : '—';

        const mixMap: Record<'reading' | 'listening' | 'writing' | 'speaking', number> = {
            reading: 0,
            listening: 0,
            writing: 0,
            speaking: 0,
        };
        for (const e of scoped) {
            if (e.module in mixMap) {
                mixMap[e.module as keyof typeof mixMap] += e.minutes;
            }
        }
        return { totalMinutes, testsCount: testEvents.length, totalQuestions, avgBand, mixMap };
    }, [events, activeTimeFilter, todayKey]);

    // Achievements unlocked state
    const totalMinutesAll = useMemo(() => events.reduce((s, e) => s + e.minutes, 0), [events]);
    const totalQuestionsAll = useMemo(() => events.reduce((s, e) => s + e.questions, 0), [events]);
    const totalTestsAll = useMemo(() => events.filter((e) => e.isTest).length, [events]);
    const maxBandAll = useMemo(
        () => events.reduce((m, e) => (e.band != null && e.band > m ? e.band : m), 0),
        [events]
    );
    const practicedModulesCount = useMemo(() => {
        const set = new Set(events.map((e) => e.module).filter((m) => m !== 'other'));
        return set.size;
    }, [events]);

    const scoreFilters: { key: ScoreFilter; label: string }[] = [
        { key: 'overall', label: 'Overall' },
        { key: 'reading', label: 'Reading' },
        { key: 'writing', label: 'Writing' },
        { key: 'speaking', label: 'Speaking' },
        { key: 'listening', label: 'Listening' },
    ];

    const timeFilters: { key: TimeFilter; label: string }[] = [
        { key: 'week', label: 'Week' },
        { key: 'month', label: 'Month' },
        { key: 'all', label: 'All' },
    ];

    const streakBadges = [
        { name: '3-Day Streak', unlocked: bestStreak >= 3 },
        { name: 'Week Warrior', unlocked: bestStreak >= 7 },
        { name: 'Two-Week Titan', unlocked: bestStreak >= 14 },
        { name: 'Monthly Master', unlocked: bestStreak >= 30 },
        { name: 'Century Champion', unlocked: bestStreak >= 100 },
    ];
    const practiceBadges = [
        { name: 'First 50', unlocked: totalQuestionsAll >= 50 },
        { name: 'Question Cruncher', unlocked: totalQuestionsAll >= 200 },
        { name: 'Half-Thousand Hero', unlocked: totalQuestionsAll >= 500 },
        { name: '10 Hours In', unlocked: totalMinutesAll >= 600 },
        { name: 'Dedicated Learner', unlocked: totalTestsAll >= 15 },
    ];
    const scoreBadges = [
        { name: 'Band 6 Achiever', unlocked: maxBandAll >= 6.0 },
        { name: 'Band 7 Expert', unlocked: maxBandAll >= 7.0 },
        { name: 'Band 8 Elite', unlocked: maxBandAll >= 8.0 },
    ];
    const specialBadges = [
        { name: 'First Step', unlocked: events.length >= 1 },
        { name: 'All-Rounder', unlocked: practicedModulesCount >= 4 },
    ];
    const unlockedStreakCount = streakBadges.filter((b) => b.unlocked).length;
    const unlockedPracticeCount = practiceBadges.filter((b) => b.unlocked).length;
    const unlockedScoreCount = scoreBadges.filter((b) => b.unlocked).length;
    const unlockedSpecialCount = specialBadges.filter((b) => b.unlocked).length;
    const totalUnlocked =
        unlockedStreakCount + unlockedPracticeCount + unlockedScoreCount + unlockedSpecialCount;
    const unlockedPct = Math.round((totalUnlocked / 15) * 100);

    const mixTotal =
        summaryStats.mixMap.reading +
        summaryStats.mixMap.listening +
        summaryStats.mixMap.writing +
        summaryStats.mixMap.speaking;

    return (
        <div className="eg-shell min-h-screen flex-1 overflow-y-auto eg-scroll p-4 sm:p-6 lg:p-8">
            <EngagementAmbientField />

            <div className="relative z-10 max-w-5xl mx-auto space-y-6">
                {/* ═══ HEADER BAR ═══ */}
                <div className="flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                        <EngagementSquircle tone="amber" size="md">
                            <Flame className="w-4 h-4" strokeWidth={1.75} />
                        </EngagementSquircle>
                        <div>
                            <h1 className="text-2xl font-bold text-zinc-100 tracking-tight">Streaks</h1>
                            <p className="text-xs sm:text-sm text-zinc-400 mt-0.5">Your IELTS consistency & momentum</p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={loadActivity}
                        disabled={isRefreshing}
                        title="Refresh streak data"
                        className="w-9 h-9 rounded-[12px] bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-zinc-300 hover:text-white inline-flex items-center justify-center transition-colors cursor-pointer disabled:opacity-50"
                    >
                        <RotateCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`} strokeWidth={1.75} />
                    </button>
                </div>

                {/* ═══ HERO STREAK CARD & CALENDAR ═══ */}
                <EngagementGlassCard
                    variant="floating"
                    className="rounded-[22px] p-6 sm:p-8 space-y-6 text-center overflow-hidden relative"
                >
                    {/* Restrained warm-amber aura */}
                    <div
                        aria-hidden="true"
                        className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 w-72 h-44 rounded-full bg-[#F59E0B]/[0.11] blur-[64px]"
                    />

                    {/* Main Streak Display */}
                    <div className="relative flex flex-col items-center gap-3">
                        <div className="relative">
                            <motion.div
                                initial={{ scale: 0.92, opacity: 0 }}
                                animate={{ scale: 1, opacity: 1 }}
                                transition={ENGAGEMENT_SPRING}
                                className="w-20 h-20 rounded-[24px] eg-squircle-amber flex items-center justify-center shadow-[0_12px_32px_-8px_rgba(245,158,11,0.35)]"
                            >
                                <span className="text-3xl font-bold text-[#F59E0B] tabular-nums">{currentStreak}</span>
                            </motion.div>
                            <div className="absolute -bottom-1.5 -right-1.5 w-8 h-8 rounded-[10px] bg-[#13151B] border border-[#F59E0B]/35 flex items-center justify-center shadow-md">
                                <Flame className="w-4 h-4 text-[#F59E0B]" strokeWidth={1.75} />
                            </div>
                        </div>
                        <div>
                            <p className="text-2xl sm:text-[28px] font-bold text-zinc-100 tracking-tight tabular-nums">
                                <span className="text-[#F59E0B]">{currentStreak}</span> day streak
                            </p>
                            <p className="text-xs sm:text-sm text-zinc-400 mt-1 max-w-md mx-auto">
                                {currentStreak > 0
                                    ? activeDateSet.has(todayKey)
                                        ? 'Awesome work today! Your daily momentum is locked in.'
                                        : 'Practice today to extend your active streak.'
                                    : 'Start your streak today — every great journey begins with day 1.'}
                            </p>
                        </div>
                    </div>

                    {/* Tactile 7-Day Tracker Tiles with Elastic Checkmark Motion */}
                    <div className="flex justify-center gap-2 sm:gap-3 flex-wrap">
                        {weekDays.map((day, i) => {
                            const key = currentWeekKeys[i];
                            const isActive = activeDateSet.has(key);
                            const isToday = key === todayKey;
                            return (
                                <motion.div
                                    key={i}
                                    title={key}
                                    whileHover={{ y: -2 }}
                                    transition={ENGAGEMENT_SPRING}
                                    className={`w-11 h-14 rounded-[14px] flex flex-col items-center justify-center gap-1 text-[11px] font-semibold transition-colors ${
                                        isActive
                                            ? isToday
                                                ? 'bg-[#F59E0B]/20 text-[#F59E0B] border border-[#F59E0B]/50 ring-2 ring-[#F59E0B]/20'
                                                : 'bg-[#F59E0B]/15 text-[#F59E0B] border border-[#F59E0B]/35'
                                            : isToday
                                            ? 'eg-glass-well border border-dashed border-[#F59E0B]/55 text-zinc-200'
                                            : 'eg-glass-well text-zinc-500'
                                    }`}
                                >
                                    <span className="text-[10px] tracking-wider">{day}</span>
                                    <AnimatePresence mode="wait">
                                        {isActive ? (
                                            <motion.span
                                                key="done"
                                                initial={{ scale: 0.4, opacity: 0 }}
                                                animate={{ scale: [0.4, 1.25, 0.92, 1], opacity: 1 }}
                                                transition={ENGAGEMENT_SPRING}
                                                className="w-4 h-4 rounded-full bg-[#F59E0B] text-[#090A0E] flex items-center justify-center"
                                            >
                                                <Check className="w-2.5 h-2.5" strokeWidth={2.5} />
                                            </motion.span>
                                        ) : (
                                            <span className="w-1.5 h-1.5 rounded-full bg-white/15" />
                                        )}
                                    </AnimatePresence>
                                </motion.div>
                            );
                        })}
                    </div>

                    <div>
                        <span
                            className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full font-semibold text-[11px] uppercase tracking-wider border ${
                                activeDateSet.has(todayKey)
                                    ? 'bg-[#F59E0B]/15 text-[#F59E0B] border-[#F59E0B]/30'
                                    : 'eg-glass-well text-zinc-300'
                            }`}
                        >
                            {activeDateSet.has(todayKey) ? (
                                <>
                                    <Check className="w-3.5 h-3.5" strokeWidth={2} />
                                    Today Complete
                                </>
                            ) : (
                                'Keep Going'
                            )}
                        </span>
                    </div>

                    {/* KPI Stat Cards Row */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                        <div className="eg-glass-well rounded-[16px] p-4 flex items-center gap-3.5 text-left">
                            <EngagementSquircle tone="amber" size="md">
                                <Flame className="w-4 h-4" strokeWidth={1.75} />
                            </EngagementSquircle>
                            <div>
                                <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">Month</p>
                                <p className="text-2xl font-bold text-zinc-100 tabular-nums">{monthDays}</p>
                                <p className="text-[11px] text-zinc-500">days practiced</p>
                            </div>
                        </div>

                        <div className="eg-glass-well rounded-[16px] p-4 flex items-center gap-3.5 text-left">
                            <EngagementSquircle tone="gold" size="md">
                                <Trophy className="w-4 h-4" strokeWidth={1.75} />
                            </EngagementSquircle>
                            <div>
                                <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">Best</p>
                                <p className="text-2xl font-bold text-zinc-100 tabular-nums">{bestStreak}</p>
                                <p className="text-[11px] text-zinc-500">longest streak</p>
                            </div>
                        </div>

                        <div className="eg-glass-well rounded-[16px] p-4 flex items-center gap-3.5 text-left">
                            <EngagementSquircle tone="sky" size="md">
                                <Snowflake className="w-4 h-4" strokeWidth={1.75} />
                            </EngagementSquircle>
                            <div>
                                <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">Freeze</p>
                                <p className="text-2xl font-bold text-zinc-100 tabular-nums">{freezesLeft}</p>
                                <p className="text-[11px] text-zinc-500">freezes left</p>
                            </div>
                        </div>
                    </div>

                    {/* Calendar Month View */}
                    <div className="eg-glass-well rounded-[18px] p-4 sm:p-5 space-y-3">
                        <div className="flex items-center justify-center gap-4">
                            <button
                                type="button"
                                onClick={() => setViewMonth(new Date(viewYear, viewMonthIdx - 1, 1))}
                                className="p-1.5 rounded-[10px] text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.06] transition-colors cursor-pointer"
                                title="Previous month"
                            >
                                <ChevronLeft className="w-4 h-4" strokeWidth={1.75} />
                            </button>
                            <div className="flex items-center gap-2">
                                <Calendar className="w-4 h-4 text-[#F59E0B]" strokeWidth={1.75} />
                                <span className="text-sm font-semibold text-zinc-100">{monthLabel}</span>
                            </div>
                            <button
                                type="button"
                                onClick={() => setViewMonth(new Date(viewYear, viewMonthIdx + 1, 1))}
                                className="p-1.5 rounded-[10px] text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.06] transition-colors cursor-pointer"
                                title="Next month"
                            >
                                <ChevronRight className="w-4 h-4" strokeWidth={1.75} />
                            </button>
                        </div>

                        <div className="grid grid-cols-7 gap-1.5 text-center">
                            {['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'].map((d) => (
                                <div key={d} className="text-[10px] font-bold text-zinc-500 uppercase py-1">
                                    {d}
                                </div>
                            ))}
                        </div>

                        <div className="grid grid-cols-7 gap-1.5 text-center tabular-nums">
                            {Array.from({ length: firstWeekday }).map((_, idx) => (
                                <div key={`empty-${idx}`} />
                            ))}
                            {calendarDays.map((day) => {
                                const key = `${monthPrefix}-${String(day).padStart(2, '0')}`;
                                const count = dayCounts.get(key) || 0;
                                const isFrozen = frozenDates.includes(key);
                                const isToday = key === todayKey;
                                let cellCls = 'text-zinc-400 bg-white/[0.02] border border-white/[0.04]';
                                if (count >= 3) {
                                    cellCls = 'bg-[#F59E0B] text-[#090A0E] font-bold border border-amber-300/40 shadow-sm';
                                } else if (count === 2) {
                                    cellCls = 'bg-[#F59E0B]/65 text-zinc-950 font-semibold border border-[#F59E0B]/40';
                                } else if (count === 1) {
                                    cellCls = 'bg-[#F59E0B]/20 text-[#F59E0B] font-semibold border border-[#F59E0B]/30';
                                } else if (isFrozen) {
                                    cellCls = 'bg-sky-400/15 text-sky-300 font-semibold border border-sky-400/25';
                                } else if (isToday) {
                                    cellCls = 'border border-dashed border-[#F59E0B]/60 text-[#F59E0B] font-bold bg-[#F59E0B]/[0.06]';
                                }
                                if (isToday && (count > 0 || isFrozen)) {
                                    cellCls += ' ring-2 ring-[#FAFAFA]/40';
                                }
                                return (
                                    <motion.div
                                        key={day}
                                        whileHover={count > 0 ? { scale: 1.06 } : undefined}
                                        transition={ENGAGEMENT_SPRING}
                                        title={
                                            count > 0
                                                ? `${key}: ${count} activit${count === 1 ? 'y' : 'ies'}`
                                                : isFrozen
                                                ? `${key}: Streak freeze`
                                                : key
                                        }
                                        className={`py-2 text-xs rounded-[10px] transition-colors relative flex items-center justify-center gap-1 ${cellCls}`}
                                    >
                                        <span>{day}</span>
                                    </motion.div>
                                );
                            })}
                        </div>
                    </div>

                    {/* Streak Freeze Button */}
                    <button
                        type="button"
                        onClick={handleUseFreeze}
                        disabled={freezesLeft <= 0 || activeDateSet.has(yesterdayKey) || activeDateSet.size === 0}
                        className="inline-flex items-center gap-2 px-5 py-2 rounded-full border border-sky-400/25 bg-sky-400/10 text-sky-200 text-xs font-semibold hover:bg-sky-400/18 transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed tabular-nums"
                    >
                        <Snowflake className="w-3.5 h-3.5" strokeWidth={1.75} />
                        Use Streak Freeze ({freezesLeft} left)
                    </button>

                    {/* Footer Divider + Expandable 180-Day Heatmap */}
                    <div>
                        <button
                            type="button"
                            onClick={() => setShowHeatmap((s) => !s)}
                            className="w-full flex items-center justify-between pt-3 border-t border-white/[0.07] cursor-pointer hover:opacity-85 transition-opacity"
                        >
                            <p className="text-xs text-zinc-400 font-medium tabular-nums">
                                Activity · last 180 days ({active180Days} active day{active180Days === 1 ? '' : 's'})
                            </p>
                            <ChevronRight
                                className={`w-4 h-4 text-zinc-400 transition-transform ${showHeatmap ? 'rotate-90' : ''}`}
                                strokeWidth={1.75}
                            />
                        </button>
                        <AnimatePresence>
                            {showHeatmap && (
                                <motion.div
                                    initial={{ opacity: 0, height: 0 }}
                                    animate={{ opacity: 1, height: 'auto' }}
                                    exit={{ opacity: 0, height: 0 }}
                                    transition={ENGAGEMENT_SPRING}
                                    className="overflow-hidden"
                                >
                                    <div className="mt-4 pt-3 border-t border-white/[0.07] text-left">
                                        <div
                                            className="grid gap-1"
                                            style={{ gridTemplateColumns: 'repeat(30, minmax(0, 1fr))' }}
                                        >
                                            {heatmap180.map((cell) => {
                                                const bg =
                                                    cell.count >= 3
                                                        ? 'bg-[#F59E0B]'
                                                        : cell.count === 2
                                                        ? 'bg-[#F59E0B]/65'
                                                        : cell.count === 1
                                                        ? 'bg-[#F59E0B]/30'
                                                        : frozenDates.includes(cell.key)
                                                        ? 'bg-sky-400/35'
                                                        : 'bg-white/[0.05]';
                                                return (
                                                    <div
                                                        key={cell.key}
                                                        title={`${cell.key}: ${cell.count} activit${cell.count === 1 ? 'y' : 'ies'}`}
                                                        className={`aspect-square rounded-[3px] ${bg}`}
                                                    />
                                                );
                                            })}
                                        </div>
                                        <div className="flex items-center justify-end gap-1.5 mt-2.5 text-[10px] text-zinc-500">
                                            <span>Less</span>
                                            <span className="w-2.5 h-2.5 rounded-[2px] bg-white/[0.05] inline-block" />
                                            <span className="w-2.5 h-2.5 rounded-[2px] bg-[#F59E0B]/30 inline-block" />
                                            <span className="w-2.5 h-2.5 rounded-[2px] bg-[#F59E0B]/65 inline-block" />
                                            <span className="w-2.5 h-2.5 rounded-[2px] bg-[#F59E0B] inline-block" />
                                            <span>More</span>
                                        </div>
                                    </div>
                                </motion.div>
                            )}
                        </AnimatePresence>
                    </div>
                </EngagementGlassCard>

                {/* ═══ ROW 2: DAILY GOALS & TODAY'S ACTIVITY ═══ */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                    {/* Daily Goals */}
                    <EngagementGlassCard staggerIndex={0} className="rounded-[22px] p-6 space-y-5">
                        <div className="flex items-center justify-between">
                            <div className="flex items-center gap-3">
                                <EngagementSquircle tone="amber" size="sm">
                                    <Target className="w-4 h-4" strokeWidth={1.75} />
                                </EngagementSquircle>
                                <div>
                                    <h3 className="text-sm font-semibold text-zinc-100">Daily Goals</h3>
                                    <p className="text-[11px] text-zinc-400 mt-0.5">Resets at midnight</p>
                                </div>
                            </div>
                        </div>

                        <div className="eg-glass-well rounded-[16px] py-5 px-3 flex items-center justify-around">
                            <DonutRing value={todayMinutes} max={30} color="#F59E0B" label="MINUTES" />
                            <DonutRing value={todayQuestions} max={20} color="#38BDF8" label="QUESTIONS" />
                            <DonutRing value={todayTasks} max={3} color="#34D399" label="TASKS" />
                        </div>

                        {/* Crisp Goal Progress Bars */}
                        <div className="space-y-2 text-[11px] tabular-nums">
                            <div className="flex justify-between text-zinc-400">
                                <span>Daily Study Target</span>
                                <span className="text-zinc-200 font-medium">{todayMinutes} / 30 min</span>
                            </div>
                            <div className="eg-glass-well h-1.5 rounded-full overflow-hidden">
                                <div
                                    className="h-full rounded-full bg-[#F59E0B] transition-all duration-500"
                                    style={{ width: `${Math.min(100, Math.round((todayMinutes / 30) * 100))}%` }}
                                />
                            </div>
                        </div>
                    </EngagementGlassCard>

                    {/* Today's Activity */}
                    <EngagementGlassCard staggerIndex={1} className="rounded-[22px] p-6 text-center flex flex-col justify-between">
                        <div className="flex items-center gap-3 text-left">
                            <EngagementSquircle tone="neutral" size="sm">
                                <BarChart3 className="w-4 h-4" strokeWidth={1.75} />
                            </EngagementSquircle>
                            <div>
                                <h3 className="text-sm font-semibold text-zinc-100">Today&apos;s Activity</h3>
                                <p className="text-[11px] text-zinc-400 mt-0.5">Live session log</p>
                            </div>
                        </div>

                        <div className="flex-1 flex flex-col items-center justify-center gap-3 py-5">
                            <EngagementSquircle tone={todayEvents.length > 0 ? 'amber' : 'neutral'} size="xl">
                                <Sparkles className="w-6 h-6" strokeWidth={1.75} />
                            </EngagementSquircle>
                            {todayEvents.length > 0 ? (
                                <div>
                                    <p className="text-sm font-semibold text-zinc-100 tabular-nums">
                                        {todayEvents.length} session{todayEvents.length === 1 ? '' : 's'} completed today
                                    </p>
                                    <p className="text-xs text-zinc-400 mt-1 tabular-nums">
                                        {todayMinutes}m practiced · {todayQuestions} questions logged
                                    </p>
                                </div>
                            ) : (
                                <div>
                                    <p className="text-sm font-semibold text-zinc-200">No activity yet today</p>
                                    <p className="text-xs text-zinc-400 mt-1">
                                        Start practicing now to keep your streak alive
                                    </p>
                                </div>
                            )}
                        </div>

                        <button
                            type="button"
                            onClick={loadActivity}
                            className="w-full py-2.5 rounded-[14px] bg-[#FAFAFA] hover:bg-zinc-200 text-[#090A0E] font-semibold text-sm transition-colors flex items-center justify-center gap-2 cursor-pointer"
                        >
                            <span>Start Practicing</span>
                            <Play className="w-3.5 h-3.5 fill-current" strokeWidth={1.75} />
                        </button>
                    </EngagementGlassCard>
                </div>

                {/* ═══ ROW 3: SCORE TREND ═══ */}
                <EngagementGlassCard staggerIndex={2} className="rounded-[22px] p-6">
                    <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 mb-6">
                        <div className="flex items-center gap-3">
                            <EngagementSquircle tone="amber" size="sm">
                                <TrendingUp className="w-4 h-4" strokeWidth={1.75} />
                            </EngagementSquircle>
                            <div>
                                <h3 className="text-sm font-semibold text-zinc-100">Score Trend</h3>
                                <p className="text-[11px] text-zinc-400 mt-0.5">Band progression</p>
                            </div>
                        </div>

                        <div className="eg-glass-well inline-flex flex-wrap rounded-full p-1 gap-0.5">
                            {scoreFilters.map((f) => {
                                const active = activeScoreFilter === f.key;
                                return (
                                    <button
                                        key={f.key}
                                        type="button"
                                        onClick={() => setActiveScoreFilter(f.key)}
                                        className={`relative z-10 px-3 py-1 rounded-full text-xs font-medium transition-colors cursor-pointer ${
                                            active ? 'text-zinc-100' : 'text-zinc-400 hover:text-zinc-200'
                                        }`}
                                    >
                                        {active && (
                                            <motion.span
                                                layoutId="streaksScoreFilterPill"
                                                transition={ENGAGEMENT_TAB_SPRING}
                                                className="absolute inset-0 rounded-full bg-white/[0.11] border border-white/[0.16] shadow-[inset_0_1px_0_rgba(255,255,255,0.2)] -z-10"
                                            />
                                        )}
                                        {f.label}
                                    </button>
                                );
                            })}
                        </div>
                    </div>

                    {scoreTrendPoints.length >= 2 ? (
                        <div className="w-full pt-2">
                            <svg viewBox="0 0 600 180" className="w-full h-44 overflow-visible">
                                {[9, 7, 5, 3].map((b) => {
                                    const y = 20 + (1 - b / 9) * 130;
                                    return (
                                        <g key={b}>
                                            <line
                                                x1="36"
                                                y1={y}
                                                x2="580"
                                                y2={y}
                                                stroke="rgba(255,255,255,0.07)"
                                                strokeDasharray="3 3"
                                            />
                                            <text x="26" y={y + 3} textAnchor="end" fontSize="10" fill="#71717a">
                                                {b}
                                            </text>
                                        </g>
                                    );
                                })}
                                {(() => {
                                    const pts = scoreTrendPoints.slice(-14);
                                    const stepX = pts.length > 1 ? 530 / (pts.length - 1) : 0;
                                    const coords = pts.map((p, i) => ({
                                        x: 42 + i * stepX,
                                        y: 20 + (1 - Math.max(0, Math.min(9, p.band || 0)) / 9) * 130,
                                        p,
                                    }));
                                    const poly = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
                                    return (
                                        <>
                                            <polyline
                                                fill="none"
                                                stroke="#F59E0B"
                                                strokeWidth="2.5"
                                                strokeLinejoin="round"
                                                strokeLinecap="round"
                                                points={poly}
                                            />
                                            {coords.map((c) => (
                                                <g key={c.p.id}>
                                                    <circle
                                                        cx={c.x}
                                                        cy={c.y}
                                                        r="4.5"
                                                        fill="#F59E0B"
                                                        stroke="#090A0E"
                                                        strokeWidth="2"
                                                    >
                                                        <title>{`${c.p.dateKey} (${c.p.module}): Band ${(c.p.band || 0).toFixed(1)}`}</title>
                                                    </circle>
                                                    <text x={c.x} y="168" textAnchor="middle" fontSize="9" fill="#71717a">
                                                        {c.p.dateKey.slice(5)}
                                                    </text>
                                                </g>
                                            ))}
                                        </>
                                    );
                                })()}
                            </svg>
                        </div>
                    ) : (
                        <div className="eg-glass-well rounded-[16px] flex flex-col items-center justify-center py-10">
                            <EngagementSquircle tone="neutral" size="lg" className="mb-3">
                                <TrendingUp className="w-5 h-5 text-zinc-400" strokeWidth={1.75} />
                            </EngagementSquircle>
                            <p className="text-sm font-semibold text-zinc-200">Not enough data yet</p>
                            <p className="text-xs text-zinc-400 mt-1">Complete at least 2 tests to see your trend.</p>
                        </div>
                    )}
                </EngagementGlassCard>

                {/* ═══ ROW 4: SUMMARY & PRACTICE MIX ═══ */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                    {/* Summary */}
                    <EngagementGlassCard staggerIndex={3} className="rounded-[22px] p-6">
                        <div className="flex items-center justify-between gap-2 mb-5">
                            <div className="flex items-center gap-3">
                                <EngagementSquircle tone="neutral" size="sm">
                                    <BarChart3 className="w-4 h-4" strokeWidth={1.75} />
                                </EngagementSquircle>
                                <div>
                                    <h3 className="text-sm font-semibold text-zinc-100">Summary</h3>
                                    <p className="text-[11px] text-zinc-400 mt-0.5">At-a-glance totals</p>
                                </div>
                            </div>

                            <div className="eg-glass-well inline-flex rounded-full p-0.5 gap-0.5">
                                {timeFilters.map((f) => {
                                    const active = activeTimeFilter === f.key;
                                    return (
                                        <button
                                            key={f.key}
                                            type="button"
                                            onClick={() => setActiveTimeFilter(f.key)}
                                            className={`relative z-10 px-3 py-1 rounded-full text-[11px] font-medium transition-colors cursor-pointer ${
                                                active ? 'text-zinc-100' : 'text-zinc-400 hover:text-zinc-200'
                                            }`}
                                        >
                                            {active && (
                                                <motion.span
                                                    layoutId="streaksTimeFilterPill"
                                                    transition={ENGAGEMENT_TAB_SPRING}
                                                    className="absolute inset-0 rounded-full bg-white/[0.11] border border-white/[0.16] -z-10"
                                                />
                                            )}
                                            {f.label}
                                        </button>
                                    );
                                })}
                            </div>
                        </div>

                        <div className="grid grid-cols-2 gap-3 tabular-nums">
                            <div className="eg-glass-well rounded-[14px] p-4 text-center space-y-1.5">
                                <EngagementSquircle tone="sky" size="xs" className="mx-auto">
                                    <Clock className="w-3.5 h-3.5" strokeWidth={1.75} />
                                </EngagementSquircle>
                                <p className="text-2xl font-bold text-zinc-100">{summaryStats.totalMinutes}m</p>
                                <p className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider">Practice Time</p>
                            </div>
                            <div className="eg-glass-well rounded-[14px] p-4 text-center space-y-1.5">
                                <EngagementSquircle tone="amber" size="xs" className="mx-auto">
                                    <Trophy className="w-3.5 h-3.5" strokeWidth={1.75} />
                                </EngagementSquircle>
                                <p className="text-2xl font-bold text-zinc-100">{summaryStats.testsCount}</p>
                                <p className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider">Tests Completed</p>
                            </div>
                            <div className="eg-glass-well rounded-[14px] p-4 text-center space-y-1.5">
                                <EngagementSquircle tone="neutral" size="xs" className="mx-auto">
                                    <BookOpen className="w-3.5 h-3.5" strokeWidth={1.75} />
                                </EngagementSquircle>
                                <p className="text-2xl font-bold text-zinc-100">{summaryStats.totalQuestions}</p>
                                <p className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider">Questions</p>
                            </div>
                            <div className="eg-glass-well rounded-[14px] p-4 text-center space-y-1.5">
                                <EngagementSquircle tone="emerald" size="xs" className="mx-auto">
                                    <Target className="w-3.5 h-3.5" strokeWidth={1.75} />
                                </EngagementSquircle>
                                <p className="text-2xl font-bold text-zinc-100">{summaryStats.avgBand}</p>
                                <p className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider">Avg Band</p>
                            </div>
                        </div>
                    </EngagementGlassCard>

                    {/* Practice Mix */}
                    <EngagementGlassCard staggerIndex={4} className="rounded-[22px] p-6 flex flex-col">
                        <div className="flex items-center gap-3 mb-5">
                            <EngagementSquircle tone="neutral" size="sm">
                                <PieChart className="w-4 h-4" strokeWidth={1.75} />
                            </EngagementSquircle>
                            <div>
                                <h3 className="text-sm font-semibold text-zinc-100">Practice Mix</h3>
                                <p className="text-[11px] text-zinc-400 mt-0.5">Time per module</p>
                            </div>
                        </div>

                        {mixTotal > 0 ? (
                            <div className="flex-1 flex flex-col justify-center space-y-3.5 text-left tabular-nums">
                                {([
                                    { key: 'reading', label: 'Reading', color: 'bg-sky-400' },
                                    { key: 'listening', label: 'Listening', color: 'bg-[#F59E0B]' },
                                    { key: 'writing', label: 'Writing', color: 'bg-emerald-400' },
                                    { key: 'speaking', label: 'Speaking', color: 'bg-zinc-200' },
                                ] as const).map((m) => {
                                    const mins = summaryStats.mixMap[m.key];
                                    const pct = mixTotal > 0 ? Math.round((mins / mixTotal) * 100) : 0;
                                    return (
                                        <div key={m.key}>
                                            <div className="flex justify-between text-xs font-medium text-zinc-200 mb-1.5">
                                                <span>{m.label}</span>
                                                <span className="text-zinc-400">
                                                    {mins}m ({pct}%)
                                                </span>
                                            </div>
                                            <div className="eg-glass-well h-2 rounded-full overflow-hidden p-[1px]">
                                                <div
                                                    className={`h-full rounded-full ${m.color} transition-all duration-500`}
                                                    style={{ width: `${pct}%` }}
                                                />
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        ) : (
                            <div className="eg-glass-well rounded-[16px] flex-1 flex flex-col items-center justify-center gap-3 py-8">
                                <EngagementSquircle tone="neutral" size="lg">
                                    <PieChart className="w-5 h-5 text-zinc-400" strokeWidth={1.75} />
                                </EngagementSquircle>
                                <div className="text-center">
                                    <p className="text-sm font-semibold text-zinc-200">No data yet</p>
                                    <p className="text-xs text-zinc-400 mt-1">Complete tests to see your mix.</p>
                                </div>
                            </div>
                        )}
                    </EngagementGlassCard>
                </div>

                {/* ═══ ROW 5: ACHIEVEMENTS ═══ */}
                <EngagementGlassCard staggerIndex={5} className="rounded-[22px] p-6 space-y-6">
                    <div className="flex items-center justify-between">
                        <div className="flex items-center gap-3">
                            <EngagementSquircle tone="amber" size="md">
                                <Award className="w-4 h-4" strokeWidth={1.75} />
                            </EngagementSquircle>
                            <div>
                                <h3 className="text-sm font-semibold text-zinc-100">Achievements</h3>
                                <p className="text-[11px] text-zinc-400 mt-0.5 tabular-nums">{totalUnlocked}/15 unlocked</p>
                            </div>
                        </div>
                        <span className="px-3 py-1 rounded-full bg-[#F59E0B]/15 border border-[#F59E0B]/30 text-[#F59E0B] text-xs font-bold tabular-nums">
                            {unlockedPct}%
                        </span>
                    </div>

                    {/* STREAK */}
                    <div>
                        <p className="text-[11px] font-bold text-zinc-400 uppercase tracking-wider mb-3 inline-flex items-center gap-1.5 tabular-nums">
                            <Flame className="w-3.5 h-3.5 text-[#F59E0B]" strokeWidth={1.75} />
                            STREAK {unlockedStreakCount}/5
                        </p>
                        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
                            {streakBadges.map((b) => (
                                <AchievementBadge key={b.name} name={b.name} unlocked={b.unlocked} />
                            ))}
                        </div>
                    </div>

                    {/* PRACTICE */}
                    <div>
                        <p className="text-[11px] font-bold text-zinc-400 uppercase tracking-wider mb-3 inline-flex items-center gap-1.5 tabular-nums">
                            <BookOpen className="w-3.5 h-3.5 text-sky-300" strokeWidth={1.75} />
                            PRACTICE {unlockedPracticeCount}/5
                        </p>
                        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
                            {practiceBadges.map((b) => (
                                <AchievementBadge key={b.name} name={b.name} unlocked={b.unlocked} />
                            ))}
                        </div>
                    </div>

                    {/* SCORE */}
                    <div>
                        <p className="text-[11px] font-bold text-zinc-400 uppercase tracking-wider mb-3 inline-flex items-center gap-1.5 tabular-nums">
                            <Star className="w-3.5 h-3.5 text-[#F59E0B]" strokeWidth={1.75} />
                            SCORE {unlockedScoreCount}/3
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            {scoreBadges.map((b) => (
                                <AchievementBadge key={b.name} name={b.name} unlocked={b.unlocked} />
                            ))}
                        </div>
                    </div>

                    {/* SPECIAL */}
                    <div>
                        <p className="text-[11px] font-bold text-zinc-400 uppercase tracking-wider mb-3 inline-flex items-center gap-1.5 tabular-nums">
                            <Sparkles className="w-3.5 h-3.5 text-emerald-300" strokeWidth={1.75} />
                            SPECIAL {unlockedSpecialCount}/2
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            {specialBadges.map((b) => (
                                <AchievementBadge key={b.name} name={b.name} unlocked={b.unlocked} />
                            ))}
                        </div>
                    </div>
                </EngagementGlassCard>
            </div>
        </div>
    );
};

export default StreaksView;
