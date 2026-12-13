import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { motion } from 'framer-motion';
import {
    Flame,
    Zap,
    Trophy,
    Award,
    Medal,
    Crown,
    RefreshCw,
    Users,
    Sparkles,
} from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';
import { API_BASE_URL, parseApiError } from '@/src/config/api';
import {
    getWorkspaceHeaders,
    getWorkspaceQueryParams,
    useWorkspace,
    WORKSPACES_UPDATED_EVENT,
} from '@/workspaceContext';
import { subscribeToActivityUpdates } from '@/services/streakService';
import {
    EngagementAmbientField,
    EngagementGlassCard,
    EngagementSquircle,
    ENGAGEMENT_TAB_SPRING,
    type EngagementSquircleTone,
} from './shared/EngagementGlassPrimitives';

interface LeaderboardEntry {
    rank: number;
    user_id: string;
    name: string;
    initials: string;
    avg_band: number;
    total_attempts: number;
    xp: number;
    streak: number;
    best_streak: number;
    is_current_user: boolean;
}

interface LeaderboardResponse {
    workspace_scope: 'personal' | 'enterprise';
    org_id: string | null;
    org_name: string | null;
    learner_count: number;
    active_learner_count: number;
    entries: LeaderboardEntry[];
    current_user: LeaderboardEntry | null;
}

type FilterTab = 'band' | 'streaks' | 'weekly_xp';

const TIERS = [
    { label: 'Bronze', range: 'Band 0.0 – 5.4', min: 0, max: 5.5, tone: 'bronze' as EngagementSquircleTone },
    { label: 'Silver', range: 'Band 5.5 – 6.4', min: 5.5, max: 6.5, tone: 'silver' as EngagementSquircleTone },
    { label: 'Gold', range: 'Band 6.5 – 7.4', min: 6.5, max: 7.5, tone: 'gold' as EngagementSquircleTone },
    { label: 'Platinum', range: 'Band 7.5 – 8.4', min: 7.5, max: 8.5, tone: 'neutral' as EngagementSquircleTone },
    { label: 'Diamond', range: 'Band 8.5 – 9.0', min: 8.5, max: 9.5, tone: 'amber' as EngagementSquircleTone },
];

const SCOPE_TABS: { id: FilterTab; label: string; icon: React.ReactNode }[] = [
    { id: 'band', label: 'Band League', icon: <Trophy className="w-3.5 h-3.5" strokeWidth={1.75} /> },
    { id: 'streaks', label: 'Streaks', icon: <Flame className="w-3.5 h-3.5" strokeWidth={1.75} /> },
    { id: 'weekly_xp', label: 'XP Leaders', icon: <Zap className="w-3.5 h-3.5" strokeWidth={1.75} /> },
];

interface LeaderboardViewProps {
    userEmail?: string;
}

