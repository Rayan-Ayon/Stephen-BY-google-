import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { supabase } from '@/lib/supabaseClient';
import { API_BASE_URL, parseApiError } from '@/src/config/api';
import {
    getWorkspaceHeaders,
    getWorkspaceQueryParams,
    useWorkspace,
    WORKSPACES_UPDATED_EVENT,
} from '@/workspaceContext';
import { subscribeToActivityUpdates } from '@/services/streakService';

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
    { label: 'Bronze', emoji: '🥉', range: 'Band 0.0 – 5.4', min: 0, max: 5.5, color: 'text-orange-400' },
    { label: 'Silver', emoji: '🥈', range: 'Band 5.5 – 6.4', min: 5.5, max: 6.5, color: 'text-zinc-300' },
    { label: 'Gold', emoji: '🥇', range: 'Band 6.5 – 7.4', min: 6.5, max: 7.5, color: 'text-amber-400' },
    { label: 'Platinum', emoji: '💎', range: 'Band 7.5 – 8.4', min: 7.5, max: 8.5, color: 'text-cyan-400' },
    { label: 'Diamond', emoji: '👑', range: 'Band 8.5 – 9.0', min: 8.5, max: 9.5, color: 'text-violet-400' },
];

const FlameIcon = ({ className = 'w-4 h-4' }: { className?: string }) => (
    <svg className={className} fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" d="M15.362 5.214A8.252 8.252 0 0 1 12 21 8.25 8.25 0 0 1 6.038 7.047 8.287 8.287 0 0 0 9 9.601a8.983 8.983 0 0 1 3.361-6.867 8.21 8.21 0 0 0 3 2.48Z" />
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 18a3.75 3.75 0 0 0 .495-7.468 5.99 5.99 0 0 0-1.925 3.547 5.975 5.975 0 0 1-2.133-1.001A3.75 3.75 0 0 0 12 18Z" />
    </svg>
);

