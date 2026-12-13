import React, { useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
    Flame,
    Zap,
    X,
    PlayCircle,
    Calendar,
    BookOpen,
    Mic,
    Headphones,
    PenTool,
    Target,
    Clock,
    Compass,
    Sparkles,
    Users,
    ArrowRight,
    Check,
} from 'lucide-react';
import DashboardTopHeader from './DashboardTopHeader';
import { supabase } from '../supabaseClient';
import { StudyPlanOnboardingWizard } from './study-plan/StudyPlanOnboardingWizard';
import { API_BASE_URL } from '@/src/config/api';
import {
    getWorkspaceHeaders,
    getWorkspaceQueryParams,
    useWorkspace,
} from '@/workspaceContext';
import {
    addDaysToKey,
    fetchAllStudentActivity,
    parseLocalIsoDate,
    subscribeToActivityUpdates,
    toLocalDateKey,
} from '@/services/streakService';
import {
    STUDY_SPRING,
    StudyAmbientField,
    StudyGlassCard,
    StudySquircle,
    type StudySquircleTone,
} from './shared/StudyGlassPrimitives';

interface OverviewMetrics {
    user_email: string;
    overall_band: number | null;
    skills: {
        reading: number | null;
        listening: number | null;
        writing: number | null;
        speaking: number | null;
    };
    day_streak: number;
    practice_time_7d_min: number;
    practice_time_total_min: number;
    total_xp: number;
    questions_answered: number;
    accuracy_rate: number | null;
    todays_tasks: any[];
    consistency: Array<{
        day_number: number;
        date: string;
        is_today: boolean;
        status: 'completed' | 'partial' | 'missed' | 'no_activity';
    }>;
    mihu_guidance: {
        headline: string;
        body: string;
        weak_module: string;
    };
}

interface OverviewProps {
    userEmail: string;
    onNavigate: (view: string) => void;
}