const LeaderboardView: React.FC<LeaderboardViewProps> = ({ userEmail }) => {
    const { activeWorkspace } = useWorkspace();
    const [activeTab, setActiveTab] = useState<FilterTab>('band');
    const [data, setData] = useState<LeaderboardResponse | null>(null);
    const [loading, setLoading] = useState<boolean>(true);
    const [error, setError] = useState<string | null>(null);

    const loadLeaderboard = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const { data: { session } } = await supabase.auth.getSession();
            if (!session?.access_token) {
                setData(null);
                setError('Sign in to view live leaderboard rankings.');
                return;
            }
            const tzOffset = new Date().getTimezoneOffset();
            const res = await fetch(
                `${API_BASE_URL}/api/overview/leaderboard?tz_offset_minutes=${tzOffset}&${getWorkspaceQueryParams()}`,
                {
                    headers: {
                        ...getWorkspaceHeaders(),
                        Authorization: `Bearer ${session.access_token}`,
                    },
                }
            );
            if (!res.ok) {
                const parsed = await parseApiError(res, 'Failed to load leaderboard');
                throw new Error(parsed.message);
            }
            const json: LeaderboardResponse = await res.json();
            setData(json);
        } catch (err: any) {
            setError(err?.message || 'Unable to load leaderboard right now.');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        loadLeaderboard();
        const onWs = () => loadLeaderboard();
        window.addEventListener(WORKSPACES_UPDATED_EVENT, onWs);
        const unsubAct = subscribeToActivityUpdates(loadLeaderboard);
        return () => {
            window.removeEventListener(WORKSPACES_UPDATED_EVENT, onWs);
            unsubAct();
        };
    }, [loadLeaderboard]);

    const sortedEntries = useMemo(() => {
        const list = [...(data?.entries || [])];
        if (activeTab === 'streaks') {
            list.sort((a, b) => (b.streak - a.streak) || (b.best_streak - a.best_streak) || (b.xp - a.xp));
        } else if (activeTab === 'weekly_xp') {
            list.sort((a, b) => (b.xp - a.xp) || (b.avg_band - a.avg_band) || (b.streak - a.streak));
        } else {
            list.sort((a, b) => (b.avg_band - a.avg_band) || (b.xp - a.xp) || (b.streak - a.streak));
        }
        return list.map((item, idx) => ({ ...item, rank: idx + 1 }));
    }, [data, activeTab]);

    const me = useMemo(() => {
        const found = sortedEntries.find((e) => e.is_current_user);
        if (found) return found;
        const prefix = (userEmail || 'ST').split('@')[0].slice(0, 2).toUpperCase() || 'ST';
        return {
            rank: 1,
            user_id: 'self',
            name: `${userEmail?.split('@')[0] || 'You'} (You)`,
            initials: prefix,
            avg_band: 0,
            total_attempts: 0,
            xp: 0,
            streak: 0,
            best_streak: 0,
            is_current_user: true,
        };
    }, [sortedEntries, userEmail]);

    const currentTier = useMemo(() => {
        const band = me.avg_band || 0;
        return TIERS.find((t) => band >= t.min && band < t.max) || TIERS[0];
    }, [me.avg_band]);

    const scopeLabel =
        data?.workspace_scope === 'enterprise'
            ? `${data.org_name || activeWorkspace.name} · Cohort Rankings`
            : 'Personal Sandbox · Global Platform Rankings';

    const topThree = useMemo(() => sortedEntries.slice(0, 3), [sortedEntries]);
    const xpMilestoneStep = 500;
    const xpIntoMilestone = me.xp % xpMilestoneStep;
    const xpProgressPct = me.xp > 0 ? Math.max(8, Math.round((xpIntoMilestone / xpMilestoneStep) * 100)) : 6;
    const xpNextTarget = (Math.floor(me.xp / xpMilestoneStep) + 1) * xpMilestoneStep;

    const podiumCardConfig = (rank: number) => {
        if (rank === 1) {
            return {
                rim: 'border-amber-400/35 shadow-[inset_0_1px_0_rgba(251,191,36,0.28),0_18px_40px_-18px_rgba(245,158,11,0.22)]',
                tone: 'gold' as EngagementSquircleTone,
                icon: <Crown className="w-4 h-4" strokeWidth={1.75} />,
                badgeText: '1st Place',
                accentText: 'text-[#F59E0B]',
            };
        }
        if (rank === 2) {
            return {
                rim: 'border-zinc-300/25 shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_14px_34px_-18px_rgba(0,0,0,0.7)]',
                tone: 'silver' as EngagementSquircleTone,
                icon: <Award className="w-4 h-4" strokeWidth={1.75} />,
                badgeText: '2nd Place',
                accentText: 'text-zinc-200',
            };
        }
        return {
            rim: 'border-amber-600/25 shadow-[inset_0_1px_0_rgba(217,119,6,0.20),0_14px_34px_-18px_rgba(0,0,0,0.7)]',
            tone: 'bronze' as EngagementSquircleTone,
            icon: <Medal className="w-4 h-4" strokeWidth={1.75} />,
            badgeText: '3rd Place',
            accentText: 'text-amber-500',
        };
    };

    const rankBadge = (rank: number) => {
        if (rank === 1) {
            return (
                <EngagementSquircle tone="gold" size="xs" className="tabular-nums text-[11px] font-bold">
                    #1
                </EngagementSquircle>
            );
        }
        if (rank === 2) {
            return (
                <EngagementSquircle tone="silver" size="xs" className="tabular-nums text-[11px] font-bold">
                    #2
                </EngagementSquircle>
            );
        }
        if (rank === 3) {
            return (
                <EngagementSquircle tone="bronze" size="xs" className="tabular-nums text-[11px] font-bold">
                    #3
                </EngagementSquircle>
            );
        }
        return (
            <span className="inline-flex items-center justify-center w-7 h-7 text-xs font-semibold text-zinc-500 tabular-nums">
                #{rank}
            </span>
        );
    };

    const primaryMetricValue = (entry: LeaderboardEntry) => {
        if (activeTab === 'weekly_xp') return `${entry.xp.toLocaleString()} XP`;
        if (activeTab === 'streaks') return `${entry.streak}d`;
        return entry.avg_band > 0 ? entry.avg_band.toFixed(1) : '—';
    };

    const primaryMetricLabel = (entry: LeaderboardEntry) => {
        if (activeTab === 'weekly_xp') return `Band ${entry.avg_band.toFixed(1)}`;
        if (activeTab === 'streaks') return `${entry.xp.toLocaleString()} XP`;
        return 'AVG BAND';
    };

    return (
        <div className="eg-shell flex-1 overflow-y-auto eg-scroll font-sans p-4 sm:p-6 lg:p-8">
            <EngagementAmbientField />

            <div className="relative z-10 max-w-5xl mx-auto space-y-6">
                {/* Header & Morphing Scope Capsule */}
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                    <div>
                        <div className="flex items-center gap-2.5">
                            <EngagementSquircle tone="amber" size="md">
                                <Trophy className="w-4 h-4" strokeWidth={1.75} />
                            </EngagementSquircle>
                            <div>
                                <h1 className="text-2xl font-bold text-zinc-100 tracking-tight">Leaderboard</h1>
                                <p className="text-xs sm:text-sm text-zinc-400 mt-0.5 tabular-nums flex items-center gap-1.5">
                                    <Users className="w-3.5 h-3.5 text-zinc-500" strokeWidth={1.75} />
                                    <span>
                                        {scopeLabel} · {data?.active_learner_count ?? sortedEntries.filter((e) => e.total_attempts > 0).length} active learners
                                    </span>
                                </p>
                            </div>
                        </div>
                    </div>

                    <div className="eg-glass-well inline-flex items-center rounded-full p-1 gap-1" role="tablist" aria-label="Leaderboard scope">
                        {SCOPE_TABS.map((tab) => {
                            const active = activeTab === tab.id;
                            return (
                                <button
                                    key={tab.id}
                                    type="button"
                                    role="tab"
                                    aria-selected={active}
                                    onClick={() => setActiveTab(tab.id)}
                                    className={`relative z-10 px-3.5 py-1.5 rounded-full text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                                        active ? 'text-zinc-100' : 'text-zinc-400 hover:text-zinc-200'
                                    }`}
                                >
                                    {active && (
                                        <motion.span
                                            layoutId="leaderboardScopePill"
                                            transition={ENGAGEMENT_TAB_SPRING}
                                            className="absolute inset-0 rounded-full bg-white/[0.11] border border-white/[0.16] shadow-[inset_0_1px_0_rgba(255,255,255,0.2)] -z-10"
                                        />
                                    )}
                                    <span className={active ? 'text-[#F59E0B]' : ''}>{tab.icon}</span>
                                    <span>{tab.label}</span>
                                </button>
                            );
                        })}
                    </div>
                </div>

                {error && (
                    <EngagementGlassCard className="rounded-[18px] px-4 py-3 border-amber-500/25 flex items-center justify-between gap-3">
                        <span className="text-xs text-zinc-200">{error}</span>
                        <button
                            type="button"
                            onClick={loadLeaderboard}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[10px] bg-[#FAFAFA] hover:bg-zinc-200 text-[#090A0E] text-xs font-semibold transition-colors cursor-pointer shrink-0"
                        >
                            <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.75} />
                            Retry
                        </button>
                    </EngagementGlassCard>
                )}

                {/* Frosted Personal Rank Card (Tier 1 Floating Liquid Glass) */}
                <EngagementGlassCard variant="floating" className="rounded-[22px] p-5 sm:p-6 space-y-5">
                    {activeTab === 'band' && (
                        <div className="flex items-center justify-center gap-3 sm:gap-5 flex-wrap">
                            {TIERS.map((tier) => {
                                const isCurrent = tier.label === currentTier.label;
                                return (
                                    <div key={tier.label} className="flex flex-col items-center gap-1.5">
                                        <EngagementSquircle
                                            tone={isCurrent ? tier.tone : 'neutral'}
                                            size="md"
                                            className={
                                                isCurrent
                                                    ? 'ring-2 ring-[#F59E0B]/40 scale-105 transition-transform'
                                                    : 'opacity-45'
                                            }
                                        >
                                            {tier.label === 'Diamond' ? (
                                                <Crown className="w-4 h-4" strokeWidth={1.75} />
                                            ) : tier.label === 'Platinum' ? (
                                                <Sparkles className="w-4 h-4" strokeWidth={1.75} />
                                            ) : (
                                                <Award className="w-4 h-4" strokeWidth={1.75} />
                                            )}
                                        </EngagementSquircle>
                                        <span className={`text-[10px] tracking-wide uppercase ${isCurrent ? 'text-[#F59E0B] font-bold' : 'text-zinc-500 font-medium'}`}>
                                            {tier.label}
                                        </span>
                                    </div>
                                );
                            })}
                        </div>
                    )}

                    <div className="text-center">
                        <h2 className="text-lg sm:text-xl font-bold text-zinc-100 tracking-tight">
                            {activeTab === 'streaks'
                                ? 'Daily Consistency Standings'
                                : activeTab === 'weekly_xp'
                                ? 'Total Practice XP Standings'
                                : `${currentTier.label} League`}
                        </h2>
                        <p className="text-xs text-zinc-400 mt-1">
                            {activeTab === 'band'
                                ? `${currentTier.range} · Ranked strictly by live evaluated attempts`
                                : activeTab === 'streaks'
                                ? 'Live daily active streaks computed in your local timezone'
                                : 'Earned from completed mock tests, drills, writing, speaking & study plan tasks'}
                        </p>
                    </div>

                    {/* Personal Rank Metrics */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        <div className="eg-glass-well rounded-[14px] p-3.5 text-center">
                            <p className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">Your Rank</p>
                            <p className="text-2xl font-bold text-[#F59E0B] mt-1 tabular-nums">
                                {me.total_attempts > 0 ? `#${me.rank}` : 'Unranked'}
                            </p>
                        </div>
                        <div className="eg-glass-well rounded-[14px] p-3.5 text-center">
                            <p className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">Avg Band</p>
                            <p className="text-2xl font-bold text-zinc-100 mt-1 tabular-nums">
                                {me.avg_band > 0 ? me.avg_band.toFixed(1) : '—'}
                            </p>
                        </div>
                        <div className="eg-glass-well rounded-[14px] p-3.5 text-center">
                            <p className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">Streak</p>
                            <p className="text-2xl font-bold text-zinc-100 mt-1 inline-flex items-center gap-1.5 justify-center tabular-nums">
                                {me.streak}
                                <Flame className="w-4 h-4 text-[#F59E0B]" strokeWidth={1.75} />
                            </p>
                        </div>
                        <div className="eg-glass-well rounded-[14px] p-3.5 text-center">
                            <p className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">Total XP</p>
                            <p className="text-2xl font-bold text-zinc-100 mt-1 inline-flex items-center gap-1.5 justify-center tabular-nums">
                                {me.xp.toLocaleString()}
                                <Zap className="w-4 h-4 text-[#F59E0B]" strokeWidth={1.75} />
                            </p>
                        </div>
                    </div>

                    {/* Subtle XP Shimmer Bar */}
                    <div className="space-y-1.5 pt-1">
                        <div className="flex items-center justify-between text-[11px] text-zinc-400 tabular-nums">
                            <span className="font-medium text-zinc-300">{me.name}</span>
                            <span>
                                {me.xp.toLocaleString()} / {xpNextTarget.toLocaleString()} XP milestone
                            </span>
                        </div>
                        <div className="eg-glass-well h-2 rounded-full overflow-hidden p-[1px]">
                            <div
                                className="eg-xp-shimmer h-full rounded-full bg-gradient-to-r from-amber-500/80 to-[#F59E0B] transition-all duration-500"
                                style={{ width: `${xpProgressPct}%` }}
                            />
                        </div>
                    </div>
                </EngagementGlassCard>

                {/* Refined Top-3 Podium Bento Cards */}
                {!loading && topThree.length >= 2 && (
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                        {topThree.map((entry, idx) => {
                            const cfg = podiumCardConfig(entry.rank);
                            return (
                                <EngagementGlassCard
                                    key={entry.user_id}
                                    staggerIndex={idx}
                                    interactive
                                    className={`rounded-[22px] p-5 flex flex-col justify-between gap-4 ${cfg.rim} ${
                                        entry.is_current_user ? 'ring-1 ring-[#F59E0B]/40' : ''
                                    }`}
                                >
                                    <div className="flex items-center justify-between gap-3">
                                        <div className="flex items-center gap-2.5">
                                            <EngagementSquircle tone={cfg.tone} size="sm">
                                                {cfg.icon}
                                            </EngagementSquircle>
                                            <div>
                                                <p className={`text-[11px] font-bold uppercase tracking-wider ${cfg.accentText}`}>
                                                    {cfg.badgeText}
                                                </p>
                                                <p className="text-[11px] text-zinc-400 tabular-nums">
                                                    {entry.total_attempts} {entry.total_attempts === 1 ? 'attempt' : 'attempts'}
                                                </p>
                                            </div>
                                        </div>
                                        <div className="w-9 h-9 rounded-full bg-white/[0.08] border border-white/[0.12] flex items-center justify-center text-xs font-bold text-zinc-100 shrink-0">
                                            {entry.initials}
                                        </div>
                                    </div>

                                    <div className="min-w-0">
                                        <p className="text-sm font-semibold text-zinc-100 truncate">
                                            {entry.name}
                                        </p>
                                    </div>

                                    <div className="eg-glass-well rounded-[14px] px-3.5 py-2.5 flex items-center justify-between tabular-nums">
                                        <div>
                                            <p className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">
                                                {primaryMetricLabel(entry)}
                                            </p>
                                            <p className={`text-lg font-bold ${cfg.accentText}`}>
                                                {primaryMetricValue(entry)}
                                            </p>
                                        </div>
                                        <div className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/[0.05] border border-white/[0.08] text-xs font-semibold text-zinc-200">
                                            <Flame className="w-3.5 h-3.5 text-[#F59E0B]" strokeWidth={1.75} />
                                            <span>{entry.streak}d</span>
                                        </div>
                                    </div>
                                </EngagementGlassCard>
                            );
                        })}
                    </div>
                )}

                {/* Sleek Tabular-Nums Rankings Table */}
                <EngagementGlassCard className="rounded-[22px] overflow-hidden divide-y divide-white/[0.06]">
                    {loading ? (
                        <div className="p-10 text-center text-sm text-zinc-400">
                            Loading live workspace leaderboard...
                        </div>
                    ) : (data?.active_learner_count ?? 0) < 2 && sortedEntries.length < 2 ? (
                        <div className="p-10 text-center space-y-2">
                            <p className="text-sm font-semibold text-zinc-100">
                                Not enough completed attempts in {data?.workspace_scope === 'enterprise' ? (data.org_name || 'this coaching workspace') : 'this leaderboard'} yet
                            </p>
                            <p className="text-xs text-zinc-400 max-w-md mx-auto">
                                Rankings update automatically as at least 2 learners in this workspace complete Listening, Reading, Writing, Speaking, or Part Practice sessions.
                            </p>
                        </div>
                    ) : (
                        sortedEntries.map((entry, idx) => (
                            <motion.div
                                key={entry.user_id}
                                initial={{ opacity: 0, y: 6 }}
                                animate={{ opacity: 1, y: 0 }}
                                transition={{ duration: 0.24, delay: Math.min(idx, 12) * 0.025 }}
                                className={`flex items-center gap-4 px-5 py-3.5 transition-colors tabular-nums ${
                                    entry.is_current_user
                                        ? 'bg-[#F59E0B]/[0.07] border-l-2 border-[#F59E0B]'
                                        : 'hover:bg-white/[0.03]'
                                }`}
                            >
                                <div className="w-8 shrink-0 flex justify-center">{rankBadge(entry.rank)}</div>
                                <div
                                    className={`w-9 h-9 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0 border ${
                                        entry.is_current_user
                                            ? 'bg-[#F59E0B]/20 text-[#F59E0B] border-[#F59E0B]/40'
                                            : 'bg-white/[0.06] text-zinc-200 border-white/[0.1]'
                                    }`}
                                >
                                    {entry.initials}
                                </div>
                                <div className="flex-1 min-w-0">
                                    <p className={`text-sm font-semibold truncate ${entry.is_current_user ? 'text-[#F59E0B]' : 'text-zinc-100'}`}>
                                        {entry.name}
                                    </p>
                                    <p className="text-[11px] text-zinc-400 mt-0.5">
                                        {entry.total_attempts} {entry.total_attempts === 1 ? 'attempt' : 'attempts'} · Best streak {entry.best_streak}d
                                    </p>
                                </div>
                                <div className="flex items-center gap-4 shrink-0">
                                    <div className="text-right">
                                        <p className="text-sm font-bold text-zinc-100">
                                            {primaryMetricValue(entry)}
                                        </p>
                                        <p className="text-[10px] text-zinc-500 uppercase tracking-wider">
                                            {primaryMetricLabel(entry)}
                                        </p>
                                    </div>
                                    <div className="eg-glass-well flex items-center gap-1 px-2.5 py-1 rounded-full text-zinc-200 text-xs font-semibold">
                                        <Flame className="w-3.5 h-3.5 text-[#F59E0B]" strokeWidth={1.75} />
                                        <span>{entry.streak}</span>
                                    </div>
                                </div>
                            </motion.div>
                        ))
                    )}
                </EngagementGlassCard>
            </div>
        </div>
    );
};

export default LeaderboardView;
