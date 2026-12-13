import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
    AlertCircle,
    BarChart3,
    Bookmark,
    Calendar,
    ChevronDown,
    ChevronRight,
    ChevronUp,
    Compass,
    FileText,
    HelpCircle,
    Sparkles,
    Trash2,
    TrendingUp,
    Trophy,
    X,
} from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';
import {
    readAttempts,
    persistAttempts,
    clearAttempts,
    transformExamAttemptRow,
    buildSegments,
    skillLabels,
    BUNDLES,
    DIAGNOSTIC_SUBSKILLS,
    MISTAKE_TOKENS,
    attemptStatus,
    ATTEMPTS_UPDATED_EVENT,
    type IeltsAttempt,
    type IeltsSkill,
    type IeltsBundleId,
    type DiagnosticSubSkill,
    type MistakeToken,
} from './ieltsShared';
import IELTSAnalysisView from './IELTSAnalysisView';
import {
    applySupabaseWorkspaceFilter,
    useWorkspace,
    WORKSPACES_UPDATED_EVENT,
} from '@/workspaceContext';
import '@/components/reports/reportsMotion.css';
import {
    REPORTS_EASE,
    REPORTS_SPRING,
    REPORTS_TAB_SPRING,
    ReportsGlassCard,
    ReportsSquircle,
    type SquircleTone,
} from '@/components/reports/ReportsGlassPrimitives';

const SKILLS: IeltsSkill[] = ['listening', 'reading', 'writing', 'speaking'];
const TARGET_BAND = 7.5;
const HISTORY_PAGE_SIZE = 10;

const SKILL_HEX: Record<IeltsSkill, string> = {
    listening: '#38bdf8',
    reading: '#34d399',
    writing: '#fbbf24',
    speaking: '#a78bfa',
};

const SKILL_SQUIRCLE_TONE: Record<IeltsSkill, SquircleTone> = {
    listening: 'blue',
    reading: 'emerald',
    writing: 'amber',
    speaking: 'violet',
};

const BUNDLE_HEX: Record<IeltsBundleId, string> = {
    sprint: '#8B5CF6',
    express: '#F43F5E',
    mock: '#10B981',
};

const TOKEN_TYPE_COLOR: Record<string, string> = {
    grammar: 'text-red-300 bg-red-500/10 border-red-400/20',
    vocab: 'text-amber-200 bg-amber-500/10 border-amber-400/20',
    logic: 'text-sky-300 bg-sky-500/10 border-sky-400/20',
};

const formatMins = (m?: number) => (m != null ? `${m}m` : '—');
interface IELTSDashboardProps {
    userEmail?: string;
    onNavigate?: (view: string) => void;
}

type DashboardAttempt = IeltsAttempt & {
    createdAtMs?: number;
    mistakeTokens?: { token: string; type: 'grammar' | 'vocab' | 'logic' }[];
    subSkillNotes?: { skill: IeltsSkill; subSkill: string; accuracyPct: number; note: string }[];
};

const VALID_SKILLS = new Set<IeltsSkill>(['listening', 'reading', 'writing', 'speaking']);
const normalizeSkill = (raw?: string): IeltsSkill => {
    const s = (raw || '').toLowerCase() as IeltsSkill;
    return VALID_SKILLS.has(s) ? s : 'reading';
};

const BUNDLE_LABEL_MAP: Record<string, string> = {
    sprint: 'Diagnostic Sprint',
    express: 'Express Output',
    mock: 'Full Cambridge Mock',
};

const parseCreatedMs = (iso?: string, fallbackDate?: string, fallbackId?: number | string): number => {
    if (iso) {
        const ms = Date.parse(iso);
        if (!isNaN(ms)) return ms;
    }
    if (fallbackDate) {
        const ms = Date.parse(fallbackDate);
        if (!isNaN(ms)) return ms;
    }
    const num = Number(fallbackId);
    return Number.isFinite(num) && num > 1000000000 ? num : 0;
};

const formatDateLabel = (iso?: string): string =>
    new Date(iso || Date.now()).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

