/**
 * Enterprise Session Persistence Repository Layer for AI Speaking Partner.
 * Manages local persistence + Supabase synchronization, resilient schema parsing,
 * single-UUID deduplication, local timestamp/duration formatting,
 * and cached 15-subcriteria diagnostic evaluation write-backs.
 */
import { supabase } from '@/lib/supabaseClient';
import {
    applySupabaseWorkspaceFilter,
    getWorkspaceScopedStorageKey,
} from '@/workspaceContext';

export interface SpeakingPartnerSessionRecord {
    id: string; // UUID generated once per speaking call session
    persona: {
        id: string; // 'mohona' | 'strict_examiner' | 'priya' | 'alex' | 'sophia' | 'noah'
        name: string;
        avatar: string;
        color: string;
        voice?: string;
    };
    startedAt: string;
    endedAt: string;
    dateFormatted: string;
    durationFormatted: string;
    durationSeconds: number;
    messages: Array<{
        id: string | number;
        sender?: 'user' | 'ai';
        role?: 'user' | 'assistant' | 'system' | 'gemini';
        text: string;
        timestamp: string;
        isStreaming?: boolean;
    }>;
    evaluation?: any | null; // Stores complete feedback & 15-subcriteria diagnostic evaluation
    audioUrl?: string | null;

    // Backward-compatibility properties for existing components
    partnerName?: string;
    partnerInitials?: string;
    partnerColor?: string;
    date?: string;
    duration?: string;
    elapsed?: number;
}

export const getSpeakingStorageKey = (userId?: string) =>
    getWorkspaceScopedStorageKey(
        userId ? `stephen_${userId}_speaking_partner_sessions_v1` : 'stephen_guest_speaking_partner_sessions'
    );

const UPDATE_EVENT_NAME = 'speaking_partner_sessions_updated';
const MAX_SAVED_SESSIONS = 50;

export function generateSpeakingSessionId(): string {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
        return crypto.randomUUID();
    }
    // Fallback RFC-4122 v4 UUID format
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
        const r = (Math.random() * 16) | 0;
        const v = c === 'x' ? r : (r & 0x3) | 0x8;
        return v.toString(16);
    });
}

export function formatLocalSessionTimestamp(isoOrDate?: string): string {
    if (!isoOrDate) return '';
    const d = new Date(isoOrDate);
    if (isNaN(d.getTime())) return isoOrDate;
    const datePart = d.toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
    });
    const timePart = d.toLocaleTimeString('en-US', {
        hour: 'numeric',
        minute: '2-digit',
    });
    return `${datePart} · ${timePart}`;
}

export function formatReadableDuration(totalSeconds?: number): string {
    const secs = Math.max(0, Math.round(Number(totalSeconds) || 0));
    const mins = Math.floor(secs / 60);
    const rem = secs % 60;
    if (mins === 0) return `${rem}s`;
    return `${mins}m ${rem}s`;
}

function getRecordTimestampMs(rec: SpeakingPartnerSessionRecord): number {
    const t = Date.parse(rec.endedAt || rec.startedAt || rec.date || '');
    return Number.isNaN(t) ? 0 : t;
}

function mergeSessionRecords(
    a: SpeakingPartnerSessionRecord,
    b: SpeakingPartnerSessionRecord
): SpeakingPartnerSessionRecord {
    const primary = (a.evaluation && !b.evaluation)
        ? a
        : (b.evaluation && !a.evaluation)
            ? b
            : ((b.messages?.length || 0) > (a.messages?.length || 0) ? b : a);
    const secondary = primary === a ? b : a;

    const durationSeconds = primary.durationSeconds || secondary.durationSeconds || primary.elapsed || secondary.elapsed || 0;
    const endedAt = primary.endedAt || secondary.endedAt || primary.startedAt || secondary.startedAt;
    const startedAt = primary.startedAt || secondary.startedAt || endedAt;

    return {
        ...secondary,
        ...primary,
        startedAt,
        endedAt,
        durationSeconds,
        elapsed: durationSeconds,
        durationFormatted: formatReadableDuration(durationSeconds),
        duration: formatReadableDuration(durationSeconds),
        dateFormatted: endedAt ? formatLocalSessionTimestamp(endedAt) : (primary.dateFormatted || secondary.dateFormatted),
        messages: (primary.messages && primary.messages.length >= (secondary.messages?.length || 0))
            ? primary.messages
            : (secondary.messages || []),
        evaluation: primary.evaluation ?? secondary.evaluation ?? null,
    };
}

/**
 * Deduplicate recordings by session ID and also collapse near-identical
 * legacy duplicate saves (same partner, message count, and timestamp within 90s).
 */
