import React, { useState, useMemo, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
    CheckCircle2,
    XCircle,
    ChevronDown,
    ChevronUp,
    BookOpen,
    Eye,
    EyeOff,
    AlertTriangle,
    Lightbulb,
    ArrowLeft,
    RotateCcw,
    HelpCircle,
    Headphones,
    Award,
    FileText,
    Mic,
    Volume2,
    Sparkles,
} from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/lib/supabaseClient';
import { applySupabaseWorkspaceFilter } from '@/workspaceContext';
import StudentDisputeButtonAndModal from './StudentDisputeButtonAndModal';
import { useExamData, type ReadingPassageItem } from '@/hooks/useExamData';
import PerformanceBreakdown, { type QuestionTypeStat, type PassageStat } from '../analysis/PerformanceBreakdown';
import { CAMBRIDGE_PASSAGE_TITLES } from './data/cambridgeQuestionSnippets';
import tapescriptsData from '../../../data/listening_tapescripts.json';
import {
    readAttempts,
    attemptStatus,
    skillLabels,
    buildSegments,
    extractWritingCriteria,
    type IeltsAttempt,
    type IeltsSkill,
    type IeltsBundleId,
} from './ieltsShared';
import {
    resolveAnalysis,
    buildObjective,
    buildWriting,
    buildSpeaking,
    type ObjectiveAnalysis,
    type ObjectiveAnswer,
    type WritingAnalysis,
    type SpeakingAnalysis,
    type BundleAnalysis,
    type AnalysisSegment,
    type SegmentKind,
} from './analysisMockData';

/* ───────────────────────── Shared UI ───────────────────────── */

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type SourceTable = 'exam_attempts' | 'writing_submissions' | 'speaking_submissions' | 'part_practice_attempts' | 'local';

const Card: React.FC<{ title: string; subtitle?: string; children: React.ReactNode; className?: string }> = ({
    title,
    subtitle,
    children,
    className,
}) => (
    <div className={`rounded-xl bg-[#1E1E22] border border-neutral-800 p-6 ${className ?? ''}`}>
        <div className="mb-4">
            <h4 className="text-sm font-semibold text-white tracking-tight">{title}</h4>
            {subtitle && <p className="text-[11px] text-neutral-500 mt-0.5">{subtitle}</p>}
        </div>
        {children}
    </div>
);

const Bar: React.FC<{ value: number; max?: number; color?: string; critical?: boolean }> = ({
    value,
    max = 100,
    color = '#fbbf24',
    critical,
}) => (
    <div className="h-2 rounded bg-neutral-800 overflow-hidden">
        <div
            className="h-full transition-all"
            style={{ width: `${Math.min(100, (value / max) * 100)}%`, backgroundColor: critical ? '#ef4444' : color }}
        />
    </div>
);

const segColor: Record<SegmentKind, string> = {
    plain: 'text-neutral-300',
    grammar: 'bg-red-500/15 text-red-300 border-b border-red-400/50 cursor-pointer',
    vocab: 'bg-yellow-400/10 text-yellow-200 border-b border-yellow-400/40 cursor-pointer',
    strong: 'bg-emerald-500/10 text-emerald-300 border-b border-emerald-400/40 cursor-pointer',
};

const segNote = (s: AnalysisSegment): string => {
    if (s.kind === 'grammar') return `Grammar slip: "${s.text}" — review agreement, articles, or word form.`;
    if (s.kind === 'vocab') return `Weak / Band 6 lexis: "${s.text}" — replace with more precise vocabulary.`;
    if (s.kind === 'strong') return `Band 8+ collocation: "${s.text}" — keep using this structure.`;
    return '';
};

function parseAttemptTarget(
    attemptId?: number | string,
    sourceTable?: SourceTable,
    skillModule?: IeltsSkill,
    attemptRecord?: any
): { cleanId: string; resolvedTable: SourceTable; isUuid: boolean } {
    const raw = attemptId != null ? String(attemptId) : '';
    let cleanId = raw;
    let resolvedTable: SourceTable =
        sourceTable ||
        attemptRecord?.sourceTable ||
        (skillModule === 'writing'
            ? 'writing_submissions'
            : skillModule === 'speaking'
            ? 'speaking_submissions'
            : 'exam_attempts');

    if (raw.startsWith('part-')) {
        cleanId = raw.slice(5);
        resolvedTable = 'part_practice_attempts';
    } else if (raw.startsWith('writing-')) {
        cleanId = raw.slice(8);
        resolvedTable = 'writing_submissions';
    } else if (raw.startsWith('speaking-')) {
        cleanId = raw.slice(9);
        resolvedTable = 'speaking_submissions';
    }

    return {
        cleanId,
        resolvedTable,
        isUuid: UUID_REGEX.test(cleanId),
    };
}

