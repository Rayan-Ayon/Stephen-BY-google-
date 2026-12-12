import React, { useState, useEffect, useCallback, useMemo } from 'react';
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

// ── Types ──

type ScoreFilter = 'overall' | 'reading' | 'writing' | 'speaking' | 'listening';
type TimeFilter = 'week' | 'month' | 'all';

// ── Inline SVG Icons ──

const FireIcon = ({ className = 'w-5 h-5' }: { className?: string }) => (
    <svg className={className} fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" d="M15.362 5.214A8.252 8.252 0 0 1 12 21 8.25 8.25 0 0 1 6.038 7.047 8.287 8.287 0 0 0 9 9.601a8.983 8.983 0 0 1 3.361-6.867 8.21 8.21 0 0 0 3 2.48Z" />
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 18a3.75 3.75 0 0 0 .495-7.468 5.99 5.99 0 0 0-1.925 3.547 5.975 5.975 0 0 1-2.133-1.001A3.75 3.75 0 0 0 12 18Z" />
    </svg>
);

const RotateCwIcon = ({ className = 'w-5 h-5' }: { className?: string }) => (
    <svg className={className} fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0 3.181 3.183a8.25 8.25 0 0 0 13.803-3.7M4.031 9.865a8.25 8.25 0 0 1 13.803-3.7l3.181 3.182" />
    </svg>
);

const ChevronLeftIcon = ({ className = 'w-5 h-5' }: { className?: string }) => (
    <svg className={className} fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 19.5 8.25 12l7.5-7.5" />
    </svg>
);

const ChevronRightIcon = ({ className = 'w-5 h-5' }: { className?: string }) => (
    <svg className={className} fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" d="m8.25 4.5 7.5 7.5-7.5 7.5" />
    </svg>
);

const TargetIcon = ({ className = 'w-5 h-5' }: { className?: string }) => (
    <svg className={className} fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
        <circle cx="12" cy="12" r="10" />
        <circle cx="12" cy="12" r="6" />
        <circle cx="12" cy="12" r="2" />
    </svg>
);

const ChartBarIcon = ({ className = 'w-5 h-5' }: { className?: string }) => (
    <svg className={className} fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" d="M3 13.125C3 12.504 3.504 12 4.125 12h2.25c.621 0 1.125.504 1.125 1.125v6.75C7.5 20.496 6.996 21 6.375 21h-2.25A1.125 1.125 0 0 1 3 19.875v-6.75ZM9.75 8.625c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125v11.25c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 0 1-1.125-1.125V8.625ZM16.5 4.125c0-.621.504-1.125 1.125-1.125h2.25C20.496 3 21 3.504 21 4.125v15.75c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 0 1-1.125-1.125V4.125Z" />
    </svg>
);

const TrophyIcon = ({ className = 'w-5 h-5' }: { className?: string }) => (
    <svg className={className} fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 18.75h-9a9.75 9.75 0 1 1 9 0Z" />
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 15.75L12 12m0 0l-1.5 1.5m1.5-1.5L13.5 12m-1.5-1.5L12 9m0 0l1.5-1.5M12 9l-1.5-1.5m0 9l1.5-1.5m-1.5 1.5l-1.5-1.5" />
    </svg>
);

const ClockIcon = ({ className = 'w-5 h-5' }: { className?: string }) => (
    <svg className={className} fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v6h4.5m4.5 0a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
    </svg>
);

const BookOpenIcon = ({ className = 'w-5 h-5' }: { className?: string }) => (
    <svg className={className} fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 6.042A8.967 8.967 0 0 0 6 3.75c-1.052 0-2.062.18-3 .512v14.25A8.987 8.987 0 0 1 6 18c2.305 0 4.408.867 6 2.292m0-14.25a8.966 8.966 0 0 1 6-2.292c1.052 0 2.062.18 3 .512v14.25A8.987 8.987 0 0 0 18 18a8.967 8.967 0 0 0-6 2.292m0-14.25v14.25" />
    </svg>
);

const BoltIcon = ({ className = 'w-5 h-5' }: { className?: string }) => (
    <svg className={className} fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" d="m3.75 13.5 10.5-11.25L12 10.5h8.25L9.75 21.75 12 13.5H3.75Z" />
    </svg>
);