export function deduplicateSpeakingSessions(
    sessions: SpeakingPartnerSessionRecord[]
): SpeakingPartnerSessionRecord[] {
    const byId = new Map<string, SpeakingPartnerSessionRecord>();
    for (const item of sessions) {
        if (!item || typeof item !== 'object' || !item.id) continue;
        const normalized: SpeakingPartnerSessionRecord = {
            ...item,
            dateFormatted: item.endedAt ? formatLocalSessionTimestamp(item.endedAt) : (item.dateFormatted || item.date || ''),
            durationFormatted: formatReadableDuration(item.durationSeconds ?? item.elapsed ?? 0),
        };
        const existing = byId.get(normalized.id);
        byId.set(normalized.id, existing ? mergeSessionRecords(existing, normalized) : normalized);
    }

    // Collapse any legacy duplicates from before single-UUID generation (within 90s window, same partner & turn count)
    const collapsed: SpeakingPartnerSessionRecord[] = [];
    for (const rec of byId.values()) {
        const recMs = getRecordTimestampMs(rec);
        const recPartner = (rec.persona?.name || rec.partnerName || '').toLowerCase();
        const recCount = rec.messages?.length || 0;
        const recFirstText = (rec.messages?.[0]?.text || '').trim().slice(0, 60);

        const matchIdx = collapsed.findIndex((existing) => {
            const exMs = getRecordTimestampMs(existing);
            const exPartner = (existing.persona?.name || existing.partnerName || '').toLowerCase();
            const exCount = existing.messages?.length || 0;
            const exFirstText = (existing.messages?.[0]?.text || '').trim().slice(0, 60);
            if (!recPartner || recPartner !== exPartner) return false;
            if (recCount === 0 || recCount !== exCount) return false;
            if (recFirstText !== exFirstText) return false;
            return Math.abs(recMs - exMs) <= 90_000;
        });

        if (matchIdx >= 0) {
            collapsed[matchIdx] = mergeSessionRecords(collapsed[matchIdx], rec);
        } else {
            collapsed.push(rec);
        }
    }

    return collapsed
        .sort((a, b) => getRecordTimestampMs(b) - getRecordTimestampMs(a))
        .slice(0, MAX_SAVED_SESSIONS);
}

/**
 * Retrieve saved speaking partner sessions from LocalStorage.
 * Gracefully handles parsing errors, missing data, and invalid formats.
 */
export function getSavedSpeakingSessions(userId?: string): SpeakingPartnerSessionRecord[] {
    if (typeof window === 'undefined') return [];
    try {
        const key = getSpeakingStorageKey(userId);
        const raw = localStorage.getItem(key);
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed)) return [];
        return deduplicateSpeakingSessions(parsed);
    } catch (err) {
        console.error('[StephenStorage] Failed to load speaking partner sessions:', err);
        return [];
    }
}

function parseTranscriptStringToMessages(transcriptText: string): SpeakingPartnerSessionRecord['messages'] {
    if (!transcriptText) return [];
    return transcriptText
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line, idx) => {
            const isAi = /^(Examiner|Mohona|Strict Examiner|Priya|Alex|Sophia|Sofia|Noah)[^:]*:/i.test(line);
            const text = line.replace(/^[^:]{1,40}:\s*/, '').trim();
            return {
                id: idx + 1,
                sender: isAi ? ('ai' as const) : ('user' as const),
                text,
                timestamp: '',
            };
        });
}

/**
 * Fetch saved sessions from Supabase (`speaking_submissions`) and merge cleanly
 * with LocalStorage so past feedback, scoring, and transcripts persist across reloads/devices.
 */