const IELTSDashboard: React.FC<IELTSDashboardProps> = ({ userEmail: _userEmail, onNavigate }) => {
    const { activeWorkspace } = useWorkspace();
    const [attempts, setAttempts] = React.useState<DashboardAttempt[]>(() =>
        readAttempts().map((a) => ({ ...a, createdAtMs: parseCreatedMs(undefined, a.date, a.id) }))
    );
    const [activeUserId, setActiveUserId] = React.useState<string | undefined>(undefined);

    const loadAllReports = React.useCallback(async () => {
        const localBase = readAttempts();
        let userId: string | undefined;
        try {
            const { data: { session } } = await supabase.auth.getSession();
            userId = session?.user?.id;
            setActiveUserId(userId);
        } catch {
            // fallback to local only
        }

        const localScoped = userId ? readAttempts(userId) : [];
        const localCombinedMap = new Map<string, DashboardAttempt>();
        [...localScoped, ...localBase].forEach((a) => {
            const key = String(a.id);
            if (!localCombinedMap.has(key)) {
                localCombinedMap.set(key, {
                    ...a,
                    createdAtMs: parseCreatedMs(undefined, a.date, a.id),
                });
            }
        });

        if (!userId) {
            setAttempts(Array.from(localCombinedMap.values()));
            return;
        }

        const [examRes, partRes, writingRes, speakingRes] = await Promise.allSettled([
            applySupabaseWorkspaceFilter(
                (supabase as any)
                    .from('exam_attempts')
                    .select('*')
                    .eq('user_id', userId)
            )
                .order('created_at', { ascending: false })
                .limit(100),
            applySupabaseWorkspaceFilter(
                (supabase as any)
                    .from('part_practice_attempts')
                    .select('*')
                    .eq('user_id', userId)
            )
                .order('created_at', { ascending: false })
                .limit(100),
            applySupabaseWorkspaceFilter(
                (supabase as any)
                    .from('writing_submissions')
                    .select('*')
                    .eq('user_id', userId)
            )
                .order('created_at', { ascending: false })
                .limit(100),
            applySupabaseWorkspaceFilter(
                (supabase as any)
                    .from('speaking_submissions')
                    .select('*')
                    .eq('user_id', userId)
            )
                .order('created_at', { ascending: false })
                .limit(100),
        ]);

        const dbRows: DashboardAttempt[] = [];

        if (examRes.status === 'fulfilled' && Array.isArray(examRes.value?.data)) {
            for (const row of examRes.value.data) {
                const base = transformExamAttemptRow(row, normalizeSkill(row.module));
                const skill = normalizeSkill(row.module);
                const bundleKey = String(row.answers_payload?.bundle || row.test_id || '').toLowerCase();
                const matchedBundle = Object.keys(BUNDLE_LABEL_MAP).find((k) => bundleKey.includes(k));
                const totalQ = Number(row.total_questions || 0);
                const correctQ = Number(row.correct_count || 0);
                const criteria: { label: string; band: number }[] | undefined = Array.isArray(row.answers_payload?.evaluation?.criteria)
                    ? row.answers_payload.evaluation.criteria
                        .filter((c: any) => c && (c.label || c.name) && c.band != null)
                        .map((c: any) => ({ label: String(c.label || c.name), band: Number(c.band) }))
                    : undefined;

                dbRows.push({
                    ...base,
                    skill,
                    module: skill,
                    bundle: row.answers_payload?.bundle_label || (matchedBundle ? BUNDLE_LABEL_MAP[matchedBundle] : base.bundle),
                    criteria,
                    createdAtMs: parseCreatedMs(row.created_at, base.date, row.id),
                    subSkillNotes: totalQ > 0 ? [{
                        skill,
                        subSkill: `${skillLabels[skill]} Accuracy`,
                        accuracyPct: Math.round((correctQ / totalQ) * 100),
                        note: `${correctQ}/${totalQ} correct in ${base.title || skillLabels[skill]}`,
                    }] : undefined,
                });
            }
        }

        if (partRes.status === 'fulfilled' && Array.isArray(partRes.value?.data)) {
            for (const row of partRes.value.data) {
                const skill = normalizeSkill(row.module);
                const details = row.detailed_results || {};
                const criteria: { label: string; band: number }[] = [];
                if (Array.isArray(details.criteria)) {
                    for (const c of details.criteria) {
                        if (c?.label && (c.score != null || c.band != null)) {
                            criteria.push({ label: String(c.label), band: Number(c.score ?? c.band) });
                        }
                    }
                } else if (details.four_pillars && typeof details.four_pillars === 'object') {
                    const p = details.four_pillars;
                    if (p.ta != null) criteria.push({ label: 'Task Achievement', band: Number(p.ta) });
                    if (p.cc != null) criteria.push({ label: 'Coherence & Cohesion', band: Number(p.cc) });
                    if (p.lr != null) criteria.push({ label: 'Lexical Resource', band: Number(p.lr) });
                    if (p.gra != null) criteria.push({ label: 'Grammar Accuracy', band: Number(p.gra) });
                    if (p.fc != null) criteria.push({ label: 'Fluency & Coherence', band: Number(p.fc) });
                    if (p.pr != null) criteria.push({ label: 'Pronunciation', band: Number(p.pr) });
                }

                const mistakeTokens: { token: string; type: 'grammar' | 'vocab' | 'logic' }[] = [];
                if (Array.isArray(details.highlights)) {
                    for (const h of details.highlights) {
                        if (h?.text && (h.type === 'grammar' || h.type === 'vocab')) {
                            mistakeTokens.push({ token: `"${String(h.text).slice(0, 32)}"`, type: h.type });
                        }
                    }
                }

                const totalQ = Number(row.total_questions || 0);
                const rawQ = Number(row.raw_score || 0);
                const accPct = row.accuracy_percentage != null
                    ? Number(row.accuracy_percentage)
                    : (totalQ > 0 ? Math.round((rawQ / totalQ) * 100) : Math.round((Number(row.band_score || 0) / 9) * 100));

                dbRows.push({
                    id: `part-${row.id}`,
                    skill,
                    module: skill,
                    band: Number(row.band_score || 0),
                    score: totalQ > 0 ? rawQ : undefined,
                    book_number: row.book_number ? Number(row.book_number) : undefined,
                    test_number: row.test_number ? Number(row.test_number) : undefined,
                    is_general: row.category === 'general',
                    title: row.exam_title || row.scoped_target || `${skillLabels[skill]} Drill`,
                    date: formatDateLabel(row.created_at),
                    timeSpent: row.time_spent_seconds ? Math.max(1, Math.round(row.time_spent_seconds / 60)) : undefined,
                    criteria: criteria.length > 0 ? criteria : undefined,
                    createdAtMs: parseCreatedMs(row.created_at, undefined, row.id),
                    mistakeTokens: mistakeTokens.length > 0 ? mistakeTokens : undefined,
                    subSkillNotes: [{
                        skill,
                        subSkill: row.scoped_target || `Part ${row.part_number || 1}`,
                        accuracyPct: Math.max(0, Math.min(100, accPct)),
                        note: totalQ > 0
                            ? `${rawQ}/${totalQ} correct in ${row.scoped_target || 'Practice Drill'}`
                            : `Band ${Number(row.band_score || 0).toFixed(1)} in ${row.scoped_target || 'Practice Drill'}`,
                    }],
                });
            }
        }

        if (writingRes.status === 'fulfilled' && Array.isArray(writingRes.value?.data)) {
            for (const row of writingRes.value.data) {
                const ev = row.evaluation || {};
                const criteria: { label: string; band: number }[] = [];
                if (Array.isArray(ev.criteria)) {
                    for (const c of ev.criteria) {
                        const b = c?.band ?? c?.score;
                        if (b != null) criteria.push({ label: String(c.name || c.label || c.code || 'Criterion'), band: Number(b) });
                    }
                } else if (ev.criteria_scores && typeof ev.criteria_scores === 'object') {
                    const cs = ev.criteria_scores;
                    if (cs.task_achievement != null || cs.task_response != null) criteria.push({ label: 'Task Response', band: Number(cs.task_achievement ?? cs.task_response) });
                    if (cs.coherence_cohesion != null) criteria.push({ label: 'Coherence & Cohesion', band: Number(cs.coherence_cohesion) });
                    if (cs.lexical_resource != null) criteria.push({ label: 'Lexical Resource', band: Number(cs.lexical_resource) });
                    if (cs.grammatical_accuracy != null || cs.grammatical_range != null) criteria.push({ label: 'Grammar Accuracy', band: Number(cs.grammatical_accuracy ?? cs.grammatical_range) });
                }

                const essayText = String(row.task2_response || row.task1_response || '');
                const mistakeTokens: { token: string; type: 'grammar' | 'vocab' | 'logic' }[] = [];
                if (Array.isArray(ev.segments)) {
                    for (const seg of ev.segments) {
                        if (seg?.text && (seg.kind === 'grammar' || seg.kind === 'vocab')) {
                            mistakeTokens.push({ token: `"${String(seg.text).trim().slice(0, 32)}"`, type: seg.kind });
                        }
                    }
                } else if (essayText) {
                    for (const seg of buildSegments(essayText)) {
                        if (seg.kind === 'grammar' || seg.kind === 'vocab') {
                            mistakeTokens.push({ token: `"${seg.text.trim().slice(0, 32)}"`, type: seg.kind });
                        }
                    }
                }

                const book = row.book_or_set_number ? Number(row.book_or_set_number) : undefined;
                const test = row.test_number ? Number(row.test_number) : undefined;
                const taskType: IeltsAttempt['taskType'] = row.task2_response && row.task1_response
                    ? 'full_mock'
                    : (row.task2_response ? 'task2' : 'task1');

                dbRows.push({
                    id: `writing-${row.id}`,
                    skill: 'writing',
                    module: 'writing',
                    band: Number(row.overall_band ?? ev.overallBand ?? ev.overall_band ?? 0),
                    book_number: book,
                    test_number: test,
                    is_general: row.module_type === 'general',
                    taskType,
                    title: book && test ? `Cambridge ${book} — Test ${test}` : 'Writing Submission',
                    date: formatDateLabel(row.created_at),
                    timeSpent: taskType === 'full_mock' ? 60 : taskType === 'task2' ? 40 : 20,
                    criteria: criteria.length > 0 ? criteria : undefined,
                    evaluation: row.evaluation,
                    essayText,
                    createdAtMs: parseCreatedMs(row.created_at, undefined, row.id),
                    mistakeTokens: mistakeTokens.length > 0 ? mistakeTokens : undefined,
                });
            }
        }

        if (speakingRes.status === 'fulfilled' && Array.isArray(speakingRes.value?.data)) {
            for (const row of speakingRes.value.data) {
                const fb = row.raw_json_feedback || {};
                const subScores = fb.sub_scores || {};
                const criteria: { label: string; band: number }[] = [];
                const fc = row.fluency_score ?? subScores.fluency;
                const lr = row.lexical_score ?? subScores.lexical;
                const gra = row.grammar_score ?? subScores.grammar;
                const pr = row.pronunciation_score ?? subScores.pronunciation;
                if (fc != null) criteria.push({ label: 'Fluency & Coherence', band: Number(fc) });
                if (lr != null) criteria.push({ label: 'Lexical Resource', band: Number(lr) });
                if (gra != null) criteria.push({ label: 'Grammar Accuracy', band: Number(gra) });
                if (pr != null) criteria.push({ label: 'Pronunciation', band: Number(pr) });

                const mistakeTokens: { token: string; type: 'grammar' | 'vocab' | 'logic' }[] = [];
                if (Array.isArray(fb.questions)) {
                    for (const q of fb.questions) {
                        if (Array.isArray(q?.diagnosticTokens)) {
                            for (const t of q.diagnosticTokens) {
                                if (t?.text && (t.type === 'grammar' || t.type === 'filler' || t.type === 'vocab')) {
                                    mistakeTokens.push({
                                        token: `"${String(t.text).trim().slice(0, 32)}"`,
                                        type: t.type === 'grammar' ? 'grammar' : 'vocab',
                                    });
                                }
                            }
                        }
                    }
                }

                dbRows.push({
                    id: `speaking-${row.id}`,
                    skill: 'speaking',
                    module: 'speaking',
                    band: Number(row.teacher_override_band ?? row.overall_band ?? 0),
                    title: row.question_prompt || 'Speaking Studio Session',
                    date: formatDateLabel(row.created_at),
                    timeSpent: fb.duration_seconds ? Math.max(1, Math.round(fb.duration_seconds / 60)) : 15,
                    criteria: criteria.length > 0 ? criteria : undefined,
                    evaluation: fb,
                    createdAtMs: parseCreatedMs(row.created_at, undefined, row.id),
                    mistakeTokens: mistakeTokens.length > 0 ? mistakeTokens : undefined,
                });
            }
        }

        const seenIds = new Set<string>(dbRows.map((d) => String(d.id)));
        const merged: DashboardAttempt[] = [...dbRows];
        localCombinedMap.forEach((loc, key) => {
            if (!seenIds.has(key)) {
                merged.push(loc);
            }
        });

        setAttempts(merged);
    }, []);

    React.useEffect(() => {
        loadAllReports();
        window.addEventListener(ATTEMPTS_UPDATED_EVENT, loadAllReports);
        window.addEventListener(WORKSPACES_UPDATED_EVENT, loadAllReports);
        const { data: { subscription } } = supabase.auth.onAuthStateChange(() => {
            loadAllReports();
        });
        return () => {
            window.removeEventListener(ATTEMPTS_UPDATED_EVENT, loadAllReports);
            window.removeEventListener(WORKSPACES_UPDATED_EVENT, loadAllReports);
            subscription.unsubscribe();
        };
    }, [loadAllReports]);

    const [expandedSkill, setExpandedSkill] = React.useState<IeltsSkill | null>(null);
    const [moduleFilter, setModuleFilter] = React.useState<'all' | IeltsSkill>('all');
    const [statusFilter, setStatusFilter] = React.useState<'all' | 'approved' | 'developing' | 'at-risk'>('all');
    const [visibleHistoryCount, setVisibleHistoryCount] = React.useState(HISTORY_PAGE_SIZE);
    const [analysis, setAnalysis] = React.useState<{ attemptId?: number | string; bundleId?: IeltsBundleId } | null>(null);
    const [showQuickGuide, setShowQuickGuide] = React.useState(false);
    const [hoveredIndex, setHoveredIndex] = React.useState<number | null>(null);

    React.useEffect(() => {
        setVisibleHistoryCount(HISTORY_PAGE_SIZE);
    }, [moduleFilter, statusFilter, activeWorkspace?.id]);

    React.useEffect(() => {
        if (!showQuickGuide) return;
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') setShowQuickGuide(false);
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [showQuickGuide]);

    const newestFirst = [...attempts].sort(
        (a, b) =>
            (b.createdAtMs ?? parseCreatedMs(undefined, b.date, b.id)) -
            (a.createdAtMs ?? parseCreatedMs(undefined, a.date, a.id))
    );

    // KPI Metrics
    const completedCount = attempts.length;
    const scoredCount = attempts.filter((a) => a.band > 0).length;
    const bestScore = attempts.length > 0 ? Math.max(...attempts.map((a) => a.band)).toFixed(1) : '0.0';
    const sevenDaysAgoMs = Date.now() - 7 * 24 * 60 * 60 * 1000;
    const thisWeekCount = attempts.filter((a) => {
        const ms = a.createdAtMs ?? parseCreatedMs(undefined, a.date, a.id);
        return ms > 0 ? ms >= sevenDaysAgoMs : false;
    }).length;

    // Skills breakdown metrics
    const readingAttempts = attempts.filter((a) => a.skill === 'reading');
    const readingCount = readingAttempts.length;
    const readingAvg = readingCount > 0 ? readingAttempts.reduce((s, a) => s + a.band, 0) / readingCount : 0;

    const listeningAttempts = attempts.filter((a) => a.skill === 'listening');
    const listeningCount = listeningAttempts.length;
    const listeningAvg = listeningCount > 0 ? listeningAttempts.reduce((s, a) => s + a.band, 0) / listeningCount : 0;

    const writingAttempts = attempts.filter((a) => a.skill === 'writing');
    const writingCount = writingAttempts.length;
    const writingAvg = writingCount > 0 ? writingAttempts.reduce((s, a) => s + a.band, 0) / writingCount : 0;

    const speakingAttempts = attempts.filter((a) => a.skill === 'speaking');
    const speakingCount = speakingAttempts.length;
    const speakingAvg = speakingCount > 0 ? speakingAttempts.reduce((s, a) => s + a.band, 0) / speakingCount : 0;

    const skillBests = SKILLS.map((skill) => {
        const skillAttempts = newestFirst.filter((a) => a.skill === skill);
        const best = skillAttempts.length > 0 ? Math.max(...skillAttempts.map((a) => a.band)) : 0;
        const recent = skillAttempts[0] ?? null;
        return { skill, best, recent, count: skillAttempts.length, skillAttempts };
    });

    // Live Sub-Skill Error Breakdown & Mistake Tokens derived from real attempts
    const hasRealAttempts = attempts.length > 0;
    const liveDiagnosticSubskills: DiagnosticSubSkill[] = React.useMemo(() => {
        if (!hasRealAttempts) return DIAGNOSTIC_SUBSKILLS;

        const agg = new Map<string, { skill: IeltsSkill; subSkill: string; bandSum: number; accSum: number; count: number; accCount: number; latestNote: string }>();

        for (const a of newestFirst) {
            if (a.criteria && a.criteria.length > 0) {
                for (const c of a.criteria) {
                    const key = `${a.skill}::${c.label}`;
                    const cur = agg.get(key) || { skill: a.skill, subSkill: c.label, bandSum: 0, accSum: 0, count: 0, accCount: 0, latestNote: '' };
                    cur.bandSum += Number(c.band || 0);
                    cur.count += 1;
                    cur.latestNote = `Avg Band ${(cur.bandSum / cur.count).toFixed(1)} across ${cur.count} evaluation${cur.count === 1 ? '' : 's'}`;
                    agg.set(key, cur);
                }
            }
            if (a.subSkillNotes && a.subSkillNotes.length > 0) {
                for (const s of a.subSkillNotes) {
                    const key = `${s.skill}::${s.subSkill}`;
                    const cur = agg.get(key) || { skill: s.skill, subSkill: s.subSkill, bandSum: 0, accSum: 0, count: 0, accCount: 0, latestNote: s.note };
                    cur.accSum += s.accuracyPct;
                    cur.accCount += 1;
                    if (!cur.latestNote) cur.latestNote = s.note;
                    agg.set(key, cur);
                }
            }
        }

        // Ensure any practiced skill without detailed criteria/notes still appears with live averages
        for (const sb of skillBests) {
            if (sb.count === 0) continue;
            const hasSkillEntry = Array.from(agg.values()).some((v) => v.skill === sb.skill);
            if (!hasSkillEntry) {
                const avgBand = sb.skillAttempts.reduce((sum, a) => sum + a.band, 0) / sb.count;
                agg.set(`${sb.skill}::Overall Band Gap`, {
                    skill: sb.skill,
                    subSkill: `${skillLabels[sb.skill]} Performance`,
                    bandSum: avgBand * sb.count,
                    accSum: 0,
                    count: sb.count,
                    accCount: 0,
                    latestNote: `Avg Band ${avgBand.toFixed(1)} across ${sb.count} attempt${sb.count === 1 ? '' : 's'}`,
                });
            }
        }

        const list: DiagnosticSubSkill[] = Array.from(agg.values()).map((entry) => {
            let weight = 50;
            let note = entry.latestNote;
            if (entry.accCount > 0) {
                const avgAcc = entry.accSum / entry.accCount;
                weight = Math.max(8, Math.min(95, Math.round(100 - avgAcc)));
                if (entry.accCount > 1) {
                    note = `${Math.round(avgAcc)}% avg accuracy across ${entry.accCount} sessions`;
                }
            } else if (entry.count > 0) {
                const avgBand = entry.bandSum / entry.count;
                weight = Math.max(8, Math.min(95, Math.round(((9 - avgBand) / 9) * 100)));
                note = `Avg Band ${avgBand.toFixed(1)} across ${entry.count} evaluation${entry.count === 1 ? '' : 's'}`;
            }
            return {
                skill: entry.skill,
                subSkill: entry.subSkill,
                weight,
                note,
            };
        });

        list.sort((a, b) => b.weight - a.weight);
        return list.length > 0 ? list.slice(0, 9) : DIAGNOSTIC_SUBSKILLS;
    }, [hasRealAttempts, newestFirst, skillBests]);

    const liveMistakeTokens: MistakeToken[] = React.useMemo(() => {
        if (!hasRealAttempts) return MISTAKE_TOKENS;
        const counts = new Map<string, { token: string; type: 'grammar' | 'vocab' | 'logic'; occurrences: number }>();
        for (const a of newestFirst) {
            for (const mt of a.mistakeTokens || []) {
                const key = `${mt.type}::${mt.token.toLowerCase()}`;
                const cur = counts.get(key);
                if (cur) {
                    cur.occurrences += 1;
                } else {
                    counts.set(key, { token: mt.token, type: mt.type, occurrences: 1 });
                }
            }
        }
        const sorted = Array.from(counts.values()).sort((a, b) => b.occurrences - a.occurrences).slice(0, 8);
        if (sorted.length > 0) return sorted;

        // Synthesize actionable focus tokens from lower-scoring attempts if no text-level slips recorded
        const lowSkillTokens: MistakeToken[] = skillBests
            .filter((sb) => sb.count > 0)
            .map((sb) => {
                const avg = sb.skillAttempts.reduce((s, a) => s + a.band, 0) / sb.count;
                return {
                    token: `${skillLabels[sb.skill]} · Avg ${avg.toFixed(1)}`,
                    type: avg < 6.5 ? 'logic' : 'vocab',
                    occurrences: sb.count,
                };
            });
        return lowSkillTokens.length > 0 ? lowSkillTokens : MISTAKE_TOKENS;
    }, [hasRealAttempts, newestFirst, skillBests]);

    const bundleStats = BUNDLES.map((b) => {
        const bundleAttempts = attempts.filter((a) => a.bundle === b.label);
        const avg = bundleAttempts.length > 0
            ? bundleAttempts.reduce((sum, a) => sum + a.band, 0) / bundleAttempts.length
            : 0;
        return { id: b.id, label: b.label, avg, count: bundleAttempts.length };
    });

    const filtered = newestFirst.filter((a) => {
        const moduleOk = moduleFilter === 'all' || a.skill === moduleFilter;
        const status = attemptStatus(a.band).label.toLowerCase().replace(' ', '-');
        const statusOk = statusFilter === 'all' || status === statusFilter;
        return moduleOk && statusOk;
    });
    const visibleHistoryRows = filtered.slice(0, visibleHistoryCount);
    const remainingCount = Math.max(0, filtered.length - visibleHistoryRows.length);

    const formatShortDate = (dateStr?: string) => {
        if (!dateStr) return '';
        try {
            const d = new Date(dateStr);
            if (!isNaN(d.getTime())) {
                return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
            }
        } catch {}
        const parts = dateStr.split(',');
        return parts[0].trim();
    };

    const chart = (() => {
        const ordered = [...newestFirst].reverse();
        if (ordered.length === 0) return null;
        const width = 640;
        const height = 210;
        const padX = 40;
        const padY = 24;
        const padBottom = 34;
        const innerW = width - padX * 2;
        const innerH = height - padY - padBottom;
        const stepX = ordered.length > 1 ? innerW / (ordered.length - 1) : 0;
        const yFor = (band: number) => padY + innerH - (Math.max(0, Math.min(9, band)) / 9) * innerH;
        const gridLines = [9, 7, 5, 3, 0];

        const pointsData = ordered.map((a, i) => {
            const x = ordered.length > 1 ? padX + i * stepX : padX + innerW / 2;
            const y = yFor(a.band);
            return {
                attempt: a,
                x,
                y,
                shortDate: formatShortDate(a.date),
            };
        });

        const polyline = pointsData.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');

        return {
            width,
            height,
            padX,
            padY,
            innerH,
            ordered,
            gridLines,
            yFor,
            pointsData,
            polyline,
        };
    })();

    const activeHoverIndex = hoveredIndex !== null && hoveredIndex < (chart?.pointsData.length ?? 0)
        ? hoveredIndex
        : (chart?.pointsData.length ? Math.max(0, chart.pointsData.length - 4) : null);
    const activeHoverPoint = activeHoverIndex !== null && chart ? chart.pointsData[activeHoverIndex] : null;

    return (
        <div className="reports-shell min-h-full p-6 md:p-8">
            <div className="reports-ambient-backdrop" aria-hidden="true">
                <div className="reports-ambient-orb-warm" />
                <div className="reports-ambient-orb-cool" />
            </div>

            <div className="relative z-10 space-y-6">
                {/* ── 1. Page Header Section ── */}
                <section className="space-y-3">
                    {/* Top Breadcrumb & Quick Guide */}
                    <div className="flex items-center justify-between gap-3">
                        <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-sm font-medium">
                            <button
                                type="button"
                                onClick={() => onNavigate?.('dashboard')}
                                className="text-[#A1A1AA] hover:text-[#F4F4F5] transition-colors cursor-pointer"
                            >
                                Overview
                            </button>
                            <ChevronRight className="w-3.5 h-3.5 text-[#71717A] shrink-0" strokeWidth={1.75} />
                            <span className="text-[#F4F4F5] font-semibold tracking-tight">My Reports</span>
                        </nav>

                        <motion.button
                            type="button"
                            whileTap={{ scale: 0.96 }}
                            transition={REPORTS_SPRING}
                            onClick={() => setShowQuickGuide(true)}
                            className="reports-glass-control inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium text-[#A1A1AA] hover:text-[#F4F4F5] cursor-pointer"
                        >
                            <HelpCircle className="w-3.5 h-3.5 text-amber-400/90" strokeWidth={1.75} />
                            <span>Quick guide</span>
                        </motion.button>
                    </div>

                    {/* Title & Right Action Button */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-1 pb-1">
                        <div>
                            <h1 className="text-3xl md:text-4xl font-bold tracking-[-0.02em] text-[#F4F4F5]">My Reports</h1>
                            <p className="text-sm text-[#A1A1AA] mt-1">Track your progress across all IELTS skills</p>
                        </div>

                        <div className="flex items-center gap-3">
                            <motion.button
                                type="button"
                                whileTap={{ scale: 0.96 }}
                                transition={REPORTS_SPRING}
                                onClick={() => onNavigate?.('dashboard')}
                                className="reports-glass-control px-4 py-2 rounded-full text-sm font-medium text-[#F4F4F5] inline-flex items-center gap-2 cursor-pointer"
                            >
                                <Compass className="w-4 h-4 text-amber-400" strokeWidth={1.75} />
                                <span>Dashboard</span>
                            </motion.button>
                        </div>
                    </div>

                    {/* ── 2. Top Metric Cards Row (Grid of 4) ── */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-2">
                        {/* Card 1: Completed Reports */}
                        <ReportsGlassCard interactive staggerIndex={0} className="p-5 flex flex-col justify-between">
                            <div className="flex items-start justify-between gap-3">
                                <div>
                                    <p className="text-[11px] uppercase tracking-wider text-[#A1A1AA] font-semibold">COMPLETED REPORTS</p>
                                    <p className="text-3xl font-bold tracking-tight tabular-nums text-[#F4F4F5] mt-2">{completedCount}</p>
                                    <p className="text-xs text-[#71717A] mt-1 tabular-nums">{completedCount} all reports</p>
                                </div>
                                <ReportsSquircle tone="rose">
                                    <FileText className="w-5 h-5" strokeWidth={1.75} />
                                </ReportsSquircle>
                            </div>
                        </ReportsGlassCard>

                        {/* Card 2: Scored Reports */}
                        <ReportsGlassCard interactive staggerIndex={1} className="p-5 flex flex-col justify-between">
                            <div className="flex items-start justify-between gap-3">
                                <div>
                                    <p className="text-[11px] uppercase tracking-wider text-[#A1A1AA] font-semibold">SCORED REPORTS</p>
                                    <p className="text-3xl font-bold tracking-tight tabular-nums text-[#F4F4F5] mt-2">{scoredCount}</p>
                                    <p className="text-xs text-[#71717A] mt-1">with a result</p>
                                </div>
                                <ReportsSquircle tone="blue">
                                    <TrendingUp className="w-5 h-5" strokeWidth={1.75} />
                                </ReportsSquircle>
                            </div>
                        </ReportsGlassCard>

                        {/* Card 3: Best Score */}
                        <ReportsGlassCard interactive staggerIndex={2} className="p-5 flex flex-col justify-between">
                            <div className="flex items-start justify-between gap-3">
                                <div>
                                    <p className="text-[11px] uppercase tracking-wider text-[#A1A1AA] font-semibold">BEST SCORE</p>
                                    <p className="text-3xl font-bold tracking-tight tabular-nums text-amber-400 mt-2">{bestScore}</p>
                                    <p className="text-xs text-[#71717A] mt-1">personal best</p>
                                </div>
                                <ReportsSquircle tone="amber">
                                    <Trophy className="w-5 h-5" strokeWidth={1.75} />
                                </ReportsSquircle>
                            </div>
                        </ReportsGlassCard>

                        {/* Card 4: This Week */}
                        <ReportsGlassCard interactive staggerIndex={3} className="p-5 flex flex-col justify-between">
                            <div className="flex items-start justify-between gap-3">
                                <div>
                                    <p className="text-[11px] uppercase tracking-wider text-[#A1A1AA] font-semibold">THIS WEEK</p>
                                    <p className="text-3xl font-bold tracking-tight tabular-nums text-[#F4F4F5] mt-2">{thisWeekCount}</p>
                                    <p className="text-xs text-[#71717A] mt-1">tests taken</p>
                                </div>
                                <ReportsSquircle tone="emerald">
                                    <Calendar className="w-5 h-5" strokeWidth={1.75} />
                                </ReportsSquircle>
                            </div>
                        </ReportsGlassCard>
                    </div>
                </section>

                {/* ── 3. PERFORMANCE OVERVIEW Section (Grid Layout) ── */}
                <section className="space-y-3">
                    <div className="flex items-center gap-2 pt-1 pb-1">
                        <BarChart3 className="w-4 h-4 text-[#A1A1AA]" strokeWidth={1.75} />
                        <h2 className="text-[12px] uppercase font-bold tracking-wider text-[#A1A1AA]">PERFORMANCE OVERVIEW</h2>
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                        {/* Left Card: Score Progress Graph */}
                        <ReportsGlassCard staggerIndex={4} className="p-6 flex flex-col justify-between">
                            <div>
                                <div className="flex items-center justify-between mb-4">
                                    <div className="flex items-center gap-2.5">
                                        <ReportsSquircle size="sm" tone="rose">
                                            <TrendingUp className="w-4 h-4" strokeWidth={1.75} />
                                        </ReportsSquircle>
                                        <h3 className="text-base font-semibold tracking-tight text-[#F4F4F5]">Score Progress</h3>
                                    </div>
                                    <span className="text-xs font-medium text-[#71717A] tabular-nums">Band 0–9</span>
                                </div>

                                {/* Chart with Interactive Floating Glass Tooltip */}
                                <div className="relative w-full">
                                    {chart ? (
                                        <>
                                            <svg viewBox={`0 0 ${chart.width} ${chart.height}`} className="w-full h-auto overflow-visible">
                                                {/* Dotted Grid Lines & Y-axis labels */}
                                                {chart.gridLines.map((b) => (
                                                    <g key={b}>
                                                        <line
                                                            x1={chart.padX}
                                                            y1={chart.yFor(b)}
                                                            x2={chart.width - chart.padX}
                                                            y2={chart.yFor(b)}
                                                            stroke="rgba(255,255,255,0.06)"
                                                            strokeDasharray="3 3"
                                                        />
                                                        <text
                                                            x={chart.padX - 10}
                                                            y={chart.yFor(b) + 3.5}
                                                            textAnchor="end"
                                                            fontSize="10"
                                                            fill="rgba(255,255,255,0.38)"
                                                            className="font-mono tabular-nums"
                                                        >
                                                            {b}
                                                        </text>
                                                    </g>
                                                ))}

                                                {/* Active vertical guideline if a point is hovered */}
                                                {activeHoverPoint && (
                                                    <line
                                                        x1={activeHoverPoint.x}
                                                        y1={chart.padY}
                                                        x2={activeHoverPoint.x}
                                                        y2={chart.padY + chart.innerH}
                                                        stroke="rgba(255,255,255,0.35)"
                                                        strokeWidth="1.25"
                                                        strokeDasharray="3 3"
                                                    />
                                                )}

                                                {/* Polyline connecting points */}
                                                <polyline
                                                    points={chart.polyline}
                                                    fill="none"
                                                    stroke="#60a5fa"
                                                    strokeOpacity="0.85"
                                                    strokeWidth="2.25"
                                                    strokeLinejoin="round"
                                                    strokeLinecap="round"
                                                />

                                                {/* Data Points */}
                                                {chart.pointsData.map((pt, i) => {
                                                    const dotColor = SKILL_HEX[pt.attempt.skill] || '#38bdf8';
                                                    const isHovered = activeHoverIndex === i;
                                                    return (
                                                        <g key={pt.attempt.id}>
                                                            {isHovered && (
                                                                <circle
                                                                    cx={pt.x}
                                                                    cy={pt.y}
                                                                    r={10}
                                                                    fill={dotColor}
                                                                    fillOpacity={0.18}
                                                                    stroke={dotColor}
                                                                    strokeOpacity={0.45}
                                                                    strokeWidth="1"
                                                                />
                                                            )}
                                                            <circle
                                                                cx={pt.x}
                                                                cy={pt.y}
                                                                r={isHovered ? 5.5 : 4}
                                                                fill={dotColor}
                                                                stroke="#13151B"
                                                                strokeWidth="2"
                                                                className="transition-all duration-150"
                                                            />
                                                            {/* Transparent hit target for hover */}
                                                            <circle
                                                                cx={pt.x}
                                                                cy={pt.y}
                                                                r="14"
                                                                fill="transparent"
                                                                className="cursor-pointer"
                                                                onMouseEnter={() => setHoveredIndex(i)}
                                                                onClick={() => setHoveredIndex(i)}
                                                            />
                                                            {/* X-axis date labels */}
                                                            <text
                                                                x={pt.x}
                                                                y={chart.height - 10}
                                                                textAnchor="middle"
                                                                fontSize="9"
                                                                fill={isHovered ? 'rgba(244,244,245,0.9)' : 'rgba(255,255,255,0.36)'}
                                                                className="font-mono select-none tabular-nums"
                                                            >
                                                                {pt.shortDate}
                                                            </text>
                                                        </g>
                                                    );
                                                })}
                                            </svg>

                                            {/* Floating Liquid Glass Tooltip */}
                                            {activeHoverPoint && (
                                                <div
                                                    className="reports-glass-floating absolute pointer-events-none rounded-[14px] px-3 py-2 text-center z-20 transition-all duration-150 -translate-x-1/2 -translate-y-full mb-3 min-w-[116px]"
                                                    style={{
                                                        left: `${(activeHoverPoint.x / chart.width) * 100}%`,
                                                        top: `${(activeHoverPoint.y / chart.height) * 100}%`,
                                                    }}
                                                >
                                                    <p className="text-[11px] font-medium text-[#A1A1AA] leading-tight tabular-nums">
                                                        {activeHoverPoint.shortDate}
                                                    </p>
                                                    <p className="text-xs font-semibold text-[#F4F4F5] leading-tight mt-1 tabular-nums flex items-center justify-center gap-1.5">
                                                        <span
                                                            className="w-2 h-2 rounded-full shrink-0"
                                                            style={{ backgroundColor: SKILL_HEX[activeHoverPoint.attempt.skill] }}
                                                        />
                                                        <span>
                                                            {skillLabels[activeHoverPoint.attempt.skill]}: {activeHoverPoint.attempt.band.toFixed(1)}
                                                        </span>
                                                    </p>
                                                </div>
                                            )}
                                        </>
                                    ) : (
                                        <p className="text-sm text-[#71717A] py-12 text-center">No attempts recorded yet.</p>
                                    )}
                                </div>
                            </div>

                            {/* Bottom Legend */}
                            <div className="flex flex-wrap items-center justify-center gap-5 pt-4 border-t border-white/[0.06] mt-3">
                                {SKILLS.map((s) => (
                                    <span key={s} className="flex items-center gap-2 text-xs text-[#A1A1AA] font-medium">
                                        <span className="w-2 h-2 rounded-full" style={{ backgroundColor: SKILL_HEX[s] }} />
                                        {skillLabels[s]}
                                    </span>
                                ))}
                            </div>
                        </ReportsGlassCard>

                        {/* Right Card: Skills Breakdown */}
                        <ReportsGlassCard staggerIndex={5} className="p-6 flex flex-col justify-between">
                            <div>
                                <div className="flex items-center justify-between pb-4 border-b border-white/[0.06] mb-5">
                                    <div className="flex items-center gap-2.5">
                                        <ReportsSquircle size="sm" tone="amber">
                                            <Bookmark className="w-4 h-4" strokeWidth={1.75} />
                                        </ReportsSquircle>
                                        <h3 className="text-base font-semibold tracking-tight text-[#F4F4F5]">Skills Breakdown</h3>
                                    </div>
                                    <span className="text-xs text-[#71717A] font-medium">avg band</span>
                                </div>

                                <div className="space-y-6">
                                    {/* Reading Row */}
                                    <div>
                                        <div className="flex items-center justify-between text-sm mb-2">
                                            <span className="font-medium text-[#F4F4F5]">Reading</span>
                                            <span className="text-xs font-mono tabular-nums text-[#A1A1AA]">
                                                {readingAvg.toFixed(1)} / 9 · {readingCount} test{readingCount === 1 ? '' : 's'}
                                            </span>
                                        </div>
                                        <div className="reports-glass-well h-2 w-full rounded-full overflow-hidden">
                                            <motion.div
                                                initial={{ scaleX: 0 }}
                                                animate={{ scaleX: 1 }}
                                                transition={REPORTS_SPRING}
                                                className="h-full bg-emerald-400 rounded-full"
                                                style={{ width: `${(readingAvg / 9) * 100}%`, transformOrigin: 'left' }}
                                            />
                                        </div>
                                    </div>

                                    {/* Listening Row */}
                                    <div>
                                        <div className="flex items-center justify-between text-sm mb-2">
                                            <span className="font-medium text-[#F4F4F5]">Listening</span>
                                            <span className="text-xs font-mono tabular-nums text-[#A1A1AA]">
                                                {listeningAvg.toFixed(1)} / 9 · {listeningCount} test{listeningCount === 1 ? '' : 's'}
                                            </span>
                                        </div>
                                        <div className="reports-glass-well h-2 w-full rounded-full overflow-hidden">
                                            <motion.div
                                                initial={{ scaleX: 0 }}
                                                animate={{ scaleX: 1 }}
                                                transition={{ ...REPORTS_SPRING, delay: 0.05 }}
                                                className="h-full bg-sky-400 rounded-full"
                                                style={{ width: `${(listeningAvg / 9) * 100}%`, transformOrigin: 'left' }}
                                            />
                                        </div>
                                    </div>

                                    {writingCount > 0 && (
                                        <div>
                                            <div className="flex items-center justify-between text-sm mb-2">
                                                <span className="font-medium text-[#F4F4F5]">Writing</span>
                                                <span className="text-xs font-mono tabular-nums text-[#A1A1AA]">
                                                    {writingAvg.toFixed(1)} / 9 · {writingCount} test{writingCount === 1 ? '' : 's'}
                                                </span>
                                            </div>
                                            <div className="reports-glass-well h-2 w-full rounded-full overflow-hidden">
                                                <motion.div
                                                    initial={{ scaleX: 0 }}
                                                    animate={{ scaleX: 1 }}
                                                    transition={{ ...REPORTS_SPRING, delay: 0.1 }}
                                                    className="h-full bg-amber-400 rounded-full"
                                                    style={{ width: `${(writingAvg / 9) * 100}%`, transformOrigin: 'left' }}
                                                />
                                            </div>
                                        </div>
                                    )}

                                    {speakingCount > 0 && (
                                        <div>
                                            <div className="flex items-center justify-between text-sm mb-2">
                                                <span className="font-medium text-[#F4F4F5]">Speaking</span>
                                                <span className="text-xs font-mono tabular-nums text-[#A1A1AA]">
                                                    {speakingAvg.toFixed(1)} / 9 · {speakingCount} test{speakingCount === 1 ? '' : 's'}
                                                </span>
                                            </div>
                                            <div className="reports-glass-well h-2 w-full rounded-full overflow-hidden">
                                                <motion.div
                                                    initial={{ scaleX: 0 }}
                                                    animate={{ scaleX: 1 }}
                                                    transition={{ ...REPORTS_SPRING, delay: 0.15 }}
                                                    className="h-full bg-violet-400 rounded-full"
                                                    style={{ width: `${(speakingAvg / 9) * 100}%`, transformOrigin: 'left' }}
                                                />
                                            </div>
                                        </div>
                                    )}
                                </div>
                            </div>
                        </ReportsGlassCard>
                    </div>
                </section>

                {/* ── 4. 4-Skill Summary Row ── */}
                <section>
                    <p className="text-[11px] uppercase tracking-wider text-[#A1A1AA] font-semibold mb-3">Skill Score Summary</p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-start">
                        {skillBests.map(({ skill, best, recent, count, skillAttempts }, idx) => {
                            const isOpen = expandedSkill === skill;
                            const subSkills = (() => {
                                if (recent?.criteria?.length) return recent.criteria;
                                const withCriteria = skillAttempts.find((a) => a.criteria?.length);
                                if (withCriteria?.criteria?.length) return withCriteria.criteria;
                                if (count > 0) {
                                    const avgBand = skillAttempts.reduce((sum, a) => sum + a.band, 0) / count;
                                    const notes = skillAttempts.flatMap((a) => a.subSkillNotes || []);
                                    if (notes.length > 0) {
                                        return notes.slice(0, 4).map((n) => ({
                                            label: n.subSkill,
                                            band: Math.max(4, Math.min(9, Number(((n.accuracyPct / 100) * 9).toFixed(1)))),
                                        }));
                                    }
                                    return [
                                        { label: 'Average Band', band: avgBand },
                                        { label: 'Personal Best', band: best },
                                    ];
                                }
                                return DIAGNOSTIC_SUBSKILLS.filter((d) => d.skill === skill).map((d) => ({ label: d.subSkill, band: Math.max(4, 9 - (d.weight / 100) * 3) }));
                            })();
                            return (
                                <ReportsGlassCard
                                    key={skill}
                                    staggerIndex={idx}
                                    interactive
                                    className={`overflow-hidden ${isOpen ? '!border-white/[0.14]' : ''}`}
                                >
                                    <div className="flex items-start justify-between p-5 gap-2">
                                        <button
                                            type="button"
                                            onClick={() => setExpandedSkill(isOpen ? null : skill)}
                                            className="flex-1 text-left min-w-0 cursor-pointer"
                                        >
                                            <div className="flex items-center justify-between gap-2 mb-2">
                                                <span className="inline-flex items-center gap-2">
                                                    <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: SKILL_HEX[skill] }} />
                                                    <p className="text-[11px] uppercase tracking-wider text-[#A1A1AA] font-semibold">{skillLabels[skill]}</p>
                                                </span>
                                                <span className="text-[10px] font-mono tabular-nums text-[#71717A]">{count} attempt{count === 1 ? '' : 's'}</span>
                                            </div>
                                            <p className="text-3xl font-bold tracking-tight tabular-nums mb-3" style={{ color: SKILL_HEX[skill] }}>
                                                {best.toFixed(1)}
                                            </p>
                                            <div className="reports-glass-well h-1.5 rounded-full overflow-hidden">
                                                <div className="h-full rounded-full" style={{ width: `${(best / 9) * 100}%`, backgroundColor: SKILL_HEX[skill] }} />
                                            </div>
                                            <p className="text-xs text-[#A1A1AA] mt-2.5 flex items-center justify-between tabular-nums">
                                                <span>Recent: {recent ? recent.band.toFixed(1) : '—'}</span>
                                                {isOpen ? (
                                                    <ChevronUp className="w-3.5 h-3.5 text-[#71717A]" strokeWidth={1.75} />
                                                ) : (
                                                    <ChevronDown className="w-3.5 h-3.5 text-[#71717A]" strokeWidth={1.75} />
                                                )}
                                            </p>
                                        </button>
                                        <motion.button
                                            type="button"
                                            whileTap={{ scale: 0.96 }}
                                            transition={REPORTS_SPRING}
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                setAnalysis({ attemptId: recent?.id });
                                            }}
                                            disabled={!recent}
                                            className="reports-amber-pill ml-2 shrink-0 px-3 py-1.5 rounded-full text-[#0B0C0F] text-[10px] font-semibold uppercase tracking-wider disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                                        >
                                            Analysis ➔
                                        </motion.button>
                                    </div>
                                    <AnimatePresence initial={false}>
                                        {isOpen && (
                                            <motion.div
                                                initial={{ height: 0, opacity: 0 }}
                                                animate={{ height: 'auto', opacity: 1 }}
                                                exit={{ height: 0, opacity: 0 }}
                                                transition={{ duration: 0.24, ease: REPORTS_EASE }}
                                                className="overflow-hidden"
                                            >
                                                <div className="px-5 pb-5 space-y-3 border-t border-white/[0.06] pt-4">
                                                    {subSkills.map((c) => (
                                                        <div key={c.label}>
                                                            <div className="flex items-center justify-between mb-1">
                                                                <p className="text-xs text-[#D4D4D8]">{c.label}</p>
                                                                <p className="text-xs font-mono font-semibold tabular-nums" style={{ color: SKILL_HEX[skill] }}>
                                                                    {c.band.toFixed(1)}
                                                                </p>
                                                            </div>
                                                            <div className="reports-glass-well h-1.5 rounded-full overflow-hidden">
                                                                <div className="h-full rounded-full" style={{ width: `${(c.band / 9) * 100}%`, backgroundColor: SKILL_HEX[skill] }} />
                                                            </div>
                                                        </div>
                                                    ))}
                                                </div>
                                            </motion.div>
                                        )}
                                    </AnimatePresence>
                                </ReportsGlassCard>
                            );
                        })}
                    </div>
                </section>

                {/* ── 5. Examination History Matrix (10-Row Incremental Pagination) ── */}
                <ReportsGlassCard className="p-6">
                    <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                        <div>
                            <h3 className="text-base font-semibold tracking-tight text-[#F4F4F5]">Examination History Matrix</h3>
                            <p className="text-xs text-[#A1A1AA] mt-0.5">Historical exam records, module breakdown, and verification statuses</p>
                        </div>
                        <motion.button
                            type="button"
                            whileTap={{ scale: 0.96 }}
                            transition={REPORTS_SPRING}
                            onClick={() => {
                                clearAttempts();
                                if (activeUserId) persistAttempts([], activeUserId);
                                setAttempts([]);
                            }}
                            className="reports-glass-control inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs text-[#A1A1AA] hover:text-[#F4F4F5] cursor-pointer"
                        >
                            <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                            <span>Clear history</span>
                        </motion.button>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 mb-5">
                        {/* Morphing Liquid Glass Module Filter Capsule */}
                        <div className="reports-glass-well inline-flex flex-wrap items-center gap-1 rounded-full p-1">
                            {(['all', ...SKILLS] as ('all' | IeltsSkill)[]).map((m) => {
                                const isActive = moduleFilter === m;
                                return (
                                    <button
                                        key={m}
                                        type="button"
                                        onClick={() => setModuleFilter(m)}
                                        className={`relative px-3.5 py-1.5 rounded-full text-xs font-medium transition-colors cursor-pointer ${
                                            isActive ? 'text-amber-300' : 'text-[#A1A1AA] hover:text-[#F4F4F5]'
                                        }`}
                                    >
                                        {isActive && (
                                            <motion.span
                                                layoutId="reportsModuleFilterPill"
                                                transition={REPORTS_TAB_SPRING}
                                                className="absolute inset-0 rounded-full bg-amber-500/[0.16] border border-amber-400/35 shadow-[inset_0_1px_0_rgba(255,255,255,0.18)]"
                                            />
                                        )}
                                        <span className="relative z-10">{m === 'all' ? 'All Modules' : skillLabels[m]}</span>
                                    </button>
                                );
                            })}
                        </div>

                        <select
                            value={statusFilter}
                            onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
                            className="reports-glass-well px-3.5 py-1.5 rounded-full text-xs text-[#E4E4E7] outline-none focus:border-amber-400/40 cursor-pointer"
                        >
                            <option value="all" className="bg-[#121419] text-[#F4F4F5]">All Status</option>
                            <option value="approved" className="bg-[#121419] text-[#F4F4F5]">Approved</option>
                            <option value="developing" className="bg-[#121419] text-[#F4F4F5]">Developing</option>
                            <option value="at-risk" className="bg-[#121419] text-[#F4F4F5]">At Risk</option>
                        </select>

                        <span className="text-xs font-mono tabular-nums text-[#71717A] ml-auto">
                            {filtered.length} row{filtered.length === 1 ? '' : 's'}
                        </span>
                    </div>

                    {filtered.length === 0 ? (
                        <p className="text-sm text-[#71717A] py-8 text-center">No attempts match the current filters.</p>
                    ) : (
                        <>
                            <div className="overflow-x-auto rounded-[14px] border border-white/[0.06] bg-white/[0.015]">
                                <table className="w-full text-left">
                                    <thead>
                                        <tr className="text-[10px] uppercase tracking-wider text-[#A1A1AA] border-b border-white/[0.06] bg-white/[0.02]">
                                            <th className="py-3 pl-4 pr-4 font-semibold">Date</th>
                                            <th className="py-3 pr-4 font-semibold">Exam Module</th>
                                            <th className="py-3 pr-4 font-semibold">Time Spent</th>
                                            <th className="py-3 pr-4 font-semibold">Overall Band</th>
                                            <th className="py-3 pr-4 font-semibold">Criteria Breakdown</th>
                                            <th className="py-3 pr-4 font-semibold">Status</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-white/[0.05]">
                                        {visibleHistoryRows.map((a, idx) => {
                                            const status = attemptStatus(a.band);
                                            return (
                                                <motion.tr
                                                    key={a.id}
                                                    initial={{ opacity: 0, y: 6 }}
                                                    animate={{ opacity: 1, y: 0 }}
                                                    transition={{
                                                        duration: 0.22,
                                                        delay: Math.min(idx % HISTORY_PAGE_SIZE, 9) * 0.022,
                                                        ease: REPORTS_EASE,
                                                    }}
                                                    className="hover:bg-white/[0.03] transition-colors"
                                                >
                                                    <td className="py-3.5 pl-4 pr-4 text-xs font-mono tabular-nums text-[#A1A1AA] whitespace-nowrap">{a.date}</td>
                                                    <td className="py-3.5 pr-4">
                                                        <span className="flex items-center gap-2 text-sm text-[#F4F4F5]">
                                                            <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: SKILL_HEX[a.skill] }} />
                                                            <span>
                                                                {skillLabels[a.skill]}
                                                                {a.taskType ? ` · ${a.taskType === 'task1' ? 'T1' : 'T2'}` : ''}
                                                                {a.bundle ? ` · ${a.bundle}` : ''}
                                                            </span>
                                                        </span>
                                                    </td>
                                                    <td className="py-3.5 pr-4 text-xs font-mono tabular-nums text-[#A1A1AA] whitespace-nowrap">{formatMins(a.timeSpent)}</td>
                                                    <td className="py-3.5 pr-4 text-sm font-mono font-bold tabular-nums text-amber-400">{a.band.toFixed(1)}</td>
                                                    <td className="py-3.5 pr-4">
                                                        {a.criteria && a.criteria.length > 0 ? (
                                                            <div className="flex flex-wrap gap-1.5">
                                                                {a.criteria.slice(0, 4).map((c) => (
                                                                    <span key={c.label} className="reports-glass-well rounded-lg px-2 py-0.5 text-[10px] font-mono tabular-nums text-[#D4D4D8]">
                                                                        {c.label.split(' ')[0]} {c.band.toFixed(1)}
                                                                    </span>
                                                                ))}
                                                            </div>
                                                        ) : (
                                                            <span className="text-xs text-[#71717A]">—</span>
                                                        )}
                                                    </td>
                                                    <td className="py-3.5 pr-4">
                                                        <span className={`inline-block rounded-full border px-2.5 py-0.5 text-[10px] uppercase tracking-wider font-semibold ${status.color}`}>
                                                            {status.label}
                                                        </span>
                                                    </td>
                                                </motion.tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>

                            {/* Liquid Glass Pagination Footer Bar */}
                            <div className="mt-4 pt-4 border-t border-white/[0.06] flex flex-wrap items-center justify-between gap-3">
                                <p className="text-xs text-[#A1A1AA] tabular-nums">
                                    Showing <span className="font-semibold text-[#F4F4F5]">{visibleHistoryRows.length}</span> of{' '}
                                    <span className="font-semibold text-[#F4F4F5]">{filtered.length}</span> exams
                                </p>

                                <div className="flex items-center gap-2">
                                    {visibleHistoryCount > HISTORY_PAGE_SIZE && (
                                        <motion.button
                                            type="button"
                                            whileTap={{ scale: 0.96 }}
                                            transition={REPORTS_SPRING}
                                            onClick={() => setVisibleHistoryCount(HISTORY_PAGE_SIZE)}
                                            className="reports-glass-well inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium text-[#A1A1AA] hover:text-[#F4F4F5] transition-colors cursor-pointer"
                                        >
                                            <ChevronUp className="w-3.5 h-3.5" strokeWidth={1.75} />
                                            <span>Show Less</span>
                                        </motion.button>
                                    )}

                                    {remainingCount > 0 && (
                                        <motion.button
                                            type="button"
                                            whileTap={{ scale: 0.96 }}
                                            transition={REPORTS_SPRING}
                                            onClick={() => setVisibleHistoryCount((prev) => prev + HISTORY_PAGE_SIZE)}
                                            className="reports-glass-control inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold text-[#F4F4F5] hover:border-amber-400/35 tabular-nums cursor-pointer"
                                        >
                                            <span>See More (+{Math.min(HISTORY_PAGE_SIZE, remainingCount)})</span>
                                            <ChevronDown className="w-3.5 h-3.5 text-amber-400" strokeWidth={1.75} />
                                        </motion.button>
                                    )}
                                </div>
                            </div>
                        </>
                    )}
                </ReportsGlassCard>

                {/* ── 6. Secondary Analytics & Diagnostics (Below History Matrix) ── */}
                <section className="space-y-6">
                    {/* Timed Bundle Performance */}
                    <div>
                        <p className="text-[11px] uppercase tracking-wider text-[#A1A1AA] font-semibold mb-3">Timed Bundle Performance</p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                            {bundleStats.map(({ id, label, avg, count }, idx) => (
                                <ReportsGlassCard key={id} staggerIndex={idx} interactive className="p-5 flex flex-col justify-between">
                                    <div>
                                        <div className="flex items-center justify-between mb-2">
                                            <p className="text-[11px] uppercase tracking-wider text-[#A1A1AA] font-semibold">{label}</p>
                                            <span className="text-[10px] font-mono tabular-nums text-[#71717A]">{count} attempt{count === 1 ? '' : 's'}</span>
                                        </div>
                                        <p className="text-3xl font-bold tracking-tight tabular-nums mb-3" style={{ color: BUNDLE_HEX[id] }}>
                                            {avg > 0 ? avg.toFixed(1) : '—'}
                                        </p>
                                        <div className="reports-glass-well h-1.5 rounded-full overflow-hidden">
                                            <div className="h-full rounded-full" style={{ width: `${(avg / 9) * 100}%`, backgroundColor: BUNDLE_HEX[id] }} />
                                        </div>
                                        <p className="text-xs text-[#A1A1AA] mt-2">Avg band · {count > 0 ? 'synced' : 'no data'}</p>
                                    </div>
                                    <motion.button
                                        type="button"
                                        whileTap={{ scale: 0.96 }}
                                        transition={REPORTS_SPRING}
                                        onClick={() => setAnalysis({ bundleId: id })}
                                        className="reports-amber-pill mt-4 w-full px-3.5 py-2 rounded-full text-[#0B0C0F] text-xs font-semibold uppercase tracking-wider cursor-pointer"
                                    >
                                        View Analysis ➔
                                    </motion.button>
                                </ReportsGlassCard>
                            ))}
                        </div>
                    </div>

                    {/* Weakness & Diagnostic Vault */}
                    <div>
                        <div className="flex items-center justify-between mb-3">
                            <p className="text-[11px] uppercase tracking-wider text-[#A1A1AA] font-semibold">Weakness &amp; Diagnostic Vault</p>
                            <span className="inline-flex items-center gap-1.5 text-[10px] font-mono text-[#71717A]">
                                <Sparkles className="w-3 h-3 text-amber-400" strokeWidth={1.75} />
                                Sub-skill error detection · live
                            </span>
                        </div>
                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                            {/* Sub-Skill Error Breakdown */}
                            <ReportsGlassCard className="p-5">
                                <div className="flex items-center gap-2 mb-4">
                                    <AlertCircle className="w-4 h-4 text-amber-400" strokeWidth={1.75} />
                                    <p className="text-[11px] uppercase tracking-wider text-[#A1A1AA] font-semibold">Sub-Skill Error Breakdown</p>
                                </div>
                                <div className="space-y-4">
                                    {liveDiagnosticSubskills.map((d) => (
                                        <div key={`${d.skill}-${d.subSkill}`}>
                                            <div className="flex items-center justify-between mb-1.5">
                                                <div className="flex items-center gap-2 min-w-0">
                                                    <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: SKILL_HEX[d.skill] }} />
                                                    <p className="text-xs text-[#E4E4E7] truncate">
                                                        <span className="text-[#A1A1AA]">{skillLabels[d.skill]}</span> · {d.subSkill}
                                                    </p>
                                                </div>
                                                <span
                                                    className={`text-xs font-mono font-semibold tabular-nums ${
                                                        d.weight >= 70 ? 'text-red-400' : d.weight >= 60 ? 'text-amber-400' : 'text-emerald-400'
                                                    }`}
                                                >
                                                    {d.weight}%
                                                </span>
                                            </div>
                                            <div className="reports-glass-well h-1.5 rounded-full overflow-hidden">
                                                <div
                                                    className={`h-full rounded-full ${d.weight >= 70 ? 'bg-red-400' : d.weight >= 60 ? 'bg-amber-400' : 'bg-emerald-400'}`}
                                                    style={{ width: `${d.weight}%` }}
                                                />
                                            </div>
                                            <p className="text-[11px] text-[#71717A] mt-1">{d.note}</p>
                                        </div>
                                    ))}
                                </div>
                            </ReportsGlassCard>

                            {/* Frequent Mistake Tokens */}
                            <ReportsGlassCard className="p-5 flex flex-col justify-between">
                                <div>
                                    <div className="flex items-center gap-2 mb-4">
                                        <ReportsSquircle size="sm" tone={SKILL_SQUIRCLE_TONE.writing}>
                                            <Sparkles className="w-3.5 h-3.5" strokeWidth={1.75} />
                                        </ReportsSquircle>
                                        <p className="text-[11px] uppercase tracking-wider text-[#A1A1AA] font-semibold">Frequent Mistake Tokens</p>
                                    </div>
                                    <div className="flex flex-wrap gap-2">
                                        {liveMistakeTokens.map((t) => (
                                            <div key={`${t.type}-${t.token}`} className={`rounded-[14px] border px-3 py-2 ${TOKEN_TYPE_COLOR[t.type]}`}>
                                                <p className="text-xs font-mono font-semibold">{t.token}</p>
                                                <p className="text-[10px] uppercase tracking-wider opacity-75 mt-0.5 tabular-nums">
                                                    {t.type} · {t.occurrences}×
                                                </p>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                                <div className="reports-glass-well mt-5 rounded-[14px] p-4">
                                    <p className="text-[11px] uppercase tracking-wider text-[#A1A1AA] font-semibold mb-1.5">Intervention Recommendation</p>
                                    <p className="text-xs text-[#D4D4D8] leading-relaxed">
                                        {hasRealAttempts && liveDiagnosticSubskills.length > 0 ? (
                                            <>
                                                Prioritise <span className="text-amber-300 font-medium">{skillLabels[liveDiagnosticSubskills[0].skill]} · {liveDiagnosticSubskills[0].subSkill}</span>
                                                {liveDiagnosticSubskills[1] ? (
                                                    <> and <span className="text-amber-300 font-medium">{skillLabels[liveDiagnosticSubskills[1].skill]} · {liveDiagnosticSubskills[1].subSkill}</span></>
                                                ) : null}{' '}
                                                based on your <span className="tabular-nums">{attempts.length}</span> recorded evaluation{attempts.length === 1 ? '' : 's'}. Complete targeted part-practice drills before your next full mock cycle.
                                            </>
                                        ) : (
                                            <>
                                                Prioritise <span className="text-amber-300 font-medium">TFNG reading traps</span> and <span className="text-amber-300 font-medium">lexical range</span> drilling. Book a focused grammar clinic before the next full mock cycle.
                                            </>
                                        )}
                                    </p>
                                </div>
                            </ReportsGlassCard>
                        </div>
                    </div>
                </section>

                {analysis && (
                    <IELTSAnalysisView isModal={true} attemptId={analysis.attemptId} bundleId={analysis.bundleId} onClose={() => setAnalysis(null)} />
                )}

                {/* Quick Guide Liquid Glass Sheet */}
                <AnimatePresence>
                    {showQuickGuide && (
                        <motion.div
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            transition={{ duration: 0.2 }}
                            onClick={() => setShowQuickGuide(false)}
                            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-[12px]"
                        >
                            <motion.div
                                initial={{ opacity: 0, scale: 0.95, filter: 'blur(6px)' }}
                                animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
                                exit={{ opacity: 0, scale: 0.96, filter: 'blur(4px)' }}
                                transition={REPORTS_SPRING}
                                onClick={(e) => e.stopPropagation()}
                                className="reports-glass-floating relative w-full max-w-lg rounded-[24px] p-6 space-y-4"
                            >
                                <div className="flex items-center justify-between pb-3 border-b border-white/[0.08]">
                                    <div className="flex items-center gap-2.5">
                                        <ReportsSquircle size="sm" tone="amber">
                                            <HelpCircle className="w-4 h-4" strokeWidth={1.75} />
                                        </ReportsSquircle>
                                        <h3 className="text-lg font-bold tracking-tight text-[#F4F4F5]">Quick Guide: My Reports</h3>
                                    </div>
                                    <motion.button
                                        type="button"
                                        whileTap={{ scale: 0.92 }}
                                        transition={REPORTS_SPRING}
                                        onClick={() => setShowQuickGuide(false)}
                                        aria-label="Close Quick Guide"
                                        className="reports-glass-control w-8 h-8 rounded-full flex items-center justify-center text-[#A1A1AA] hover:text-[#F4F4F5] cursor-pointer"
                                    >
                                        <X className="w-4 h-4" strokeWidth={1.75} />
                                    </motion.button>
                                </div>
                                <div className="space-y-3 text-sm text-[#D4D4D8] leading-relaxed">
                                    <p>
                                        <strong className="text-[#F4F4F5]">KPI Cards:</strong> Track your completed evaluations, scored results, all-time best band, and active tests taken this week.
                                    </p>
                                    <p>
                                        <strong className="text-[#F4F4F5]">Score Progress:</strong> Interactive timeline showing your IELTS Band scores (0–9 scale) across test dates. Hover any point to inspect test scores.
                                    </p>
                                    <p>
                                        <strong className="text-[#F4F4F5]">Skills Breakdown:</strong> Displays your average band score and total test count per module.
                                    </p>
                                    <p>
                                        <strong className="text-[#F4F4F5]">Historical Matrix:</strong> Filter and review exam records 10 rows at a time, using See More to expand older attempts cleanly.
                                    </p>
                                </div>
                                <div className="pt-2 flex justify-end">
                                    <motion.button
                                        type="button"
                                        whileTap={{ scale: 0.96 }}
                                        transition={REPORTS_SPRING}
                                        onClick={() => setShowQuickGuide(false)}
                                        className="reports-amber-pill px-5 py-2 rounded-full text-[#0B0C0F] text-xs font-semibold uppercase tracking-wider cursor-pointer"
                                    >
                                        Got it
                                    </motion.button>
                                </div>
                            </motion.div>
                        </motion.div>
                    )}
                </AnimatePresence>
            </div>
        </div>
    );
};

export default IELTSDashboard;