const LockClosedIcon = ({ className = 'w-4 h-4' }: { className?: string }) => (
    <svg className={className} fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 10.5V6.75a4.5 4.5 0 1 0-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 0 0 2.25-2.25v-6.75a2.25 2.25 0 0 0-2.25-2.25H6.75a2.25 2.25 0 0 0-2.25 2.25v6.75a2.25 2.25 0 0 0 2.25 2.25Z" />
    </svg>
);

const PlayIcon = ({ className = 'w-5 h-5' }: { className?: string }) => (
    <svg className={className} fill="currentColor" viewBox="0 0 24 24">
        <path d="M8 5v14l11-7z" />
    </svg>
);

const SparklesIcon = ({ className = 'w-8 h-8' }: { className?: string }) => (
    <svg className={className} fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" d="M9.813 15.904 9 18.75l-.813-2.846a4.5 4.5 0 0 0-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 0 0 3.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 0 0 3.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 0 0-3.09 3.09ZM18.259 8.715 18 9.75l-.259-1.035a3.375 3.375 0 0 0-2.455-2.456L14.25 6l1.036-.259a3.375 3.375 0 0 0 2.455-2.456L18 2.25l.259 1.035a3.375 3.375 0 0 0 2.455 2.456L21.75 6l-1.036.259a3.375 3.375 0 0 0-2.455 2.456ZM16.894 20.567 16.5 21.75l-.394-1.183a2.25 2.25 0 0 0-1.423-1.423L13.5 18.75l1.183-.394a2.25 2.25 0 0 0 1.423-1.423l.394-1.183.394 1.183a2.25 2.25 0 0 0 1.423 1.423l1.183.394-1.183.394a2.25 2.25 0 0 0-1.423 1.423Z" />
    </svg>
);

const CalendarIcon = ({ className = 'w-4 h-4' }: { className?: string }) => (
    <svg className={className} fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" d="M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 0 1 2.25-2.25h13.5A2.25 2.25 0 0 1 21 7.5v11.25m-18 0A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75m-18 0v-7.5A2.25 2.25 0 0 1 5.25 9h13.5A2.25 2.25 0 0 1 21 11.25v7.5" />
    </svg>
);

const TrendingUpIcon = ({ className = 'w-5 h-5' }: { className?: string }) => (
    <svg className={className} fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 18 9 11.25l4.306 4.306a11.95 11.95 0 0 1 5.814-5.518l2.74-1.22m0 0-5.94-2.281m5.94 2.28-2.28 5.941" />
    </svg>
);

const StarIcon = ({ className = 'w-5 h-5' }: { className?: string }) => (
    <svg className={className} fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" d="M11.48 3.499a.562.562 0 0 1 1.04 0l2.125 5.111a.563.563 0 0 0 .475.345l5.518.442c.499.04.701.663.321.988l-4.204 3.602a.563.563 0 0 0-.182.557l1.285 5.385a.562.562 0 0 1-.84.61l-4.725-2.885a.562.562 0 0 0-.586 0L6.982 20.54a.562.562 0 0 1-.84-.61l1.285-5.386a.562.562 0 0 0-.182-.557l-4.204-3.602a.562.562 0 0 1 .321-.988l5.518-.442a.563.563 0 0 0 .475-.345L11.48 3.5Z" />
    </svg>
);

const SparkleIcon = ({ className = 'w-5 h-5' }: { className?: string }) => (
    <svg className={className} fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" d="M9.813 15.904 9 18.75l-.813-2.846a4.5 4.5 0 0 0-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 0 0 3.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 0 0 3.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 0 0-3.09 3.09ZM18.259 8.715 18 9.75l-.259-1.035a3.375 3.375 0 0 0-2.455-2.456L14.25 6l1.036-.259a3.375 3.375 0 0 0 2.455-2.456L18 2.25l.259 1.035a3.375 3.375 0 0 0 2.455 2.456L21.75 6l-1.036.259a3.375 3.375 0 0 0-2.455 2.456Z" />
    </svg>
);

// ── Helper: SVG Ring Donut ──

const DonutRing = ({ value, max, color, label }: { value: number; max: number; color: string; label: string }) => {
    const size = 56;
    const stroke = 5;
    const radius = (size - stroke) / 2;
    const circumference = 2 * Math.PI * radius;
    const pct = Math.min(value / max, 1);

    return (
        <div className="flex flex-col items-center gap-1.5">
            <div className="relative" style={{ width: size, height: size }}>
                <svg width={size} height={size} className="-rotate-90">
                    <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="#f3f4f6" strokeWidth={stroke} />
                    <circle
                        cx={size / 2} cy={size / 2} r={radius}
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
                    <span className="text-[11px] font-bold text-gray-700">{value}</span>
                </div>
            </div>
            <p className="text-[10px] font-bold text-gray-500 uppercase tracking-wider">{label}</p>
        </div>
    );
};