function normalizeAnswerStr(v: string): string {
    return (v || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
}

function answersMatch(userAns: string, correctAns: string): boolean {
    const u = normalizeAnswerStr(userAns);
    const c = normalizeAnswerStr(correctAns);
    if (!u || !c) return false;
    if (u === c) return true;
    if (u.length === 1 && c.startsWith(u)) return true;
    if (c.length === 1 && u.startsWith(c)) return true;
    if ((u === 'yes' && c === 'true') || (u === 'true' && c === 'yes')) return true;
    if ((u === 'no' && c === 'false') || (u === 'false' && c === 'no')) return true;
    if (correctAns.includes('/')) {
        return correctAns.split('/').map(normalizeAnswerStr).includes(u);
    }
    return false;
}

/* ───────────────────────── Teacher Verified Banner ───────────────────────── */

const TeacherVerifiedBanner: React.FC<{
    aiBand: number;
    teacherOverrideBand: number | null;
    teacherFeedback?: string | null;
    reviewedByEmail?: string | null;
    reviewedAt?: string | null;
}> = ({ aiBand, teacherOverrideBand, teacherFeedback, reviewedByEmail, reviewedAt }) => {
    const formattedDate = reviewedAt
        ? new Date(reviewedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
        : null;

    return (
        <div className="mb-6 rounded-2xl border border-emerald-400/25 bg-gradient-to-r from-emerald-950/50 via-[#13191D]/90 to-[#15181E] backdrop-blur-xl p-4 sm:p-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.14)]">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2.5">
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/35 bg-emerald-400/15 px-3 py-1 text-xs font-bold text-emerald-300 shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]">
                        <Award className="w-3.5 h-3.5 text-emerald-300" />
                        Teacher Verified
                    </span>
                    {teacherOverrideBand != null && (
                        <div className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-black/40 px-3 py-1 text-xs font-mono">
                            <span className="text-slate-400">AI Band {aiBand.toFixed(1)}</span>
                            <span className="text-slate-500">→</span>
                            <span className="text-emerald-300 font-bold">Teacher Verified {teacherOverrideBand.toFixed(1)}</span>
                        </div>
                    )}
                </div>
                {(reviewedByEmail || formattedDate) && (
                    <span className="text-[11px] text-emerald-200/80 font-medium">
                        {reviewedByEmail ? `Reviewed by ${reviewedByEmail}` : 'Reviewed by instructor'}
                        {formattedDate ? ` · ${formattedDate}` : ''}
                    </span>
                )}
            </div>
            {teacherFeedback && (
                <p className="mt-3 text-xs sm:text-sm text-slate-200 leading-relaxed bg-black/30 border border-white/[0.06] rounded-xl p-3">
                    <span className="font-semibold text-emerald-300 mr-1.5">Instructor Feedback:</span>
                    {teacherFeedback}
                </p>
            )}
        </div>
    );
};

/* ───────────────────────── Reading 50/50 Split Analysis Canvas ───────────────────────── */

const ReadingAnalysisSplitCanvas: React.FC<{
    bookNumber: number;
    testNumber: number;
    attemptId?: string | number;
    rawAnswers?: Record<string | number, string>;
    testTitle?: string;
    timeSpentSeconds?: number;
    bandScoreProp?: number;
    scoreProp?: number;
    scopedPassage?: number;
}> = ({ bookNumber, testNumber, attemptId, rawAnswers, testTitle, timeSpentSeconds = 0, bandScoreProp, scoreProp, scopedPassage }) => {
    const memoizedAnswers = useMemo(() => {
        if (!rawAnswers) return {};
        if (typeof rawAnswers === 'object') return rawAnswers;
        try {
            return JSON.parse(rawAnswers as unknown as string);
        } catch {
            return {};
        }
    }, [rawAnswers]);

    const {
        loading,
        isLoading,
        passages,
        questions,
        correctCount: hookCorrectCount,
        bandScore: hookBandScore,
    } = useExamData({
        bookNumber,
        testNumber,
        module: 'reading',
        attemptId,
        initialAnswers: memoizedAnswers,
        testTitle,
    });

    const effectiveBandScore = bandScoreProp !== undefined && bandScoreProp !== null ? bandScoreProp : (hookBandScore || 0);
    const effectiveCorrectCount = scoreProp !== undefined && scoreProp !== null ? scoreProp : (hookCorrectCount || 0);

    const [activePassage, setActivePassage] = useState<1 | 2 | 3>((scopedPassage as 1 | 2 | 3) || 1);
    const [activePassageIndex, setActivePassageIndex] = useState(scopedPassage ? scopedPassage - 1 : 0);

    useEffect(() => {
        if (scopedPassage) {
            setActivePassage(scopedPassage as 1 | 2 | 3);
            setActivePassageIndex(scopedPassage - 1);
        }
    }, [scopedPassage]);
    const [isPassageHidden, setIsPassageHidden] = useState<boolean>(false);
    const [vocabLookupEnabled, setVocabLookupEnabled] = useState<boolean>(false);
    const [selectedWordDef, setSelectedWordDef] = useState<{ word: string; pos: string; def: string } | null>(null);
    const [statusFilter, setStatusFilter] = useState<'all' | 'missed' | 'correct' | 'omitted'>('all');
    const [expandedExplanations, setExpandedExplanations] = useState<Record<number, boolean>>({});

    const passageContainerRef = useRef<HTMLDivElement>(null);
    const sectionRefs = useRef<Record<string, HTMLDivElement | null>>({});
    const [activeHighlightSection, setActiveHighlightSection] = useState<string | null>(null);

    const isInitialLoading = (loading || isLoading) && passages.length === 0;
    const allQuestions = questions;

    const activePassageData = passages.find((p) => p.passage_number === activePassage) || passages[activePassageIndex] || passages[0] || {
        passage_number: activePassage,
        title: `Passage ${activePassage}`,
        passage_text: '',
        sections: [],
    };

    const questionTypeBreakdown = useMemo<QuestionTypeStat[]>(() => {
        const typeBuckets: Record<string, { correct: number; total: number }> = {
            'Matching Qs': { correct: 0, total: 0 },
            'Gap Fill Qs': { correct: 0, total: 0 },
            'Short Answer Qs': { correct: 0, total: 0 },
            'Multiple Choice': { correct: 0, total: 0 },
        };

        allQuestions.forEach((q) => {
            const raw = (q.question_type || '').toLowerCase();
            let key = 'Short Answer Qs';
            if (raw.includes('matching') || raw.includes('heading') || raw.includes('feature')) {
                key = 'Matching Qs';
            } else if (raw.includes('completion') || raw.includes('gap') || raw.includes('summary') || raw.includes('fill') || raw.includes('table') || raw.includes('sentence')) {
                key = 'Gap Fill Qs';
            } else if (raw.includes('choice') || raw.includes('multiple')) {
                key = 'Multiple Choice';
            } else {
                key = 'Short Answer Qs';
            }

            typeBuckets[key].total += 1;
            if (q.is_correct) {
                typeBuckets[key].correct += 1;
            }
        });

        return Object.entries(typeBuckets).map(([label, stats]) => {
            const fallbackTotal = label === 'Short Answer Qs' ? 16 : label === 'Matching Qs' ? 12 : label === 'Gap Fill Qs' ? 8 : 4;
            const total = stats.total || fallbackTotal;
            const correct = stats.correct;
            const pct = total > 0 ? correct / total : 0;
            return {
                typeLabel: label,
                correct,
                total,
                status: pct >= 0.7 ? 'On Target' : 'Needs Work',
            };
        });
    }, [allQuestions]);

    const passageBreakdown = useMemo<PassageStat[]>(() => {
        return [1, 2, 3].map((pNum) => {
            const pQuestions = allQuestions.filter((q) => {
                if (q.passage_number) return q.passage_number === pNum;
                if (pNum === 1) return q.question_number >= 1 && q.question_number <= 13;
                if (pNum === 2) return q.question_number >= 14 && q.question_number <= 26;
                return q.question_number >= 27 && q.question_number <= 40;
            });
            const correct = pQuestions.filter((q) => q.is_correct).length;
            const fallbackTotal = pNum === 3 ? 14 : 13;
            const total = pQuestions.length || fallbackTotal;
            const foundPassage = passages.find((p) => p.passage_number === pNum);
            const title = foundPassage?.title || CAMBRIDGE_PASSAGE_TITLES[bookNumber]?.[testNumber]?.[pNum - 1] || `Passage ${pNum}`;
            const pct = total > 0 ? correct / total : 0;
            return {
                passageNumber: pNum,
                title,
                correct,
                total,
                status: pct >= 0.6 ? 'Good' : 'Needs Focus',
            };
        });
    }, [allQuestions, passages, bookNumber, testNumber]);

    const currentPassageQuestions = useMemo(() => {
        if (!allQuestions || allQuestions.length === 0) return [];
        return allQuestions.filter((q) => {
            if (q.passage_number) {
                return q.passage_number === activePassage;
            }
            if (activePassage === 1) return q.question_number >= 1 && q.question_number <= 13;
            if (activePassage === 2) return q.question_number >= 14 && q.question_number <= 26;
            if (activePassage === 3) return q.question_number >= 27 && q.question_number <= 40;
            return true;
        });
    }, [allQuestions, activePassage]);

    const displayedQuestions = useMemo(() => {
        if (statusFilter === 'missed') {
            return currentPassageQuestions.filter(
                (q) => (q as any).is_incorrect || (q.candidate_answer && q.candidate_answer.trim() !== '' && !q.is_correct)
            );
        }
        if (statusFilter === 'correct') {
            return currentPassageQuestions.filter((q) => q.is_correct);
        }
        if (statusFilter === 'omitted') {
            return currentPassageQuestions.filter((q) => !q.candidate_answer || q.candidate_answer.trim() === '');
        }
        return currentPassageQuestions;
    }, [currentPassageQuestions, statusFilter]);

    useEffect(() => {
        if (currentPassageQuestions.length > 0) {
            setExpandedExplanations((prev) => {
                const initialMap: Record<number, boolean> = { ...prev };
                currentPassageQuestions.forEach((q) => {
                    if (initialMap[q.question_number] === undefined) {
                        initialMap[q.question_number] = true;
                    }
                });
                return initialMap;
            });
        }
    }, [currentPassageQuestions]);

    const toggleExplanation = (qNum: number) => {
        setExpandedExplanations((prev) => ({ ...prev, [qNum]: !prev[qNum] }));
    };

    const handleReviewThis = (passageNumberOrRef: number | string, paragraphRefOrPassage?: string | number) => {
        let pNum: 1 | 2 | 3 = activePassage;
        let sectionRef = 'Paragraph A';

        if (typeof passageNumberOrRef === 'number') {
            pNum = (passageNumberOrRef as 1 | 2 | 3);
            sectionRef = String(paragraphRefOrPassage || 'Paragraph A');
        } else {
            sectionRef = String(passageNumberOrRef || 'Paragraph A');
            if (typeof paragraphRefOrPassage === 'number') {
                pNum = paragraphRefOrPassage as 1 | 2 | 3;
            }
        }

        if (pNum && pNum !== activePassage) {
            setActivePassage(pNum);
            const targetIndex = passages.findIndex((p) => p.passage_number === pNum);
            if (targetIndex !== -1) {
                setActivePassageIndex(targetIndex);
            }
        }

        if (isPassageHidden) {
            setIsPassageHidden(false);
        }

        const cleanLetter = (sectionRef || '').replace(/[^A-Za-z]/g, '').slice(-1) || 'A';
        const normalizedKey = `Section ${cleanLetter}`;
        const altKey = `Paragraph ${cleanLetter}`;

        setTimeout(() => {
            const targetNode = sectionRefs.current[normalizedKey] || sectionRefs.current[altKey] || sectionRefs.current[sectionRef];
            if (targetNode && passageContainerRef.current) {
                targetNode.scrollIntoView({ behavior: 'smooth', block: 'center' });
                setActiveHighlightSection(normalizedKey);
                toast.info(`Highlighted Paragraph ${cleanLetter} in Passage ${pNum}`);
                setTimeout(() => setActiveHighlightSection(null), 3500);
            }
        }, 150);
    };

    const handleWordClick = (word: string) => {
        if (!vocabLookupEnabled) return;
        const clean = word.toLowerCase().replace(/[^a-z]/g, '');
        if (!clean) return;

        setSelectedWordDef({
            word: clean,
            pos: 'academic lexis',
            def: `Key contextual IELTS reading vocabulary item: "${clean}". Review collocation and nuance in this passage.`
        });
    };

    if (isInitialLoading) {
        return (
            <div className="w-full space-y-6 animate-pulse">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div className="h-32 bg-[#15181E] border border-[#222732] rounded-xl" />
                    <div className="h-32 bg-[#15181E] border border-[#222732] rounded-xl" />
                    <div className="h-32 bg-[#15181E] border border-[#222732] rounded-xl" />
                </div>
                <div className="h-44 bg-[#15181E] border border-[#222732] rounded-xl" />
                <div className="h-14 bg-[#15181E] border border-[#222732] rounded-2xl" />
                <div className="grid grid-cols-12 gap-4 h-[600px]">
                    <div className="col-span-12 lg:col-span-6 bg-[#15181E] border border-[#222732] rounded-2xl" />
                    <div className="col-span-12 lg:col-span-6 bg-[#15181E] border border-[#222732] rounded-2xl" />
                </div>
            </div>
        );
    }

    return (
        <div className="w-full space-y-6">
            <PerformanceBreakdown
                bandScore={effectiveBandScore}
                correctCount={effectiveCorrectCount}
                totalQuestions={allQuestions.length || 40}
                timeSpentSeconds={timeSpentSeconds}
                questionTypeBreakdown={questionTypeBreakdown}
                passageBreakdown={passageBreakdown}
                isLoading={loading || isLoading}
            />

            <div className="w-full flex flex-col space-y-4">
                <div className="shrink-0 bg-[#15181E] border border-[#222732] rounded-2xl p-4 flex items-center justify-between z-10 flex-wrap gap-3 shadow-md">
                    <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-bold uppercase tracking-wider text-slate-400 mr-1 select-none">
                            REVIEW PASSAGE:
                        </span>
                        {(scopedPassage
                            ? (passages.filter((p, idx) => (p.passage_number || (idx + 1)) === scopedPassage).length > 0
                                ? passages.filter((p, idx) => (p.passage_number || (idx + 1)) === scopedPassage)
                                : [{ passage_number: scopedPassage as 1 | 2 | 3, title: `Passage ${scopedPassage}`, passage_text: '', sections: [] }])
                            : passages
                        ).map((p, idx) => {
                            const pNum = (p.passage_number || (idx + 1)) as 1 | 2 | 3;
                            return (
                                <button
                                    key={p.passage_number || idx}
                                    onClick={() => {
                                        if (!scopedPassage) {
                                            setActivePassageIndex(idx);
                                            setActivePassage(pNum);
                                        }
                                    }}
                                    className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer border flex items-center ${
                                        (scopedPassage || activePassage === pNum)
                                            ? 'bg-[#1E232E] border-indigo-500/80 text-white shadow-sm ring-1 ring-indigo-500/50'
                                            : 'bg-[#0D0F12] border-[#222732] text-slate-300 hover:text-white hover:border-slate-700'
                                    }`}
                                >
                                    <span className="text-slate-300">Passage {p.passage_number || scopedPassage}:</span>
                                    <span className="text-indigo-300 font-semibold ml-1.5 truncate max-w-[180px] sm:max-w-none">
                                        {p.title}
                                    </span>
                                </button>
                            );
                        })}
                    </div>

                    <div className="flex items-center gap-3 flex-wrap">
                        <div className="flex items-center gap-1 bg-[#0D0F12] p-1 rounded-xl border border-[#222732]">
                            {(
                                [
                                    { id: 'all', label: `All ${currentPassageQuestions.length}` },
                                    { id: 'missed', label: 'Missed' },
                                    { id: 'correct', label: 'Correct' },
                                    { id: 'omitted', label: 'Omitted' },
                                ] as const
                            ).map((filter) => (
                                <button
                                    key={filter.id}
                                    onClick={() => setStatusFilter(filter.id)}
                                    className={`text-xs font-semibold px-2.5 py-1 rounded-lg transition-all cursor-pointer ${
                                        statusFilter === filter.id
                                            ? 'bg-indigo-600 text-white shadow-xs'
                                            : 'text-slate-400 hover:text-slate-200'
                                    }`}
                                >
                                    {filter.label}
                                </button>
                            ))}
                        </div>

                        <button
                            onClick={() => setVocabLookupEnabled((prev) => !prev)}
                            className={`flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-xl border transition-all cursor-pointer ${
                                vocabLookupEnabled
                                    ? 'bg-amber-950/50 border-amber-500/60 text-amber-300 font-bold'
                                    : 'bg-[#0D0F12] border-[#222732] text-slate-300 hover:text-white'
                            }`}
                            title="Click words for vocabulary"
                        >
                            <BookOpen className="w-3.5 h-3.5" />
                            {vocabLookupEnabled ? 'Vocab Lookup: ON' : 'Click words for vocabulary'}
                        </button>

                        <button
                            onClick={() => setIsPassageHidden((prev) => !prev)}
                            className="flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-xl border border-[#222732] bg-[#0D0F12] hover:bg-[#1E232E] text-slate-300 transition-colors cursor-pointer"
                        >
                            {isPassageHidden ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                            {isPassageHidden ? 'Show passage' : 'Hide passage'}
                        </button>
                    </div>
                </div>

                {selectedWordDef && (
                    <div className="bg-amber-950/40 border border-amber-800/60 text-amber-200 p-3.5 rounded-xl flex items-start justify-between gap-4 shadow-sm animate-in fade-in">
                        <div>
                            <div className="flex items-center gap-2">
                                <span className="font-bold text-sm capitalize text-amber-300">{selectedWordDef.word}</span>
                                <span className="text-[10px] uppercase font-bold bg-amber-900/60 text-amber-300 border border-amber-700/60 px-1.5 py-0.5 rounded">
                                    {selectedWordDef.pos}
                                </span>
                            </div>
                            <p className="text-xs text-amber-100/90 mt-1 leading-relaxed">{selectedWordDef.def}</p>
                        </div>
                        <button
                            onClick={() => setSelectedWordDef(null)}
                            className="text-xs text-amber-400 hover:text-amber-200 font-bold px-2 py-1 rounded cursor-pointer"
                        >
                            ✕ Close
                        </button>
                    </div>
                )}

                <div className="grid grid-cols-12 gap-4 h-[750px] min-h-[600px] overflow-hidden">
                    <div
                        ref={passageContainerRef}
                        className={`${
                            isPassageHidden ? 'hidden' : 'col-span-12 lg:col-span-6'
                        } h-full overflow-y-auto custom-scrollbar bg-[#15181E] border border-[#222732] rounded-2xl p-6 space-y-4`}
                    >
                        <div className="flex items-center justify-between border-b border-[#222732] pb-3.5 flex-wrap gap-2">
                            <div>
                                <div className="flex items-center gap-2 mb-1">
                                    <span className="inline-flex items-center text-[10px] font-bold tracking-wider px-2.5 py-0.5 rounded-full bg-indigo-500/10 border border-indigo-500/30 text-indigo-300 uppercase">
                                        Passage {activePassageData?.passage_number || activePassage} • {activePassageData?.difficulty ? (activePassageData.difficulty.charAt(0).toUpperCase() + activePassageData.difficulty.slice(1)) : (activePassage === 1 ? 'Easy' : activePassage === 2 ? 'Medium' : 'Hard')}
                                    </span>
                                    <span className="text-[11px] font-mono text-emerald-400 bg-emerald-950/40 border border-emerald-800/40 px-2.5 py-0.5 rounded-md font-semibold">
                                        Cambridge Verified
                                    </span>
                                </div>
                                <h3 className="text-lg font-bold text-white tracking-tight">
                                    {activePassageData?.title || `Passage ${activePassageData?.passage_number || activePassage}`}
                                </h3>
                            </div>
                        </div>

                        <div className="space-y-4 text-slate-200 text-[14px] leading-[1.85] font-serif">
                            {activePassageData?.sections && activePassageData.sections.length > 0 ? (
                                activePassageData.sections.map((block) => {
                                    const sectionKey = `Section ${block.sectionLabel}`;
                                    const altKey = `Paragraph ${block.sectionLabel}`;
                                    const isHighlighted = activeHighlightSection === sectionKey || activeHighlightSection === altKey;

                                    return (
                                        <div
                                            key={block.sectionLabel}
                                            ref={(el) => {
                                                sectionRefs.current[sectionKey] = el;
                                                sectionRefs.current[altKey] = el;
                                            }}
                                            className={`transition-all duration-300 rounded-xl p-4 border ${
                                                isHighlighted
                                                    ? 'bg-indigo-950/70 border-indigo-500/80 ring-2 ring-indigo-500/40 shadow-xl text-white'
                                                    : 'border-[#222732]/40 bg-[#0D0F12]/40 hover:border-[#222732] text-slate-200'
                                            }`}
                                        >
                                            <div className="mb-2">
                                                <span className="inline-block font-sans font-extrabold text-[11px] text-indigo-300 bg-indigo-950/90 border border-indigo-700/80 px-2.5 py-0.5 rounded shadow-xs">
                                                    Paragraph {block.sectionLabel}
                                                </span>
                                            </div>
                                            <div
                                                className={`font-serif text-[14px] leading-[1.85] text-slate-200 whitespace-pre-line ${
                                                    vocabLookupEnabled ? 'cursor-pointer selection:bg-amber-400/30' : ''
                                                }`}
                                                onClick={() => {
                                                    if (!vocabLookupEnabled) return;
                                                    const selection = window.getSelection()?.toString().trim();
                                                    if (selection && selection.length > 2) {
                                                        handleWordClick(selection);
                                                    }
                                                }}
                                            >
                                                {block.content}
                                            </div>
                                        </div>
                                    );
                                })
                            ) : activePassageData?.passage_text ? (
                                <div
                                    className="prose prose-invert max-w-none space-y-4 text-slate-200 text-[14px] leading-[1.85] font-serif"
                                    dangerouslySetInnerHTML={{ __html: activePassageData.passage_text }}
                                />
                            ) : (
                                <p className="text-xs text-slate-500 text-center py-8">Passage text not available.</p>
                            )}
                        </div>
                    </div>

                    <div
                        className={`${
                            isPassageHidden ? 'col-span-12' : 'col-span-12 lg:col-span-6'
                        } h-full overflow-y-auto custom-scrollbar space-y-4 pr-1`}
                    >
                        {displayedQuestions.length === 0 ? (
                            <div className="p-8 text-center bg-[#15181E] border border-[#222732] rounded-2xl">
                                <p className="text-sm font-semibold text-slate-300">
                                    No questions match filter "{statusFilter}" in Passage {activePassage}
                                </p>
                                <p className="text-xs text-slate-500 mt-1">
                                    Switch to "All {currentPassageQuestions.length}" to inspect all candidate responses for this passage.
                                </p>
                            </div>
                        ) : (
                            displayedQuestions.map((q) => {
                                const isExpanded = expandedExplanations[q.question_number] !== false;
                                const wasAnswered = Boolean(q.candidate_answer && q.candidate_answer.trim() !== '');
                                const expObj = typeof q.explanation === 'object' && q.explanation ? q.explanation : {
                                    why_correct: q.explanation_text || (typeof q.explanation === 'string' ? q.explanation : 'Official Cambridge verified response.'),
                                    passage_evidence: q.evidence_quote || '',
                                    paragraph_ref: q.evidence_section || 'Paragraph A',
                                    common_trap: q.common_traps?.[0]?.explanation,
                                    strategy_tip: q.strategy_tip
                                };

                                return (
                                    <div
                                        key={q.question_number}
                                        className="bg-[#15181E] border border-[#222732] rounded-2xl p-5 space-y-3.5 transition-all hover:border-slate-700 shadow-sm"
                                    >
                                        <div className="flex items-start justify-between gap-3">
                                            <div className="space-y-1">
                                                <div className="flex items-center gap-2">
                                                    <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded bg-[#0D0F12] border border-[#222732] text-white">
                                                        QUESTION {q.question_number}
                                                    </span>
                                                    <span className="text-[10px] text-slate-400 font-mono uppercase tracking-wider">
                                                        {q.question_type?.replace(/_/g, ' ')}
                                                    </span>
                                                </div>
                                                {q.instruction && (
                                                    <p className="text-[11px] text-slate-400 italic pt-0.5">
                                                        {q.instruction}
                                                    </p>
                                                )}
                                                <p className="font-medium text-sm text-slate-100 leading-snug pt-1">
                                                    {q.prompt || q.prompt_text}
                                                </p>
                                            </div>
                                            <button
                                                onClick={() => toggleExplanation(q.question_number)}
                                                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-[#0D0F12] transition-colors cursor-pointer shrink-0"
                                                title={isExpanded ? 'Collapse' : 'Expand'}
                                            >
                                                {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                                            </button>
                                        </div>

                                        <div className="flex items-center flex-wrap gap-2 pt-1">
                                            {wasAnswered ? (
                                                <span
                                                    className={`inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1 rounded-full ${
                                                        q.is_correct
                                                            ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/30'
                                                            : 'bg-rose-500/10 text-rose-400 border border-rose-500/30'
                                                    }`}
                                                >
                                                    {q.is_correct ? <CheckCircle2 className="w-3.5 h-3.5" /> : <XCircle className="w-3.5 h-3.5" />}
                                                    Your answer: {q.candidate_answer}
                                                </span>
                                            ) : (
                                                <span className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1 rounded-full bg-amber-500/10 text-amber-400 border border-amber-500/30">
                                                    Q{q.question_number} · Not answered
                                                </span>
                                            )}

                                            <span className="inline-flex items-center gap-1.5 text-xs font-mono font-bold px-3 py-1 rounded-full bg-emerald-950/60 text-emerald-300 border border-emerald-700/60">
                                                Correct: {q.correct_answer}
                                            </span>
                                        </div>

                                        {isExpanded && (
                                            <div className="bg-[#0D0F12] border border-[#222732] rounded-xl p-4 shadow-sm space-y-3 mt-3">
                                                <div className="flex items-center justify-between">
                                                    <div className="flex items-center gap-2">
                                                        <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                                                        <span className="font-bold text-xs uppercase tracking-wider text-slate-200">
                                                            QUESTION {q.question_number} EXPLANATION &amp; RATIONALE
                                                        </span>
                                                    </div>
                                                    <button
                                                        onClick={() => handleReviewThis(q.passage_number, expObj.paragraph_ref)}
                                                        className="text-xs bg-indigo-950/60 hover:bg-indigo-900/60 border border-indigo-700/60 text-indigo-300 font-bold px-3 py-1.5 rounded-lg transition-colors cursor-pointer flex items-center gap-1 shadow-xs"
                                                        title="Scroll Left Panel to exact paragraph"
                                                    >
                                                        Review this →
                                                    </button>
                                                </div>

                                                <div className="bg-[#15181E] border border-[#222732] rounded-xl p-3 text-slate-300 text-xs">
                                                    {!wasAnswered ? (
                                                        <span className="text-amber-300 font-medium">This question was left unanswered</span>
                                                    ) : !q.is_correct ? (
                                                        <span className="text-rose-300 font-medium">Your answer "{q.candidate_answer}" was incorrect</span>
                                                    ) : (
                                                        <span className="text-emerald-400 font-medium">Your answer is correct!</span>
                                                    )}
                                                </div>

                                                <div className="space-y-1">
                                                    <span className="text-xs font-bold text-white block">Why this is correct:</span>
                                                    <p className="text-xs text-slate-300 leading-relaxed">{expObj.why_correct}</p>
                                                </div>

                                                {expObj.passage_evidence && (
                                                    <div className="bg-[#0D0F12] border-l-4 border-indigo-500 p-3.5 rounded-r-xl space-y-1.5 my-2 border-t border-b border-r border-[#222732]">
                                                        <div className="flex items-center justify-between">
                                                            <span className="text-[10px] font-mono uppercase tracking-wider text-indigo-400 font-bold">
                                                                PASSAGE EVIDENCE
                                                            </span>
                                                            <span className="text-[10px] font-mono text-slate-400 bg-[#15181E] px-2 py-0.5 rounded border border-[#222732]">
                                                                {expObj.paragraph_ref}
                                                            </span>
                                                        </div>
                                                        <p className="text-slate-200 font-serif italic text-xs leading-relaxed">
                                                            "{expObj.passage_evidence}"
                                                        </p>
                                                    </div>
                                                )}

                                                {expObj.common_trap && (
                                                    <div className="bg-amber-950/20 border border-amber-800/30 p-3 rounded-lg text-xs text-amber-300">
                                                        <strong>Common Trap:</strong> {expObj.common_trap}
                                                    </div>
                                                )}

                                                {expObj.strategy_tip && (
                                                    <div className="bg-purple-950/30 border border-purple-800/40 p-3 rounded-xl text-purple-200 text-xs leading-relaxed flex items-start gap-2.5">
                                                        <Lightbulb className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                                                        <div>
                                                            <strong className="text-purple-200">Strategy Tip:</strong> {expObj.strategy_tip}
                                                        </div>
                                                    </div>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                );
                            })
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
};

/* ───────────────────────── Real Listening Full-Exam View ───────────────────────── */

interface ListeningAnswerRow {
    qNum: number;
    part: number;
    prompt: string;
    your: string;
    correct: string;
    type: string;
    status: 'correct' | 'incorrect' | 'unanswered';
    explanation?: string;
    excerpt?: string;
}

const RealListeningAnalysisView: React.FC<{
    attemptRow: any;
    bookNumber: number;
    testNumber: number;
    band: number;
    timeSpentSeconds?: number;
}> = ({ attemptRow, bookNumber, testNumber, band, timeSpentSeconds }) => {
    const [loading, setLoading] = useState(true);
    const [audioUrl, setAudioUrl] = useState<string | null>(null);
    const [rows, setRows] = useState<ListeningAnswerRow[]>([]);
    const [partFilter, setPartFilter] = useState<'all' | 1 | 2 | 3 | 4>('all');
    const [statusFilter, setStatusFilter] = useState<'all' | 'correct' | 'incorrect' | 'unanswered'>('all');

    const rawAnswersObj: Record<string, string> = useMemo(() => {
        const raw = attemptRow?.answers_payload || attemptRow?.raw_answers || {};
        if (typeof raw === 'string') {
            try { return JSON.parse(raw); } catch { return {}; }
        }
        return raw && typeof raw === 'object' ? raw : {};
    }, [attemptRow]);

    useEffect(() => {
        let active = true;
        const loadListeningDetails = async () => {
            setLoading(true);
            const paddedBook = String(bookNumber).padStart(2, '0');
            const paddedTest = String(testNumber).padStart(12, '0');
            const standardUuid = `c${paddedBook}00000-0000-0000-0000-${paddedTest}`;
            const rawTestId = attemptRow?.test_id && UUID_REGEX.test(String(attemptRow.test_id))
                ? String(attemptRow.test_id)
                : standardUuid;

            let sections: any[] = [];
            try {
                const { data: byTest } = await (supabase as any)
                    .from('sections')
                    .select('*, question_groups(*, questions(*))')
                    .eq('test_id', rawTestId)
                    .order('part_number', { ascending: true });
                if (byTest && byTest.length > 0) {
                    sections = byTest;
                } else {
                    const { data: byExam } = await (supabase as any)
                        .from('sections')
                        .select('*, question_groups(*, questions(*))')
                        .eq('exam_id', rawTestId)
                        .order('part_number', { ascending: true });
                    if (byExam && byExam.length > 0) sections = byExam;
                }
            } catch {
                // ignore DB errors and fall back to registry
            }

            const registryKey = `cambridge-${bookNumber}-test-${testNumber}`;
            const reg = (tapescriptsData as Record<string, any>)[registryKey];
            const regQuestions: Record<string, any> = reg?.questions || {};

            const foundAudio = sections.find((s) => s.audio_url)?.audio_url
                || `https://hucadzqsqsfqgmwnpipp.supabase.co/storage/v1/object/public/listening-audio/cambridge-${bookNumber}/test-${testNumber}/full_audio.mp3`;

            const qMap = new Map<number, { part: number; prompt: string; correct: string; type: string; explanation?: string; excerpt?: string }>();
            sections.forEach((sec: any) => {
                const pNum = Number(sec.part_number) || 1;
                (sec.question_groups || []).forEach((grp: any) => {
                    (grp.questions || []).forEach((q: any) => {
                        const qNum = Number(q.question_number);
                        if (!Number.isNaN(qNum) && qNum > 0) {
                            const regItem = regQuestions[String(qNum)];
                            qMap.set(qNum, {
                                part: pNum,
                                prompt: q.prompt || q.question_text || regItem?.prompt || `Question ${qNum}`,
                                correct: q.correct_answer || regItem?.correct_answer || '',
                                type: grp.question_type || 'Listening',
                                explanation: q.explanation || regItem?.explanation,
                                excerpt: q.evidence_quote || regItem?.evidence_quote,
                            });
                        }
                    });
                });
            });

            // Fill any missing questions from registry or user answers keys (1..40)
            const answerKeysNums = Object.keys(rawAnswersObj)
                .map((k) => parseInt(k.replace(/^q/i, ''), 10))
                .filter((n) => !Number.isNaN(n) && n > 0);
            const maxQ = Math.max(40, ...Array.from(qMap.keys()), ...answerKeysNums);

            const builtRows: ListeningAnswerRow[] = [];
            for (let qNum = 1; qNum <= maxQ; qNum++) {
                const meta = qMap.get(qNum);
                const regItem = regQuestions[String(qNum)];
                if (!meta && !regItem && !answerKeysNums.includes(qNum)) continue;

                const userRaw = String(rawAnswersObj[qNum] ?? rawAnswersObj[String(qNum)] ?? rawAnswersObj[`q${qNum}`] ?? '').trim();
                const correctAns = String(meta?.correct || regItem?.correct_answer || '').trim();
                const isBlank = !userRaw;
                const isMatch = !isBlank && Boolean(correctAns) && answersMatch(userRaw, correctAns);
                const part = meta?.part || (qNum <= 10 ? 1 : qNum <= 20 ? 2 : qNum <= 30 ? 3 : 4);

                builtRows.push({
                    qNum,
                    part,
                    prompt: meta?.prompt || regItem?.prompt || `Listening Question ${qNum}`,
                    your: userRaw || '—',
                    correct: correctAns || '—',
                    type: (meta?.type || 'Listening').replace(/_/g, ' '),
                    status: isBlank ? 'unanswered' : isMatch ? 'correct' : 'incorrect',
                    explanation: meta?.explanation || regItem?.explanation,
                    excerpt: meta?.excerpt || regItem?.evidence_quote,
                });
            }

            if (active) {
                setAudioUrl(foundAudio);
                setRows(builtRows);
                setLoading(false);
            }
        };

        loadListeningDetails();
        return () => { active = false; };
    }, [attemptRow, bookNumber, testNumber, rawAnswersObj]);

    const totalQ = rows.length || Number(attemptRow?.total_questions || 40);
    const computedCorrect = rows.filter((r) => r.status === 'correct').length;
    const correctCount = attemptRow?.correct_count != null && rows.every((r) => r.correct === '—')
        ? Number(attemptRow.correct_count)
        : computedCorrect;
    const incorrectCount = rows.filter((r) => r.status === 'incorrect').length;
    const unansweredCount = rows.filter((r) => r.status === 'unanswered').length;
    const accuracyPct = totalQ > 0 ? Math.round((correctCount / totalQ) * 100) : 0;
    const mins = timeSpentSeconds ? Math.max(1, Math.round(timeSpentSeconds / 60)) : null;

    const partBreakdown = [1, 2, 3, 4].map((p) => {
        const pRows = rows.filter((r) => r.part === p);
        const pCorrect = pRows.filter((r) => r.status === 'correct').length;
        const pTotal = pRows.length || 10;
        return {
            part: p,
            correct: pCorrect,
            total: pTotal,
            accuracy: pTotal > 0 ? Math.round((pCorrect / pTotal) * 100) : 0,
        };
    });

    const filteredRows = rows.filter((r) => {
        if (partFilter !== 'all' && r.part !== partFilter) return false;
        if (statusFilter !== 'all' && r.status !== statusFilter) return false;
        return true;
    });

    if (loading) {
        return (
            <div className="space-y-4 animate-pulse">
                <div className="h-28 rounded-xl bg-[#1E1E22] border border-neutral-800" />
                <div className="h-44 rounded-xl bg-[#1E1E22] border border-neutral-800" />
                <div className="h-72 rounded-xl bg-[#1E1E22] border border-neutral-800" />
            </div>
        );
    }

    return (
        <div className="space-y-5">
            <Card title="Listening Performance Snapshot" subtitle="Authentic candidate responses & accuracy telemetry">
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                    <div className="rounded-lg bg-[#0D0D0E] border border-neutral-800 p-3">
                        <p className="text-[10px] uppercase tracking-wider text-neutral-500">Band Score</p>
                        <p className="text-2xl font-bold text-sky-400 mt-1">{band.toFixed(1)}</p>
                    </div>
                    <div className="rounded-lg bg-[#0D0D0E] border border-neutral-800 p-3">
                        <p className="text-[10px] uppercase tracking-wider text-neutral-500">Accuracy</p>
                        <p className="text-2xl font-bold text-white mt-1">{accuracyPct}%</p>
                    </div>
                    <div className="rounded-lg bg-[#0D0D0E] border border-neutral-800 p-3">
                        <p className="text-[10px] uppercase tracking-wider text-neutral-500">Correct</p>
                        <p className="text-2xl font-bold text-emerald-400 mt-1">{correctCount}/{totalQ}</p>
                    </div>
                    <div className="rounded-lg bg-[#0D0D0E] border border-neutral-800 p-3">
                        <p className="text-[10px] uppercase tracking-wider text-neutral-500">Missed / Omitted</p>
                        <p className="text-2xl font-bold text-rose-400 mt-1">{incorrectCount} / {unansweredCount}</p>
                    </div>
                    <div className="rounded-lg bg-[#0D0D0E] border border-neutral-800 p-3">
                        <p className="text-[10px] uppercase tracking-wider text-neutral-500">Duration</p>
                        <p className="text-2xl font-bold text-white mt-1">{mins ? `${mins}m` : '—'}</p>
                    </div>
                </div>
            </Card>

            {audioUrl && (
                <Card title="Exam Audio Playback" subtitle={`Cambridge ${bookNumber} Listening — Test ${testNumber}`}>
                    <div className="flex items-center gap-3 rounded-xl bg-[#0D0D0E] border border-neutral-800 p-3">
                        <Headphones className="w-5 h-5 text-sky-400 shrink-0" />
                        <audio controls preload="metadata" src={audioUrl} className="w-full h-9" />
                    </div>
                </Card>
            )}

            <Card title="Breakdown by Listening Part" subtitle="Accuracy across Parts 1–4">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    {partBreakdown.map((pb) => (
                        <div key={pb.part} className="rounded-lg bg-[#0D0D0E] border border-neutral-800 p-3 space-y-2">
                            <div className="flex items-center justify-between text-xs">
                                <span className="font-semibold text-white">Part {pb.part}</span>
                                <span className="font-mono text-neutral-400">{pb.correct}/{pb.total} ({pb.accuracy}%)</span>
                            </div>
                            <Bar value={pb.accuracy} max={100} color={pb.accuracy >= 70 ? '#10b981' : pb.accuracy >= 50 ? '#fbbf24' : '#ef4444'} />
                        </div>
                    ))}
                </div>
            </Card>

            <Card title="Question-by-Question Listening Review" subtitle="Inspect your submitted answers vs. official key">
                <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                    <div className="flex items-center gap-1.5 flex-wrap">
                        {(['all', 1, 2, 3, 4] as const).map((p) => (
                            <button
                                key={p}
                                onClick={() => setPartFilter(p)}
                                className={`px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                                    partFilter === p ? 'bg-sky-500 text-black' : 'bg-[#0D0D0E] border border-neutral-800 text-neutral-400 hover:text-white'
                                }`}
                            >
                                {p === 'all' ? 'All Parts' : `Part ${p}`}
                            </button>
                        ))}
                    </div>
                    <div className="flex items-center gap-1.5 flex-wrap">
                        {(['all', 'correct', 'incorrect', 'unanswered'] as const).map((st) => (
                            <button
                                key={st}
                                onClick={() => setStatusFilter(st)}
                                className={`px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer transition-colors capitalize ${
                                    statusFilter === st ? 'bg-amber-400 text-black' : 'bg-[#0D0D0E] border border-neutral-800 text-neutral-400 hover:text-white'
                                }`}
                            >
                                {st === 'unanswered' ? 'Omitted' : st}
                            </button>
                        ))}
                    </div>
                </div>

                {filteredRows.length === 0 ? (
                    <p className="text-xs text-neutral-500 py-6 text-center">No questions match this filter.</p>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full text-left">
                            <thead>
                                <tr className="text-[10px] uppercase tracking-wider text-neutral-500 border-b border-neutral-800">
                                    <th className="pb-2 pr-3 font-semibold">Q#</th>
                                    <th className="pb-2 pr-3 font-semibold">Prompt</th>
                                    <th className="pb-2 pr-3 font-semibold">Your Answer</th>
                                    <th className="pb-2 pr-3 font-semibold">Correct Key</th>
                                    <th className="pb-2 pr-3 font-semibold">Status</th>
                                    <th className="pb-2 font-semibold">Evidence / Rationale</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-neutral-800/70">
                                {filteredRows.map((r) => (
                                    <tr key={r.qNum} className="align-top">
                                        <td className="py-2.5 pr-3 text-xs font-mono font-bold text-neutral-300 whitespace-nowrap">
                                            Q{r.qNum}
                                        </td>
                                        <td className="py-2.5 pr-3 text-xs text-neutral-300 max-w-[240px]">
                                            <p>{r.prompt}</p>
                                            <span className="text-[10px] text-neutral-500 uppercase">{r.type}</span>
                                        </td>
                                        <td className="py-2.5 pr-3 text-xs font-mono text-white">{r.your}</td>
                                        <td className="py-2.5 pr-3 text-xs font-mono text-emerald-300">{r.correct}</td>
                                        <td className="py-2.5 pr-3 whitespace-nowrap">
                                            <span className={`text-[11px] font-semibold ${
                                                r.status === 'correct' ? 'text-emerald-400' : r.status === 'incorrect' ? 'text-rose-400' : 'text-neutral-500'
                                            }`}>
                                                {r.status === 'correct' ? 'Correct' : r.status === 'incorrect' ? 'Missed' : 'Omitted'}
                                            </span>
                                        </td>
                                        <td className="py-2.5 text-xs text-neutral-400 max-w-[280px]">
                                            {r.excerpt && <p className="italic text-neutral-300 mb-0.5">"{r.excerpt}"</p>}
                                            {r.explanation && <p className="text-[11px] text-neutral-500">{r.explanation}</p>}
                                            {!r.excerpt && !r.explanation && <span>—</span>}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </Card>
        </div>
    );
};

/* ───────────────────────── Part Practice Objective View (Reading / Listening) ───────────────────────── */

const PartPracticeObjectiveView: React.FC<{
    row: any;
    skill: 'reading' | 'listening';
    band: number;
    timeSpentSeconds?: number;
}> = ({ row, skill, band, timeSpentSeconds }) => {
    const details = row?.detailed_results || row?.evaluation || {};
    const userResponses = row?.user_responses || row?.answers_payload || {};
    const rawQuestions: any[] = Array.isArray(details.questions) ? details.questions : [];
    const [showPassage, setShowPassage] = useState(false);

    const questionsList = useMemo(() => {
        if (rawQuestions.length > 0) {
            return rawQuestions.map((q: any, idx: number) => {
                const qNum = Number(q.qNum ?? q.question_number ?? idx + 1);
                const userAns = String(q.candidate_answer ?? userResponses[qNum] ?? userResponses[String(qNum)] ?? '').trim();
                const correctAns = String(q.correct_answer ?? '').trim();
                const isOmitted = Boolean(q.is_omitted) || !userAns;
                const isCorrect = typeof q.is_correct === 'boolean' ? q.is_correct : (!isOmitted && answersMatch(userAns, correctAns));
                return {
                    qNum,
                    prompt: q.prompt || `Question ${qNum}`,
                    type: q.type || skillLabels[skill],
                    userAns: userAns || '—',
                    correctAns: correctAns || '—',
                    status: isOmitted ? 'unanswered' as const : isCorrect ? 'correct' as const : 'incorrect' as const,
                    explanation: q.explanation || q.evidence || '',
                };
            });
        }
        return Object.entries(userResponses).map(([k, v]) => ({
            qNum: parseInt(k.replace(/^q/i, ''), 10) || 0,
            prompt: `Question ${k}`,
            type: row?.scoped_target || skillLabels[skill],
            userAns: String(v || '—'),
            correctAns: '—',
            status: v ? ('correct' as const) : ('unanswered' as const),
            explanation: '',
        }));
    }, [rawQuestions, userResponses, row, skill]);

    const totalQ = Number(row?.total_questions || questionsList.length || 1);
    const correctQ = Number(row?.raw_score ?? questionsList.filter((q) => q.status === 'correct').length);
    const accPct = row?.accuracy_percentage != null
        ? Math.round(Number(row.accuracy_percentage))
        : Math.round((correctQ / Math.max(1, totalQ)) * 100);
    const secs = timeSpentSeconds ?? Number(row?.time_spent_seconds || 0);
    const mins = secs > 0 ? `${Math.floor(secs / 60)}m ${String(secs % 60).padStart(2, '0')}s` : '—';

    return (
        <div className="space-y-5">
            <Card
                title={row?.scoped_target || row?.exam_title || `${skillLabels[skill]} Practice Drill`}
                subtitle={`${row?.drill_name || 'Part Practice'} · ${row?.source_exam || `Cambridge ${row?.book_number || ''} Test ${row?.test_number || ''}`}`}
            >
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="rounded-lg bg-[#0D0D0E] border border-neutral-800 p-3">
                        <p className="text-[10px] uppercase tracking-wider text-neutral-500">Drill Band</p>
                        <p className="text-2xl font-bold text-amber-400 mt-1">{band.toFixed(1)}</p>
                    </div>
                    <div className="rounded-lg bg-[#0D0D0E] border border-neutral-800 p-3">
                        <p className="text-[10px] uppercase tracking-wider text-neutral-500">Accuracy</p>
                        <p className="text-2xl font-bold text-white mt-1">{accPct}%</p>
                    </div>
                    <div className="rounded-lg bg-[#0D0D0E] border border-neutral-800 p-3">
                        <p className="text-[10px] uppercase tracking-wider text-neutral-500">Score</p>
                        <p className="text-2xl font-bold text-emerald-400 mt-1">{correctQ}/{totalQ}</p>
                    </div>
                    <div className="rounded-lg bg-[#0D0D0E] border border-neutral-800 p-3">
                        <p className="text-[10px] uppercase tracking-wider text-neutral-500">Time Spent</p>
                        <p className="text-2xl font-bold text-white mt-1">{mins}</p>
                    </div>
                </div>
            </Card>

            {details.audio_url && (
                <Card title="Practice Audio" subtitle={details.passage_title || row?.scoped_target}>
                    <div className="flex items-center gap-3 rounded-xl bg-[#0D0D0E] border border-neutral-800 p-3">
                        <Headphones className="w-5 h-5 text-sky-400 shrink-0" />
                        <audio controls preload="metadata" src={details.audio_url} className="w-full h-9" />
                    </div>
                </Card>
            )}

            {details.passage_text && (
                <Card title={details.passage_title || 'Reading Passage Reference'} subtitle="Source passage for this drill">
                    <button
                        type="button"
                        onClick={() => setShowPassage((s) => !s)}
                        className="text-xs font-semibold text-indigo-300 hover:text-indigo-200 mb-3 cursor-pointer"
                    >
                        {showPassage ? 'Hide Passage Text ▲' : 'Show Passage Text ▼'}
                    </button>
                    {showPassage && (
                        <div
                            className="prose prose-invert max-w-none text-xs leading-relaxed text-slate-300 bg-[#0D0D0E] border border-neutral-800 rounded-xl p-4 max-h-[340px] overflow-y-auto custom-scrollbar"
                            dangerouslySetInnerHTML={{ __html: details.passage_text }}
                        />
                    )}
                </Card>
            )}

            <Card title="Drill Question Breakdown" subtitle="Recorded responses & official keys">
                {questionsList.length === 0 ? (
                    <p className="text-xs text-neutral-500 py-4">No individual question telemetry recorded for this drill.</p>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full text-left">
                            <thead>
                                <tr className="text-[10px] uppercase tracking-wider text-neutral-500 border-b border-neutral-800">
                                    <th className="pb-2 pr-3 font-semibold">Q#</th>
                                    <th className="pb-2 pr-3 font-semibold">Question</th>
                                    <th className="pb-2 pr-3 font-semibold">Your Answer</th>
                                    <th className="pb-2 pr-3 font-semibold">Correct</th>
                                    <th className="pb-2 font-semibold">Result</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-neutral-800/70">
                                {questionsList.map((q, idx) => (
                                    <tr key={`${q.qNum}-${idx}`} className="align-top">
                                        <td className="py-2.5 pr-3 text-xs font-mono font-bold text-neutral-300">Q{q.qNum}</td>
                                        <td className="py-2.5 pr-3 text-xs text-neutral-300 max-w-[300px]">
                                            <p>{q.prompt}</p>
                                            {q.explanation && <p className="text-[11px] text-neutral-500 mt-1">{q.explanation}</p>}
                                        </td>
                                        <td className="py-2.5 pr-3 text-xs font-mono text-white">{q.userAns}</td>
                                        <td className="py-2.5 pr-3 text-xs font-mono text-emerald-300">{q.correctAns}</td>
                                        <td className="py-2.5 text-xs font-semibold">
                                            <span className={
                                                q.status === 'correct' ? 'text-emerald-400' : q.status === 'incorrect' ? 'text-rose-400' : 'text-neutral-500'
                                            }>
                                                {q.status === 'correct' ? 'Correct' : q.status === 'incorrect' ? 'Missed' : 'Omitted'}
                                            </span>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </Card>
        </div>
    );
};

/* ───────────────────────── Real Writing Detail View ───────────────────────── */

interface ParsedWritingTask {
    key: 'task1' | 'task2';
    label: string;
    prompt: string;
    essayText: string;
    wordCount: number;
    band: number;
    criteria: Array<{ code: string; name: string; band: number; summary?: string; booster?: string }>;
    strengths: string[];
    improvements: string[];
    grammarCorrections: Array<{ original: string; suggested: string; explanation?: string }>;
    modelAnswerEn: string;
    modelAnswerBn: string;
    summary: string;
    citations: any[];
}

function parseCriterionDetails(rawCrit: any, taskEvalBand: number, isTask1: boolean): ParsedWritingTask['criteria'] {
    if (!rawCrit) return [];

    if (Array.isArray(rawCrit)) {
        return rawCrit
            .filter((c) => c && (c.band != null || c.score != null))
            .map((c) => ({
                code: String(c.code || 'CR'),
                name: String(c.title || c.name || c.label || 'Criterion'),
                band: Number(c.score ?? c.band ?? taskEvalBand),
                summary: c.summary || c.note || '',
                booster: c.bandBooster || c.booster || '',
            }));
    }

    if (typeof rawCrit !== 'object') return [];

    const pick = (keys: string[], code: string, fallbackName: string) => {
        for (const k of keys) {
            const v = rawCrit[k];
            if (v !== undefined && v !== null) {
                if (typeof v === 'number') {
                    return { code, name: fallbackName, band: v };
                }
                if (typeof v === 'object') {
                    const num = Number(v.score ?? v.band ?? taskEvalBand);
                    return {
                        code: String(v.code || code),
                        name: String(v.title || v.name || fallbackName),
                        band: Number.isNaN(num) ? taskEvalBand : num,
                        summary: v.summary || v.feedback || v.band_descriptor_summary || '',
                        booster: v.bandBooster || v.band_booster_tip || '',
                    };
                }
            }
        }
        return null;
    };

    const items = [
        pick(
            isTask1 ? ['ta', 'taskAchievement', 'task_achievement', 'tr', 'taskResponse', 'task_response'] : ['tr', 'taskResponse', 'task_response', 'ta', 'taskAchievement', 'task_achievement'],
            isTask1 ? 'TA' : 'TR',
            isTask1 ? 'Task Achievement' : 'Task Response'
        ),
        pick(['cc', 'coherenceCohesion', 'coherence_cohesion', 'coherence'], 'CC', 'Coherence & Cohesion'),
        pick(['lr', 'lexicalResource', 'lexical_resource', 'lexical'], 'LR', 'Lexical Resource'),
        pick(['gra', 'grammaticalRange', 'grammatical_range', 'grammaticalAccuracy', 'grammatical_accuracy', 'grammar'], 'GRA', 'Grammatical Range & Accuracy'),
    ].filter((x): x is NonNullable<typeof x> => x !== null);

    return items;
}

const RealWritingAnalysisView: React.FC<{
    row: any;
    isPartPractice: boolean;
    band: number;
    timeSpentSeconds?: number;
}> = ({ row, isPartPractice, band, timeSpentSeconds }) => {
    const [modelLang, setModelLang] = useState<'en' | 'bn'>('en');
    const [selectedSeg, setSelectedSeg] = useState<ReturnType<typeof buildSegments>[number] | null>(null);

    const tasks = useMemo<ParsedWritingTask[]>(() => {
        if (isPartPractice) {
            const details = row?.detailed_results || row?.evaluation || {};
            const ev = details.evaluation || {};
            const essayText = String(details.candidate_essay || row?.user_responses?.essay || ev.text || '');
            const wc = Number(row?.user_responses?.wordCount || (essayText.trim() ? essayText.trim().split(/\s+/).length : 0));
            const isT1 = Number(row?.part_number) === 1;
            const taskBand = Number(ev.band ?? row?.band_score ?? band ?? 0);

            let criteria = parseCriterionDetails(ev.criteriaDetails || ev.criteria, taskBand, isT1);
            if (criteria.length === 0 && details.four_pillars) {
                criteria = parseCriterionDetails(details.four_pillars, taskBand, isT1);
            }

            const rawCorrections = Array.isArray(ev.grammarCorrections)
                ? ev.grammarCorrections
                : (Array.isArray(details.corrections) ? details.corrections : []);

            return [{
                key: isT1 ? 'task1' : 'task2',
                label: row?.scoped_target || (isT1 ? 'Task 1' : 'Task 2'),
                prompt: ev.prompt || row?.exam_title || row?.scoped_target || '',
                essayText,
                wordCount: wc,
                band: taskBand,
                criteria,
                strengths: Array.isArray(ev.strengths) ? ev.strengths : [],
                improvements: Array.isArray(ev.improvements) ? ev.improvements : [],
                grammarCorrections: rawCorrections.map((c: any) => ({
                    original: c.original || '',
                    suggested: c.suggested || c.corrected || c.correction || '',
                    explanation: c.explanation || c.reason || '',
                })),
                modelAnswerEn: ev.modelAnswer?.en || details.model_answer || '',
                modelAnswerBn: ev.modelAnswer?.bn || '',
                summary: ev.summary || details.feedback || '',
                citations: Array.isArray(details.textbook_citations) ? details.textbook_citations : [],
            }];
        }

        const ev = row?.evaluation || row?.ai_evaluation || row?.answers_payload?.evaluation || {};
        const tasksData = row?.tasks_data || row?.answers_payload?.tasks_data || {};
        const list: ParsedWritingTask[] = [];

        const buildFromSource = (key: 'task1' | 'task2'): ParsedWritingTask | null => {
            const isT1 = key === 'task1';
            const subEv = ev?.[key] || tasksData?.[key]?.evaluation;
            const prompt = String(
                (isT1 ? row?.task1_prompt : row?.task2_prompt) ||
                tasksData?.[key]?.prompt ||
                subEv?.prompt ||
                ''
            );
            const essayText = String(
                (isT1 ? (row?.task1_response || row?.task_1_response) : (row?.task2_response || row?.task_2_response)) ||
                tasksData?.[key]?.essayText ||
                subEv?.text ||
                (!isT1 ? (row?.essayText || '') : '')
            );

            if (!essayText.trim() && !subEv) return null;

            const wc = Number(
                (isT1 ? row?.task1_word_count : row?.task2_word_count) ??
                tasksData?.[key]?.wordCount ??
                subEv?.wordCount ??
                (essayText.trim() ? essayText.trim().split(/\s+/).length : 0)
            );
            const taskBand = Number(subEv?.band ?? row?.overall_band ?? band ?? 0);
            let criteria = parseCriterionDetails(subEv?.criteriaDetails || subEv?.criteria, taskBand, isT1);
            if (criteria.length === 0 && !subEv && (ev?.criteria_scores || ev?.criteria)) {
                criteria = parseCriterionDetails(ev.criteria_scores || ev.criteria, taskBand, isT1);
            }
            if (criteria.length === 0) {
                criteria = extractWritingCriteria(ev).map((c) => ({
                    code: c.label.slice(0, 3).toUpperCase(),
                    name: c.label,
                    band: c.band,
                }));
            }

            const rawCorrections = Array.isArray(subEv?.grammarCorrections)
                ? subEv.grammarCorrections
                : (Array.isArray(subEv?.grammar_corrections) ? subEv.grammar_corrections : []);

            return {
                key,
                label: isT1 ? 'Task 1' : 'Task 2',
                prompt,
                essayText,
                wordCount: wc,
                band: taskBand,
                criteria,
                strengths: Array.isArray(subEv?.strengths) ? subEv.strengths : [],
                improvements: Array.isArray(subEv?.improvements) ? subEv.improvements : [],
                grammarCorrections: rawCorrections.map((c: any) => ({
                    original: c.original || '',
                    suggested: c.suggested || c.corrected || c.correction || '',
                    explanation: c.explanation || c.reason || '',
                })),
                modelAnswerEn: subEv?.modelAnswer?.en || subEv?.model_answer?.en || ev?.band_9_full_text || '',
                modelAnswerBn: subEv?.modelAnswer?.bn || subEv?.model_answer?.bn || '',
                summary: subEv?.summary || ev?.summary || '',
                citations: Array.isArray(subEv?.textbook_citations)
                    ? subEv.textbook_citations
                    : (Array.isArray(ev?.textbook_citations) ? ev.textbook_citations : []),
            };
        };

        const t1 = buildFromSource('task1');
        const t2 = buildFromSource('task2');
        if (t1) list.push(t1);
        if (t2) list.push(t2);
        return list;
    }, [row, isPartPractice, band]);

    const [activeTaskKey, setActiveTaskKey] = useState<'task1' | 'task2'>(() =>
        tasks.find((t) => t.key === 'task2')?.key || tasks[0]?.key || 'task2'
    );

    useEffect(() => {
        if (tasks.length > 0 && !tasks.some((t) => t.key === activeTaskKey)) {
            setActiveTaskKey(tasks[0].key);
        }
    }, [tasks, activeTaskKey]);

    const activeTask = tasks.find((t) => t.key === activeTaskKey) || tasks[0];
    const segments = useMemo(() => (activeTask?.essayText ? buildSegments(activeTask.essayText) : []), [activeTask?.essayText]);

    const mins = timeSpentSeconds && timeSpentSeconds > 0
        ? `${Math.floor(timeSpentSeconds / 60)}m ${String(timeSpentSeconds % 60).padStart(2, '0')}s`
        : '—';

    if (!activeTask) {
        return (
            <Card title="Writing Submission Details" subtitle="Stored evaluation payload">
                <p className="text-sm text-neutral-400">No submitted essay text or evaluation criteria were recorded for this entry.</p>
            </Card>
        );
    }

    return (
        <div className="space-y-5">
            {/* KPI Summary Row */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="rounded-xl bg-[#1E1E22] border border-neutral-800 p-4">
                    <p className="text-[10px] uppercase tracking-wider text-neutral-500 font-semibold">Overall Band</p>
                    <p className="text-3xl font-bold text-amber-400 mt-1">{band.toFixed(1)}</p>
                </div>
                <div className="rounded-xl bg-[#1E1E22] border border-neutral-800 p-4">
                    <p className="text-[10px] uppercase tracking-wider text-neutral-500 font-semibold">Active Task Band</p>
                    <p className="text-3xl font-bold text-white mt-1">{activeTask.band.toFixed(1)}</p>
                </div>
                <div className="rounded-xl bg-[#1E1E22] border border-neutral-800 p-4">
                    <p className="text-[10px] uppercase tracking-wider text-neutral-500 font-semibold">Word Count</p>
                    <p className="text-3xl font-bold text-white mt-1">{activeTask.wordCount}</p>
                </div>
                <div className="rounded-xl bg-[#1E1E22] border border-neutral-800 p-4">
                    <p className="text-[10px] uppercase tracking-wider text-neutral-500 font-semibold">Time Spent</p>
                    <p className="text-3xl font-bold text-white mt-1">{mins}</p>
                </div>
            </div>

            {/* Task Switcher when both Task 1 and Task 2 exist */}
            {tasks.length > 1 && (
                <div className="flex items-center gap-2">
                    {tasks.map((t) => (
                        <button
                            key={t.key}
                            type="button"
                            onClick={() => {
                                setActiveTaskKey(t.key);
                                setSelectedSeg(null);
                            }}
                            className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer flex items-center gap-2 ${
                                activeTask.key === t.key
                                    ? 'bg-amber-400 text-black'
                                    : 'bg-[#1E1E22] border border-neutral-800 text-neutral-300 hover:text-white'
                            }`}
                        >
                            <span>{t.label}</span>
                            <span className="font-mono opacity-80">Band {t.band.toFixed(1)}</span>
                        </button>
                    ))}
                </div>
            )}

            {/* 4 Official Criteria Breakdown */}
            {activeTask.criteria.length > 0 && (
                <Card title="Examiner Criteria Breakdown" subtitle="Official IELTS Writing descriptors">
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                        {activeTask.criteria.map((c) => (
                            <div key={c.code + c.name} className="rounded-lg bg-[#0D0D0E] border border-neutral-800 p-3.5 space-y-1.5">
                                <div className="flex items-center justify-between">
                                    <span className="text-[10px] font-mono text-amber-400 font-bold">{c.code}</span>
                                    <span className="text-lg font-bold text-white">{c.band.toFixed(1)}</span>
                                </div>
                                <p className="text-xs text-neutral-300 font-medium">{c.name}</p>
                                {c.summary && <p className="text-[11px] text-neutral-500 leading-relaxed">{c.summary}</p>}
                                {c.booster && <p className="text-[11px] text-amber-300/90 pt-1">Tip: {c.booster}</p>}
                            </div>
                        ))}
                    </div>
                </Card>
            )}

            {/* Prompt & Student's Actual Essay */}
            <Card title={`Submitted Essay — ${activeTask.label}`} subtitle={`${activeTask.wordCount} words recorded`}>
                {activeTask.prompt && (
                    <div className="rounded-lg bg-[#0D0D0E] border border-neutral-800 p-3.5 mb-4">
                        <p className="text-[10px] uppercase tracking-wider text-neutral-500 font-semibold mb-1">Task Prompt</p>
                        <p className="text-xs text-neutral-200 leading-relaxed whitespace-pre-wrap">{activeTask.prompt}</p>
                    </div>
                )}

                {activeTask.essayText.trim() ? (
                    <>
                        <div className="rounded-lg bg-[#0D0D0E] border border-neutral-800 p-4 text-[14px] leading-[1.8] whitespace-pre-wrap">
                            {segments.map((s, i) => (
                                <span
                                    key={i}
                                    className={segColor[s.kind as SegmentKind] || 'text-neutral-300'}
                                    onClick={() => (s.kind === 'plain' ? setSelectedSeg(null) : setSelectedSeg(s))}
                                >
                                    {s.text}
                                </span>
                            ))}
                        </div>
                        {selectedSeg && (
                            <div className="mt-3 rounded-lg bg-[#0D0D0E] border border-amber-500/30 p-3 text-xs text-amber-200">
                                {segNote({ text: selectedSeg.text, kind: selectedSeg.kind as SegmentKind })}
                            </div>
                        )}
                    </>
                ) : (
                    <p className="text-xs text-neutral-500 italic">No essay text stored for this task.</p>
                )}
            </Card>

            {/* Grammar Corrections & Examiner Summary */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <Card title="Grammar & Lexical Corrections" subtitle="Targeted improvements from your submission">
                    {activeTask.grammarCorrections.length > 0 ? (
                        <div className="space-y-2.5 max-h-[280px] overflow-y-auto custom-scrollbar pr-1">
                            {activeTask.grammarCorrections.map((c, i) => (
                                <div key={i} className="rounded-lg bg-[#0D0D0E] border border-neutral-800 p-3 text-xs space-y-1">
                                    {c.original && (
                                        <p className="text-rose-300 line-through">{c.original}</p>
                                    )}
                                    {c.suggested && (
                                        <p className="text-emerald-300 font-medium">{c.suggested}</p>
                                    )}
                                    {c.explanation && (
                                        <p className="text-[11px] text-neutral-400">{c.explanation}</p>
                                    )}
                                </div>
                            ))}
                        </div>
                    ) : (
                        <p className="text-xs text-neutral-500">No sentence-level corrections recorded.</p>
                    )}
                </Card>

                <Card title="Examiner Critique & Takeaways" subtitle="Strengths & next improvements">
                    {activeTask.summary && (
                        <p className="text-xs text-neutral-300 leading-relaxed mb-3 bg-[#0D0D0E] border border-neutral-800 rounded-lg p-3">
                            {activeTask.summary}
                        </p>
                    )}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="rounded-lg bg-emerald-950/20 border border-emerald-800/30 p-3">
                            <p className="text-[11px] font-bold text-emerald-300 mb-1.5">Strengths</p>
                            {activeTask.strengths.length > 0 ? (
                                <ul className="list-disc ml-4 space-y-1 text-xs text-emerald-200/90">
                                    {activeTask.strengths.map((s, i) => <li key={i}>{s}</li>)}
                                </ul>
                            ) : (
                                <p className="text-[11px] text-neutral-500">—</p>
                            )}
                        </div>
                        <div className="rounded-lg bg-amber-950/20 border border-amber-800/30 p-3">
                            <p className="text-[11px] font-bold text-amber-300 mb-1.5">Improvements</p>
                            {activeTask.improvements.length > 0 ? (
                                <ul className="list-disc ml-4 space-y-1 text-xs text-amber-200/90">
                                    {activeTask.improvements.map((s, i) => <li key={i}>{s}</li>)}
                                </ul>
                            ) : (
                                <p className="text-[11px] text-neutral-500">—</p>
                            )}
                        </div>
                    </div>
                </Card>
            </div>

            {/* Stored Model Answer (only when present in evaluation) */}
            {(activeTask.modelAnswerEn || activeTask.modelAnswerBn) && (
                <Card title="Model Answer (Band 8.0+)" subtitle="Stored reference sample for this prompt">
                    <div className="flex items-center justify-end gap-1 mb-3">
                        {activeTask.modelAnswerBn && (['en', 'bn'] as const).map((l) => (
                            <button
                                key={l}
                                type="button"
                                onClick={() => setModelLang(l)}
                                className={`px-2.5 py-1 rounded text-[10px] font-bold uppercase cursor-pointer ${
                                    modelLang === l ? 'bg-amber-400 text-black' : 'bg-[#0D0D0E] border border-neutral-800 text-neutral-400'
                                }`}
                            >
                                {l}
                            </button>
                        ))}
                    </div>
                    <div className="rounded-lg bg-[#0D0D0E] border border-neutral-800 p-4 text-xs leading-relaxed text-neutral-300 whitespace-pre-wrap">
                        {modelLang === 'bn' && activeTask.modelAnswerBn ? activeTask.modelAnswerBn : activeTask.modelAnswerEn}
                    </div>
                </Card>
            )}

            {/* Textbook Citations (if stored) */}
            {activeTask.citations.length > 0 && (
                <Card title="Grounded Textbook Citations" subtitle="Cambridge rules matched to this essay">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {activeTask.citations.map((cit: any, idx: number) => (
                            <div key={cit.id || idx} className="rounded-lg bg-[#0D0D0E] border border-neutral-800 p-3 text-xs space-y-1.5">
                                <div className="flex items-center justify-between gap-2">
                                    <span className="font-bold text-amber-400">{cit.book_title} · {cit.chapter}, p.{cit.page}</span>
                                    <span className="text-[10px] font-mono text-neutral-400">{cit.criterion_code || cit.rule_category}</span>
                                </div>
                                <p className="text-neutral-300 text-[11px]">{cit.exact_excerpt}</p>
                            </div>
                        ))}
                    </div>
                </Card>
            )}
        </div>
    );
};

/* ───────────────────────── Real Speaking Detail View ───────────────────────── */

const RealSpeakingAnalysisView: React.FC<{
    row: any;
    isPartPractice: boolean;
    band: number;
    timeSpentSeconds?: number;
}> = ({ row, isPartPractice, band, timeSpentSeconds }) => {
    const fb = isPartPractice
        ? (row?.detailed_results?.evaluation || row?.detailed_results || {})
        : (row?.raw_json_feedback || row?.evaluation || row?.answers_payload?.evaluation || {});
    const pillars = row?.detailed_results?.four_pillars || {};
    const subScores = fb?.sub_scores || {};

    const fcScore = Number(row?.fluency_score ?? fb?.fc_score ?? fb?.fcScore ?? fb?.fluency?.score ?? pillars?.fc ?? subScores?.fluency ?? 0);
    const lrScore = Number(row?.lexical_score ?? fb?.lr_score ?? fb?.lrScore ?? fb?.lexical?.score ?? pillars?.lr ?? subScores?.lexical ?? 0);
    const graScore = Number(row?.grammar_score ?? fb?.gra_score ?? fb?.graScore ?? fb?.grammar?.score ?? pillars?.gra ?? subScores?.grammar ?? 0);
    const prScore = Number(row?.pronunciation_score ?? fb?.pr_score ?? fb?.prScore ?? (typeof fb?.pronunciation === 'object' ? fb.pronunciation?.score : fb?.pronunciation) ?? pillars?.pr ?? subScores?.pronunciation ?? 0);

    const scoreCards = [
        { code: 'FC', name: 'Fluency & Coherence', score: fcScore },
        { code: 'LR', name: 'Lexical Resource', score: lrScore },
        { code: 'GRA', name: 'Grammatical Range & Accuracy', score: graScore },
        { code: 'PR', name: 'Pronunciation', score: prScore },
    ].filter((c) => c.score > 0);

    const questions: any[] = Array.isArray(fb?.questions) ? fb.questions : [];
    const messages: any[] = Array.isArray(fb?.messages) ? fb.messages : [];
    const topAudioUrl: string | null = fb?.audio_url || row?.audio_url || row?.detailed_results?.audio_url || null;
    const rawTranscript: string = String(
        row?.transcript ||
        fb?.transcript ||
        row?.detailed_results?.candidate_transcript ||
        row?.user_responses?.transcript ||
        ''
    );

    const subCriteriaGroups = [
        { label: 'Fluency & Coherence', obj: fb?.fluency_subcriteria },
        { label: 'Lexical Resource', obj: fb?.lexical_subcriteria },
        { label: 'Grammatical Range & Accuracy', obj: fb?.grammar_subcriteria },
        { label: 'Pronunciation', obj: fb?.pronunciation_subcriteria },
    ].filter((g) => g.obj && typeof g.obj === 'object' && Object.keys(g.obj).length > 0);

    const strengths: string[] = Array.isArray(fb?.strengths) ? fb.strengths : [];
    const improvements: string[] = Array.isArray(fb?.improvements) ? fb.improvements : [];
    const overallFeedback: string = String(fb?.feedback || row?.detailed_results?.feedback || '');
    const corrections: any[] = Array.isArray(fb?.corrections) ? fb.corrections : [];
    const secs = timeSpentSeconds ?? Number(row?.time_spent_seconds || fb?.duration_seconds || 0);
    const durationLabel = secs > 0 ? `${Math.floor(secs / 60)}m ${String(secs % 60).padStart(2, '0')}s` : '—';

    return (
        <div className="space-y-5">
            {/* Top Speaking KPIs */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="rounded-xl bg-[#1E1E22] border border-neutral-800 p-4">
                    <p className="text-[10px] uppercase tracking-wider text-neutral-500 font-semibold">Speaking Band</p>
                    <p className="text-3xl font-bold text-violet-400 mt-1">{band.toFixed(1)}</p>
                </div>
                <div className="rounded-xl bg-[#1E1E22] border border-neutral-800 p-4">
                    <p className="text-[10px] uppercase tracking-wider text-neutral-500 font-semibold">Speech Rate</p>
                    <p className="text-3xl font-bold text-white mt-1">{fb?.wpm ? `${Math.round(fb.wpm)} WPM` : '—'}</p>
                </div>
                <div className="rounded-xl bg-[#1E1E22] border border-neutral-800 p-4">
                    <p className="text-[10px] uppercase tracking-wider text-neutral-500 font-semibold">Pronunciation Acc.</p>
                    <p className="text-3xl font-bold text-white mt-1">{fb?.pronunciationAccuracy ? `${Math.round(fb.pronunciationAccuracy)}%` : '—'}</p>
                </div>
                <div className="rounded-xl bg-[#1E1E22] border border-neutral-800 p-4">
                    <p className="text-[10px] uppercase tracking-wider text-neutral-500 font-semibold">Duration</p>
                    <p className="text-3xl font-bold text-white mt-1">{durationLabel}</p>
                </div>
            </div>

            {/* 4 Pillar Score Cards */}
            {scoreCards.length > 0 && (
                <Card title="Official Speaking Score Cards" subtitle="Examiner 4-pillar breakdown">
                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                        {scoreCards.map((c) => (
                            <div key={c.code} className="rounded-lg bg-[#0D0D0E] border border-neutral-800 p-3.5 space-y-1">
                                <p className="text-[10px] font-mono text-violet-400 font-bold">{c.code}</p>
                                <p className="text-xs text-neutral-400 truncate">{c.name}</p>
                                <p className="text-2xl font-bold text-white">{c.score.toFixed(1)}</p>
                            </div>
                        ))}
                    </div>
                </Card>
            )}

            {/* Top-Level Audio Playback if present */}
            {topAudioUrl && (
                <Card title="Session Audio Recording" subtitle="Recorded candidate audio">
                    <div className="flex items-center gap-3 rounded-xl bg-[#0D0D0E] border border-neutral-800 p-3">
                        <Volume2 className="w-5 h-5 text-violet-400 shrink-0" />
                        <audio controls preload="metadata" src={topAudioUrl} className="w-full h-9" />
                    </div>
                </Card>
            )}

            {/* Per-Question Breakdown (Multi-question Speaking Mock) */}
            {questions.length > 0 && (
                <Card title="Question-by-Question Speaking Review" subtitle="Real candidate transcripts, audio & examiner critiques">
                    <div className="space-y-3">
                        {questions.map((q: any, idx: number) => {
                            const qAudio = q.candidateAudioUrl || q.audioUrl || q.candidate_audio_url || null;
                            const isOmitted = q.status === 'omitted';
                            return (
                                <div key={q.question_id || idx} className="rounded-xl bg-[#0D0D0E] border border-neutral-800 p-4 space-y-2.5">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <div className="flex items-center gap-2">
                                            <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-violet-500/15 border border-violet-500/30 text-violet-300">
                                                PART {q.part || 1} · Q{(q.questionIndex ?? idx) + 1}
                                            </span>
                                            {q.wpm > 0 && (
                                                <span className="text-[11px] font-mono text-neutral-400">{Math.round(q.wpm)} WPM</span>
                                            )}
                                        </div>
                                        <span className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${
                                            isOmitted ? 'bg-amber-500/10 text-amber-400 border border-amber-500/30' : 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/30'
                                        }`}>
                                            {isOmitted ? 'Omitted' : 'Recorded'}
                                        </span>
                                    </div>
                                    <p className="text-xs font-semibold text-white">{q.prompt}</p>
                                    {qAudio && (
                                        <audio controls preload="metadata" src={qAudio} className="w-full h-8" />
                                    )}
                                    {q.transcriptText ? (
                                        <p className="text-xs text-neutral-300 leading-relaxed bg-[#15181E] border border-neutral-800 rounded-lg p-3 whitespace-pre-wrap">
                                            {q.transcriptText}
                                        </p>
                                    ) : (
                                        <p className="text-[11px] text-neutral-500 italic">No speech transcript captured for this prompt.</p>
                                    )}
                                    {q.modelAnswerText && (
                                        <div className="rounded-lg bg-emerald-950/20 border border-emerald-800/30 p-3 text-xs text-emerald-200/90">
                                            <span className="font-bold text-emerald-300 block text-[10px] uppercase mb-1">Band 8.5+ Upgrade</span>
                                            {q.modelAnswerText}
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                </Card>
            )}

            {/* Transcript / Partner Messages fallback when questions array is not present */}
            {questions.length === 0 && (messages.length > 0 || rawTranscript.trim().length > 0) && (
                <Card title="Recorded Speaking Transcript" subtitle="Actual session dialogue">
                    {messages.length > 0 ? (
                        <div className="space-y-2 max-h-[340px] overflow-y-auto custom-scrollbar pr-1">
                            {messages.map((m: any, idx: number) => {
                                const isAi = m.sender === 'ai' || m.role === 'ai' || m.role === 'assistant';
                                return (
                                    <div key={m.id || idx} className={`rounded-lg p-3 text-xs border ${
                                        isAi ? 'bg-[#0D0D0E] border-neutral-800 text-neutral-300' : 'bg-violet-950/20 border-violet-800/30 text-violet-100'
                                    }`}>
                                        <span className="text-[10px] uppercase font-bold block mb-0.5 text-neutral-400">
                                            {isAi ? 'Examiner' : 'Candidate'}
                                        </span>
                                        {m.text || m.content}
                                    </div>
                                );
                            })}
                        </div>
                    ) : (
                        <div className="rounded-lg bg-[#0D0D0E] border border-neutral-800 p-4 text-xs leading-relaxed text-neutral-300 whitespace-pre-wrap max-h-[340px] overflow-y-auto custom-scrollbar">
                            {rawTranscript}
                        </div>
                    )}
                </Card>
            )}

            {/* Sub-Criteria Grounding (15 IELTS Speaking Sub-dimensions when present) */}
            {subCriteriaGroups.length > 0 && (
                <Card title="Detailed Speaking Sub-Criteria" subtitle="Examiner diagnostic evidence">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {subCriteriaGroups.map((grp) => (
                            <div key={grp.label} className="rounded-xl bg-[#0D0D0E] border border-neutral-800 p-4 space-y-2.5">
                                <p className="text-xs font-bold text-violet-300">{grp.label}</p>
                                {Object.entries(grp.obj).map(([subKey, val]: [string, any]) => (
                                    <div key={subKey} className="border-t border-neutral-800/80 pt-2 text-xs space-y-1">
                                        <div className="flex items-center justify-between">
                                            <span className="capitalize font-medium text-neutral-200">{subKey.replace(/_/g, ' ')}</span>
                                            {val?.score != null && (
                                                <span className="font-mono font-bold text-white">{Number(val.score).toFixed(1)}</span>
                                            )}
                                        </div>
                                        {val?.proof_text && <p className="text-[11px] text-neutral-400">{val.proof_text}</p>}
                                        {val?.evidence_quote && <p className="text-[11px] italic text-neutral-300">"{val.evidence_quote}"</p>}
                                        {val?.correction_or_tip && <p className="text-[11px] text-emerald-300">Tip: {val.correction_or_tip}</p>}
                                    </div>
                                ))}
                            </div>
                        ))}
                    </div>
                </Card>
            )}

            {/* Examiner Overall Feedback, Strengths, Improvements & Corrections */}
            {(overallFeedback || strengths.length > 0 || improvements.length > 0 || corrections.length > 0) && (
                <Card title="Examiner Feedback & Recommendations" subtitle="Stored speaking evaluation notes">
                    {overallFeedback && (
                        <p className="text-xs text-neutral-300 leading-relaxed mb-3 bg-[#0D0D0E] border border-neutral-800 rounded-lg p-3">
                            {overallFeedback}
                        </p>
                    )}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {strengths.length > 0 && (
                            <div className="rounded-lg bg-emerald-950/20 border border-emerald-800/30 p-3">
                                <p className="text-[11px] font-bold text-emerald-300 mb-1.5">Strengths</p>
                                <ul className="list-disc ml-4 space-y-1 text-xs text-emerald-200/90">
                                    {strengths.map((s, i) => <li key={i}>{s}</li>)}
                                </ul>
                            </div>
                        )}
                        {improvements.length > 0 && (
                            <div className="rounded-lg bg-amber-950/20 border border-amber-800/30 p-3">
                                <p className="text-[11px] font-bold text-amber-300 mb-1.5">Improvements</p>
                                <ul className="list-disc ml-4 space-y-1 text-xs text-amber-200/90">
                                    {improvements.map((s, i) => <li key={i}>{s}</li>)}
                                </ul>
                            </div>
                        )}
                    </div>
                    {corrections.length > 0 && (
                        <div className="mt-3 space-y-2">
                            {corrections.map((c: any, idx: number) => (
                                <div key={idx} className="rounded-lg bg-[#0D0D0E] border border-neutral-800 p-3 text-xs flex flex-wrap gap-2">
                                    <span className="text-rose-300 line-through">{c.said || c.original}</span>
                                    <span className="text-neutral-500">→</span>
                                    <span className="text-emerald-300 font-medium">{c.try || c.suggested || c.corrected}</span>
                                </div>
                            ))}
                        </div>
                    )}
                </Card>
            )}
        </div>
    );
};

/* ───────────────────────── Bundle View (Timed Bundles) ───────────────────────── */

const RadarChart: React.FC<{ radar: Record<IeltsSkill, number> }> = ({ radar }) => {
    const skills: IeltsSkill[] = ['listening', 'reading', 'writing', 'speaking'];
    const size = 220;
    const cx = size / 2;
    const cy = size / 2;
    const R = 80;
    const angle = (i: number) => (-90 + i * 90) * (Math.PI / 180);
    const pt = (i: number, val: number) => {
        const r = (val / 9) * R;
        return [cx + r * Math.cos(angle(i)), cy + r * Math.sin(angle(i))];
    };
    const poly = skills.map((sk, i) => pt(i, radar[sk]).join(',')).join(' ');
    return (
        <svg viewBox={`0 0 ${size} ${size}`} className="w-full max-w-[260px] mx-auto">
            {[3, 6, 9].map((ring) => (
                <polygon
                    key={ring}
                    points={skills.map((_, i) => pt(i, ring).join(',')).join(' ')}
                    fill="none"
                    stroke="rgba(255,255,255,0.08)"
                />
            ))}
            {skills.map((_, i) => {
                const [x, y] = pt(i, 9);
                return <line key={i} x1={cx} y1={cy} x2={x} y2={y} stroke="rgba(255,255,255,0.08)" />;
            })}
            <polygon points={poly} fill="rgba(251,191,0,0.18)" stroke="#fbbf24" strokeWidth="2" />
            {skills.map((sk, i) => {
                const [x, y] = pt(i, radar[sk]);
                return <circle key={sk} cx={x} cy={y} r="3" fill="#fbbf24" />;
            })}
            {skills.map((sk, i) => {
                const [x, y] = pt(i, 10.2);
                return (
                    <text key={sk} x={x} y={y} textAnchor="middle" fontSize="9" fill="rgba(255,255,255,0.6)" className="font-mono">
                        {skillLabels[sk].slice(0, 3).toUpperCase()}
                    </text>
                );
            })}
        </svg>
    );
};

const BundleView: React.FC<{ data: BundleAnalysis }> = ({ data }) => {
    const [tab, setTab] = React.useState(0);
    const b = data;
    const section = b.sections[tab];

    const renderDetail = () => {
        const synth: IeltsAttempt = { id: 0, skill: section.skill, band: section.band, date: '', bundle: b.label };
        if (section.skill === 'writing') {
            const w: WritingAnalysis = buildWriting(synth);
            return (
                <div className="space-y-4">
                    <Card title="Official Band Descriptors" subtitle="25% weight each">
                        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                            {w.criteria.map((c) => (
                                <div key={c.code} className="rounded-lg bg-[#0D0D0E] border border-neutral-800 p-3">
                                    <p className="text-[10px] font-mono text-amber-400">{c.code}</p>
                                    <p className="text-[11px] text-neutral-400 mt-0.5 truncate">{c.name}</p>
                                    <p className="text-2xl font-semibold text-white mt-1">{c.band.toFixed(1)}</p>
                                    <p className="text-[10px] text-neutral-500 mt-1">{c.note}</p>
                                </div>
                            ))}
                        </div>
                    </Card>
                </div>
            );
        }
        if (section.skill === 'speaking') {
            const s: SpeakingAnalysis = buildSpeaking(synth);
            return (
                <div className="space-y-4">
                    <Card title="Official Speaking Score Cards" subtitle="Examiner descriptor bands">
                        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                            {s.criteria.map((c) => (
                                <div key={c.code} className="rounded-lg bg-[#0D0D0E] border border-neutral-800 p-3">
                                    <p className="text-[10px] font-mono text-violet-400">{c.code}</p>
                                    <p className="text-[11px] text-neutral-400 mt-0.5 truncate">{c.name}</p>
                                    <p className="text-2xl font-semibold text-white mt-1">{c.band.toFixed(1)}</p>
                                    <p className="text-[10px] text-neutral-500 mt-1">{c.note}</p>
                                </div>
                            ))}
                        </div>
                    </Card>
                </div>
            );
        }
        const o: ObjectiveAnalysis = buildObjective(synth);
        return (
            <Card title="Section Snapshot" subtitle={section.label}>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="rounded-lg bg-[#0D0D0E] border border-neutral-800 p-3">
                        <p className="text-[10px] uppercase tracking-wider text-neutral-500">Band</p>
                        <p className="text-xl font-semibold text-white mt-1">{o.band.toFixed(1)}</p>
                    </div>
                    <div className="rounded-lg bg-[#0D0D0E] border border-neutral-800 p-3">
                        <p className="text-[10px] uppercase tracking-wider text-neutral-500">Correct</p>
                        <p className="text-xl font-semibold text-white mt-1">{o.correct}/{o.total}</p>
                    </div>
                    <div className="rounded-lg bg-[#0D0D0E] border border-neutral-800 p-3">
                        <p className="text-[10px] uppercase tracking-wider text-neutral-500">Time</p>
                        <p className="text-xl font-semibold text-white mt-1">{o.timeSpent}m</p>
                    </div>
                    <div className="rounded-lg bg-[#0D0D0E] border border-neutral-800 p-3">
                        <p className="text-[10px] uppercase tracking-wider text-neutral-500">Status</p>
                        <p className="text-xl font-semibold text-emerald-400 mt-1">{attemptStatus(o.band).label}</p>
                    </div>
                </div>
            </Card>
        );
    };

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap gap-2">
                {b.sections.map((sec, i) => (
                    <button
                        key={sec.skill}
                        onClick={() => setTab(i)}
                        className={`px-4 py-2 rounded-lg text-[12px] font-semibold transition-colors ${
                            tab === i
                                ? 'bg-amber-400 text-black'
                                : 'bg-[#1E1E22] border border-neutral-800 text-neutral-300 hover:border-neutral-600'
                        }`}
                    >
                        {skillLabels[sec.skill]}: {sec.band.toFixed(1)}
                    </button>
                ))}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                <div className="lg:col-span-1">
                    <Card title="Combined Skill Radar" subtitle="Balance across modules">
                        <RadarChart radar={b.radar} />
                    </Card>
                    <Card title="Coaching Centre Verdict" subtitle="Readiness & prediction" className="mt-4">
                        <div className="flex items-center gap-3 mb-3">
                            <span className={`rounded-full border px-3 py-1 text-[11px] font-semibold ${
                                b.verdict.readiness >= 70 ? 'text-emerald-400 bg-emerald-400/10 border-emerald-400/20' : 'text-amber-400 bg-amber-400/10 border-amber-400/20'
                            }`}>
                                {b.verdict.readiness}% Ready for Target 7.5
                            </span>
                        </div>
                        <p className="text-[12px] text-neutral-300">Overall prediction: <span className="font-semibold text-white">{b.verdict.prediction.toFixed(1)}</span></p>
                        <div className="mt-3">
                            <p className="text-[10px] uppercase tracking-wider text-neutral-500 mb-1">Primary focus</p>
                            <ul className="space-y-1">
                                {b.verdict.focus.map((f) => (
                                    <li key={f} className="text-[12px] text-amber-300/90">• {f}</li>
                                ))}
                            </ul>
                        </div>
                    </Card>
                </div>
                <div className="lg:col-span-2">{renderDetail()}</div>
            </div>
        </div>
    );
};

/* ───────────────────────── Main Modal ───────────────────────── */

export interface IELTSAnalysisViewProps {
    isModal?: boolean;
    attemptId?: number | string;
    bundleId?: IeltsBundleId;
    sourceTable?: SourceTable;
    attemptRecord?: any;
    bookNumber?: number;
    testNumber?: number;
    answersPayload?: any;
    skillModule?: 'reading' | 'listening' | 'writing' | 'speaking';
    scopedPassage?: number;
    title?: string;
    timeSpent?: number; // seconds
    bandScoreProp?: number;
    scoreProp?: number;
    onClose?: () => void;
    onRetake?: () => void;
}

const IELTSAnalysisView: React.FC<IELTSAnalysisViewProps> = ({
    isModal = false,
    attemptId,
    bundleId,
    sourceTable,
    attemptRecord,
    bookNumber,
    testNumber,
    answersPayload,
    skillModule,
    scopedPassage,
    title: propsTitle,
    timeSpent,
    bandScoreProp,
    scoreProp,
    onClose,
    onRetake,
}) => {
    const { cleanId, resolvedTable, isUuid } = useMemo(
        () => parseAttemptTarget(attemptId, sourceTable, skillModule, attemptRecord),
        [attemptId, sourceTable, skillModule, attemptRecord]
    );

    const [fetchedRow, setFetchedRow] = useState<any>(() => attemptRecord?.rawRow || attemptRecord || null);
    const [loadingRow, setLoadingRow] = useState<boolean>(false);

    // Hydrate from localAttempts if no attemptRecord was passed
    const localMatch = useMemo(() => {
        if (attemptRecord || !attemptId) return null;
        return readAttempts().find((a) => String(a.id) === String(attemptId) || String(a.id) === cleanId) || null;
    }, [attemptRecord, attemptId, cleanId]);

    useEffect(() => {
        setFetchedRow(attemptRecord?.rawRow || attemptRecord || localMatch || null);
    }, [attemptRecord, localMatch, attemptId]);

    // Query Supabase directly across all 4 source tables when opening a UUID report
    useEffect(() => {
        if (bundleId || !isUuid) return;
        let isMounted = true;
        const fetchRealRow = async () => {
            setLoadingRow(true);
            try {
                const { data: { session } } = await supabase.auth.getSession();
                const currentUserId = session?.user?.id;
                let query = (supabase as any)
                    .from(resolvedTable === 'local' ? 'exam_attempts' : resolvedTable)
                    .select('*')
                    .eq('id', cleanId);
                if (currentUserId) {
                    query = query.eq('user_id', currentUserId);
                }
                const { data, error } = await query.maybeSingle();
                if (!error && data && isMounted) {
                    setFetchedRow(data);
                }
            } catch (err) {
                console.warn('[IELTSAnalysisView] Failed fetching row:', err);
            } finally {
                if (isMounted) setLoadingRow(false);
            }
        };
        fetchRealRow();
        return () => { isMounted = false; };
    }, [bundleId, isUuid, resolvedTable, cleanId]);

    const activeRow = fetchedRow || attemptRecord?.rawRow || attemptRecord || localMatch || null;

    // Bundle-only fallback path (for Timed Bundles cards)
    const bundleAnalysisData = useMemo(() => {
        if (!bundleId) return null;
        return resolveAnalysis({ bundleId }, readAttempts());
    }, [bundleId]);

    // Determine effective skill accurately — NEVER force Listening/Writing/Speaking to 'reading'
    const effectiveSkill: IeltsSkill = useMemo(() => {
        if (skillModule) return skillModule;
        if (attemptRecord?.skill) return attemptRecord.skill;
        if (activeRow?.module) return String(activeRow.module).toLowerCase() as IeltsSkill;
        if (resolvedTable === 'writing_submissions') return 'writing';
        if (resolvedTable === 'speaking_submissions') return 'speaking';
        return 'reading';
    }, [skillModule, attemptRecord?.skill, activeRow?.module, resolvedTable]);

    const parsedBook = Number(
        bookNumber ??
        activeRow?.book_number ??
        activeRow?.book_or_set_number ??
        attemptRecord?.book_number ??
        (String(propsTitle || activeRow?.title || activeRow?.exam_title || '').match(/Cambridge\s*(\d+)/i)?.[1] || 7)
    );
    const parsedTest = Number(
        testNumber ??
        activeRow?.test_number ??
        attemptRecord?.test_number ??
        (String(propsTitle || activeRow?.title || activeRow?.exam_title || '').match(/Test\s*(\d+)/i)?.[1] || 1)
    );

    const parsedUserAnswers = useMemo(() => {
        const raw = answersPayload ?? activeRow?.answers_payload ?? activeRow?.user_responses ?? activeRow?.raw_answers;
        if (!raw) return {};
        if (typeof raw === 'object') return raw;
        try {
            return JSON.parse(raw as unknown as string);
        } catch {
            return {};
        }
    }, [answersPayload, activeRow]);

    const title = useMemo(() => {
        if (bundleAnalysisData?.title) return bundleAnalysisData.title;
        if (propsTitle) return propsTitle;
        if (activeRow?.exam_title) return activeRow.exam_title;
        if (activeRow?.title) return activeRow.title;
        if (activeRow?.question_prompt) return activeRow.question_prompt;
        if (bookNumber && testNumber) {
            return `Cambridge IELTS ${parsedBook} ${skillLabels[effectiveSkill]} — Test ${parsedTest}`;
        }
        return `${skillLabels[effectiveSkill]} Report Analysis`;
    }, [bundleAnalysisData?.title, propsTitle, activeRow, bookNumber, testNumber, parsedBook, parsedTest, effectiveSkill]);

    // Teacher review & band resolution (ZERO fake +0.5 simulation)
    const rawAiBand = useMemo(() => {
        if (bundleAnalysisData?.bundle) return bundleAnalysisData.bundle.verdict.prediction ?? 0;
        const val =
            activeRow?.overall_band ??
            activeRow?.band_score ??
            attemptRecord?.aiBand ??
            bandScoreProp ??
            attemptRecord?.band ??
            0;
        return Number(val) || 0;
    }, [bundleAnalysisData, activeRow, attemptRecord, bandScoreProp]);

    const teacherOverrideBand = useMemo(() => {
        const raw = activeRow?.teacher_override_band ?? attemptRecord?.teacher_override_band;
        return raw != null && Number(raw) > 0 ? Number(raw) : null;
    }, [activeRow, attemptRecord]);

    const isTeacherVerified = Boolean(
        activeRow?.review_status === 'teacher_verified' ||
        attemptRecord?.review_status === 'teacher_verified' ||
        teacherOverrideBand != null
    );
    const teacherFeedback = activeRow?.teacher_feedback ?? attemptRecord?.teacher_feedback ?? null;
    const reviewedByEmail = activeRow?.reviewed_by_email ?? attemptRecord?.reviewed_by_email ?? null;
    const reviewedAt = activeRow?.reviewed_at ?? attemptRecord?.reviewed_at ?? null;

    const [scoreViewMode, setScoreViewMode] = useState<'ai' | 'teacher'>(() =>
        isTeacherVerified && teacherOverrideBand != null ? 'teacher' : 'ai'
    );

    useEffect(() => {
        if (isTeacherVerified && teacherOverrideBand != null) {
            setScoreViewMode('teacher');
        } else {
            setScoreViewMode('ai');
        }
    }, [isTeacherVerified, teacherOverrideBand]);

    const headerBand =
        isTeacherVerified && teacherOverrideBand != null && scoreViewMode === 'teacher'
            ? teacherOverrideBand
            : rawAiBand;

    const resolvedTimeSpentSeconds = useMemo(() => {
        if (timeSpent && timeSpent > 0) return timeSpent;
        const ev = activeRow?.evaluation || activeRow?.raw_json_feedback || {};
        const secs = Number(
            activeRow?.time_spent_seconds ??
            ev?.time_spent_seconds ??
            ev?.duration_seconds ??
            attemptRecord?.timeSpentSeconds ??
            (attemptRecord?.timeSpent ? attemptRecord.timeSpent * 60 : 0)
        );
        return secs > 0 ? secs : undefined;
    }, [timeSpent, activeRow, attemptRecord]);

    const resolvedScoreProp = scoreProp ?? activeRow?.correct_count ?? activeRow?.raw_score ?? attemptRecord?.score;

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') onClose?.();
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [onClose]);

    const isPartPractice = resolvedTable === 'part_practice_attempts';

    const innerModalCanvas = (
        <div
            className={`relative w-full max-w-7xl bg-[#0D0F12] border border-[#222732] shadow-2xl overflow-hidden flex flex-col ${
                isModal ? 'h-[94vh] rounded-2xl' : 'rounded-2xl min-h-[calc(100vh-3rem)]'
            }`}
            onClick={(e) => e.stopPropagation()}
        >
            {/* ── TOP UNIFIED HEADER ── */}
            <header className="sticky top-0 z-20 shrink-0 flex items-center justify-between gap-4 px-6 py-3.5 bg-[#15181E] border-b border-[#222732] rounded-t-2xl flex-wrap shadow-sm">
                <div className="flex items-center gap-4 min-w-0">
                    {onClose && (
                        <button
                            onClick={onClose}
                            className="p-1.5 rounded-lg border border-[#222732] bg-[#0D0F12] hover:bg-[#1E232E] text-slate-300 transition-colors flex items-center justify-center cursor-pointer shrink-0"
                            title="Return to My Reports"
                        >
                            <ArrowLeft className="w-4 h-4" />
                        </button>
                    )}
                    <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-xs text-slate-400 font-medium">
                            <span>Overview</span>
                            <span>&gt;</span>
                            <span className="text-slate-300">{bundleId ? 'Timed Bundle' : skillLabels[effectiveSkill]}</span>
                            {isPartPractice && (
                                <>
                                    <span>&gt;</span>
                                    <span className="text-amber-300">Part Practice</span>
                                </>
                            )}
                            <span>&gt;</span>
                            <span className="text-rose-400 font-semibold">Results Analysis</span>
                        </div>
                        <div className="flex items-center gap-2.5 mt-0.5 flex-wrap">
                            <h1 className="text-base sm:text-lg font-bold text-white leading-tight truncate">
                                {title}
                            </h1>
                            {headerBand > 0 && (
                                <span className="px-2.5 py-0.5 rounded-full text-xs font-mono font-bold bg-amber-400/15 text-amber-300 border border-amber-400/30">
                                    Band {headerBand.toFixed(1)}
                                </span>
                            )}
                            {isTeacherVerified && (
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-400/15 text-emerald-300 border border-emerald-400/30">
                                    <Award className="w-3 h-3" />
                                    Teacher Verified
                                </span>
                            )}
                        </div>
                    </div>
                </div>

                <div className="flex items-center gap-3 shrink-0 flex-wrap">
                    <StudentDisputeButtonAndModal
                        testTitle={title}
                        module={effectiveSkill}
                        originalBand={headerBand || 6.5}
                        rawAnswers={parsedUserAnswers}
                        bookNumber={parsedBook}
                        testNumber={parsedTest}
                        initialStatus={isTeacherVerified ? 'verified' : 'none'}
                        teacherBand={teacherOverrideBand ?? undefined}
                        scoreViewMode={scoreViewMode}
                        onScoreViewModeChange={isTeacherVerified && teacherOverrideBand != null ? setScoreViewMode : undefined}
                    />

                    {onRetake && (
                        <button
                            onClick={onRetake}
                            className="hidden sm:flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg border border-[#222732] bg-[#0D0F12] hover:bg-[#1E232E] text-slate-300 transition-colors cursor-pointer"
                        >
                            <RotateCcw className="w-3.5 h-3.5" />
                            Retake Test
                        </button>
                    )}

                    <button
                        onClick={() => toast.info('Inspect real recorded answers, criteria scores, transcripts, and instructor feedback.')}
                        className="flex items-center gap-1 text-xs font-semibold text-slate-400 hover:text-white px-2.5 py-1.5 rounded-md hover:bg-[#1E232E] transition-colors cursor-pointer"
                    >
                        <HelpCircle className="w-3.5 h-3.5" />
                        Quick Guide
                    </button>

                    <div className="bg-rose-600 text-white font-extrabold text-xs px-2.5 py-1 rounded-md tracking-wider shadow-sm select-none">
                        IELTS Dynasty
                    </div>

                    {onClose && (
                        <button
                            onClick={onClose}
                            className="px-3.5 py-1.5 rounded-xl bg-[#222732] hover:bg-neutral-700 text-xs font-bold text-white transition-colors cursor-pointer ml-1"
                            title="Close Analysis"
                        >
                            ✕
                        </button>
                    )}
                </div>
            </header>

            {/* ── UNIFIED SCROLLING ENGINE CANVAS ── */}
            <div className="p-6 flex-1 min-h-0 overflow-y-auto custom-scrollbar">
                {isTeacherVerified && !bundleId && (
                    <TeacherVerifiedBanner
                        aiBand={rawAiBand}
                        teacherOverrideBand={teacherOverrideBand}
                        teacherFeedback={teacherFeedback}
                        reviewedByEmail={reviewedByEmail}
                        reviewedAt={reviewedAt}
                    />
                )}

                {loadingRow && !activeRow && !bundleId ? (
                    <div className="space-y-4 animate-pulse">
                        <div className="h-32 rounded-xl bg-[#15181E] border border-[#222732]" />
                        <div className="h-64 rounded-xl bg-[#15181E] border border-[#222732]" />
                    </div>
                ) : bundleId && bundleAnalysisData?.bundle ? (
                    <BundleView data={bundleAnalysisData.bundle} />
                ) : isPartPractice && (effectiveSkill === 'reading' || effectiveSkill === 'listening') ? (
                    <PartPracticeObjectiveView
                        row={activeRow}
                        skill={effectiveSkill}
                        band={headerBand}
                        timeSpentSeconds={resolvedTimeSpentSeconds}
                    />
                ) : effectiveSkill === 'reading' ? (
                    <ReadingAnalysisSplitCanvas
                        bookNumber={parsedBook}
                        testNumber={parsedTest}
                        attemptId={cleanId || attemptId}
                        rawAnswers={parsedUserAnswers}
                        testTitle={title}
                        timeSpentSeconds={resolvedTimeSpentSeconds}
                        bandScoreProp={headerBand}
                        scoreProp={resolvedScoreProp}
                        scopedPassage={scopedPassage}
                    />
                ) : effectiveSkill === 'listening' ? (
                    <RealListeningAnalysisView
                        attemptRow={activeRow}
                        bookNumber={parsedBook}
                        testNumber={parsedTest}
                        band={headerBand}
                        timeSpentSeconds={resolvedTimeSpentSeconds}
                    />
                ) : effectiveSkill === 'writing' ? (
                    <RealWritingAnalysisView
                        row={activeRow}
                        isPartPractice={isPartPractice}
                        band={headerBand}
                        timeSpentSeconds={resolvedTimeSpentSeconds}
                    />
                ) : effectiveSkill === 'speaking' ? (
                    <RealSpeakingAnalysisView
                        row={activeRow}
                        isPartPractice={isPartPractice}
                        band={headerBand}
                        timeSpentSeconds={resolvedTimeSpentSeconds}
                    />
                ) : (
                    <Card title="Report Details" subtitle="Attempt summary">
                        <p className="text-sm text-neutral-400">No detail view available for this record.</p>
                    </Card>
                )}
            </div>
        </div>
    );

    if (isModal) {
        if (typeof document === 'undefined') return null;
        return createPortal(
            <div
                className="fixed inset-0 z-[9999] w-screen h-screen bg-black/80 backdrop-blur-md flex items-center justify-center p-4 sm:p-6 overflow-hidden"
                onClick={onClose}
            >
                {innerModalCanvas}
            </div>,
            document.body
        );
    }

    return (
        <div className="w-full space-y-6 bg-[#0D0F12] p-4 sm:p-6 overflow-y-auto custom-scrollbar flex flex-col min-h-screen">
            <div className="w-full max-w-7xl mx-auto flex flex-col">
                {innerModalCanvas}
            </div>
        </div>
    );
};

export { IELTSAnalysisView };
export default IELTSAnalysisView;