const BoltIcon = ({ className = 'w-4 h-4' }: { className?: string }) => (
    <svg className={className} fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" d="m3.75 13.5 10.5-11.25L12 10.5h8.25L9.75 21.75 12 13.5H3.75Z" />
    </svg>
);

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

    const tabButtonClass = (tab: FilterTab) =>
        `px-4 py-1.5 rounded-full text-xs font-semibold transition-all ${
            activeTab === tab
                ? 'bg-zinc-800 text-white shadow'
                : 'text-zinc-400 hover:text-white'
        }`;

    const rankBadge = (rank: number) => {
        if (rank === 1) return <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-amber-400/15 text-amber-400 text-xs font-bold border border-amber-400/30">#1</span>;
        if (rank === 2) return <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-zinc-400/15 text-zinc-300 text-xs font-bold border border-zinc-400/30">#2</span>;
        if (rank === 3) return <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-orange-400/15 text-orange-400 text-xs font-bold border border-orange-400/30">#3</span>;
        return <span className="inline-flex items-center justify-center w-7 h-7 text-xs font-bold text-zinc-500">#{rank}</span>;
    };

    return (
        <div className="flex-1 overflow-y-auto bg-[#0B0C0E] text-zinc-100 font-sans p-6 space-y-6">
            {/* Header */}
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-extrabold text-white tracking-tight">Leaderboard</h1>
                    <p className="text-sm text-zinc-400 mt-1">
                        {scopeLabel} · {data?.active_learner_count ?? sortedEntries.filter((e) => e.total_attempts > 0).length} active learners
                    </p>
                </div>
                <div className="flex bg-zinc-900 border border-zinc-800 rounded-full p-1 items-center gap-1">
                    <button onClick={() => setActiveTab('band')} className={tabButtonClass('band')}>Band League</button>
                    <button onClick={() => setActiveTab('streaks')} className={tabButtonClass('streaks')}>🔥 Streaks</button>
                    <button onClick={() => setActiveTab('weekly_xp')} className={tabButtonClass('weekly_xp')}>⚡ XP Leaders</button>
                </div>
            </div>

            {error && (
                <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-200 flex items-center justify-between">
                    <span>{error}</span>
                    <button
                        type="button"
                        onClick={loadLeaderboard}
                        className="px-3 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-white font-semibold"
                    >
                        Retry
                    </button>
                </div>
            )}

            {/* Hero Card */}
            <div className="bg-[#10141E] border border-zinc-800/80 rounded-2xl p-6 text-center shadow-xl">
                {activeTab === 'band' && (
                    <div className="flex items-center justify-center gap-4 mb-5">
                        {TIERS.map((tier) => {
                            const isCurrent = tier.label === currentTier.label;
                            return (
                                <div key={tier.label} className="flex flex-col items-center gap-1">
                                    <div
                                        className={`w-10 h-10 rounded-full flex items-center justify-center text-sm font-bold ${tier.color} ${
                                            isCurrent
                                                ? 'bg-amber-500/15 border-2 border-amber-400/60 ring-2 ring-amber-500/20'
                                                : 'bg-zinc-800/80 border border-zinc-700/50 opacity-60'
                                        }`}
                                    >
                                        {tier.emoji}
                                    </div>
                                    <span className={`text-[10px] font-medium ${isCurrent ? 'text-white font-bold' : 'text-zinc-500'}`}>
                                        {tier.label}
                                    </span>
                                </div>
                            );
                        })}
                    </div>
                )}

                <h2 className="text-xl font-bold text-white mb-1">
                    {activeTab === 'streaks'
                        ? 'Daily Consistency Standings'
                        : activeTab === 'weekly_xp'
                        ? 'Total Practice XP Standings'
                        : `${currentTier.label} League`}
                </h2>
                <p className="text-xs text-zinc-400 mb-5">
                    {activeTab === 'band'
                        ? `${currentTier.range} · Ranked strictly by live evaluated attempts`
                        : activeTab === 'streaks'
                        ? 'Live daily active streaks computed in your local timezone'
                        : 'Earned from completed mock tests, drills, writing, speaking & study plan tasks'}
                </p>

                <div className="grid grid-cols-4 border-t border-zinc-800/80 pt-4">
                    <div className="px-3">
                        <p className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold mb-1">Your Rank</p>
                        <p className="text-2xl font-bold text-rose-400">
                            {me.total_attempts > 0 ? `#${me.rank}` : 'Unranked'}
                        </p>
                    </div>
                    <div className="px-3">
                        <p className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold mb-1">Avg Band</p>
                        <p className="text-2xl font-bold text-white">{me.avg_band > 0 ? me.avg_band.toFixed(1) : '—'}</p>
                    </div>
                    <div className="px-3">
                        <p className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold mb-1">Streak</p>
                        <p className="text-2xl font-bold text-white inline-flex items-center gap-1 justify-center">
                            {me.streak} <FlameIcon className="w-4 h-4 text-orange-400" />
                        </p>
                    </div>
                    <div className="px-3">
                        <p className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold mb-1">Total XP</p>
                        <p className="text-2xl font-bold text-amber-300 inline-flex items-center gap-1 justify-center">
                            {me.xp} <BoltIcon className="w-4 h-4 text-amber-400" />
                        </p>
                    </div>
                </div>
            </div>

            {/* Rankings Table */}
            <div className="bg-[#10141E] border border-zinc-800/80 rounded-2xl overflow-hidden divide-y divide-zinc-800/50">
                {loading ? (
                    <div className="p-10 text-center text-sm text-zinc-400">
                        Loading live workspace leaderboard...
                    </div>
                ) : (data?.active_learner_count ?? 0) < 2 && sortedEntries.length < 2 ? (
                    <div className="p-10 text-center space-y-2">
                        <p className="text-sm font-semibold text-white">
                            Not enough completed attempts in {data?.workspace_scope === 'enterprise' ? (data.org_name || 'this coaching workspace') : 'this leaderboard'} yet
                        </p>
                        <p className="text-xs text-zinc-400 max-w-md mx-auto">
                            Rankings update automatically as at least 2 learners in this workspace complete Listening, Reading, Writing, Speaking, or Part Practice sessions.
                        </p>
                    </div>
                ) : (
                    sortedEntries.map((entry) => (
                        <div
                            key={entry.user_id}
                            className={`flex items-center gap-4 px-5 py-3.5 transition-colors ${
                                entry.is_current_user
                                    ? 'bg-[#210D15] border-l-4 border-rose-500'
                                    : 'hover:bg-zinc-800/30'
                            }`}
                        >
                            <div className="w-8 shrink-0">{rankBadge(entry.rank)}</div>
                            <div
                                className={`w-9 h-9 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0 ${
                                    entry.is_current_user
                                        ? 'bg-rose-600 text-white'
                                        : 'bg-zinc-800 text-zinc-200 border border-zinc-700'
                                }`}
                            >
                                {entry.initials}
                            </div>
                            <div className="flex-1 min-w-0">
                                <p className={`text-sm font-semibold truncate ${entry.is_current_user ? 'text-rose-300' : 'text-white'}`}>
                                    {entry.name}
                                </p>
                                <p className="text-[11px] text-zinc-400 mt-0.5">
                                    {entry.total_attempts} {entry.total_attempts === 1 ? 'attempt' : 'attempts'} · Best streak {entry.best_streak}d
                                </p>
                            </div>
                            <div className="flex items-center gap-4 shrink-0">
                                <div className="text-right">
                                    <p className="text-sm font-bold text-white">
                                        {activeTab === 'weekly_xp'
                                            ? `${entry.xp} XP`
                                            : activeTab === 'streaks'
                                            ? `${entry.streak}d`
                                            : entry.avg_band > 0
                                            ? entry.avg_band.toFixed(1)
                                            : '—'}
                                    </p>
                                    <p className="text-[10px] text-zinc-500 uppercase">
                                        {activeTab === 'weekly_xp' ? `Band ${entry.avg_band.toFixed(1)}` : activeTab === 'streaks' ? `${entry.xp} XP` : 'AVG BAND'}
                                    </p>
                                </div>
                                <div className="flex items-center gap-1 px-2.5 py-1 rounded-full bg-orange-500/10 border border-orange-500/20 text-orange-400 text-[12px] font-semibold">
                                    <FlameIcon className="w-3.5 h-3.5" />
                                    {entry.streak}
                                </div>
                            </div>
                        </div>
                    ))
                )}
            </div>
        </div>
    );
};

export default LeaderboardView;