// ── Achievement Badge ──

const AchievementBadge = ({ name, unlocked }: { name: string; unlocked: boolean }) => (
    <div className={`flex flex-col items-center gap-2 p-4 border rounded-2xl transition-all ${
        unlocked
            ? 'bg-amber-50/70 border-amber-200 opacity-100 shadow-xs'
            : 'bg-gray-50 border-gray-100 opacity-60'
    }`}>
        <div className={`w-10 h-10 rounded-full flex items-center justify-center ${
            unlocked ? 'bg-amber-400 text-white' : 'bg-gray-200'
        }`}>
            {unlocked ? (
                <TrophyIcon className="w-5 h-5 text-white" />
            ) : (
                <LockClosedIcon className="w-4 h-4 text-gray-400" />
            )}
        </div>
        <p className={`text-[11px] font-semibold text-center leading-tight ${
            unlocked ? 'text-amber-900' : 'text-gray-500'
        }`}>{name}</p>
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
        const { data: { subscription } } = supabase.auth.onAuthStateChange(() => {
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
    const {
        todayKey,
        yesterdayKey,
        dayCounts,
        activeDateSet,
        currentStreak,
        bestStreak,
    } = streakSummary;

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
        const cutoffKey = activeTimeFilter === 'week'
            ? addDaysToKey(todayKey, -6)
            : activeTimeFilter === 'month'
                ? addDaysToKey(todayKey, -29)
                : '';
        const scoped = cutoffKey ? events.filter((e) => e.dateKey >= cutoffKey) : events;
        const totalMinutes = scoped.reduce((s, e) => s + e.minutes, 0);
        const testEvents = scoped.filter((e) => e.isTest);
        const totalQuestions = scoped.reduce((s, e) => s + e.questions, 0);
        const scored = testEvents.filter((e) => e.band != null && e.band > 0);
        const avgBand = scored.length > 0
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
    const totalUnlocked = unlockedStreakCount + unlockedPracticeCount + unlockedScoreCount + unlockedSpecialCount;
    const unlockedPct = Math.round((totalUnlocked / 15) * 100);

    const mixTotal = summaryStats.mixMap.reading + summaryStats.mixMap.listening + summaryStats.mixMap.writing + summaryStats.mixMap.speaking;

    return (
        <div className="bg-gray-50 min-h-screen p-6 max-w-5xl mx-auto space-y-6">

            {/* ═══ 2.1 HEADER BAR ═══ */}
            <div className="flex items-center justify-between">
                <div>
                    <h1 className="text-[28px] font-extrabold text-gray-900">Streaks</h1>
                    <p className="text-sm text-gray-500 mt-0.5">Your IELTS journey at a glance</p>
                </div>
                <button
                    onClick={loadActivity}
                    disabled={isRefreshing}
                    title="Refresh streak data"
                    className="p-2 text-gray-400 hover:text-gray-600 transition-colors cursor-pointer disabled:opacity-50"
                >
                    <RotateCwIcon className={`w-5 h-5 ${isRefreshing ? 'animate-spin' : ''}`} />
                </button>
            </div>

            {/* ═══ 2.2 HERO STREAK CARD & CALENDAR ═══ */}
            <div className="rounded-3xl bg-white border border-gray-100 p-8 shadow-sm space-y-6 text-center">

                {/* Main Streak Display */}
                <div className="flex flex-col items-center gap-3">
                    <div className="relative">
                        <div className="w-20 h-20 rounded-full bg-gradient-to-br from-orange-400 to-red-500 flex items-center justify-center shadow-lg shadow-orange-500/25">
                            <span className="text-3xl font-bold text-white">{currentStreak}</span>
                        </div>
                        <div className="absolute -bottom-1 -right-1 w-8 h-8 rounded-full bg-orange-100 border-2 border-white flex items-center justify-center">
                            <FireIcon className="w-4 h-4 text-orange-500" />
                        </div>
                    </div>
                    <div>
                        <p className="text-[28px] font-bold text-orange-500">{currentStreak} day streak!</p>
                        <p className="text-sm text-gray-500 mt-1">
                            {currentStreak > 0
                                ? activeDateSet.has(todayKey)
                                    ? 'Awesome work today! Your flame is burning strong.'
                                    : 'Practice today to extend your active streak!'
                                : 'Start your streak today — every great journey begins with day 1.'}
                        </p>
                    </div>
                </div>

                {/* Weekly Progress Tracker Pills */}
                <div className="flex justify-center gap-3">
                    {weekDays.map((day, i) => {
                        const key = currentWeekKeys[i];
                        const isActive = activeDateSet.has(key);
                        const isToday = key === todayKey;
                        return (
                            <div
                                key={i}
                                title={key}
                                className={`w-10 h-10 rounded-full flex items-center justify-center text-[12px] font-bold transition-colors ${
                                    isActive
                                        ? isToday
                                            ? 'bg-orange-500 text-white ring-2 ring-red-500 ring-offset-2'
                                            : 'bg-orange-500 text-white shadow-sm'
                                        : isToday
                                            ? 'border-2 border-dashed border-red-500 text-red-500 bg-red-50/50'
                                            : 'bg-gray-200 text-gray-500'
                                }`}
                            >
                                {day}
                            </div>
                        );
                    })}
                </div>
                <div>
                    <span className={`inline-block px-5 py-1.5 rounded-full font-semibold text-xs uppercase tracking-wider ${
                        activeDateSet.has(todayKey)
                            ? 'bg-orange-100 text-orange-700'
                            : 'bg-gray-100 text-gray-700'
                    }`}>
                        {activeDateSet.has(todayKey) ? 'Today Complete' : 'Keep Going'}
                    </span>
                </div>

                {/* KPI Stat Cards Row */}
                <div className="grid grid-cols-3 gap-4">
                    <div className="bg-amber-50/60 border border-amber-100 rounded-2xl p-4 text-center">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-orange-400 flex items-center justify-center gap-1">
                            <FireIcon className="w-3 h-3" /> MONTH
                        </p>
                        <p className="text-3xl font-bold text-gray-900 mt-1">{monthDays}</p>
                        <p className="text-[11px] text-gray-500 mt-0.5">days practiced</p>
                    </div>
                    <div className="bg-yellow-50/60 border border-yellow-100 rounded-2xl p-4 text-center">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-yellow-500 flex items-center justify-center gap-1">
                            <TrophyIcon className="w-3 h-3" /> BEST
                        </p>
                        <p className="text-3xl font-bold text-gray-900 mt-1">{bestStreak}</p>
                        <p className="text-[11px] text-gray-500 mt-0.5">longest streak</p>
                    </div>
                    <div className="bg-blue-50/60 border border-blue-100 rounded-2xl p-4 text-center">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-blue-400 flex items-center justify-center gap-1">
                            ❄️ FREEZE
                        </p>
                        <p className="text-3xl font-bold text-gray-900 mt-1">{freezesLeft}</p>
                        <p className="text-[11px] text-gray-500 mt-0.5">freezes left</p>
                    </div>
                </div>

                {/* Calendar Month View */}
                <div className="space-y-3 pt-2">
                    {/* Month Bar */}
                    <div className="flex items-center justify-center gap-4">
                        <button
                            type="button"
                            onClick={() => setViewMonth(new Date(viewYear, viewMonthIdx - 1, 1))}
                            className="p-1 text-gray-400 hover:text-gray-600 cursor-pointer"
                            title="Previous month"
                        >
                            <ChevronLeftIcon className="w-5 h-5" />
                        </button>
                        <div className="flex items-center gap-2">
                            <CalendarIcon className="w-4 h-4 text-gray-400" />
                            <span className="text-sm font-semibold text-gray-900">{monthLabel}</span>
                        </div>
                        <button
                            type="button"
                            onClick={() => setViewMonth(new Date(viewYear, viewMonthIdx + 1, 1))}
                            className="p-1 text-gray-400 hover:text-gray-600 cursor-pointer"
                            title="Next month"
                        >
                            <ChevronRightIcon className="w-5 h-5" />
                        </button>
                    </div>

                    {/* Day Header Grid */}
                    <div className="grid grid-cols-7 gap-1 text-center">
                        {['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'].map((d) => (
                            <div key={d} className="text-[10px] font-bold text-gray-400 uppercase py-1">{d}</div>
                        ))}
                    </div>

                    {/* Date Grid */}
                    <div className="grid grid-cols-7 gap-1 text-center">
                        {Array.from({ length: firstWeekday }).map((_, idx) => (
                            <div key={`empty-${idx}`} />
                        ))}
                        {calendarDays.map((day) => {
                            const key = `${monthPrefix}-${String(day).padStart(2, '0')}`;
                            const count = dayCounts.get(key) || 0;
                            const isFrozen = frozenDates.includes(key);
                            const isToday = key === todayKey;
                            let cellCls = 'text-gray-700';
                            if (count >= 3) {
                                cellCls = 'bg-orange-500 text-white font-bold shadow-xs';
                            } else if (count === 2) {
                                cellCls = 'bg-orange-400 text-white font-semibold';
                            } else if (count === 1) {
                                cellCls = 'bg-orange-100 text-orange-800 font-semibold border border-orange-200';
                            } else if (isFrozen) {
                                cellCls = 'bg-blue-100 text-blue-700 font-semibold border border-blue-200';
                            } else if (isToday) {
                                cellCls = 'border-2 border-dashed border-red-500 text-red-500 font-bold bg-red-50/50';
                            }
                            if (isToday && (count > 0 || isFrozen)) {
                                cellCls += ' ring-2 ring-red-500 ring-offset-1';
                            }
                            return (
                                <div
                                    key={day}
                                    title={count > 0 ? `${key}: ${count} activit${count === 1 ? 'y' : 'ies'}` : isFrozen ? `${key}: Streak freeze` : key}
                                    className={`py-1.5 text-sm rounded-lg transition-colors ${cellCls}`}
                                >
                                    {day}
                                </div>
                            );
                        })}
                    </div>
                </div>

                {/* Streak Freeze Button */}
                <button
                    type="button"
                    onClick={handleUseFreeze}
                    disabled={freezesLeft <= 0 || activeDateSet.has(yesterdayKey) || activeDateSet.size === 0}
                    className="inline-flex items-center gap-2 px-6 py-2 rounded-full border border-blue-200 bg-blue-50/40 text-blue-600 text-sm font-medium hover:bg-blue-50 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                    ❄️ Use Streak Freeze ({freezesLeft} left)
                </button>

                {/* Footer Divider + Expandable 180-Day Heatmap */}
                <div>
                    <button
                        type="button"
                        onClick={() => setShowHeatmap((s) => !s)}
                        className="w-full flex items-center justify-between pt-2 border-t border-gray-100 cursor-pointer hover:opacity-80 transition-opacity"
                    >
                        <p className="text-xs text-gray-400 font-medium">
                            Activity · last 180 days ({active180Days} active day{active180Days === 1 ? '' : 's'})
                        </p>
                        <ChevronRightIcon className={`w-4 h-4 text-gray-400 transition-transform ${showHeatmap ? 'rotate-90' : ''}`} />
                    </button>
                    {showHeatmap && (
                        <div className="mt-4 pt-3 border-t border-gray-100 text-left">
                            <div className="grid grid-cols-18 sm:grid-cols-30 gap-1" style={{ gridTemplateColumns: 'repeat(30, minmax(0, 1fr))' }}>
                                {heatmap180.map((cell) => {
                                    const bg = cell.count >= 3
                                        ? 'bg-orange-500'
                                        : cell.count === 2
                                            ? 'bg-orange-400'
                                            : cell.count === 1
                                                ? 'bg-orange-200'
                                                : frozenDates.includes(cell.key)
                                                    ? 'bg-blue-200'
                                                    : 'bg-gray-100';
                                    return (
                                        <div
                                            key={cell.key}
                                            title={`${cell.key}: ${cell.count} activit${cell.count === 1 ? 'y' : 'ies'}`}
                                            className={`aspect-square rounded-[3px] ${bg}`}
                                        />
                                    );
                                })}
                            </div>
                            <div className="flex items-center justify-end gap-1.5 mt-2 text-[10px] text-gray-400">
                                <span>Less</span>
                                <span className="w-2.5 h-2.5 rounded-[2px] bg-gray-100 inline-block" />
                                <span className="w-2.5 h-2.5 rounded-[2px] bg-orange-200 inline-block" />
                                <span className="w-2.5 h-2.5 rounded-[2px] bg-orange-400 inline-block" />
                                <span className="w-2.5 h-2.5 rounded-[2px] bg-orange-500 inline-block" />
                                <span>More</span>
                            </div>
                        </div>
                    )}
                </div>
            </div>

            {/* ═══ 2.3 ROW 2: DAILY GOALS & TODAY'S ACTIVITY ═══ */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">

                {/* Daily Goals */}
                <div className="bg-white rounded-3xl border border-gray-100 p-6 shadow-sm">
                    <div className="flex items-center justify-between mb-5">
                        <div>
                            <div className="flex items-center gap-2">
                                <TargetIcon className="w-4 h-4 text-gray-500" />
                                <h3 className="text-sm font-bold text-gray-900">Daily Goals</h3>
                            </div>
                            <p className="text-[11px] text-gray-400 mt-0.5">Resets at midnight</p>
                        </div>
                        <button className="text-gray-300 hover:text-gray-500 transition-colors">
                            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M10.5 6h9.75M10.5 6a1.5 1.5 0 1 1-3 0m3 0a1.5 1.5 0 1 0-3 0M3.75 6H7.5m3 12h9.75m-9.75 0a1.5 1.5 0 0 1-3 0m3 0a1.5 1.5 0 0 0-3 0m-3.75 0H7.5m9-6h3.75m-3.75 0a1.5 1.5 0 0 1-3 0m3 0a1.5 1.5 0 0 0-3 0m-9.75 0h9.75" />
                            </svg>
                        </button>
                    </div>
                    <div className="flex items-center justify-around">
                        <DonutRing value={todayMinutes} max={30} color="#f43f5e" label="MINUTES" />
                        <DonutRing value={todayQuestions} max={20} color="#3b82f6" label="QUESTIONS" />
                        <DonutRing value={todayTasks} max={3} color="#22c55e" label="TASKS" />
                    </div>
                </div>

                {/* Today's Activity */}
                <div className="bg-white rounded-3xl border border-gray-100 p-6 shadow-sm text-center flex flex-col">
                    <div className="flex items-center justify-center gap-2 mb-5">
                        <ChartBarIcon className="w-4 h-4 text-gray-500" />
                        <h3 className="text-sm font-bold text-gray-900">Today's Activity</h3>
                    </div>
                    <div className="flex-1 flex flex-col items-center justify-center gap-3">
                        <SparklesIcon className={`w-12 h-12 ${todayEvents.length > 0 ? 'text-orange-400' : 'text-gray-300'}`} />
                        {todayEvents.length > 0 ? (
                            <div>
                                <p className="text-sm font-bold text-gray-800">
                                    {todayEvents.length} session{todayEvents.length === 1 ? '' : 's'} completed today
                                </p>
                                <p className="text-[12px] text-gray-500 mt-1">
                                    {todayMinutes}m practiced · {todayQuestions} questions logged 🔥
                                </p>
                            </div>
                        ) : (
                            <div>
                                <p className="text-sm font-bold text-gray-700">No activity yet today</p>
                                <p className="text-[12px] text-gray-400 mt-1">Start practicing now to keep that flame alive 🔥</p>
                            </div>
                        )}
                    </div>
                    <button className="mt-4 w-full py-2.5 rounded-full bg-red-600 hover:bg-red-700 text-white font-semibold text-sm shadow-sm transition-colors flex items-center justify-center gap-2">
                        Start Practicing <PlayIcon className="w-4 h-4" />
                    </button>
                </div>
            </div>

            {/* ═══ 2.4 ROW 3: SCORE TREND ═══ */}
            <div className="bg-white rounded-3xl border border-gray-100 p-6 shadow-sm">
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 mb-6">
                    <div>
                        <div className="flex items-center gap-2">
                            <TrendingUpIcon className="w-4 h-4 text-gray-500" />
                            <h3 className="text-sm font-bold text-gray-900">Score Trend</h3>
                        </div>
                        <p className="text-[11px] text-gray-400 mt-0.5">Band progression</p>
                    </div>
                    <div className="flex bg-gray-100 rounded-full p-1">
                        {scoreFilters.map((f) => (
                            <button
                                key={f.key}
                                onClick={() => setActiveScoreFilter(f.key)}
                                className={`px-3 py-1 rounded-full text-[12px] font-semibold transition-all ${
                                    activeScoreFilter === f.key
                                        ? 'bg-red-600 text-white shadow-sm'
                                        : 'text-gray-500 hover:text-gray-700'
                                }`}
                            >
                                {f.label}
                            </button>
                        ))}
                    </div>
                </div>
                {scoreTrendPoints.length >= 2 ? (
                    <div className="w-full pt-2">
                        <svg viewBox="0 0 600 180" className="w-full h-44 overflow-visible">
                            {[9, 7, 5, 3].map((b) => {
                                const y = 20 + (1 - b / 9) * 130;
                                return (
                                    <g key={b}>
                                        <line x1="36" y1={y} x2="580" y2={y} stroke="#f3f4f6" strokeDasharray="3 3" />
                                        <text x="26" y={y + 3} textAnchor="end" fontSize="10" fill="#9ca3af">{b}</text>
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
                                        <polyline fill="none" stroke="#dc2626" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" points={poly} />
                                        {coords.map((c) => (
                                            <g key={c.p.id}>
                                                <circle cx={c.x} cy={c.y} r="4.5" fill="#dc2626" stroke="#ffffff" strokeWidth="2">
                                                    <title>{`${c.p.dateKey} (${c.p.module}): Band ${(c.p.band || 0).toFixed(1)}`}</title>
                                                </circle>
                                                <text x={c.x} y="168" textAnchor="middle" fontSize="9" fill="#9ca3af">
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
                    <div className="flex flex-col items-center justify-center py-10">
                        <div className="w-14 h-14 rounded-full bg-gray-100 flex items-center justify-center mb-3">
                            <TrendingUpIcon className="w-6 h-6 text-gray-300" />
                        </div>
                        <p className="text-sm font-bold text-gray-600">Not enough data yet</p>
                        <p className="text-[12px] text-gray-400 mt-1">Complete at least 2 tests to see your trend.</p>
                    </div>
                )}
            </div>

            {/* ═══ 2.5 ROW 4: SUMMARY & PRACTICE MIX ═══ */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">

                {/* Summary */}
                <div className="bg-white rounded-3xl border border-gray-100 p-6 shadow-sm">
                    <div className="flex items-center justify-between mb-5">
                        <div>
                            <div className="flex items-center gap-2">
                                <ChartBarIcon className="w-4 h-4 text-gray-500" />
                                <h3 className="text-sm font-bold text-gray-900">Summary</h3>
                            </div>
                            <p className="text-[11px] text-gray-400 mt-0.5">At-a-glance totals</p>
                        </div>
                        <div className="flex bg-gray-100 rounded-full p-0.5">
                            {timeFilters.map((f) => (
                                <button
                                    key={f.key}
                                    onClick={() => setActiveTimeFilter(f.key)}
                                    className={`px-3 py-1 rounded-full text-[11px] font-semibold transition-all ${
                                        activeTimeFilter === f.key
                                            ? 'bg-white text-gray-900 shadow-sm'
                                            : 'text-gray-500 hover:text-gray-700'
                                    }`}
                                >
                                    {f.label}
                                </button>
                            ))}
                        </div>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                        <div className="bg-blue-50/60 border border-blue-100 rounded-2xl p-4 text-center">
                            <ClockIcon className="w-5 h-5 text-blue-500 mx-auto mb-1" />
                            <p className="text-2xl font-bold text-gray-900">{summaryStats.totalMinutes}m</p>
                            <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">Practice Time</p>
                        </div>
                        <div className="bg-yellow-50/60 border border-yellow-100 rounded-2xl p-4 text-center">
                            <TrophyIcon className="w-5 h-5 text-yellow-500 mx-auto mb-1" />
                            <p className="text-2xl font-bold text-gray-900">{summaryStats.testsCount}</p>
                            <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">Tests Completed</p>
                        </div>
                        <div className="bg-purple-50/60 border border-purple-100 rounded-2xl p-4 text-center">
                            <BookOpenIcon className="w-5 h-5 text-purple-500 mx-auto mb-1" />
                            <p className="text-2xl font-bold text-gray-900">{summaryStats.totalQuestions}</p>
                            <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">Questions</p>
                        </div>
                        <div className="bg-green-50/60 border border-green-100 rounded-2xl p-4 text-center">
                            <TargetIcon className="w-5 h-5 text-green-500 mx-auto mb-1" />
                            <p className="text-2xl font-bold text-gray-900">{summaryStats.avgBand}</p>
                            <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">Avg Band</p>
                        </div>
                    </div>
                </div>

                {/* Practice Mix */}
                <div className="bg-white rounded-3xl border border-gray-100 p-6 shadow-sm text-center flex flex-col">
                    <div className="flex items-center justify-center gap-2 mb-5">
                        <svg className="w-4 h-4 text-gray-500" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M10.5 6a7.5 7.5 0 1 0 7.5 7.5h-7.5V6Z" />
                            <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 10.5H21A7.5 7.5 0 0 0 13.5 3v7.5Z" />
                        </svg>
                        <h3 className="text-sm font-bold text-gray-900">Practice Mix</h3>
                    </div>
                    <p className="text-[11px] text-gray-400 mb-4">Time per module</p>
                    {mixTotal > 0 ? (
                        <div className="flex-1 flex flex-col justify-center space-y-3 text-left">
                            {([
                                { key: 'reading', label: 'Reading', color: 'bg-blue-500' },
                                { key: 'listening', label: 'Listening', color: 'bg-amber-500' },
                                { key: 'writing', label: 'Writing', color: 'bg-emerald-500' },
                                { key: 'speaking', label: 'Speaking', color: 'bg-purple-500' },
                            ] as const).map((m) => {
                                const mins = summaryStats.mixMap[m.key];
                                const pct = mixTotal > 0 ? Math.round((mins / mixTotal) * 100) : 0;
                                return (
                                    <div key={m.key}>
                                        <div className="flex justify-between text-xs font-medium text-gray-700 mb-1">
                                            <span>{m.label}</span>
                                            <span className="text-gray-500">{mins}m ({pct}%)</span>
                                        </div>
                                        <div className="h-2 rounded-full bg-gray-100 overflow-hidden">
                                            <div className={`h-full rounded-full ${m.color}`} style={{ width: `${pct}%` }} />
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    ) : (
                        <div className="flex-1 flex flex-col items-center justify-center gap-3">
                            <div className="w-14 h-14 rounded-full bg-gray-100 flex items-center justify-center">
                                <svg className="w-6 h-6 text-gray-300" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M10.5 6a7.5 7.5 0 1 0 7.5 7.5h-7.5V6Z" />
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 10.5H21A7.5 7.5 0 0 0 13.5 3v7.5Z" />
                                </svg>
                            </div>
                            <div>
                                <p className="text-sm font-bold text-gray-600">No data yet</p>
                                <p className="text-[12px] text-gray-400 mt-1">Complete tests to see your mix.</p>
                            </div>
                        </div>
                    )}
                </div>
            </div>

            {/* ═══ 2.6 ROW 5: ACHIEVEMENTS ═══ */}
            <div className="bg-white rounded-3xl border border-gray-100 p-6 shadow-sm space-y-6">
                <div className="flex items-center justify-between">
                    <div>
                        <div className="flex items-center gap-2">
                            <span className="text-lg">🎖️</span>
                            <h3 className="text-sm font-bold text-gray-900">Achievements</h3>
                        </div>
                        <p className="text-[11px] text-gray-400 mt-0.5">{totalUnlocked}/15 unlocked</p>
                    </div>
                    <span className="px-3 py-1 rounded-full bg-amber-100 text-amber-700 text-[11px] font-bold">{unlockedPct}%</span>
                </div>

                {/* 🔥 STREAK */}
                <div>
                    <p className="text-[11px] font-bold text-gray-500 uppercase tracking-wider mb-3">🔥 STREAK {unlockedStreakCount}/5</p>
                    <div className="grid grid-cols-5 gap-3">
                        {streakBadges.map((b) => (
                            <AchievementBadge key={b.name} name={b.name} unlocked={b.unlocked} />
                        ))}
                    </div>
                </div>

                {/* 📝 PRACTICE */}
                <div>
                    <p className="text-[11px] font-bold text-gray-500 uppercase tracking-wider mb-3">📝 PRACTICE {unlockedPracticeCount}/5</p>
                    <div className="grid grid-cols-5 gap-3">
                        {practiceBadges.map((b) => (
                            <AchievementBadge key={b.name} name={b.name} unlocked={b.unlocked} />
                        ))}
                    </div>
                </div>

                {/* ⭐ SCORE */}
                <div>
                    <p className="text-[11px] font-bold text-gray-500 uppercase tracking-wider mb-3">⭐ SCORE {unlockedScoreCount}/3</p>
                    <div className="grid grid-cols-3 gap-3">
                        {scoreBadges.map((b) => (
                            <AchievementBadge key={b.name} name={b.name} unlocked={b.unlocked} />
                        ))}
                    </div>
                </div>

                {/* 🎪 SPECIAL */}
                <div>
                    <p className="text-[11px] font-bold text-gray-500 uppercase tracking-wider mb-3">🎪 SPECIAL {unlockedSpecialCount}/2</p>
                    <div className="grid grid-cols-2 gap-3">
                        {specialBadges.map((b) => (
                            <AchievementBadge key={b.name} name={b.name} unlocked={b.unlocked} />
                        ))}
                    </div>
                </div>
            </div>
        </div>
    );
};

export default StreaksView;
