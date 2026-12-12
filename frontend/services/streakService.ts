import { supabase } from '@/lib/supabaseClient';
import { readAttempts } from '@/components/enterprise/ielts/ieltsShared';
import { getSavedSpeakingSessions } from '@/src/lib/speakingSessionStorage';
import {
    applySupabaseWorkspaceFilter,
    getActiveWorkspaceTag,
    getWorkspaceScopedStorageKey,
    WORKSPACES_UPDATED_EVENT,
} from '@/workspaceContext';

export type ModuleKey = 'reading' | 'writing' | 'speaking' | 'listening' | 'other';

export interface ActivityEvent {
    id: string;
    dateKey: string;
    timestampMs: number;
    module: ModuleKey;
    minutes: number;
    questions: number;
    band: number | null;
    isTest: boolean;
}

export const ACTIVITY_UPDATE_EVENTS = [
    'ielts-attempts-updated',
    'writing_attempts_updated',
    'speaking_partner_sessions_updated',
    'stephen_part_practice_updated',
    'stephen_activity_updated',
    WORKSPACES_UPDATED_EVENT,
] as const;

export const toLocalDateKey = (input: string | Date | null | undefined): string | null => {
    if (!input) return null;
    if (typeof input === 'string') {
        const trimmed = input.trim();
        if (!trimmed) return null;
        // Preserve plain calendar date strings without timezone drift
        if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
            return trimmed;
        }
    }
    const d = input instanceof Date ? input : new Date(input);
    if (isNaN(d.getTime())) return null;
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
};

export const addDaysToKey = (dateKey: string, delta: number): string => {
    const [y, m, d] = dateKey.split('-').map(Number);
    const dt = new Date(y, m - 1, d + delta);
    return toLocalDateKey(dt) || dateKey;
};

export const dayDiff = (aKey: string, bKey: string): number => {
    const [ay, am, ad] = aKey.split('-').map(Number);
    const [by, bm, bd] = bKey.split('-').map(Number);
    const aMs = Date.UTC(ay, am - 1, ad);
    const bMs = Date.UTC(by, bm - 1, bd);
    return Math.round((bMs - aMs) / (24 * 60 * 60 * 1000));
};

export const normalizeModule = (raw?: string): ModuleKey => {
    const s = (raw || '').toLowerCase();
    if (s.includes('read')) return 'reading';
    if (s.includes('writ')) return 'writing';
    if (s.includes('speak')) return 'speaking';
    if (s.includes('listen')) return 'listening';
    return 'other';
};

export const parseLocalIsoDate = (dateStr?: string | null): Date | null => {
    if (!dateStr) return null;
    const ymd = dateStr.split('T')[0].trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) {
        const dt = new Date(dateStr);
        return isNaN(dt.getTime()) ? null : dt;
    }
    const [y, m, d] = ymd.split('-').map(Number);
    return new Date(y, m - 1, d);
};

export const loadFreezeState = (userId?: string): { frozenDates: string[]; freezesLeft: number } => {
    if (typeof window === 'undefined') return { frozenDates: [], freezesLeft: 1 };
    try {
        const freezeKey = getWorkspaceScopedStorageKey(`stephen_${userId || 'anon'}_streak_freeze`);
        const raw = localStorage.getItem(freezeKey);
        if (!raw) return { frozenDates: [], freezesLeft: 1 };
        const parsed = JSON.parse(raw);
        return {
            frozenDates: Array.isArray(parsed.frozenDates) ? parsed.frozenDates : [],
            freezesLeft: typeof parsed.freezesLeft === 'number' ? parsed.freezesLeft : 1,
        };
    } catch {
        return { frozenDates: [], freezesLeft: 1 };
    }
};

export const saveFreezeState = (
    frozenDates: string[],
    freezesLeft: number,
    userId?: string
): void => {
    if (typeof window === 'undefined') return;
    try {
        const freezeKey = getWorkspaceScopedStorageKey(`stephen_${userId || 'anon'}_streak_freeze`);
        localStorage.setItem(freezeKey, JSON.stringify({ frozenDates, freezesLeft }));
    } catch {
        // ignore storage quota errors
    }
};