export async function fetchMergedSpeakingSessions(userId?: string): Promise<SpeakingPartnerSessionRecord[]> {
    const localList = getSavedSpeakingSessions(userId);
    if (!userId) return localList;

    try {
        const baseQuery = (supabase as any)
            .from('speaking_submissions')
            .select('id, overall_band, fluency_score, lexical_score, grammar_score, pronunciation_score, transcript, question_prompt, raw_json_feedback, created_at')
            .eq('user_id', userId)
            .eq('question_prompt', 'IELTS Speaking Partner Session');
        const { data, error } = await applySupabaseWorkspaceFilter(baseQuery)
            .order('created_at', { ascending: false })
            .limit(40);

        if (error || !Array.isArray(data)) {
            return localList;
        }

        const remoteRecords: SpeakingPartnerSessionRecord[] = [];
        for (const row of data) {
            const raw = (row.raw_json_feedback && typeof row.raw_json_feedback === 'object')
                ? row.raw_json_feedback
                : {};
            const sid = String(raw.session_id || row.id);
            const endedAt = raw.ended_at || row.created_at;
            const startedAt = raw.started_at || endedAt;
            const durationSeconds = Number(raw.duration_seconds || 0);
            const persona = raw.persona || {
                id: 'mohona',
                name: 'Mohona',
                avatar: 'MH',
                color: 'bg-rose-500',
                voice: 'Mohona',
            };
            const messages = Array.isArray(raw.messages) && raw.messages.length > 0
                ? raw.messages
                : parseTranscriptStringToMessages(String(row.transcript || ''));

            let savedEval = raw.full_evaluation || null;
            if (!savedEval && row.overall_band != null && Number(row.overall_band) > 0 && raw.feedback) {
                savedEval = {
                    overallBand: Number(row.overall_band),
                    fluency: Number(row.fluency_score ?? row.overall_band),
                    lexical: Number(row.lexical_score ?? row.overall_band),
                    grammar: Number(row.grammar_score ?? row.overall_band),
                    pronunciation: Number(row.pronunciation_score ?? row.overall_band),
                    feedback: String(raw.feedback || ''),
                    strengths: Array.isArray(raw.strengths) ? raw.strengths : [],
                    improvements: Array.isArray(raw.improvements) ? raw.improvements : [],
                    corrections: Array.isArray(raw.corrections) ? raw.corrections : [],
                    pronunciationTips: Array.isArray(raw.pronunciationTips) ? raw.pronunciationTips : [],
                    vocabularySuggestions: Array.isArray(raw.vocabularySuggestions) ? raw.vocabularySuggestions : [],
                    subcriteriaProofs: raw.subcriteriaProofs || undefined,
                };
            }

            remoteRecords.push({
                id: sid,
                persona,
                partnerName: persona.name,
                partnerInitials: persona.avatar,
                partnerColor: persona.color,
                startedAt,
                endedAt,
                date: formatLocalSessionTimestamp(endedAt),
                dateFormatted: formatLocalSessionTimestamp(endedAt),
                duration: formatReadableDuration(durationSeconds),
                durationFormatted: formatReadableDuration(durationSeconds),
                durationSeconds,
                elapsed: durationSeconds,
                messages,
                evaluation: savedEval,
                audioUrl: raw.audio_url || null,
            });
        }

        const merged = deduplicateSpeakingSessions([...localList, ...remoteRecords]);
        if (typeof window !== 'undefined') {
            try {
                localStorage.setItem(getSpeakingStorageKey(userId), JSON.stringify(merged));
            } catch {
                // ignore quota issues
            }
        }
        return merged;
    } catch (err) {
        console.warn('[StephenStorage] Supabase session merge note:', err);
        return localList;
    }
}

/**
 * Save/upsert a speaking partner session to LocalStorage.
 * Deduplicates by session ID, preserves any existing evaluation, and notifies listeners.
 */
export function saveSpeakingSession(session: SpeakingPartnerSessionRecord, userId?: string): void {
    if (typeof window === 'undefined') return;
    try {
        const key = getSpeakingStorageKey(userId);
        const existing = getSavedSpeakingSessions(userId);
        const updated = deduplicateSpeakingSessions([session, ...existing]);
        localStorage.setItem(key, JSON.stringify(updated));
        window.dispatchEvent(new CustomEvent(UPDATE_EVENT_NAME, { detail: { sessionId: session.id, userId } }));
    } catch (err) {
        console.error('[StephenStorage] Failed to save speaking partner session:', err);
    }
}

/**
 * Update the cached evaluation and band scores of an existing session in place.
 * Preserves all conversation turns, timing, and persona metadata.
 */
export function updateSpeakingSessionEvaluation(sessionId: string, evaluation: any, userId?: string): void {
    if (typeof window === 'undefined' || !sessionId) return;
    try {
        const key = getSpeakingStorageKey(userId);
        const existing = getSavedSpeakingSessions(userId);
        let updatedCount = 0;
        const updated = existing.map(s => {
            if (s.id === sessionId) {
                updatedCount++;
                return { ...s, evaluation };
            }
            return s;
        });

        if (updatedCount > 0) {
            const deduped = deduplicateSpeakingSessions(updated);
            localStorage.setItem(key, JSON.stringify(deduped));
            window.dispatchEvent(new CustomEvent(UPDATE_EVENT_NAME, { detail: { sessionId, evaluation, userId } }));
        }
    } catch (err) {
        console.error('[StephenStorage] Failed to update session evaluation:', err);
    }
}

/**
 * Delete a specific session by ID.
 */
export function deleteSpeakingSession(sessionId: string, userId?: string): void {
    if (typeof window === 'undefined' || !sessionId) return;
    try {
        const key = getSpeakingStorageKey(userId);
        const existing = getSavedSpeakingSessions(userId);
        const updated = existing.filter(s => s.id !== sessionId);
        localStorage.setItem(key, JSON.stringify(updated));
        window.dispatchEvent(new CustomEvent(UPDATE_EVENT_NAME, { detail: { sessionId, userId } }));
    } catch (err) {
        console.error('[StephenStorage] Failed to delete session:', err);
    }
}

/**
 * Clear all saved speaking partner sessions (useful for test resets).
 */
export function clearSpeakingSessions(userId?: string): void {
    if (typeof window === 'undefined') return;
    try {
        const key = getSpeakingStorageKey(userId);
        localStorage.removeItem(key);
        window.dispatchEvent(new CustomEvent(UPDATE_EVENT_NAME, { detail: { userId } }));
    } catch (err) {
        console.error('[StephenStorage] Failed to clear speaking sessions:', err);
    }
}
