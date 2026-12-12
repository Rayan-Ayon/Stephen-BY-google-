import React, { useState, useEffect, useMemo } from 'react';
import {
    readAttempts,
    attemptStatus,
    formatTimeSpent,
    resolveExamTitle,
    isGeneralAttempt,
    ATTEMPTS_UPDATED_EVENT,
    type IeltsAttempt,
} from '../ielts/ieltsShared';
import WritingAnalysisModal from '../ielts/WritingAnalysisModal';
import { supabase } from '@/lib/supabaseClient';
import {
    applySupabaseWorkspaceFilter,
    getActiveWorkspaceTag,
    getWorkspaceScopedStorageKey,
} from '@/workspaceContext';

export interface WritingHistoryMatrixProps {
    moduleFilter?: 'task2' | 'task1-academic' | 'task1-general';
}

type StatusFilter = 'all' | 'approved' | 'developing' | 'at-risk';
type ExamTypeFilter = 'all' | 'academic' | 'general';

const STATUS_LABEL: Record<StatusFilter, string> = {
    all: 'All Status',
    approved: 'Approved',
    developing: 'Developing',
    'at-risk': 'At Risk',
};

const TASK_LABELS: Record<string, string> = {
    'task2': 'Task 2 — Essay',
    'task1-academic': 'Task 1 — Academic Report',
    'task1-general': 'Task 1 — General Training',
};

export { resolveExamTitle };