function readLocalJsonArray(key: string): any[] {
    if (typeof window === 'undefined') return [];
    try {
        const raw = localStorage.getItem(key);
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed : [];
    } catch {
        return [];
    }
}

export function computeStreakMetrics(
    events: ActivityEvent[],
    frozenDates: string[] = [],
    nowDate: Date = new Date()
) {
    const todayKey = toLocalDateKey(nowDate) || '';
    const yesterdayKey = addDaysToKey(todayKey, -1);

    const dayCounts = new Map<string, number>();
    for (const ev of events) {
        dayCounts.set(ev.dateKey, (dayCounts.get(ev.dateKey) || 0) + 1);
    }

    const activeDateSet = new Set<string>(dayCounts.keys());
    for (const f of frozenDates) {
        if (f) activeDateSet.add(f);
    }

    let currentStreak = 0;
    if (activeDateSet.size > 0) {
        let checkKey = activeDateSet.has(todayKey) ? todayKey : yesterdayKey;
        while (activeDateSet.has(checkKey)) {
            currentStreak += 1;
            checkKey = addDaysToKey(checkKey, -1);
        }
    }

    const sortedKeys = Array.from(activeDateSet).sort();
    let bestStreak = 0;
    let run = 0;
    let prevKey: string | null = null;
    for (const k of sortedKeys) {
        if (prevKey && dayDiff(prevKey, k) === 1) {
            run += 1;
        } else {
            run = 1;
        }
        if (run > bestStreak) bestStreak = run;
        prevKey = k;
    }

    const sortedByTime = [...events].sort((a, b) => b.timestampMs - a.timestampMs);
    const latestBandByModule: Record<'reading' | 'listening' | 'writing' | 'speaking', number | null> = {
        reading: null,
        listening: null,
        writing: null,
        speaking: null,
    };

    let totalMinutes = 0;
    let totalQuestions = 0;
    let totalXp = 0;
    let sevenDayMinutes = 0;
    const sevenDaysAgoKey = addDaysToKey(todayKey, -7);

    for (const ev of sortedByTime) {
        totalMinutes += ev.minutes;
        totalQuestions += ev.questions;
        totalXp += ev.isTest ? 25 : 20;
        if (ev.dateKey >= sevenDaysAgoKey) {
            sevenDayMinutes += ev.minutes;
        }
        if (
            ev.band != null &&
            !Number.isNaN(ev.band) &&
            ev.module !== 'other' &&
            latestBandByModule[ev.module] === null
        ) {
            latestBandByModule[ev.module] = ev.band;
        }
    }

    const validBands = Object.values(latestBandByModule).filter((b): b is number => b != null);
    const overallBand = validBands.length > 0
        ? Math.round((validBands.reduce((a, b) => a + b, 0) / validBands.length) * 10) / 10
        : null;

    return {
        todayKey,
        yesterdayKey,
        dayCounts,
        activeDateSet,
        currentStreak,
        bestStreak: Math.max(bestStreak, currentStreak),
        totalMinutes,
        sevenDayMinutes,
        totalQuestions,
        totalXp,
        latestBandByModule,
        overallBand,
    };
}

