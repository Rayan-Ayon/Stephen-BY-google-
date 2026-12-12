import React, { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { supabase } from '../../../supabaseClient';
import { API_BASE_URL, parseApiError } from '../../../src/config/api';
import {
    getWorkspaceHeaders,
    getWorkspaceQueryParams,
    useWorkspace,
    WORKSPACES_UPDATED_EVENT,
} from '../../../workspaceContext';
import {
    acceptOrgInvite,
    getMyWorkspaces,
    getPendingInvitesForMe,
    getStudentVerifiedFeedback,
    type InviteForMe,
    type JoinedWorkspace,
    type StudentVerifiedFeedbackItem,
} from '../../../services/orgService';
import { subscribeToActivityUpdates } from '../../../services/streakService';

/* ============================== TYPES ============================== */
interface OverviewMetricsPayload {
    user_email?: string;
    overall_band?: number | null;
    skills?: {
        reading?: number | null;
        listening?: number | null;
        writing?: number | null;
        speaking?: number | null;
    };
    day_streak?: number;
    best_streak?: number;
    practice_time_7d_min?: number;
    practice_time_total_min?: number;
    total_xp?: number;
    questions_answered?: number;
    accuracy_rate?: number;
    consistency?: Array<{ date: string; day: string; hours: number; count?: number }>;
    mihu_guidance?: {
        headline: string;
        body: string;
        weak_module: string;
    };
}

/* ============================== ICONS (Keep InlineCampusIcon for Sidebar.tsx) ============================== */
export const InlineCampusIcon = ({ className = 'w-5 h-5' }: { className?: string }) => (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 10l9-5 9 5" />
        <path d="M5 10v9h14v-9" />
        <path d="M9 19v-5h6v5" />
    </svg>
);

const CheckIcon = ({ className = 'w-4 h-4' }: { className?: string }) => (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
        <path d="M20 6L9 17l-5-5" />
    </svg>
);

const Spark: React.FC<{ className?: string }> = ({ className }) => (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5L18 18M18 6l-2.5 2.5M8.5 15.5L6 18" />
    </svg>
);

/* ============================== SUBCOMPONENTS ============================== */
const BandGauge: React.FC<{ current: number; target: number }> = ({ current, target }) => {
    const pct = (b: number) => Math.max(0, Math.min(100, (b / 9) * 100));
    const cur = pct(current);
    const tgt = pct(target);
    return (
        <div className="relative w-full h-10 mt-2">
            <div className="absolute top-1/2 -translate-y-1/2 w-full h-2.5 rounded-full bg-white/10 overflow-hidden">
                <div className="h-full w-full bg-gradient-to-r from-indigo-500/40 to-cyan-400/40" />
            </div>
            <div
                className="absolute top-1/2 -translate-y-1/2 h-2.5 rounded-full bg-gradient-to-r from-indigo-500 to-cyan-400 shadow-[0_0_14px_rgba(99,102,241,0.6)]"
                style={{ left: 0, width: `${tgt}%` }}
            />
            <div className="absolute -top-1 -translate-x-1/2 flex flex-col items-center" style={{ left: `${cur}%` }}>
                <span className="w-3.5 h-3.5 rounded-full bg-white border-2 border-indigo-400 shadow" />
                <span className="text-[10px] text-white mt-1 font-semibold">{current.toFixed(1)}</span>
            </div>
            <div className="absolute -top-1 -translate-x-1/2 flex flex-col items-center" style={{ left: `${tgt}%` }}>
                <span className="w-3.5 h-3.5 rounded-full bg-cyan-300 border-2 border-cyan-200 shadow" />
                <span className="text-[10px] text-cyan-200 mt-1 font-semibold">{target.toFixed(1)}</span>
            </div>
        </div>
    );
};

const WeeklyChart: React.FC<{ items: Array<{ day: string; value: number }> }> = ({ items }) => {
    const max = Math.max(...items.map((x) => x.value), 1);
    return (
        <div className="flex items-end justify-between gap-2 h-28 px-1">
            {items.map((item, i) => (
                <div key={`${item.day}-${i}`} className="flex flex-col items-center gap-1 flex-1">
                    <div className="w-full flex items-end justify-center h-20">
                        <motion.div
                            className="w-4 rounded-t-md bg-gradient-to-t from-indigo-500 to-cyan-400"
                            initial={{ height: 0 }}
                            animate={{ height: `${Math.max(item.value > 0 ? 10 : 4, (item.value / max) * 100)}%` }}
                            transition={{ duration: 0.5, delay: i * 0.04 }}
                        />
                    </div>
                    <span className="text-[10px] text-neutral-500">{item.day}</span>
                </div>
            ))}
        </div>
    );
};

const formatDateShort = (iso?: string | null): string => {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
};

/* ============================== MAIN COMPONENT ============================== */
const StudentPortal: React.FC = () => {
    const {
        activeWorkspace,
        activeWorkspaceKey,
        workspaces,
        setActiveWorkspace,
        requestJoinWorkspace,
        refreshWorkspaces,
    } = useWorkspace();

    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [userName, setUserName] = useState<string>('Student');
    const [userEmail, setUserEmail] = useState<string>('');
    const [metrics, setMetrics] = useState<OverviewMetricsPayload | null>(null);
    const [joinedOrgs, setJoinedOrgs] = useState<JoinedWorkspace[]>([]);
    const [verifiedFeedback, setVerifiedFeedback] = useState<StudentVerifiedFeedbackItem[]>([]);
    const [pendingInvites, setPendingInvites] = useState<InviteForMe[]>([]);

    // Join workspace by code state (Personal Sandbox CTA)
    const [joinCode, setJoinCode] = useState('');
    const [joinNote, setJoinNote] = useState('');
    const [joinSubmitting, setJoinSubmitting] = useState(false);
    const [joinMessage, setJoinMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
    const [acceptingInviteId, setAcceptingInviteId] = useState<string | null>(null);

    const isEnterprise = activeWorkspace.type === 'enterprise';

    const loadPortalData = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const { data: sessionData } = await supabase.auth.getSession();
            const session = sessionData.session;
            if (!session?.access_token) {
                setError('Sign in to view your Student Portal and coaching workspaces.');
                setLoading(false);
                return;
            }

            const email = session.user?.email || '';
            const metaName =
                session.user?.user_metadata?.full_name ||
                session.user?.user_metadata?.name ||
                email.split('@')[0] ||
                'Student';
            setUserEmail(email);
            setUserName(metaName);

            const tzOffset = -new Date().getTimezoneOffset();
            const qs = getWorkspaceQueryParams();
            const metricsRes = await fetch(
                `${API_BASE_URL}/api/overview/metrics?tz_offset_minutes=${tzOffset}&${qs}`,
                {
                    headers: {
                        Authorization: `Bearer ${session.access_token}`,
                        ...getWorkspaceHeaders(),
                    },
                }
            );

            if (metricsRes.ok) {
                const payload = (await metricsRes.json()) as OverviewMetricsPayload;
                setMetrics(payload);
            } else {
                const parsed = await parseApiError(metricsRes, 'Failed to load workspace metrics');
                setError(parsed.message);
            }

            const [wsRes, fbRes, invRes] = await Promise.allSettled([
                getMyWorkspaces(),
                getStudentVerifiedFeedback(),
                getPendingInvitesForMe(),
            ]);

            if (wsRes.status === 'fulfilled') {
                setJoinedOrgs(wsRes.value.workspaces || []);
            }
            if (fbRes.status === 'fulfilled') {
                setVerifiedFeedback(fbRes.value.feedback || []);
            }
            if (invRes.status === 'fulfilled') {
                setPendingInvites(invRes.value.invitations || []);
            }
        } catch (err: any) {
            setError(err?.message || 'Failed to load Student Portal');
        } finally {
            setLoading(false);
        }
    }, [activeWorkspaceKey]);

    useEffect(() => {
        loadPortalData();
    }, [loadPortalData, activeWorkspaceKey]);

    useEffect(() => {
        const unsubActivity = subscribeToActivityUpdates(() => {
            loadPortalData();
        });
        const onWsUpdate = () => loadPortalData();
        window.addEventListener(WORKSPACES_UPDATED_EVENT, onWsUpdate);
        return () => {
            unsubActivity();
            window.removeEventListener(WORKSPACES_UPDATED_EVENT, onWsUpdate);
        };
    }, [loadPortalData]);

    const handleJoinByCode = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!joinCode.trim()) return;
        setJoinSubmitting(true);
        setJoinMessage(null);
        const res = await requestJoinWorkspace(joinCode.trim(), joinNote.trim());
        if (res.ok) {
            setJoinMessage({
                type: 'ok',
                text: `Request sent to ${res.orgName || 'the institute'}. You will be notified once approved.`,
            });
            setJoinCode('');
            setJoinNote('');
        } else {
            setJoinMessage({
                type: 'err',
                text: res.error || 'Could not submit join request.',
            });
        }
        setJoinSubmitting(false);
    };

    const handleAcceptInvite = async (inv: InviteForMe) => {
        setAcceptingInviteId(inv.id);
        try {
            await acceptOrgInvite(inv.token);
            await refreshWorkspaces();
            setPendingInvites((prev) => prev.filter((item) => item.id !== inv.id));
            setJoinMessage({
                type: 'ok',
                text: `Joined ${inv.organization_name}! Switch workspaces above to view synced enterprise telemetry.`,
            });
        } catch (err: any) {
            setJoinMessage({
                type: 'err',
                text: err?.message || 'Failed to accept invitation.',
            });
        } finally {
            setAcceptingInviteId(null);
        }
    };

    const currentBand = typeof metrics?.overall_band === 'number' ? metrics.overall_band : 0;
    const targetBand = 7.5;
    const skills = metrics?.skills || {};
    const subSkills = [
        { name: 'Writing', band: typeof skills.writing === 'number' ? skills.writing : null },
        { name: 'Speaking', band: typeof skills.speaking === 'number' ? skills.speaking : null },
        { name: 'Reading', band: typeof skills.reading === 'number' ? skills.reading : null },
        { name: 'Listening', band: typeof skills.listening === 'number' ? skills.listening : null },
    ];

    const getSkillStatus = (band: number | null): 'on_track' | 'warning' | 'critical' | 'untested' => {
        if (band === null || band <= 0) return 'untested';
        if (band >= 7.0) return 'on_track';
        if (band >= 6.0) return 'warning';
        return 'critical';
    };

    const weeklyBars =
        metrics?.consistency && metrics.consistency.length > 0
            ? metrics.consistency.slice(-7).map((c) => ({
                  day: c.day ? c.day.slice(0, 1).toUpperCase() : '•',
                  value: Number(c.hours || c.count || 0),
              }))
            : ['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((day) => ({ day, value: 0 }));

    const activeMembership = isEnterprise
        ? joinedOrgs.find((j) => j.org_id === activeWorkspace.id)
        : null;

    const scopedFeedback = verifiedFeedback;

    return (
        <div className="flex-1 min-h-0 w-full h-full overflow-y-auto custom-scrollbar bg-[#0B0F17] text-white p-4 md:p-8 pb-12">
            <div className="max-w-7xl mx-auto space-y-6">
                {/* A. HEADER */}
                <header className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                        <div className="flex flex-wrap items-center gap-3">
                            <h1 className="text-3xl font-bold tracking-tight">Digital Campus &amp; Student Portal</h1>
                            {isEnterprise ? (
                                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-emerald-400/35 bg-emerald-400/10 text-[11px] font-semibold uppercase tracking-wider text-emerald-300">
                                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                                    Synced to {activeWorkspace.name}
                                    {activeMembership?.batch_name || activeWorkspace.batchName
                                        ? ` · ${activeMembership?.batch_name || activeWorkspace.batchName}`
                                        : ''}
                                </span>
                            ) : (
                                <span className="inline-flex items-center px-3 py-1 rounded-full border border-indigo-400/30 bg-indigo-400/10 text-[11px] font-semibold uppercase tracking-wider text-indigo-300">
                                    Private Personal Sandbox
                                </span>
                            )}
                        </div>
                        <p className="text-sm text-neutral-400 mt-1">
                            {userName} {userEmail ? `· ${userEmail}` : ''}
                        </p>
                    </div>

                    <button
                        onClick={() => window.print()}
                        className="px-4 py-2 rounded-xl border border-cyan-400/40 bg-cyan-400/10 text-cyan-200 text-xs font-semibold hover:bg-cyan-400/20 transition-colors"
                    >
                        Export Progress Report
                    </button>
                </header>

                {error && (
                    <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
                        {error}
                    </div>
                )}

                {joinMessage && (
                    <div
                        className={`rounded-2xl border px-4 py-3 text-xs ${
                            joinMessage.type === 'ok'
                                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                                : 'border-rose-500/30 bg-rose-500/10 text-rose-200'
                        }`}
                    >
                        {joinMessage.text}
                    </div>
                )}

                {/* Pending Gmail Invites Banner */}
                {pendingInvites.length > 0 && (
                    <div className="rounded-2xl border border-cyan-400/30 bg-gradient-to-r from-indigo-500/15 to-cyan-500/15 p-5 space-y-3">
                        <p className="text-xs font-bold uppercase tracking-wider text-cyan-300">
                            Pending Coaching Workspace Invitations
                        </p>
                        {pendingInvites.map((inv) => (
                            <div
                                key={inv.id}
                                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/5 p-3.5"
                            >
                                <div>
                                    <p className="text-sm font-semibold text-white">
                                        {inv.organization_name}
                                        {inv.batch_name ? ` — ${inv.batch_name}` : ''}
                                    </p>
                                    <p className="text-xs text-neutral-400">
                                        Invited as {inv.role} · Expires {formatDateShort(inv.expires_at)}
                                    </p>
                                </div>
                                <button
                                    onClick={() => handleAcceptInvite(inv)}
                                    disabled={acceptingInviteId === inv.id}
                                    className="px-4 py-2 rounded-xl bg-gradient-to-r from-indigo-500 to-cyan-400 text-white text-xs font-semibold hover:brightness-110 disabled:opacity-50"
                                >
                                    {acceptingInviteId === inv.id ? 'Joining...' : 'Accept & Join'}
                                </button>
                            </div>
                        ))}
                    </div>
                )}

                {/* B. BAND GAP & MODULE PERFORMANCE */}
                <section className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                    <div className="rounded-2xl border border-white/10 bg-white/5 backdrop-blur-xl p-5 lg:col-span-2">
                        <div className="flex items-center justify-between gap-2">
                            <h2 className="text-sm font-semibold text-white">
                                {isEnterprise
                                    ? `${activeWorkspace.name} — Live Band Diagnostic`
                                    : 'Personal Self-Study Band Summary'}
                            </h2>
                            <span className="text-[11px] text-neutral-400">
                                {loading ? 'Syncing...' : isEnterprise ? 'Org-Isolated Telemetry' : 'Private Sandbox'}
                            </span>
                        </div>

                        <div className="flex items-center gap-4 mt-4">
                            <div className="text-center min-w-[70px]">
                                <p className="text-[11px] uppercase text-neutral-400">Current</p>
                                <p className="text-3xl font-bold text-white">
                                    {currentBand > 0 ? currentBand.toFixed(1) : '—'}
                                </p>
                            </div>
                            <div className="flex-1">
                                <BandGauge current={currentBand} target={targetBand} />
                            </div>
                            <div className="text-center min-w-[70px]">
                                <p className="text-[11px] uppercase text-neutral-400">Target</p>
                                <p className="text-3xl font-bold text-cyan-300">{targetBand.toFixed(1)}</p>
                            </div>
                        </div>

                        <div className="mt-5 grid grid-cols-2 sm:grid-cols-4 gap-3">
                            {subSkills.map((s) => {
                                const st = getSkillStatus(s.band);
                                const badgeCls =
                                    st === 'critical'
                                        ? 'border-rose-500/40 bg-rose-500/10 text-rose-300'
                                        : st === 'warning'
                                          ? 'border-amber-400/40 bg-amber-400/10 text-amber-200'
                                          : st === 'on_track'
                                            ? 'border-emerald-400/30 bg-emerald-400/10 text-emerald-300'
                                            : 'border-white/10 bg-white/5 text-neutral-400';
                                return (
                                    <div key={s.name} className={`rounded-xl border p-3 ${badgeCls}`}>
                                        <p className="text-[11px] uppercase tracking-wider opacity-80">{s.name}</p>
                                        <p className="text-xl font-bold mt-0.5">
                                            {s.band !== null && s.band > 0 ? s.band.toFixed(1) : '—'}
                                        </p>
                                    </div>
                                );
                            })}
                        </div>
                    </div>

                    <div className="rounded-2xl border border-indigo-400/30 bg-indigo-500/10 backdrop-blur-xl p-5 flex flex-col justify-between">
                        <div>
                            <div className="flex items-center gap-2 text-indigo-300 text-xs font-semibold uppercase tracking-wider">
                                <Spark className="w-4 h-4" /> AI Diagnostic Focus
                            </div>
                            <p className="text-sm font-medium text-white mt-3">
                                {metrics?.mihu_guidance?.headline || 'Start practicing in this workspace'}
                            </p>
                            <p className="text-xs text-neutral-300 mt-2 leading-relaxed">
                                {metrics?.mihu_guidance?.body ||
                                    'Complete Listening, Reading, Writing, or Speaking practice inside this workspace to compute live band diagnostics.'}
                            </p>
                        </div>
                        <div className="grid grid-cols-2 gap-2 mt-4 pt-3 border-t border-white/10 text-xs">
                            <div>
                                <span className="text-neutral-400">Day Streak</span>
                                <p className="font-bold text-white text-base">{metrics?.day_streak ?? 0}d</p>
                            </div>
                            <div>
                                <span className="text-neutral-400">7d Study Time</span>
                                <p className="font-bold text-cyan-300 text-base">
                                    {metrics?.practice_time_7d_min ?? 0}m
                                </p>
                            </div>
                        </div>
                    </div>
                </section>

                {/* C. ENTERPRISE VS PERSONAL BODY */}
                {isEnterprise ? (
                    <section className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                        {/* Teacher Feedback & Band Overrides */}
                        <div className="lg:col-span-2 rounded-2xl border border-white/10 bg-white/5 backdrop-blur-xl p-5">
                            <div className="flex items-center justify-between gap-2 mb-4">
                                <h2 className="text-sm font-semibold text-white">
                                    Verified Instructor Reviews &amp; Band Overrides
                                </h2>
                                <span className="text-[11px] text-neutral-400">
                                    {scopedFeedback.length} verified{' '}
                                    {scopedFeedback.length === 1 ? 'review' : 'reviews'}
                                </span>
                            </div>

                            {scopedFeedback.length === 0 ? (
                                <div className="rounded-xl border border-white/10 bg-white/[0.03] p-6 text-center">
                                    <p className="text-sm text-neutral-300 font-medium">
                                        No verified instructor reviews yet
                                    </p>
                                    <p className="text-xs text-neutral-500 mt-1">
                                        Submit Writing, Speaking, or Mock Exams while switched to{' '}
                                        <span className="text-cyan-300">{activeWorkspace.name}</span>. When your
                                        instructor saves feedback in Evaluation Studio, it appears here.
                                    </p>
                                </div>
                            ) : (
                                <div className="space-y-3">
                                    {scopedFeedback.map((fb) => (
                                        <div
                                            key={fb.id}
                                            className="rounded-xl border border-white/10 bg-white/[0.03] p-4 space-y-2"
                                        >
                                            <div className="flex flex-wrap items-center justify-between gap-2">
                                                <div>
                                                    <p className="text-sm font-semibold text-white">
                                                        {fb.test_title}
                                                    </p>
                                                    <p className="text-[11px] text-neutral-400 uppercase tracking-wider">
                                                        {fb.module} · Reviewed {formatDateShort(fb.reviewed_at || fb.created_at)}
                                                        {fb.reviewed_by_email ? ` by ${fb.reviewed_by_email}` : ''}
                                                    </p>
                                                </div>
                                                <div className="flex items-center gap-2">
                                                    {typeof fb.ai_band === 'number' && (
                                                        <span className="px-2 py-0.5 rounded-md bg-white/5 border border-white/10 text-[11px] text-neutral-400">
                                                            AI: {fb.ai_band.toFixed(1)}
                                                        </span>
                                                    )}
                                                    {typeof fb.teacher_override_band === 'number' && (
                                                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-emerald-400/15 border border-emerald-400/30 text-xs font-bold text-emerald-300">
                                                            <CheckIcon className="w-3 h-3" /> Band{' '}
                                                            {fb.teacher_override_band.toFixed(1)}
                                                        </span>
                                                    )}
                                                </div>
                                            </div>
                                            {fb.teacher_feedback && (
                                                <p className="text-xs text-neutral-200 border-l-2 border-cyan-400/50 pl-3 py-0.5">
                                                    {fb.teacher_feedback}
                                                </p>
                                            )}
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>

                        {/* 7-Day Activity & Cohort Card */}
                        <div className="rounded-2xl border border-white/10 bg-white/5 backdrop-blur-xl p-5 flex flex-col justify-between">
                            <div>
                                <h2 className="text-sm font-semibold text-white mb-3">
                                    7-Day Practice Intensity
                                </h2>
                                <WeeklyChart items={weeklyBars} />
                            </div>
                            <div className="mt-5 pt-4 border-t border-white/10 space-y-2 text-xs">
                                <div className="flex justify-between">
                                    <span className="text-neutral-400">Institute</span>
                                    <span className="font-semibold text-white">{activeWorkspace.name}</span>
                                </div>
                                <div className="flex justify-between">
                                    <span className="text-neutral-400">Batch</span>
                                    <span className="font-semibold text-cyan-300">
                                        {activeMembership?.batch_name || activeWorkspace.batchName || 'Assigned Batch'}
                                    </span>
                                </div>
                                <div className="flex justify-between">
                                    <span className="text-neutral-400">Workspace XP</span>
                                    <span className="font-semibold text-white">{metrics?.total_xp ?? 0} XP</span>
                                </div>
                                <div className="flex justify-between">
                                    <span className="text-neutral-400">Accuracy</span>
                                    <span className="font-semibold text-emerald-300">
                                        {metrics?.accuracy_rate ?? 0}%
                                    </span>
                                </div>
                            </div>
                        </div>
                    </section>
                ) : (
                    <section className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                        {/* Join Coaching Workspace Form */}
                        <div className="lg:col-span-2 rounded-2xl border border-white/10 bg-white/5 backdrop-blur-xl p-5 space-y-4">
                            <div>
                                <h2 className="text-sm font-semibold text-white">
                                    Connect to a Coaching Institute
                                </h2>
                                <p className="text-xs text-neutral-400 mt-1">
                                    Enter your coaching center&apos;s secret join code and a short note for your
                                    instructor. Your Personal Sandbox stays strictly private; enterprise telemetry only
                                    syncs when you switch into an approved workspace.
                                </p>
                            </div>

                            <form onSubmit={handleJoinByCode} className="grid grid-cols-1 md:grid-cols-3 gap-3">
                                <input
                                    type="text"
                                    value={joinCode}
                                    onChange={(e) => setJoinCode(e.target.value)}
                                    placeholder="Secret Code (e.g. STPH-XXXX-2026)"
                                    className="rounded-xl bg-[#0B0F17] border border-white/15 px-3 py-2.5 text-xs text-white placeholder:text-neutral-500 focus:outline-none focus:border-cyan-400/60"
                                />
                                <input
                                    type="text"
                                    value={joinNote}
                                    onChange={(e) => setJoinNote(e.target.value)}
                                    placeholder="Short note (name, batch, roll)"
                                    className="rounded-xl bg-[#0B0F17] border border-white/15 px-3 py-2.5 text-xs text-white placeholder:text-neutral-500 focus:outline-none focus:border-cyan-400/60"
                                />
                                <button
                                    type="submit"
                                    disabled={joinSubmitting || !joinCode.trim()}
                                    className="rounded-xl bg-gradient-to-r from-indigo-500 to-cyan-400 text-white text-xs font-semibold px-4 py-2.5 hover:brightness-110 disabled:opacity-40 transition-all"
                                >
                                    {joinSubmitting ? 'Sending...' : 'Request to Join'}
                                </button>
                            </form>

                            {joinedOrgs.length > 0 && (
                                <div className="pt-3 border-t border-white/10">
                                    <p className="text-xs font-semibold text-neutral-300 mb-2">
                                        Your Joined Coaching Workspaces
                                    </p>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                        {joinedOrgs.map((org) => {
                                            const wsObj = workspaces.find((w) => w.id === org.org_id);
                                            return (
                                                <div
                                                    key={org.org_id}
                                                    className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.03] p-3"
                                                >
                                                    <div className="min-w-0">
                                                        <p className="text-xs font-semibold text-white truncate">
                                                            {org.org_name}
                                                        </p>
                                                        <p className="text-[11px] text-neutral-400 truncate">
                                                            {org.batch_name || 'Batch Member'} · {org.role}
                                                        </p>
                                                    </div>
                                                    {wsObj && (
                                                        <button
                                                            onClick={() => setActiveWorkspace(wsObj)}
                                                            className="shrink-0 px-3 py-1.5 rounded-lg border border-cyan-400/40 bg-cyan-400/10 text-cyan-200 text-[11px] font-semibold hover:bg-cyan-400/20"
                                                        >
                                                            Switch
                                                        </button>
                                                    )}
                                                </div>
                                            );
                                        })}
                                    </div>
                                </div>
                            )}
                        </div>

                        {/* Personal Sandbox 7-Day Activity */}
                        <div className="rounded-2xl border border-white/10 bg-white/5 backdrop-blur-xl p-5 flex flex-col justify-between">
                            <div>
                                <h2 className="text-sm font-semibold text-white mb-3">
                                    7-Day Personal Study Intensity
                                </h2>
                                <WeeklyChart items={weeklyBars} />
                            </div>
                            <div className="mt-5 pt-4 border-t border-white/10 space-y-2 text-xs">
                                <div className="flex justify-between">
                                    <span className="text-neutral-400">Questions Answered</span>
                                    <span className="font-semibold text-white">{metrics?.questions_answered ?? 0}</span>
                                </div>
                                <div className="flex justify-between">
                                    <span className="text-neutral-400">Accuracy Rate</span>
                                    <span className="font-semibold text-emerald-300">
                                        {metrics?.accuracy_rate ?? 0}%
                                    </span>
                                </div>
                                <div className="flex justify-between">
                                    <span className="text-neutral-400">Best Streak</span>
                                    <span className="font-semibold text-cyan-300">{metrics?.best_streak ?? 0}d</span>
                                </div>
                                <div className="flex justify-between">
                                    <span className="text-neutral-400">Total XP</span>
                                    <span className="font-semibold text-white">{metrics?.total_xp ?? 0} XP</span>
                                </div>
                            </div>
                        </div>
                    </section>
                )}
            </div>
        </div>
    );
};

export default StudentPortal;