export const WritingHistoryMatrix: React.FC<WritingHistoryMatrixProps> = ({ moduleFilter }) => {
    const [attempts, setAttempts] = useState<IeltsAttempt[]>([]);
    const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
    const [typeFilter, setTypeFilter] = useState<ExamTypeFilter>('all');
    const [analysisId, setAnalysisId] = useState<number | string | null>(null);

    useEffect(() => {
        let mounted = true;
        const loadAttempts = async () => {
            let local: IeltsAttempt[] = [];
            try {
                const { data: { session } } = await supabase.auth.getSession();
                const userId = session?.user?.id;

                if (!userId) {
                    if (mounted) setAttempts([]);
                    return;
                }

                local = readAttempts(userId);
                const isPersonal = getActiveWorkspaceTag().workspace_scope === 'personal';

                const writingStorageKey = getWorkspaceScopedStorageKey(`stephen_${userId}_writing_attempts`);
                const raw = localStorage.getItem(writingStorageKey) || (isPersonal ? (localStorage.getItem(`stephen_${userId}_writing_attempts`) || localStorage.getItem('writing_attempts_history')) : null);
                if (raw) {
                    const parsed = JSON.parse(raw);
                    if (Array.isArray(parsed)) {
                        const localMap = new Map(local.map((item) => [String(item.id), item]));
                        parsed.forEach((p) => {
                            localMap.set(String(p.id), {
                                id: p.id,
                                skill: 'writing',
                                module: 'writing',
                                band: p.overall_band || p.band || 6.5,
                                book_number: p.book_number,
                                test_number: p.test_number,
                                title: p.exam_name || p.title || 'Cambridge Writing Test',
                                timeSpent: p.time_spent ? (typeof p.time_spent === 'number' ? p.time_spent : parseInt(p.time_spent, 10) || 40) : 40,
                                date: p.date || new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
                                wordCount: (p.tasks_data?.task2?.wordCount || 0) + (p.tasks_data?.task1?.wordCount || 0) || 285,
                                tasks_data: p.tasks_data,
                                evaluation: p.evaluation,
                                evaluation_payload_json: p,
                            });
                        });
                        local = Array.from(localMap.values());
                    }
                }

                let dbRows: any[] = [];

                // 1. Query Supabase writing_submissions table (live persistent store)
                try {
                    const { data: subData } = await applySupabaseWorkspaceFilter(
                        (supabase as any)
                            .from('writing_submissions')
                            .select('*')
                            .eq('user_id', userId)
                    )
                        .order('created_at', { ascending: false })
                        .limit(50);
                    if (subData && subData.length > 0) {
                        dbRows = [...dbRows, ...subData];
                    }
                } catch {
                    // non-blocking
                }

                if (dbRows.length > 0 && mounted) {
                    const mappedDb: IeltsAttempt[] = dbRows.map((row: any) => {
                        const book = row.book_number
                            ? Number(row.book_number)
                            : (row.book_or_set_number ? Number(row.book_or_set_number) : undefined);
                        const test = row.test_number ? Number(row.test_number) : 1;
                        const isGen = row.is_general != null
                            ? Boolean(row.is_general)
                            : (row.module_type === 'general' || row.category === 'general' || (row.task1_prompt || '').toLowerCase().includes('letter'));
                        const band = Number(row.teacher_override_band || row.overall_band || row.band_score || 6.5);
                        const essay = row.task2_response || row.task1_response || row.essay_text || '';
                        const wordCount = row.word_count || row.task2_word_count || row.task1_word_count || (essay ? essay.trim().split(/\s+/).filter(Boolean).length : 285);
                        const title = (book && test)
                            ? `Cambridge ${book} — Test ${test}`
                            : (row.title && !row.title.toLowerCase().includes('official cambridge test') ? row.title : 'Cambridge Practice Test');

                        const tasks_data = row.tasks_data
                            || row.details?.tasks_data
                            || row.evaluation_payload_json?.tasks_data
                            || (row.evaluation?.tasks_data)
                            || {
                                task1: row.task1_response ? {
                                    prompt: row.task1_prompt,
                                    essayText: row.task1_response,
                                    wordCount: row.task1_word_count,
                                    evaluation: row.evaluation?.task1,
                                } : undefined,
                                task2: row.task2_response ? {
                                    prompt: row.task2_prompt,
                                    essayText: row.task2_response,
                                    wordCount: row.task2_word_count,
                                    evaluation: row.evaluation?.task2,
                                } : undefined,
                            };

                        const evaluation = row.evaluation
                            || row.details?.evaluation
                            || row.evaluation_payload_json?.evaluation;

                        return {
                            id: row.id,
                            skill: 'writing',
                            module: 'writing',
                            band,
                            book_number: book,
                            test_number: test,
                            title,
                            is_general: isGen,
                            taskType: row.task_type || (row.task2_response ? 'task2' : 'task1'),
                            timeSpent: row.time_spent_seconds ? Math.round(row.time_spent_seconds / 60) : (row.timeSpent || 40),
                            date: new Date(row.created_at || Date.now()).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
                            wordCount,
                            evaluation_payload_json: row.evaluation_payload_json || row.details || row.evaluation,
                            tasks_data,
                            evaluation,
                            prompt: row.task2_prompt || row.task1_prompt || row.prompt_text,
                            essayText: essay,
                            criteria: row.evaluation?.criteria || [
                                { label: 'Task 1', band: evaluation?.task1?.band || band },
                                { label: 'Task 2', band: evaluation?.task2?.band || band },
                            ],
                            teacher_override_band: row.teacher_override_band ?? null,
                            teacher_feedback: row.teacher_feedback ?? null,
                            reviewed_by_email: row.reviewed_by_email ?? null,
                            review_status: row.review_status ?? 'ai_graded',
                        } as any;
                    });

                    const seen = new Set(mappedDb.map((d) => String(d.id)));
                    const merged = [...mappedDb];
                    local.forEach((loc) => {
                        if (!seen.has(String(loc.id))) merged.push(loc);
                    });
                    setAttempts(merged);
                    return;
                }
            } catch {
                // fallback to local
            }
            if (mounted) setAttempts(local);
        };

        loadAttempts();
        const refresh = () => loadAttempts();
        window.addEventListener(ATTEMPTS_UPDATED_EVENT, refresh);
        window.addEventListener('writing_attempts_updated', refresh);
        return () => {
            mounted = false;
            window.removeEventListener(ATTEMPTS_UPDATED_EVENT, refresh);
            window.removeEventListener('writing_attempts_updated', refresh);
        };
    }, []);

    const filteredAttempts = useMemo(() => {
        let result = attempts.filter((a) => (a.skill === 'writing' || a.module === 'writing'));

        if (moduleFilter) {
            result = result.filter((a) => {
                if (moduleFilter === 'task2') return a.taskType === 'task2';
                if (moduleFilter === 'task1-academic') return a.taskType === 'task1' && !isGeneralAttempt(a);
                if (moduleFilter === 'task1-general') return a.taskType === 'task1' && isGeneralAttempt(a);
                return true;
            });
        }

        // 1. Status Filter
        if (statusFilter !== 'all') {
            result = result.filter((a) => {
                const status = attemptStatus(a.band).label.toLowerCase().replace(' ', '-');
                if (statusFilter === 'approved') return a.band >= 7.0;
                if (statusFilter === 'developing') return a.band >= 6.0 && a.band < 7.0;
                if (statusFilter === 'at-risk') return a.band < 6.0;
                return status === statusFilter;
            });
        }

        // 2. Type Filter (Academic vs General Training)
        if (typeFilter !== 'all') {
            result = result.filter((a) => {
                const rowType = isGeneralAttempt(a) ? 'general' : 'academic';
                return rowType === typeFilter;
            });
        }

        return result;
    }, [attempts, moduleFilter, statusFilter, typeFilter]);

    const filterLabel = moduleFilter ? TASK_LABELS[moduleFilter] ?? 'Writing History' : 'Writing History Matrix';

    return (
        <section className="rounded-2xl bg-[#15181E]/90 border border-[#222732] shadow-xl backdrop-blur-md p-6">
            <div className="flex items-center justify-between mb-6 flex-wrap gap-4">
                <div>
                    <h3 className="text-xl font-bold text-white tracking-tight flex items-center gap-2">
                        <span>✍️ {filterLabel}</span>
                    </h3>
                    <p className="text-xs text-slate-400 mt-1">
                        Comprehensive evaluation telemetry, criterion performance breakdown, and examiner feedback logs
                    </p>
                </div>

                <div className="flex items-center gap-2.5 flex-wrap">
                    <select
                        value={statusFilter}
                        onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
                        className="bg-[#0D0F12] border border-[#222732] hover:border-slate-600 text-slate-200 text-xs font-semibold rounded-xl px-3 py-2 outline-none focus:ring-1 focus:ring-rose-500/50 transition-all cursor-pointer"
                    >
                        {(Object.keys(STATUS_LABEL) as StatusFilter[]).map((s) => (
                            <option key={s} value={s} className="bg-[#0D0F12] text-slate-200">
                                {STATUS_LABEL[s]}
                            </option>
                        ))}
                    </select>

                    <select
                        value={typeFilter}
                        onChange={(e) => setTypeFilter(e.target.value as ExamTypeFilter)}
                        className="bg-[#0D0F12] border border-[#222732] hover:border-slate-600 text-slate-200 text-xs font-semibold rounded-xl px-3 py-2 outline-none focus:ring-1 focus:ring-rose-500/50 transition-all cursor-pointer"
                    >
                        <option value="all" className="bg-[#0D0F12] text-slate-200">All Exam Types</option>
                        <option value="academic" className="bg-[#0D0F12] text-slate-200">Academic</option>
                        <option value="general" className="bg-[#0D0F12] text-slate-200">General Training</option>
                    </select>

                    <span className="text-[11px] font-mono text-slate-500 ml-1">
                        {filteredAttempts.length} row{filteredAttempts.length === 1 ? '' : 's'}
                    </span>
                </div>
            </div>

            {filteredAttempts.length === 0 ? (
                <div className="flex flex-col items-center justify-center p-12 text-center border border-dashed border-zinc-800 rounded-2xl bg-[#12141a]/50">
                    <span className="text-3xl mb-3">📋</span>
                    <h3 className="text-sm font-semibold text-zinc-300">No practice history yet</h3>
                    <p className="text-xs text-zinc-500 max-w-sm mt-1">
                        You haven't completed any drills under this account. Complete a practice drill to view detailed diagnostic telemetry.
                    </p>
                </div>
            ) : (
                <div className="overflow-x-auto custom-scrollbar">
                    <table className="w-full text-left border-collapse text-xs">
                        <thead>
                            <tr className="border-b border-[#222732] text-[11px] font-bold uppercase tracking-wider text-slate-400 bg-[#0D0F12]/60 select-none">
                                <th className="px-4 py-3">Date</th>
                                <th className="px-4 py-3">Module / Type</th>
                                <th className="px-4 py-3">Exam Name</th>
                                <th className="px-4 py-3">Time Spent</th>
                                <th className="px-4 py-3">Overall Band</th>
                                <th className="px-4 py-3">Criteria Status</th>
                                <th className="px-4 py-3">Status</th>
                                <th className="px-4 py-3 text-right">Action</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-[#222732]/60">
                            {filteredAttempts.map((a) => {
                                const status = attemptStatus(a.band);
                                const isGen = isGeneralAttempt(a);

                                // Dynamic Cambridge formatting with clean fallback
                                const examName = (a.book_number && a.test_number)
                                    ? `Cambridge ${a.book_number} — Test ${a.test_number}`
                                    : (a.title && !a.title.toLowerCase().includes('official cambridge test')
                                        ? a.title
                                        : resolveExamTitle(a) !== 'Official Cambridge Test'
                                            ? resolveExamTitle(a)
                                            : 'Cambridge Practice Test');

                                return (
                                    <tr key={String(a.id)} className="border-b border-[#222732]/60 hover:bg-[#1A1E26]/80 transition-colors duration-150 group">
                                        {/* 1. DATE */}
                                        <td className="px-4 py-3.5 text-xs text-slate-400 font-mono align-middle">
                                            {a.date}
                                        </td>

                                        {/* 2. MODULE / TYPE */}
                                        <td className="px-4 py-3.5 text-xs align-middle">
                                            {isGen ? (
                                                <span className="inline-flex items-center gap-1.5 text-purple-400 bg-purple-950/40 border border-purple-800/40 px-2 py-0.5 rounded-md text-xs font-medium whitespace-nowrap">
                                                    <span>🟣</span> General Training
                                                </span>
                                            ) : (
                                                <span className="inline-flex items-center gap-1.5 text-blue-400 bg-blue-950/40 border border-blue-800/40 px-2 py-0.5 rounded-md text-xs font-medium whitespace-nowrap">
                                                    <span>🔵</span> Academic
                                                </span>
                                            )}
                                        </td>

                                        {/* 3. EXAM NAME (DYNAMIC CAMBRIDGE FORMATTING) */}
                                        <td className="px-4 py-3.5 text-xs font-semibold text-slate-100 align-middle">
                                            <span>{examName}</span>
                                        </td>

                                        {/* 4. TIME SPENT */}
                                        <td className="px-4 py-3.5 text-xs font-mono text-slate-300 align-middle">
                                            {formatTimeSpent(a.timeSpent)}
                                        </td>

                                        {/* 5. OVERALL BAND */}
                                        <td className="px-4 py-3.5 text-xs align-middle">
                                            <div className="flex flex-col gap-1">
                                                <span className={`font-bold font-mono text-sm ${a.band >= 7.0 ? 'text-emerald-400' : a.band >= 6.0 ? 'text-amber-400' : 'text-rose-400'}`}>
                                                    {a.band.toFixed(1)}
                                                </span>
                                                {(a as any).teacher_override_band != null && (
                                                    <span className="inline-flex items-center w-fit px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-[10px] font-semibold text-emerald-300">
                                                        Teacher Verified
                                                    </span>
                                                )}
                                            </div>
                                        </td>

                                        {/* 6. CRITERIA STATUS */}
                                        <td className="px-4 py-3.5 text-xs font-mono text-slate-300 align-middle">
                                            {a.criteria && a.criteria.length > 0 ? (
                                                <div className="flex flex-wrap gap-1.5">
                                                    {a.criteria.slice(0, 4).map((c) => (
                                                        <span
                                                            key={c.label}
                                                            className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-[#0D0F12] border border-[#222732] text-slate-300"
                                                        >
                                                            {c.label} {c.band.toFixed(1)}
                                                        </span>
                                                    ))}
                                                </div>
                                            ) : (
                                                <span className="text-xs text-slate-500 font-mono">4 Criteria Evaluated</span>
                                            )}
                                        </td>

                                        {/* 7. STATUS */}
                                        <td className="px-4 py-3.5 text-xs align-middle">
                                            <span className={`inline-block rounded-full border px-2.5 py-0.5 text-[10px] uppercase tracking-wider font-bold whitespace-nowrap ${status.color}`}>
                                                {status.label}
                                            </span>
                                        </td>

                                        {/* 8. ACTION */}
                                        <td className="px-4 py-3.5 text-xs text-right align-middle">
                                            <button
                                                onClick={() => setAnalysisId(a.id)}
                                                className="bg-amber-500/10 hover:bg-amber-500 text-amber-400 hover:text-black border border-amber-500/30 font-bold text-[11px] uppercase tracking-wider px-3.5 py-1.5 rounded-xl transition-all duration-200 shadow-sm active:scale-95 cursor-pointer whitespace-nowrap"
                                            >
                                                [ VIEW ANALYSIS → ]
                                            </button>
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            )}

            {/* Writing Analysis Modal (Zero-Pass Persisted Hydration) */}
            {analysisId !== null && (() => {
                const attempt = filteredAttempts.find((a) => String(a.id) === String(analysisId));
                if (!attempt) return null;
                return (
                    <WritingAnalysisModal
                        isModal={true}
                        attempt={attempt}
                        onClose={() => setAnalysisId(null)}
                    />
                );
            })()}
        </section>
    );
};

export default WritingHistoryMatrix;