export const Overview: React.FC<OverviewProps> = ({ userEmail, onNavigate }) => {
    const { activeWorkspace } = useWorkspace();
    const [metrics, setMetrics] = useState<OverviewMetrics | null>(null);
    const [isLoading, setIsLoading] = useState(true);

    // Tour state
    const [tourDismissed, setTourDismissed] = useState(() => {
        try {
            return localStorage.getItem('dashboard_tour_dismissed') === 'true';
        } catch {
            return false;
        }
    });
    const [isTourModalOpen, setIsTourModalOpen] = useState(false);

    // Diagnostic Wizard Modal State
    const [isDiagnosticModalOpen, setIsDiagnosticModalOpen] = useState(false);

    // Suggest Feature Modal & Upvotes State
    const [isFeatureModalOpen, setIsFeatureModalOpen] = useState(false);
    const [newFeatureTitle, setNewFeatureTitle] = useState('');
    const [newFeatureDesc, setNewFeatureDesc] = useState('');
    const [features, setFeatures] = useState([
        { id: 1, text: 'Explanations for reading and listening answers', count: 36, userUpvoted: false },
        { id: 2, text: 'Remove glitches and add an active hotline number', count: 6, userUpvoted: false },
        { id: 3, text: 'Remove bugs and glitches', count: 4, userUpvoted: false },
    ]);

    // Load Telemetry from Backend Unified Endpoint + Local/Supabase Activity Aggregator
    const loadMetrics = useCallback(async () => {
        try {
            setIsLoading(true);
            const { data: { session } } = await supabase.auth.getSession();
            const token = session?.access_token;
            const tzOffset = new Date().getTimezoneOffset();

            const [backendRes, activityRes] = await Promise.allSettled([
                fetch(`${API_BASE_URL}/api/overview/metrics?tz_offset_minutes=${tzOffset}&${getWorkspaceQueryParams()}`, {
                    headers: {
                        ...getWorkspaceHeaders(),
                        ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
                    },
                }),
                fetchAllStudentActivity(),
            ]);

            const localAct = activityRes.status === 'fulfilled' ? activityRes.value : null;
            const localSum = localAct?.summary;

            let backendData: OverviewMetrics | null = null;
            if (backendRes.status === 'fulfilled' && backendRes.value.ok) {
                backendData = await backendRes.value.json();
            }

            const mergedActiveDates = new Set<string>(localSum?.activeDateSet || []);
            if (backendData && Array.isArray((backendData as any).activity_dates)) {
                for (const dStr of (backendData as any).activity_dates) {
                    if (dStr) mergedActiveDates.add(dStr);
                }
            }

            const todayKey = localSum?.todayKey || toLocalDateKey(new Date()) || '';
            // Recompute local 14-day consistency grid and merged day_streak
            const buildConsistency = () => {
                const cells: OverviewMetrics['consistency'] = [];
                for (let offset = -13; offset <= 0; offset++) {
                    const dKey = addDaysToKey(todayKey, offset);
                    const dObj = parseLocalIsoDate(dKey) || new Date();
                    const hasAct = mergedActiveDates.has(dKey);
                    cells.push({
                        day_number: dObj.getDate(),
                        date: dKey,
                        is_today: dKey === todayKey,
                        status: hasAct ? 'completed' : offset < 0 ? 'missed' : 'no_activity',
                    });
                }
                return cells;
            };

            let mergedStreak = backendData?.day_streak ?? 0;
            if (localSum) {
                mergedStreak = Math.max(mergedStreak, localSum.currentStreak);
            }

            if (backendData) {
                const backendConsistency = Array.isArray(backendData.consistency) && backendData.consistency.length > 0
                    ? backendData.consistency.map((c) => {
                        const hasAct = c.date ? mergedActiveDates.has(c.date) : false;
                        return hasAct ? { ...c, status: 'completed' as const } : c;
                    })
                    : buildConsistency();

                setMetrics({
                    ...backendData,
                    overall_band: backendData.overall_band ?? localSum?.overallBand ?? null,
                    skills: {
                        reading: backendData.skills?.reading ?? localSum?.latestBandByModule.reading ?? null,
                        listening: backendData.skills?.listening ?? localSum?.latestBandByModule.listening ?? null,
                        writing: backendData.skills?.writing ?? localSum?.latestBandByModule.writing ?? null,
                        speaking: backendData.skills?.speaking ?? localSum?.latestBandByModule.speaking ?? null,
                    },
                    day_streak: mergedStreak,
                    practice_time_7d_min: Math.max(backendData.practice_time_7d_min || 0, localSum?.sevenDayMinutes || 0),
                    practice_time_total_min: Math.max(backendData.practice_time_total_min || 0, localSum?.totalMinutes || 0),
                    total_xp: Math.max(backendData.total_xp || 0, localSum?.totalXp || 0),
                    questions_answered: Math.max(backendData.questions_answered || 0, localSum?.totalQuestions || 0),
                    consistency: backendConsistency,
                });
            } else if (localSum) {
                setMetrics({
                    user_email: localAct?.userEmail || userEmail || '',
                    overall_band: localSum.overallBand,
                    skills: localSum.latestBandByModule,
                    day_streak: localSum.currentStreak,
                    practice_time_7d_min: localSum.sevenDayMinutes,
                    practice_time_total_min: localSum.totalMinutes,
                    total_xp: localSum.totalXp,
                    questions_answered: localSum.totalQuestions,
                    accuracy_rate: null,
                    todays_tasks: [],
                    consistency: buildConsistency(),
                    mihu_guidance: {
                        headline: 'Keep practicing consistently across all four skills',
                        body: 'Complete your diagnostic test or first mock test to unlock personalized AI recommendations.',
                        weak_module: 'speaking',
                    },
                });
            }
        } catch (err) {
            console.error('Failed to load overview metrics:', err);
        } finally {
            setIsLoading(false);
        }
    }, [userEmail]);

    useEffect(() => {
        loadMetrics();
        return subscribeToActivityUpdates(() => {
            loadMetrics();
        });
    }, [loadMetrics]);

    const effectiveEmail = metrics?.user_email || userEmail || '';
    const username = effectiveEmail.split('@')[0] || 'Scholar';

    const getGreeting = () => {
        const hour = new Date().getHours();
        if (hour < 12) return 'GOOD MORNING';
        if (hour < 17) return 'GOOD AFTERNOON';
        return 'GOOD EVENING';
    };

    // Handle dismissing the tour card
    const handleDismissTour = () => {
        setTourDismissed(true);
        try {
            localStorage.setItem('dashboard_tour_dismissed', 'true');
        } catch {
            // ignore
        }
    };

    // Ask Mihu: Navigate to Rayan Chatbot pre-populated with weakness inquiry
    const handleAskMihu = () => {
        const weakMod = metrics?.mihu_guidance?.weak_module || 'speaking';
        const prompt = `Mihu, how can I improve my performance in ${weakMod}?`;
        try {
            sessionStorage.setItem('pending_rayan_prompt', prompt);
            localStorage.setItem('pending_rayan_prompt', prompt);
        } catch {
            // ignore
        }
        onNavigate('ai_ielts_chatbot');
    };

    // Handle Upvoting a Feature
    const handleToggleUpvote = (id: number) => {
        setFeatures(prev => prev.map(f => {
            if (f.id === id) {
                return {
                    ...f,
                    count: f.userUpvoted ? f.count - 1 : f.count + 1,
                    userUpvoted: !f.userUpvoted
                };
            }
            return f;
        }));
    };

    // Handle Submitting a New Feature Suggestion
    const handleAddFeature = (e: React.FormEvent) => {
        e.preventDefault();
        if (!newFeatureTitle.trim()) return;

        const newEntry = {
            id: Date.now(),
            text: newFeatureTitle.trim(),
            count: 1,
            userUpvoted: true
        };

        setFeatures(prev => [newEntry, ...prev]);
        setNewFeatureTitle('');
        setNewFeatureDesc('');
        setIsFeatureModalOpen(false);
    };

    // Route a task to appropriate module
    const handleStartTask = (task: any) => {
        const route = String(task?.action_route || '').toLowerCase();
        const mod = (task?.module || '').toLowerCase();
        if (route.includes('full-mock') || route.includes('full_mock')) {
            onNavigate('full_cambridge_mock');
        } else if (route.includes('spaced')) {
            onNavigate('spaced_repetition');
        } else if (route.includes('speaking-partner') || route.includes('speaking_partner')) {
            onNavigate('ai_speaking_partner');
        } else if (route.includes('rewriter')) {
            onNavigate('ai_rewriter');
        } else if (mod.includes('speak')) {
            onNavigate('speaking_studio');
        } else if (mod.includes('writ')) {
            onNavigate('writing_lab');
        } else if (mod.includes('read')) {
            onNavigate('reading_hub');
        } else if (mod.includes('listen')) {
            onNavigate('listening_engine');
        } else if (mod.includes('gram') || route.includes('part') || route.includes('practice')) {
            onNavigate('part_practice');
        } else {
            onNavigate('study_plan');
        }
    };

    // Route for "Continue learning →"
    const handleContinueLearning = () => {
        const uncompleted = metrics?.todays_tasks?.find(t => !t.is_completed);
        if (uncompleted) {
            handleStartTask(uncompleted);
        } else {
            onNavigate('study_plan');
        }
    };

    const completedTasksCount = metrics?.todays_tasks?.filter(t => t.is_completed).length || 0;
    const totalTasksCount = metrics?.todays_tasks?.length || 0;

    // Consistency Days Grid (Fallback if metrics not yet loaded)
    const consistencyDays = metrics?.consistency || [
        { day_number: 27, is_today: false, status: 'no_activity' },
        { day_number: 28, is_today: false, status: 'no_activity' },
        { day_number: 29, is_today: false, status: 'no_activity' },
        { day_number: 30, is_today: false, status: 'no_activity' },
        { day_number: 31, is_today: false, status: 'no_activity' },
        { day_number: 1, is_today: false, status: 'no_activity' },
        { day_number: 2, is_today: false, status: 'no_activity' },
        { day_number: 3, is_today: false, status: 'no_activity' },
        { day_number: 4, is_today: false, status: 'no_activity' },
        { day_number: 5, is_today: false, status: 'no_activity' },
        { day_number: 6, is_today: false, status: 'completed' },
        { day_number: 7, is_today: false, status: 'completed' },
        { day_number: 8, is_today: false, status: 'missed' },
        { day_number: 9, is_today: true, status: 'no_activity' },
    ];

    // SVG Donut calculation
    const overallBandVal = metrics?.overall_band;
    const donutCircumference = 213.6;
    const donutOffset = overallBandVal != null
        ? Math.max(0, donutCircumference - (donutCircumference * (overallBandVal / 9.0)))
        : donutCircumference;

    const skillBreakdownRows: Array<{
        label: string;
        key: keyof OverviewMetrics['skills'];
        icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
        tone: StudySquircleTone;
        barClass: string;
    }> = [
        { label: 'Reading', key: 'reading', icon: BookOpen, tone: 'sky', barClass: 'bg-sky-400' },
        { label: 'Listening', key: 'listening', icon: Headphones, tone: 'amber', barClass: 'bg-amber-400' },
        { label: 'Writing', key: 'writing', icon: PenTool, tone: 'emerald', barClass: 'bg-emerald-400' },
        { label: 'Speaking', key: 'speaking', icon: Mic, tone: 'slate', barClass: 'bg-slate-300' },
    ];

    return (
        <div className="study-shell w-full min-h-screen p-4 sm:p-6 font-sans">
            <StudyAmbientField />

            <div className="relative z-10 max-w-[1440px] mx-auto space-y-6">
                {/* ═══════════════════════════════════════════
                    1. TOP HEADER BAR
                ═══════════════════════════════════════════ */}
                <DashboardTopHeader userEmail={userEmail} onNavigate={onNavigate} />

                {/* ═══════════════════════════════════════════
                    2. MAIN 2-COLUMN DASHBOARD GRID
                ═══════════════════════════════════════════ */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">

                    {/* ═══════════════════════════════════════════
                        LEFT COLUMN: Main Feed (lg:col-span-8)
                    ═══════════════════════════════════════════ */}
                    <div className="lg:col-span-8 space-y-6 lg:overflow-y-auto lg:max-h-[calc(100vh-128px)] lg:pr-2 study-scrollbar">

                        {/* 1. Header Greeting Area */}
                        <div className="flex items-start justify-between flex-wrap gap-4">
                            <div>
                                <p className="text-amber-400/90 text-[11px] font-semibold tracking-widest uppercase mb-1.5">
                                    {getGreeting()}
                                </p>
                                <h1 className="text-[28px] sm:text-[32px] font-bold text-white leading-tight tracking-tight">
                                    Welcome back, {username}!
                                </h1>
                                <p className="text-zinc-400 text-sm mt-1">
                                    A little practice today. A step closer to your dream score.
                                </p>
                            </div>
                            <motion.button
                                type="button"
                                whileHover={{ y: -1 }}
                                whileTap={{ scale: 0.97 }}
                                transition={STUDY_SPRING}
                                onClick={() => onNavigate('study_plan')}
                                className="study-glass-well hover:border-white/20 flex items-center gap-2 px-4 py-2.5 rounded-[14px] text-zinc-200 text-sm font-medium hover:text-white transition-colors cursor-pointer"
                            >
                                <Calendar className="w-4 h-4 text-amber-400" strokeWidth={1.75} />
                                <span>View study plan</span>
                            </motion.button>
                        </div>

                        {/* Empty Workspace Notice when an Enterprise Coaching Workspace has zero attempts */}
                        {activeWorkspace.type === 'enterprise' && !isLoading && (metrics?.questions_answered ?? 0) === 0 && metrics?.overall_band == null && (
                            <motion.div
                                initial={{ opacity: 0, y: 6 }}
                                animate={{ opacity: 1, y: 0 }}
                                transition={STUDY_SPRING}
                                className="rounded-[18px] border border-amber-500/25 bg-amber-500/[0.08] px-4 py-3 text-xs text-amber-100 flex items-center justify-between gap-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]"
                            >
                                <span>
                                    No attempts in <strong className="text-amber-300">{activeWorkspace.name}</strong> yet — start an exam or drill in this workspace to sync telemetry with your coaching center.
                                </span>
                                <button
                                    type="button"
                                    onClick={() => onNavigate('full_cambridge_mock')}
                                    className="shrink-0 px-3.5 py-1.5 rounded-[10px] bg-[#F59E0B] text-[#090A0E] font-bold hover:bg-amber-400 transition-colors cursor-pointer"
                                >
                                    Start Mock
                                </button>
                            </motion.div>
                        )}

                        {/* 2. 4-Card Top Telemetry Bar */}
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
                            {/* Overall Band */}
                            <StudyGlassCard staggerIndex={0} className="p-4 flex flex-col justify-between">
                                <div className="flex items-start justify-between gap-2 mb-3">
                                    <p className="text-zinc-400 text-[13px] font-medium">Overall Band</p>
                                    <StudySquircle tone="amber" size="sm">
                                        <Target className="w-4 h-4" strokeWidth={1.75} />
                                    </StudySquircle>
                                </div>
                                <div>
                                    <p className="text-[26px] font-bold text-white leading-none mb-1.5 tabular-nums tracking-tight">
                                        {metrics?.overall_band != null ? `Band ${metrics.overall_band}` : '—'}
                                    </p>
                                    <p className="text-zinc-500 text-[12px]">
                                        {metrics?.overall_band != null ? 'Current Estimated Band' : 'Take a test to see your score'}
                                    </p>
                                </div>
                            </StudyGlassCard>

                            {/* Day Streak */}
                            <StudyGlassCard staggerIndex={1} className="p-4 flex flex-col justify-between">
                                <div className="flex items-start justify-between gap-2 mb-3">
                                    <p className="text-zinc-400 text-[13px] font-medium">Day Streak</p>
                                    <StudySquircle tone="amber" size="sm">
                                        <Flame className="w-4 h-4" strokeWidth={1.75} />
                                    </StudySquircle>
                                </div>
                                <div>
                                    <p className="text-[26px] font-bold text-white leading-none mb-1.5 tabular-nums tracking-tight">
                                        {metrics?.day_streak ?? 0}{' '}
                                        <span className="text-[13px] font-normal text-zinc-400">days</span>
                                    </p>
                                    <p className="text-zinc-500 text-[12px]">
                                        {metrics?.day_streak ? 'Keep the momentum going' : 'Start your streak today'}
                                    </p>
                                </div>
                            </StudyGlassCard>

                            {/* Practice Time */}
                            <StudyGlassCard staggerIndex={2} className="p-4 flex flex-col justify-between">
                                <div className="flex items-start justify-between gap-2 mb-2">
                                    <div>
                                        <p className="text-zinc-400 text-[13px] font-medium">Practice time</p>
                                        <p className="text-[11px] text-emerald-400 font-medium mt-0.5">Last 7 days</p>
                                    </div>
                                    <StudySquircle tone="emerald" size="sm">
                                        <Clock className="w-4 h-4" strokeWidth={1.75} />
                                    </StudySquircle>
                                </div>
                                <div>
                                    <p className="text-[26px] font-bold text-white leading-none mb-2.5 tabular-nums tracking-tight">
                                        {metrics?.practice_time_7d_min ?? 0}{' '}
                                        <span className="text-[13px] font-normal text-zinc-400">min</span>
                                    </p>
                                    <div className="border-t border-white/[0.07] pt-2 flex items-center justify-between">
                                        <span className="text-zinc-500 text-[11px]">Total tracked</span>
                                        <span className="text-zinc-300 text-[11px] font-medium tabular-nums">
                                            {metrics?.practice_time_total_min ?? 0} min
                                        </span>
                                    </div>
                                </div>
                            </StudyGlassCard>

                            {/* Total Experience */}
                            <StudyGlassCard staggerIndex={3} className="p-4 flex flex-col justify-between">
                                <div className="flex items-start justify-between gap-2 mb-3">
                                    <p className="text-zinc-400 text-[13px] font-medium">Total experience</p>
                                    <StudySquircle tone="slate" size="sm">
                                        <Zap className="w-4 h-4" strokeWidth={1.75} />
                                    </StudySquircle>
                                </div>
                                <div>
                                    <p className="text-[26px] font-bold text-white leading-none mb-1.5 tabular-nums tracking-tight">
                                        {metrics?.total_xp ?? 0} <span className="text-[14px] font-semibold text-amber-400">XP</span>
                                    </p>
                                    <p className="text-zinc-500 text-[12px]">Every effort adds up</p>
                                </div>
                            </StudyGlassCard>
                        </div>

                        {/* 3. Video Walkthrough Tour Card */}
                        <AnimatePresence>
                            {!tourDismissed && (
                                <motion.div
                                    initial={{ opacity: 0, y: 10 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    exit={{ opacity: 0, height: 0, marginTop: 0 }}
                                    transition={STUDY_SPRING}
                                >
                                    <StudyGlassCard className="p-5 flex flex-col sm:flex-row gap-5 relative">
                                        <button
                                            type="button"
                                            onClick={handleDismissTour}
                                            className="absolute top-4 right-4 text-zinc-400 hover:text-white p-1 rounded-[10px] hover:bg-white/[0.06] transition-colors cursor-pointer"
                                            title="Dismiss tour"
                                        >
                                            <X className="w-4 h-4" strokeWidth={1.75} />
                                        </button>

                                        {/* Video Thumbnail */}
                                        <div
                                            onClick={() => setIsTourModalOpen(true)}
                                            className="w-full sm:w-[184px] shrink-0 cursor-pointer group"
                                        >
                                            <div className="study-glass-well relative rounded-[14px] overflow-hidden aspect-video">
                                                <div className="absolute inset-0 bg-gradient-to-br from-amber-500/10 via-transparent to-slate-400/10" />
                                                <div className="absolute inset-0 flex items-center justify-center">
                                                    <div className="w-11 h-11 rounded-full bg-[#FAFAFA] text-[#090A0E] group-hover:scale-105 flex items-center justify-center transition-transform shadow-lg">
                                                        <PlayCircle className="w-6 h-6" strokeWidth={1.75} />
                                                    </div>
                                                </div>
                                                <div className="absolute bottom-2 right-2 bg-black/75 border border-white/10 text-zinc-100 text-[10px] font-semibold px-2 py-0.5 rounded-[6px] tabular-nums">
                                                    5:38
                                                </div>
                                            </div>
                                        </div>

                                        {/* Content */}
                                        <div className="flex-1 flex flex-col justify-center pr-6">
                                            <div className="inline-flex items-center gap-1.5 bg-amber-500/12 border border-amber-500/25 text-amber-300 text-[11px] font-semibold uppercase tracking-wider px-2.5 py-1 rounded-full w-fit mb-2.5">
                                                <Compass className="w-3.5 h-3.5" strokeWidth={1.75} />
                                                <span>NEW HERE?</span>
                                            </div>
                                            <h3 className="text-lg font-bold text-white mb-1">
                                                Take the 5-minute IELTSly dashboard tour
                                            </h3>
                                            <p className="text-zinc-400 text-[13px] mb-4 leading-relaxed">
                                                Learn the diagnostic test, content library, and every feature in one quick walkthrough.
                                            </p>
                                            <div className="flex items-center gap-4 flex-wrap">
                                                <motion.button
                                                    type="button"
                                                    whileTap={{ scale: 0.97 }}
                                                    transition={STUDY_SPRING}
                                                    onClick={() => setIsTourModalOpen(true)}
                                                    className="bg-[#FAFAFA] hover:bg-white text-[#090A0E] text-xs sm:text-sm font-semibold px-5 py-2.5 rounded-full transition-colors flex items-center gap-2 cursor-pointer shadow-sm"
                                                >
                                                    <PlayCircle className="w-4 h-4" strokeWidth={1.75} />
                                                    Watch the tour
                                                </motion.button>
                                                <button
                                                    type="button"
                                                    onClick={() => onNavigate('free_content_library')}
                                                    className="text-amber-400 hover:text-amber-300 text-xs sm:text-sm font-semibold hover:underline cursor-pointer transition-colors"
                                                >
                                                    See all 10 tutorials →
                                                </button>
                                            </div>
                                        </div>
                                    </StudyGlassCard>
                                </motion.div>
                            )}
                        </AnimatePresence>

                        {/* 4. Your Next Chapter Banner */}
                        <StudyGlassCard staggerIndex={4} className="overflow-hidden relative">
                            <div
                                className="pointer-events-none absolute inset-0 opacity-70"
                                style={{
                                    background:
                                        'radial-gradient(420px circle at 85% 35%, rgba(245, 158, 11, 0.10), transparent 68%)',
                                }}
                            />
                            <div className="hidden sm:flex absolute right-6 top-1/2 -translate-y-1/2 items-center justify-center opacity-35 pointer-events-none">
                                <div className="w-44 h-44 rounded-full border border-amber-500/20 flex items-center justify-center">
                                    <div className="w-28 h-28 rounded-full border border-white/10 flex items-center justify-center bg-white/[0.02]">
                                        <Sparkles className="w-10 h-10 text-amber-400" strokeWidth={1.5} />
                                    </div>
                                </div>
                            </div>

                            <div className="relative z-10 p-7 sm:p-8 max-w-lg">
                                <p className="text-amber-400 text-[11px] font-bold tracking-widest uppercase mb-2.5">
                                    YOUR NEXT CHAPTER
                                </p>
                                <h2 className="text-[28px] sm:text-[32px] font-extrabold text-white leading-tight mb-3 tracking-tight">
                                    Big dreams.<br />Small daily steps.
                                </h2>
                                <p className="text-zinc-400 text-[13px] mb-5 leading-relaxed">
                                    Your next band starts with today&apos;s practice. Let&apos;s make it count, together.
                                </p>
                                <motion.button
                                    type="button"
                                    whileHover={{ y: -1 }}
                                    whileTap={{ scale: 0.97 }}
                                    transition={STUDY_SPRING}
                                    onClick={handleContinueLearning}
                                    className="bg-[#FAFAFA] hover:bg-white text-[#090A0E] text-sm font-semibold px-6 py-2.5 rounded-full transition-colors shadow-sm inline-flex items-center gap-2 cursor-pointer"
                                >
                                    <span>Continue learning</span>
                                    <ArrowRight className="w-4 h-4" strokeWidth={2} />
                                </motion.button>
                            </div>
                        </StudyGlassCard>

                        {/* 5. Practice Skills Grid */}
                        <div>
                            <div className="flex items-center justify-between mb-4">
                                <div>
                                    <h3 className="text-lg font-bold text-white tracking-tight">Make time for your skills</h3>
                                    <p className="text-zinc-400 text-[13px]">Four skills. One step closer to your goal.</p>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => onNavigate('part_practice')}
                                    className="text-amber-400 hover:text-amber-300 text-sm font-semibold hover:underline cursor-pointer transition-colors"
                                >
                                    All tests →
                                </button>
                            </div>

                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
                                {[
                                    { key: 'reading_hub', module: 'reading', label: 'Reading', icon: BookOpen, tone: 'sky' as StudySquircleTone },
                                    { key: 'listening_engine', module: 'listening', label: 'Listening', icon: Headphones, tone: 'amber' as StudySquircleTone },
                                    { key: 'writing_lab', module: 'writing', label: 'Writing', icon: PenTool, tone: 'emerald' as StudySquircleTone },
                                    { key: 'speaking_studio', module: 'speaking', label: 'Speaking', icon: Mic, tone: 'slate' as StudySquircleTone },
                                ].map((skill, idx) => {
                                    const Icon = skill.icon;
                                    const score = metrics?.skills?.[skill.module as keyof typeof metrics.skills];
                                    const scoreText = score != null ? `Band ${score}` : 'No score yet';

                                    return (
                                        <StudyGlassCard
                                            key={skill.key}
                                            interactive
                                            staggerIndex={idx}
                                            onClick={() => onNavigate(skill.key)}
                                            className="p-4 flex flex-col justify-between"
                                        >
                                            <div>
                                                <StudySquircle tone={skill.tone} size="md" className="mb-3.5">
                                                    <Icon className="w-4 h-4" strokeWidth={1.75} />
                                                </StudySquircle>
                                                <h4 className="text-[14px] font-bold text-white mb-0.5">{skill.label}</h4>
                                                <p className="text-[12px] text-zinc-400 mb-3 tabular-nums">{scoreText}</p>
                                            </div>
                                            <span className="text-[12px] font-semibold text-amber-400 inline-flex items-center gap-1 mt-auto">
                                                Practice →
                                            </span>
                                        </StudyGlassCard>
                                    );
                                })}
                            </div>
                        </div>

                        {/* 6. Today's Tasks */}
                        <div>
                            <div className="flex items-center justify-between mb-4">
                                <div>
                                    <h3 className="text-lg font-bold text-white tracking-tight">Today&apos;s Tasks</h3>
                                    <p className="text-zinc-400 text-[13px] tabular-nums">
                                        Your tasks for today ({completedTasksCount}/{totalTasksCount} completed)
                                    </p>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => onNavigate('study_plan')}
                                    className="text-amber-400 hover:text-amber-300 text-sm font-semibold hover:underline cursor-pointer transition-colors"
                                >
                                    View plan →
                                </button>
                            </div>

                            {metrics?.todays_tasks && metrics.todays_tasks.length > 0 ? (
                                <div className="space-y-3">
                                    {metrics.todays_tasks.map((task: any, idx: number) => {
                                        const mod = (task.module || '').toLowerCase();
                                        const isSpeak = mod.includes('speak');
                                        const isWrite = mod.includes('writ');
                                        const isRead = mod.includes('read');

                                        const IconComponent = isSpeak ? Mic : isWrite ? PenTool : isRead ? BookOpen : Headphones;
                                        const tone: StudySquircleTone = isSpeak ? 'slate' : isWrite ? 'emerald' : isRead ? 'sky' : 'amber';

                                        return (
                                            <StudyGlassCard
                                                key={task.id || idx}
                                                staggerIndex={idx}
                                                className="p-4 flex items-center justify-between gap-4"
                                            >
                                                <div className="flex items-center gap-3.5 min-w-0">
                                                    <StudySquircle tone={tone} size="md">
                                                        <IconComponent className="w-4 h-4" strokeWidth={1.75} />
                                                    </StudySquircle>
                                                    <div className="min-w-0">
                                                        <p className="text-[14px] font-semibold text-white truncate">{task.title}</p>
                                                        <p className="text-[12px] text-zinc-400 flex items-center gap-1.5 capitalize tabular-nums">
                                                            {task.module || 'IELTS'} · {task.estimated_minutes || 30} min
                                                        </p>
                                                    </div>
                                                </div>
                                                {task.is_completed ? (
                                                    <span className="px-3.5 py-1.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-semibold inline-flex items-center gap-1.5 shrink-0">
                                                        <Check className="w-3.5 h-3.5" strokeWidth={2} />
                                                        Completed
                                                    </span>
                                                ) : (
                                                    <motion.button
                                                        type="button"
                                                        whileTap={{ scale: 0.96 }}
                                                        transition={STUDY_SPRING}
                                                        onClick={() => handleStartTask(task)}
                                                        className="bg-[#FAFAFA] hover:bg-white text-[#090A0E] text-[12px] sm:text-[13px] font-semibold px-4 py-2 rounded-full transition-colors flex items-center gap-1.5 shrink-0 cursor-pointer"
                                                    >
                                                        <span>Start</span>
                                                        <span className="text-amber-600 font-bold tabular-nums">+20 XP</span>
                                                        <ArrowRight className="w-3.5 h-3.5" strokeWidth={2} />
                                                    </motion.button>
                                                )}
                                            </StudyGlassCard>
                                        );
                                    })}
                                </div>
                            ) : (
                                <StudyGlassCard className="p-6 text-center space-y-3">
                                    <p className="text-zinc-300 text-sm font-medium">
                                        All caught up! Check your Study Plan for upcoming missions.
                                    </p>
                                    <button
                                        type="button"
                                        onClick={() => onNavigate('study_plan')}
                                        className="study-glass-well inline-flex items-center gap-2 px-5 py-2 rounded-[14px] text-amber-400 hover:text-amber-300 hover:border-amber-500/30 text-xs font-semibold transition-colors cursor-pointer"
                                    >
                                        Go to Study Plan →
                                    </button>
                                </StudyGlassCard>
                            )}
                        </div>

                        {/* 7. Guidance from Mihu */}
                        <StudyGlassCard className="p-5">
                            <div className="flex items-center gap-3 mb-4">
                                <StudySquircle tone="amber" size="md">
                                    <Sparkles className="w-4 h-4" strokeWidth={1.75} />
                                </StudySquircle>
                                <div>
                                    <h3 className="text-[15px] font-bold text-white">A little guidance from Mihu</h3>
                                    <p className="text-[11px] text-zinc-400">Personalized insights powered by AI</p>
                                </div>
                            </div>

                            <div className="study-glass-well rounded-[14px] p-4 space-y-2 mb-4">
                                <p className="text-[14px] font-semibold text-white">
                                    {metrics?.mihu_guidance?.headline || 'Keep practicing consistently across all four skills'}
                                </p>
                                <p className="text-[13px] text-zinc-400 leading-relaxed">
                                    {metrics?.mihu_guidance?.body || 'Complete your diagnostic test or first mock test to unlock personalized AI recommendations.'}
                                </p>
                                <p className="text-[12px] text-amber-400/90 font-medium">
                                    Among the top 19% of learners globally
                                </p>
                            </div>

                            <div className="flex items-center justify-between pt-1">
                                <p className="text-[11px] text-zinc-500">Insights updated daily based on your performance</p>
                                <button
                                    type="button"
                                    onClick={handleAskMihu}
                                    className="text-amber-400 hover:text-amber-300 text-[13px] font-semibold hover:underline cursor-pointer transition-colors"
                                >
                                    Ask Mihu →
                                </button>
                            </div>
                        </StudyGlassCard>

                        {/* 8. Suggest a Feature */}
                        <StudyGlassCard className="p-5">
                            <div className="mb-4">
                                <h3 className="text-base font-bold text-white">Suggest a feature</h3>
                                <p className="text-zinc-400 text-[13px]">Share ideas and see what others are asking for</p>
                            </div>

                            <div className="space-y-2 mb-4">
                                {features.map((f) => (
                                    <div
                                        key={f.id}
                                        className="study-glass-well flex items-center justify-between rounded-[14px] px-4 py-3"
                                    >
                                        <p className="text-[13px] text-zinc-200 flex-1 mr-3">{f.text}</p>
                                        <motion.button
                                            type="button"
                                            whileTap={{ scale: 0.94 }}
                                            transition={STUDY_SPRING}
                                            onClick={() => handleToggleUpvote(f.id)}
                                            className={`flex items-center gap-1.5 px-3 py-1 rounded-[10px] text-[11px] transition-colors cursor-pointer tabular-nums ${
                                                f.userUpvoted
                                                    ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40 font-semibold'
                                                    : 'text-zinc-400 hover:text-white bg-white/[0.04] border border-white/[0.07]'
                                            }`}
                                        >
                                            <Users className="w-3 h-3" strokeWidth={1.75} />
                                            <span>{f.count} interested</span>
                                        </motion.button>
                                    </div>
                                ))}
                            </div>

                            <div className="flex items-center gap-4">
                                <button
                                    type="button"
                                    onClick={() => setIsFeatureModalOpen(true)}
                                    className="study-glass-well hover:border-white/20 text-[13px] font-semibold text-zinc-200 hover:text-white px-4 py-2 rounded-[12px] transition-colors cursor-pointer"
                                >
                                    + Suggest a feature
                                </button>
                                <button
                                    type="button"
                                    onClick={() => onNavigate('feedback')}
                                    className="text-amber-400 hover:text-amber-300 text-[13px] font-semibold hover:underline cursor-pointer transition-colors"
                                >
                                    See all →
                                </button>
                            </div>
                        </StudyGlassCard>

                    </div>

                    {/* ═══════════════════════════════════════════
                        RIGHT COLUMN: Progress & Consistency Sidebar (lg:col-span-4)
                    ═══════════════════════════════════════════ */}
                    <div className="lg:col-span-4 space-y-6 lg:overflow-y-auto lg:max-h-[calc(100vh-128px)] lg:pl-1 study-scrollbar">

                        {/* "Your progress" Frosted Card with Spring-Animated Skill Bars */}
                        <StudyGlassCard staggerIndex={1} className="p-5">
                            <div className="mb-4">
                                <h3 className="text-[15px] font-bold text-white">Your progress</h3>
                                <p className="text-[11px] text-zinc-400">Small steps. Measurable progress.</p>
                            </div>

                            {/* Donut Chart */}
                            <div className="study-glass-well rounded-[14px] p-3.5 flex items-center gap-4 mb-5">
                                <div className="relative w-20 h-20 shrink-0">
                                    <svg className="w-20 h-20 -rotate-90" viewBox="0 0 80 80">
                                        <circle cx="40" cy="40" r="34" fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="6" />
                                        <motion.circle
                                            cx="40"
                                            cy="40"
                                            r="34"
                                            fill="none"
                                            stroke="#F59E0B"
                                            strokeWidth="6"
                                            strokeDasharray={donutCircumference}
                                            initial={{ strokeDashoffset: donutCircumference }}
                                            animate={{ strokeDashoffset: donutOffset }}
                                            transition={{ type: 'spring', stiffness: 120, damping: 22 }}
                                            strokeLinecap="round"
                                        />
                                    </svg>
                                    <div className="absolute inset-0 flex flex-col items-center justify-center">
                                        <span className="text-[18px] font-bold text-white leading-none tabular-nums">
                                            {overallBandVal != null ? overallBandVal : '—'}
                                        </span>
                                        <span className="text-[9px] text-zinc-400 mt-0.5 tabular-nums">out of 9.0</span>
                                    </div>
                                </div>
                                <div>
                                    <p className="text-[13px] font-semibold text-zinc-200">Overall Band</p>
                                    <p className="text-[11px] text-zinc-400 mt-0.5">
                                        {overallBandVal != null ? 'Current Estimated Band' : 'Take a test to see your band score'}
                                    </p>
                                </div>
                            </div>

                            {/* Spring-Animated Skill Breakdown Bars */}
                            <div className="space-y-3.5">
                                {skillBreakdownRows.map((skill, idx) => {
                                    const Icon = skill.icon;
                                    const val = metrics?.skills?.[skill.key];
                                    const pct = val != null ? Math.min(100, Math.max(8, (val / 9) * 100)) : 0;
                                    return (
                                        <div key={skill.key} className="space-y-1.5">
                                            <div className="flex items-center justify-between">
                                                <div className="flex items-center gap-2.5">
                                                    <StudySquircle tone={skill.tone} size="sm" className="w-7 h-7 rounded-[9px]">
                                                        <Icon className="w-3.5 h-3.5" strokeWidth={1.75} />
                                                    </StudySquircle>
                                                    <span className="text-[13px] text-zinc-200 font-medium">{skill.label}</span>
                                                </div>
                                                <span className="text-[13px] text-white font-semibold tabular-nums">
                                                    {val != null ? `Band ${val}` : '—'}
                                                </span>
                                            </div>
                                            <div className="study-glass-well h-1.5 rounded-full overflow-hidden">
                                                <motion.div
                                                    className={`h-full rounded-full ${skill.barClass}`}
                                                    initial={{ width: 0 }}
                                                    animate={{ width: `${pct}%` }}
                                                    transition={{ ...STUDY_SPRING, delay: 0.08 + idx * 0.05 }}
                                                />
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>

                            {/* Footer Stats */}
                            <div className="grid grid-cols-2 gap-3 mt-5 pt-4 border-t border-white/[0.07]">
                                <div className="study-glass-well rounded-[12px] p-3">
                                    <p className="text-[20px] font-bold text-white leading-none tabular-nums">
                                        {metrics?.questions_answered ?? 0}
                                    </p>
                                    <p className="text-[11px] text-zinc-400 mt-1">Questions answered</p>
                                </div>
                                <div className="study-glass-well rounded-[12px] p-3">
                                    <p className="text-[20px] font-bold text-white leading-none tabular-nums">
                                        {metrics?.accuracy_rate != null ? `${metrics.accuracy_rate}%` : '—'}
                                    </p>
                                    <p className="text-[11px] text-zinc-400 mt-1">Accuracy rate</p>
                                </div>
                            </div>

                            <button
                                type="button"
                                onClick={() => onNavigate('my_reports')}
                                className="text-amber-400 hover:text-amber-300 text-[13px] font-semibold hover:underline mt-4 block cursor-pointer transition-colors"
                            >
                                Explore your reports →
                            </button>
                        </StudyGlassCard>

                        {/* "Your consistency" CARD */}
                        <StudyGlassCard staggerIndex={2} className="p-5">
                            <div className="mb-4">
                                <h3 className="text-[15px] font-bold text-white">Your consistency</h3>
                                <p className="text-[11px] text-zinc-400">Your last 14 days of practice.</p>
                            </div>

                            {/* 7x2 Grid */}
                            <div className="grid grid-cols-7 gap-2 mb-4">
                                {consistencyDays.map((item, i) => {
                                    let styleClass = 'study-glass-well text-zinc-500';
                                    if (item.status === 'completed') {
                                        styleClass = 'bg-emerald-500/18 text-emerald-300 border border-emerald-500/40';
                                    } else if (item.status === 'partial') {
                                        styleClass = 'bg-amber-500/20 text-amber-300 border border-amber-500/40';
                                    } else if (item.status === 'missed') {
                                        styleClass = 'bg-rose-500/12 text-rose-300/90 border border-rose-500/25';
                                    }

                                    const todayClass = item.is_today
                                        ? 'ring-2 ring-amber-400/80 border-amber-400 text-white font-bold'
                                        : '';

                                    return (
                                        <div
                                            key={i}
                                            title={`${item.date || 'Day ' + item.day_number}: ${item.status}`}
                                            className={`aspect-square rounded-[10px] flex items-center justify-center text-[12px] font-medium tabular-nums transition-all ${styleClass} ${todayClass}`}
                                        >
                                            {item.day_number}
                                        </div>
                                    );
                                })}
                            </div>

                            {/* Legend */}
                            <div className="flex items-center gap-3 text-[10px] text-zinc-400 flex-wrap">
                                <div className="flex items-center gap-1.5">
                                    <div className="w-2 h-2 rounded-full bg-emerald-400" />
                                    <span>Completed</span>
                                </div>
                                <div className="flex items-center gap-1.5">
                                    <div className="w-2 h-2 rounded-full bg-[#F59E0B]" />
                                    <span>Partial</span>
                                </div>
                                <div className="flex items-center gap-1.5">
                                    <div className="w-2 h-2 rounded-full bg-rose-400" />
                                    <span>Missed</span>
                                </div>
                                <div className="flex items-center gap-1.5">
                                    <div className="w-2 h-2 rounded-full bg-zinc-600" />
                                    <span>No activity</span>
                                </div>
                            </div>
                        </StudyGlassCard>

                        {/* Diagnostic Test CTA Card */}
                        <StudyGlassCard staggerIndex={3} className="p-5 relative overflow-hidden">
                            <div
                                className="pointer-events-none absolute inset-0"
                                style={{
                                    background:
                                        'radial-gradient(240px circle at 10% 0%, rgba(245, 158, 11, 0.10), transparent 70%)',
                                }}
                            />
                            <div className="relative z-10">
                                <div className="flex items-center gap-3 mb-3">
                                    <StudySquircle tone="amber" size="md">
                                        <Target className="w-4 h-4" strokeWidth={1.75} />
                                    </StudySquircle>
                                    <div>
                                        <h4 className="text-[14px] font-bold text-white">Diagnostic Test</h4>
                                        <p className="text-[11px] text-zinc-400">10-min comprehensive audit</p>
                                    </div>
                                </div>
                                <p className="text-[12px] text-zinc-300 mb-4 leading-relaxed">
                                    Pinpoint your exact IELTS band score across Reading, Listening, Writing, and Speaking in 10 minutes.
                                </p>
                                <motion.button
                                    type="button"
                                    whileTap={{ scale: 0.97 }}
                                    transition={STUDY_SPRING}
                                    onClick={() => setIsDiagnosticModalOpen(true)}
                                    className="w-full py-2.5 rounded-[14px] bg-[#FAFAFA] hover:bg-white text-[#090A0E] text-[13px] font-semibold transition-colors shadow-sm cursor-pointer"
                                >
                                    Take Diagnostic Test →
                                </motion.button>
                            </div>
                        </StudyGlassCard>

                    </div>

                </div>
            </div>

            {/* ═══════════════════════════════════════════
                INTERACTIVE MODALS
            ═══════════════════════════════════════════ */}

            {/* 1. Walkthrough Tour Modal */}
            <AnimatePresence>
                {isTourModalOpen && (
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#090A0E]/80 backdrop-blur-md"
                        onClick={() => setIsTourModalOpen(false)}
                    >
                        <motion.div
                            initial={{ opacity: 0, scale: 0.96, y: 12 }}
                            animate={{ opacity: 1, scale: 1, y: 0 }}
                            exit={{ opacity: 0, scale: 0.96, y: 12 }}
                            transition={STUDY_SPRING}
                            onClick={(e) => e.stopPropagation()}
                            className="study-glass-floating relative w-full max-w-3xl rounded-[22px] overflow-hidden"
                        >
                            <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.08]">
                                <div className="flex items-center gap-2.5">
                                    <StudySquircle tone="amber" size="sm">
                                        <Compass className="w-4 h-4" strokeWidth={1.75} />
                                    </StudySquircle>
                                    <h3 className="text-base font-bold text-white">5-Minute IELTSly Dashboard Tour</h3>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setIsTourModalOpen(false)}
                                    className="text-zinc-400 hover:text-white p-1.5 rounded-[10px] hover:bg-white/[0.06] transition-colors cursor-pointer"
                                >
                                    <X className="w-5 h-5" strokeWidth={1.75} />
                                </button>
                            </div>
                            <div className="aspect-video w-full bg-black">
                                <iframe
                                    className="w-full h-full"
                                    src="https://www.youtube.com/embed/dQw4w9WgXcQ?autoplay=1"
                                    title="IELTSly Dashboard Tour"
                                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                                    allowFullScreen
                                />
                            </div>
                            <div className="p-4 bg-black/30 flex items-center justify-between">
                                <p className="text-xs text-zinc-400">
                                    Master the diagnostic test, content library, and study plan tools in 5 minutes.
                                </p>
                                <button
                                    type="button"
                                    onClick={() => setIsTourModalOpen(false)}
                                    className="px-4 py-1.5 rounded-[10px] bg-[#FAFAFA] hover:bg-white text-xs font-semibold text-[#090A0E] transition-colors cursor-pointer"
                                >
                                    Close Tour
                                </button>
                            </div>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* 2. Suggest a Feature Modal */}
            <AnimatePresence>
                {isFeatureModalOpen && (
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#090A0E]/80 backdrop-blur-md"
                        onClick={() => setIsFeatureModalOpen(false)}
                    >
                        <motion.div
                            initial={{ opacity: 0, scale: 0.96, y: 12 }}
                            animate={{ opacity: 1, scale: 1, y: 0 }}
                            exit={{ opacity: 0, scale: 0.96, y: 12 }}
                            transition={STUDY_SPRING}
                            onClick={(e) => e.stopPropagation()}
                            className="study-glass-floating relative w-full max-w-md rounded-[22px] overflow-hidden p-6"
                        >
                            <div className="flex items-center justify-between mb-4">
                                <h3 className="text-lg font-bold text-white">Suggest a Feature</h3>
                                <button
                                    type="button"
                                    onClick={() => setIsFeatureModalOpen(false)}
                                    className="text-zinc-400 hover:text-white p-1.5 rounded-[10px] hover:bg-white/[0.06] transition-colors cursor-pointer"
                                >
                                    <X className="w-5 h-5" strokeWidth={1.75} />
                                </button>
                            </div>
                            <form onSubmit={handleAddFeature} className="space-y-4">
                                <div>
                                    <label className="block text-xs font-semibold text-zinc-300 mb-1.5">Feature Title</label>
                                    <input
                                        type="text"
                                        required
                                        value={newFeatureTitle}
                                        onChange={(e) => setNewFeatureTitle(e.target.value)}
                                        placeholder="e.g. Band 8+ Vocabulary Flashcard Deck"
                                        className="study-glass-well w-full px-3.5 py-2.5 rounded-[14px] text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-amber-500/50"
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs font-semibold text-zinc-300 mb-1.5">Details &amp; Rationale (Optional)</label>
                                    <textarea
                                        rows={3}
                                        value={newFeatureDesc}
                                        onChange={(e) => setNewFeatureDesc(e.target.value)}
                                        placeholder="Explain how this feature will help your IELTS preparation..."
                                        className="study-glass-well w-full px-3.5 py-2.5 rounded-[14px] text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-amber-500/50 resize-none"
                                    />
                                </div>
                                <div className="flex items-center justify-end gap-3 pt-2">
                                    <button
                                        type="button"
                                        onClick={() => setIsFeatureModalOpen(false)}
                                        className="study-glass-well px-4 py-2 rounded-[12px] text-xs font-semibold text-zinc-300 hover:text-white transition-colors cursor-pointer"
                                    >
                                        Cancel
                                    </button>
                                    <button
                                        type="submit"
                                        className="px-5 py-2 rounded-[12px] bg-[#FAFAFA] hover:bg-white text-xs font-semibold text-[#090A0E] transition-colors shadow-sm cursor-pointer"
                                    >
                                        Submit Idea
                                    </button>
                                </div>
                            </form>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* 3. Take Diagnostic Test Wizard Modal */}
            <AnimatePresence>
                {isDiagnosticModalOpen && (
                    <StudyPlanOnboardingWizard
                        onPlanCreated={() => {
                            setIsDiagnosticModalOpen(false);
                            loadMetrics();
                        }}
                        onCancel={() => setIsDiagnosticModalOpen(false)}
                        initialValues={{
                            current_band: metrics?.overall_band || 6.0,
                            target_band: 7.5,
                            duration_weeks: 4,
                            daily_minutes: 45,
                            exam_type: 'academic',
                            weak_areas: metrics?.mihu_guidance?.weak_module ? [metrics.mihu_guidance.weak_module] : ['Writing', 'Speaking']
                        }}
                    />
                )}
            </AnimatePresence>

        </div>
    );
};

export default Overview;