export async function fetchAllStudentActivity() {
    let userId: string | undefined;
    let userEmail: string | undefined;
    try {
        const { data: { session } } = await supabase.auth.getSession();
        userId = session?.user?.id;
        userEmail = session?.user?.email;
    } catch {
        // guest / offline fallback
    }

    const { frozenDates, freezesLeft } = loadFreezeState(userId);
    const collected: ActivityEvent[] = [];
    const seenIds = new Set<string>();

    if (userId) {
        const scopedPlansRes = await applySupabaseWorkspaceFilter(
            (supabase as any).from('study_plans').select('id').eq('user_id', userId)
        ).limit(25);
        const scopedPlanIds: string[] = Array.isArray(scopedPlansRes?.data)
            ? scopedPlansRes.data.map((p: any) => p.id).filter(Boolean)
            : [];

        const [examRes, partRes, writingRes, speakingRes, tasksRes, rewriterRes] =
            await Promise.allSettled([
                applySupabaseWorkspaceFilter(
                    (supabase as any)
                        .from('exam_attempts')
                        .select('id, module, band_score, total_questions, time_spent_seconds, created_at')
                        .eq('user_id', userId)
                )
                    .order('created_at', { ascending: false })
                    .limit(500),
                applySupabaseWorkspaceFilter(
                    (supabase as any)
                        .from('part_practice_attempts')
                        .select('id, module, band_score, total_questions, time_spent_seconds, created_at')
                        .eq('user_id', userId)
                )
                    .order('created_at', { ascending: false })
                    .limit(500),
                applySupabaseWorkspaceFilter(
                    (supabase as any)
                        .from('writing_submissions')
                        .select('id, overall_band, task1_response, task2_response, created_at')
                        .eq('user_id', userId)
                )
                    .order('created_at', { ascending: false })
                    .limit(500),
                applySupabaseWorkspaceFilter(
                    (supabase as any)
                        .from('speaking_submissions')
                        .select('id, overall_band, teacher_override_band, raw_json_feedback, created_at')
                        .eq('user_id', userId)
                )
                    .order('created_at', { ascending: false })
                    .limit(500),
                scopedPlanIds.length > 0
                    ? (supabase as any)
                          .from('study_plan_tasks')
                          .select('id, module, duration_minutes, is_completed, completed_at, scheduled_date')
                          .eq('user_id', userId)
                          .in('plan_id', scopedPlanIds)
                          .eq('is_completed', true)
                          .limit(500)
                    : Promise.resolve({ data: [] }),
                applySupabaseWorkspaceFilter(
                    (supabase as any)
                        .from('rewriter_history')
                        .select('id, created_at')
                        .eq('user_id', userId)
                )
                    .order('created_at', { ascending: false })
                    .limit(200),
            ]);

        if (examRes.status === 'fulfilled' && Array.isArray(examRes.value?.data)) {
            for (const r of examRes.value.data) {
                const dateKey = toLocalDateKey(r.created_at);
                if (!dateKey) continue;
                seenIds.add(String(r.id));
                seenIds.add(`exam-${r.id}`);
                collected.push({
                    id: `exam-${r.id}`,
                    dateKey,
                    timestampMs: Date.parse(r.created_at) || Date.now(),
                    module: normalizeModule(r.module),
                    minutes: r.time_spent_seconds ? Math.max(1, Math.round(r.time_spent_seconds / 60)) : 20,
                    questions: Number(r.total_questions || 0),
                    band: r.band_score != null ? Number(r.band_score) : null,
                    isTest: true,
                });
            }
        }

        if (partRes.status === 'fulfilled' && Array.isArray(partRes.value?.data)) {
            for (const r of partRes.value.data) {
                const dateKey = toLocalDateKey(r.created_at);
                if (!dateKey) continue;
                seenIds.add(String(r.id));
                seenIds.add(`part-${r.id}`);
                collected.push({
                    id: `part-${r.id}`,
                    dateKey,
                    timestampMs: Date.parse(r.created_at) || Date.now(),
                    module: normalizeModule(r.module),
                    minutes: r.time_spent_seconds ? Math.max(1, Math.round(r.time_spent_seconds / 60)) : 10,
                    questions: Number(r.total_questions || 0),
                    band: r.band_score != null ? Number(r.band_score) : null,
                    isTest: true,
                });
            }
        }

        if (writingRes.status === 'fulfilled' && Array.isArray(writingRes.value?.data)) {
            for (const r of writingRes.value.data) {
                const dateKey = toLocalDateKey(r.created_at);
                if (!dateKey) continue;
                seenIds.add(String(r.id));
                seenIds.add(`writing-${r.id}`);
                const mins = r.task1_response && r.task2_response ? 60 : r.task2_response ? 40 : 20;
                collected.push({
                    id: `writing-${r.id}`,
                    dateKey,
                    timestampMs: Date.parse(r.created_at) || Date.now(),
                    module: 'writing',
                    minutes: mins,
                    questions: r.task1_response && r.task2_response ? 2 : 1,
                    band: r.overall_band != null ? Number(r.overall_band) : null,
                    isTest: true,
                });
            }
        }

        if (speakingRes.status === 'fulfilled' && Array.isArray(speakingRes.value?.data)) {
            for (const r of speakingRes.value.data) {
                const dateKey = toLocalDateKey(r.created_at);
                if (!dateKey) continue;
                seenIds.add(String(r.id));
                seenIds.add(`speaking-${r.id}`);
                const durSec = r.raw_json_feedback?.duration_seconds;
                const bandVal = r.teacher_override_band ?? r.overall_band;
                collected.push({
                    id: `speaking-${r.id}`,
                    dateKey,
                    timestampMs: Date.parse(r.created_at) || Date.now(),
                    module: 'speaking',
                    minutes: durSec ? Math.max(1, Math.round(durSec / 60)) : 15,
                    questions: 3,
                    band: bandVal != null ? Number(bandVal) : null,
                    isTest: true,
                });
            }
        }

        if (tasksRes.status === 'fulfilled' && Array.isArray(tasksRes.value?.data)) {
            for (const r of tasksRes.value.data) {
                if (!r.is_completed && !r.completed_at) continue;
                const rawTs = r.completed_at || r.scheduled_date;
                const dateKey = toLocalDateKey(rawTs);
                if (!dateKey) continue;
                seenIds.add(`task-${r.id}`);
                collected.push({
                    id: `task-${r.id}`,
                    dateKey,
                    timestampMs: Date.parse(rawTs) || Date.now(),
                    module: normalizeModule(r.module),
                    minutes: Number(r.duration_minutes || 15),
                    questions: 0,
                    band: null,
                    isTest: false,
                });
            }
        }

        if (rewriterRes.status === 'fulfilled' && Array.isArray(rewriterRes.value?.data)) {
            for (const r of rewriterRes.value.data) {
                const dateKey = toLocalDateKey(r.created_at);
                if (!dateKey) continue;
                seenIds.add(`rewriter-${r.id}`);
                collected.push({
                    id: `rewriter-${r.id}`,
                    dateKey,
                    timestampMs: Date.parse(r.created_at) || Date.now(),
                    module: 'writing',
                    minutes: 10,
                    questions: 1,
                    band: null,
                    isTest: false,
                });
            }
        }
    }

    // Merge localStorage fallback caches across all modules (strictly isolated to active workspace)
    const wsTag = getActiveWorkspaceTag();
    const isPersonal = wsTag.workspace_scope === 'personal';
    const localAttempts = [...(userId ? readAttempts(userId) : []), ...readAttempts()];
    for (const loc of localAttempts) {
        const keyId = String(loc.id);
        if (seenIds.has(keyId) || seenIds.has(`local-${keyId}`)) continue;
        seenIds.add(keyId);
        seenIds.add(`local-${keyId}`);
        const dateKey = toLocalDateKey(loc.date);
        if (!dateKey) continue;
        const ts = Date.parse(loc.date) || (typeof loc.id === 'number' ? loc.id : Date.now());
        collected.push({
            id: `local-${loc.id}`,
            dateKey,
            timestampMs: ts,
            module: normalizeModule(loc.skill || loc.module),
            minutes: loc.timeSpent ? Math.max(1, Number(loc.timeSpent)) : 15,
            questions: loc.score != null ? 40 : 1,
            band: loc.band != null ? Number(loc.band) : null,
            isTest: true,
        });
    }

    const writingLocalKeys = [
        ...(userId ? [getWorkspaceScopedStorageKey(`stephen_${userId}_writing_attempts`)] : []),
        getWorkspaceScopedStorageKey('stephen_guest_writing_attempts'),
        ...(isPersonal && userId ? [`stephen_${userId}_writing_attempts`] : []),
        ...(isPersonal ? ['stephen_guest_writing_attempts'] : []),
    ];
    for (const wKey of writingLocalKeys) {
        for (const w of readLocalJsonArray(wKey)) {
            const rawId = String(w?.id || w?.createdAt || w?.date || '');
            if (!rawId || seenIds.has(rawId) || seenIds.has(`writing-${rawId}`)) continue;
            seenIds.add(rawId);
            const rawDate = w.createdAt || w.created_at || w.date || w.submittedAt;
            const dateKey = toLocalDateKey(rawDate);
            if (!dateKey) continue;
            const bandVal = w.overallBand ?? w.overall_band ?? w.evaluation?.overallBand ?? w.evaluation?.overall_band;
            collected.push({
                id: `wloc-${rawId}`,
                dateKey,
                timestampMs: Date.parse(rawDate) || Date.now(),
                module: 'writing',
                minutes: w.timeSpentSeconds ? Math.max(1, Math.round(w.timeSpentSeconds / 60)) : 30,
                questions: 1,
                band: bandVal != null ? Number(bandVal) : null,
                isTest: true,
            });
        }
    }

    const partLocalKeys = [
        ...(userId ? [getWorkspaceScopedStorageKey(`stephen_${userId}_part_practice_attempts`)] : []),
        getWorkspaceScopedStorageKey('stephen_guest_part_practice_attempts'),
        ...(isPersonal && userId ? [`stephen_${userId}_part_practice_attempts`] : []),
        ...(isPersonal ? ['stephen_guest_part_practice_attempts'] : []),
    ];
    for (const pKey of partLocalKeys) {
        for (const p of readLocalJsonArray(pKey)) {
            const rawId = String(p?.id || p?.created_at || '');
            if (!rawId || seenIds.has(rawId) || seenIds.has(`part-${rawId}`)) continue;
            seenIds.add(rawId);
            const rawDate = p.created_at || p.date || p.completedAt;
            const dateKey = toLocalDateKey(rawDate);
            if (!dateKey) continue;
            collected.push({
                id: `ploc-${rawId}`,
                dateKey,
                timestampMs: Date.parse(rawDate) || Date.now(),
                module: normalizeModule(p.module),
                minutes: p.time_spent_seconds ? Math.max(1, Math.round(p.time_spent_seconds / 60)) : 10,
                questions: Number(p.total_questions || 0),
                band: p.band_score != null ? Number(p.band_score) : null,
                isTest: true,
            });
        }
    }

    const speakingLocal = [
        ...(userId ? getSavedSpeakingSessions(userId) : []),
        ...getSavedSpeakingSessions(),
    ];
    for (const sp of speakingLocal) {
        if (seenIds.has(sp.id) || seenIds.has(`sp-${sp.id}`)) continue;
        seenIds.add(`sp-${sp.id}`);
        const rawDate = sp.endedAt || sp.startedAt || sp.date;
        const dateKey = toLocalDateKey(rawDate);
        if (!dateKey) continue;
        const evalScore = sp.evaluation?.overallBand ?? sp.evaluation?.overall_band ?? sp.evaluation?.band;
        collected.push({
            id: `sploc-${sp.id}`,
            dateKey,
            timestampMs: Date.parse(rawDate || '') || Date.now(),
            module: 'speaking',
            minutes: sp.durationSeconds ? Math.max(1, Math.round(sp.durationSeconds / 60)) : 5,
            questions: Math.max(1, sp.messages?.length || 1),
            band: evalScore != null ? Number(evalScore) : null,
            isTest: true,
        });
    }

    const summary = computeStreakMetrics(collected, frozenDates);

    return {
        userId,
        userEmail,
        events: collected,
        frozenDates,
        freezesLeft,
        summary,
    };
}

export function subscribeToActivityUpdates(onUpdate: () => void): () => void {
    if (typeof window === 'undefined') return () => {};
    const handler = () => onUpdate();
    for (const evt of ACTIVITY_UPDATE_EVENTS) {
        window.addEventListener(evt, handler);
    }
    window.addEventListener('storage', handler);
    return () => {
        for (const evt of ACTIVITY_UPDATE_EVENTS) {
            window.removeEventListener(evt, handler);
        }
        window.removeEventListener('storage', handler);
    };
}
