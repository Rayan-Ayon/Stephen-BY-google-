
import React, { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { supabase } from '../../../supabaseClient';
import { API_BASE_URL, parseApiError } from '@/src/config/api';
import { getActiveWorkspaceTag, getWorkspaceHeaders, getWorkspaceScopedStorageKey } from '@/workspaceContext';
import {
    TASK2_PROMPTS,
    buildSegments,
    buildBilingual,
    evaluateWritingText,
    addAttempt,
    formatClock,
    type SimulationProps,
    type WritingCriteria,
} from './ieltsShared';
import {
    saveWritingEvaluation,
    buildSynthesizedEvaluation,
} from '@/services/writing/writingEvaluationService';
import { recordPartPracticeAttempt, setActivePartPracticeContext } from '@/services/part-practice/partPracticeHistoryService';
import IELTSLobbyCard from './IELTSLobbyCard';
import IELTSExitModal from './IELTSExitModal';
import IeltsExamOptionsModal from '../../exam/IeltsExamOptionsModal';
import StudentDisputeButtonAndModal from './StudentDisputeButtonAndModal';

const Check = ({ size, strokeWidth, className }: any) => (
    <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" className={className}><polyline points="20 6 9 17 4 12"></polyline></svg>
);

export const WRITING_PART1_CHART_DATA: { sport: string; y1997: number; y2017: number }[] = [
    { sport: 'Tennis', y1997: 50, y2017: 55 },
    { sport: 'Basketball', y1997: 9, y2017: 23 },
    { sport: 'Cricket', y1997: 26, y2017: 7 },
    { sport: 'Golf', y1997: 32, y2017: 33 },
    { sport: 'Swimming', y1997: 35, y2017: 35 },
    { sport: 'Football', y1997: 32, y2017: 48 },
    { sport: 'Rugby', y1997: 33, y2017: 49 },
];

const TASK1_ACADEMIC_TITLE = 'The chart below shows the number of adults participating in different major sports in one area, in 1997 and 2017.';
const TASK1_INSTRUCTION = 'Summarise the information by selecting and reporting the main features, and make comparisons where relevant.';
const TASK1_WORD_HINT = 'Write at least 150 words.';

const readDraft = (key: string): string => {
    try { return localStorage.getItem(key) || ''; } catch { return ''; }
};
const writeDraft = (key: string, value: string) => {
    try { localStorage.setItem(key, value); } catch { /* ignore */ }
};

type TestState = 'lobby' | 'active' | 'saving' | 'evaluating' | 'completed';

interface TextbookCitation {
    id?: string;
    book_title: string;
    chapter: string;
    page: number;
    rule_category: string;
    criterion_code?: string;
    rule_title?: string;
    exact_excerpt: string;
    bad_example?: string;
    good_example?: string;
    matched_reason?: string;
}

interface TaskResultPayload {
    prompt: string;
    text: string;
    wordCount: number;
    band: number;
    criteria: WritingCriteria;
    criteriaDetails?: Record<string, any>;
    strengths: string[];
    improvements: string[];
    grammarCorrections: Array<{ original: string; suggested: string; explanation?: string }>;
    modelAnswer: { en: string; bn: string };
    summary: string;
    textbook_citations?: TextbookCitation[];
}

interface WritingResult {
    task1: TaskResultPayload | null;
    task2: TaskResultPayload | null;
    overallBand: number;
    feedback: { en: string; bn: string };
    date: string;
    textbook_citations?: TextbookCitation[];
}

type WritingMode = 'full_mock' | 'task_2' | 'task_1_academic' | 'task_1_general';

interface IELTSWritingExamProps {
    candidateEmail?: string;
    simulation?: SimulationProps;
    testMode?: WritingMode;
    onActiveChange?: (active: boolean) => void;
    exitPulse?: boolean;
    sourceType?: 'cambridge' | 'mock_series';
    bookNumber?: number;
    testNumber?: number;
    moduleType?: 'academic' | 'general';
    mode?: 'full_mock' | 'part-practice';
    practicePart?: number;
    attemptType?: 'part' | 'question_type';
    drillName?: string;
    questionTypeFilter?: string;
    onExit?: () => void;
}

const ChartSVG: React.FC = () => {
    const W = 720; const H = 400;
    const plotL = 56; const plotR = 700; const plotT = 34; const plotB = 340;
    const plotW = plotR - plotL; const plotH = plotB - plotT;
    const n = WRITING_PART1_CHART_DATA.length;
    const groupW = plotW / n;
    const barW = 24;
    const yMax = 60;
    const yScale = plotH / yMax;
    const ticks = [0, 10, 20, 30, 40, 50, 60];

    return (
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img" aria-label="Number of adults participating in major sports, 1997 and 2017">
            <text x={plotL + plotW / 2} y={20} textAnchor="middle" fontSize={14} fontWeight="bold" fill="#222222">
                Number of adults participating in major sports, 1997 and 2017
            </text>
            <g fontSize={11} fill="#555555">
                <rect x={plotR - 182} y={9} width={14} height={10} fill="#333333" />
                <text x={plotR - 164} y={18}>1997</text>
                <rect x={plotR - 102} y={9} width={14} height={10} fill="#888888" />
                <text x={plotR - 84} y={18}>2017</text>
            </g>
            {ticks.map((t) => {
                const y = plotB - t * yScale;
                return (
                    <g key={t}>
                        <line x1={plotL} y1={y} x2={plotR} y2={y} stroke="#E5E7EB" strokeWidth={1} />
                        <text x={plotL - 8} y={y + 4} textAnchor="end" fontSize={10} fill="#666666">{t}</text>
                    </g>
                );
            })}
            <text x={16} y={plotT + plotH / 2} textAnchor="middle" fontSize={11} fill="#444444" transform={`rotate(-90 16 ${plotT + plotH / 2})`}>
                Number of adults in thousands
            </text>
            {WRITING_PART1_CHART_DATA.map((d, i) => {
                const cx = plotL + groupW * i + groupW / 2;
                const h97 = d.y1997 * yScale;
                const h17 = d.y2017 * yScale;
                return (
                    <g key={d.sport}>
                        <rect x={cx - barW - 2} y={plotB - h97} width={barW} height={h97} fill="#333333" />
                        <rect x={cx + 2} y={plotB - h17} width={barW} height={h17} fill="#888888" />
                        <text x={cx} y={plotB + 16} textAnchor="middle" fontSize={10.5} fill="#444444">{d.sport}</text>
                    </g>
                );
            })}
            <text x={plotL + plotW / 2} y={H - 12} textAnchor="middle" fontSize={11} fill="#444444">Major sport</text>
        </svg>
    );
};

const IELTSWritingExam: React.FC<IELTSWritingExamProps> = ({
    candidateEmail,
    simulation,
    testMode = 'full_mock',
    onActiveChange,
    exitPulse,
    sourceType = 'cambridge',
    bookNumber = 18,
    testNumber = 1,
    moduleType = 'academic',
    mode = 'full_mock',
    practicePart = 1,
    attemptType = 'part',
    drillName,
    questionTypeFilter,
    onExit,
}) => {
    const isPartPractice = mode === 'part-practice';
    const initialPart: 1 | 2 = (isPartPractice && practicePart === 2) || testMode === 'task_2' ? 2 : 1;
    const [testState, setTestState] = useState<TestState>(
        simulation || isPartPractice ? 'active' : 'lobby'
    );
    const [activePart, setActivePart] = useState<1 | 2>(initialPart);

    useEffect(() => {
        if (isPartPractice && practicePart) {
            setActivePart(practicePart === 2 ? 2 : 1);
        }
    }, [isPartPractice, practicePart]);
    const draftKeyP1 = `ielts_writing_${sourceType}_${bookNumber}_${testNumber}_${moduleType}_p1`;
    const draftKeyP2 = `ielts_writing_${sourceType}_${bookNumber}_${testNumber}_${moduleType}_p2`;
    const [essayPart1, setEssayPart1] = useState<string>(() => readDraft(draftKeyP1));
    const [essayPart2, setEssayPart2] = useState<string>(() => readDraft(draftKeyP2));
    const [seconds, setSeconds] = useState(simulation ? simulation.timeLimitSeconds : 60 * 60);
    const [result, setResult] = useState<WritingResult | null>(null);
    const [lang, setLang] = useState<'en' | 'bn'>('en');
    const [showExitModal, setShowExitModal] = useState(false);
    const [isOptionsOpen, setIsOptionsOpen] = useState(false);
    const [showSubmitModal, setShowSubmitModal] = useState(false);
    const [resultsTab, setResultsTab] = useState<1 | 2>(1);
    const [expandedAnswer, setExpandedAnswer] = useState(false);
    const [dbTask1, setDbTask1] = useState<any>(null);
    const [dbTask2, setDbTask2] = useState<any>(null);
    const [isLoading, setIsLoading] = useState(false);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [submissionId, setSubmissionId] = useState<string | null>(null);

    useEffect(() => {
        const fetchExamData = async () => {
            setIsLoading(true);
            const { data, error } = await supabase
                .from('writing_questions')
                .select('*')
                .eq('source_type', sourceType)
                .eq('book_or_set_number', bookNumber)
                .eq('test_number', testNumber);

            if (!error && data && data.length > 0) {
                const t1 = data.find((q: any) =>
                    q.task_type === 'task_1' &&
                    (moduleType === 'general'
                        ? ['general', 'general_training'].includes(q.module_type)
                        : q.module_type === 'academic')
                );
                const t2 = data.find((q: any) =>
                    q.task_type === 'task_2' &&
                    (moduleType === 'general'
                        ? ['general', 'general_training'].includes(q.module_type)
                        : q.module_type === 'academic')
                );
                setDbTask1(t1 || null);
                setDbTask2(t2 || null);
            }
            setIsLoading(false);
        };
        fetchExamData();
    }, [sourceType, bookNumber, testNumber, moduleType]);

    useEffect(() => {
        if (testState !== 'active') return;
        const id = window.setInterval(() => setSeconds((prev) => (prev <= 1 ? 0 : prev - 1)), 1000);
        return () => window.clearInterval(id);
    }, [testState]);

    useEffect(() => {
        if (testState === 'active' && seconds === 0) finalizeSubmit();
    }, [seconds, testState]);

    useEffect(() => {
        onActiveChange?.(testState === 'active' || testState === 'evaluating' || testState === 'saving');
    }, [testState, onActiveChange]);

    const timeLimit = simulation ? simulation.timeLimitSeconds : 60 * 60;
    const showTaskSwitcher = !isPartPractice && testMode === 'full_mock';
    const isSingleTask = !showTaskSwitcher;
    const locked = testState !== 'active';
    const timerLow = seconds <= 300;
    const isEvaluating = testState === 'evaluating';

    const effectivePart: 1 | 2 = isSingleTask
        ? ((isPartPractice && practicePart === 2) || testMode === 'task_2' ? 2 : 1)
        : activePart;

    const text = effectivePart === 1 ? essayPart1 : essayPart2;
    const wordCount = text.trim() ? text.trim().split(/\s+/).length : 0;
    const wordCount1 = essayPart1.trim() ? essayPart1.trim().split(/\s+/).length : 0;
    const wordCount2 = essayPart2.trim() ? essayPart2.trim().split(/\s+/).length : 0;

    const t1Prompt = moduleType === 'general'
        ? (dbTask1?.prompt_text || 'You should spend about 20 minutes on this task. Write a letter to a friend or organisation...')
        : (dbTask1?.prompt_text || TASK1_ACADEMIC_TITLE);
    const t1Instruction = moduleType === 'general'
        ? (dbTask1?.instruction || 'Write at least 150 words. You do NOT need to write any addresses.')
        : (dbTask1?.instruction || TASK1_INSTRUCTION);
    const t1ImageUrl = dbTask1?.image_url || null;
    const t2Prompt = moduleType === 'general'
        ? (dbTask2?.prompt_text || TASK2_PROMPTS[0])
        : (dbTask2?.prompt_text || TASK2_PROMPTS[0]);

    const promptForPart = effectivePart === 1 ? t1Prompt : t2Prompt;
    const instructionForPart = effectivePart === 1 ? t1Instruction : '';
    const prompt = promptForPart;

    const minWords = effectivePart === 2 ? 250 : 150;
    const taskLabel = testMode === 'task_2' ? 'Task 2' : testMode === 'task_1_general' ? 'Task 1 Letter' : effectivePart === 1 ? 'Task 1 Academic' : 'Task 2';
    const pillText = testMode === 'task_1_general' ? '📄 Task 1 Letter Prompt' : effectivePart === 1 ? '📄 Task 1 Prompt' : '📄 Task 2 Prompt';

    const showChart = testMode !== 'task_1_general' && moduleType !== 'general';

    if (isLoading) {
        return (
            <div className="flex flex-col h-full w-full items-center justify-center bg-white min-h-[60vh]">
                <div className="w-12 h-12 rounded-full border-4 border-neutral-200 border-t-orange-500 animate-spin mb-6" />
                <h2 className="text-xl font-bold text-neutral-900 mb-2">Loading exam paper...</h2>
                <p className="text-sm text-neutral-500">Fetching your question data from Supabase.</p>
            </div>
        );
    }

    const updatePart = (value: string) => {
        if (effectivePart === 1) {
            setEssayPart1(value);
            writeDraft(draftKeyP1, value);
        } else {
            setEssayPart2(value);
            writeDraft(draftKeyP2, value);
        }
    };

    const navigatePart = (dir: 1 | -1) => {
        if (!showTaskSwitcher) return;
        const next = effectivePart + dir;
        if (next === 1 || next === 2) setActivePart(next as 1 | 2);
    };

    const openSubmitModal = () => {
        if (testState !== 'active') return;
        setShowSubmitModal(true);
    };

    const finalizeSubmit = async () => {
        if (testState !== 'active' || isSubmitting) return;
        setIsSubmitting(true);
        setShowSubmitModal(false);
        setTestState('saving');

        const t1Text = essayPart1.trim();
        const t2Text = essayPart2.trim();
        const t1WordCount = t1Text ? t1Text.split(/\s+/).length : 0;
        const t2WordCount = t2Text ? t2Text.split(/\s+/).length : 0;
        const showT1 = showTaskSwitcher || effectivePart === 1;
        const showT2 = showTaskSwitcher || effectivePart === 2;

        // ── Minimum word count guard ──
        const totalWords = t1WordCount + t2WordCount;
        if (totalWords === 0) {
            toast.error('You must write at least something before submitting.');
            setIsSubmitting(false);
            setTestState('active');
            return;
        }

        const count = totalWords || 1;
        const timeSpent = Math.max(1, Math.round((timeLimit - seconds) / 60));

        try {
            setTestState('evaluating');

            const { data: { session } } = await supabase.auth.getSession();
            const token = session?.access_token;

            const wsTag = getActiveWorkspaceTag();
            const response = await fetch(`${API_BASE_URL}/api/ielts/evaluate`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    ...getWorkspaceHeaders(),
                    ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
                },
                body: JSON.stringify({
                    task1Prompt: showT1 ? t1Prompt : null,
                    task1Response: showT1 ? t1Text || null : null,
                    task2Prompt: showT2 ? t2Prompt : null,
                    task2Response: showT2 ? t2Text || null : null,
                    sourceType,
                    bookOrSetNumber: bookNumber,
                    testNumber,
                    moduleType,
                    taskType: showT1 && showT2 ? 'full_mock' : showT1 ? 'task_1' : 'task_2',
                    task1MinWords: 150,
                    task2MinWords: 250,
                    submissionId: null,
                    org_id: wsTag.org_id,
                    workspace_scope: wsTag.workspace_scope,
                }),
            });

            if (!response.ok) {
                const parsed = await parseApiError(response, 'Evaluation failed');
                const errObj: any = new Error(parsed.message);
                errObj.status = parsed.status;
                errObj.code = parsed.code;
                errObj.isServerBlocked = true;
                throw errObj;
            }
            const data = await response.json();
            console.log("Live AI Response:", data);

            const extractCriterionScore = (critObj: any, keys: string[], fallback: number): number => {
                if (!critObj || typeof critObj !== 'object') return fallback;
                for (const key of keys) {
                    const raw = critObj[key];
                    if (raw !== undefined && raw !== null) {
                        if (typeof raw === 'number' && !Number.isNaN(raw)) return raw;
                        if (typeof raw === 'object') {
                            const nested = Number(raw.score ?? raw.band);
                            if (!Number.isNaN(nested)) return nested;
                        }
                        const parsed = Number(raw);
                        if (!Number.isNaN(parsed)) return parsed;
                    }
                }
                return fallback;
            };

            const mapTask = (aiTask: any, promptText: string, essayText: string, wc: number): TaskResultPayload | null => {
                if (!aiTask) return null;
                const taskBand = typeof aiTask.band === 'number' && !Number.isNaN(aiTask.band)
                    ? aiTask.band
                    : (Number(aiTask.band) || 6.5);
                const rawCriteria = aiTask.criteria ?? {};

                return {
                    prompt: promptText,
                    text: essayText,
                    wordCount: wc,
                    band: taskBand,
                    criteria: {
                        taskAchievement: extractCriterionScore(
                            rawCriteria,
                            ['ta', 'tr', 'taskAchievement', 'task_achievement', 'taskResponse', 'task_response'],
                            taskBand
                        ),
                        coherence: extractCriterionScore(
                            rawCriteria,
                            ['cc', 'coherenceCohesion', 'coherence_cohesion', 'coherence'],
                            taskBand
                        ),
                        lexical: extractCriterionScore(
                            rawCriteria,
                            ['lr', 'lexicalResource', 'lexical_resource', 'lexical'],
                            taskBand
                        ),
                        grammar: extractCriterionScore(
                            rawCriteria,
                            ['gra', 'grammaticalRange', 'grammatical_range', 'grammaticalAccuracy', 'grammatical_accuracy', 'grammar'],
                            taskBand
                        ),
                    },
                    criteriaDetails: typeof rawCriteria === 'object' ? rawCriteria : undefined,
                    strengths: aiTask.strengths ?? [],
                    improvements: aiTask.improvements ?? [],
                    grammarCorrections: (aiTask.grammarCorrections ?? []).map((c: any) => ({
                        original: c.original ?? '',
                        suggested: c.correction ?? c.corrected ?? c.suggested ?? '',
                        explanation: c.explanation ?? c.reason ?? '',
                    })),
                    modelAnswer: {
                        en: aiTask.modelAnswer?.en ?? '',
                        bn: aiTask.modelAnswer?.bn ?? '',
                    },
                    summary: aiTask.summary ?? '',
                    textbook_citations: Array.isArray(aiTask.textbook_citations)
                        ? aiTask.textbook_citations
                        : (Array.isArray(data.textbook_citations) ? data.textbook_citations : []),
                };
            };

            const mappedTask1 = mapTask(data.task1, t1Prompt, t1Text, t1WordCount);
            const mappedTask2 = mapTask(data.task2, t2Prompt, t2Text, t2WordCount);
            const evalResult: WritingResult = {
                task1: mappedTask1,
                task2: mappedTask2,
                overallBand: data.overallBand ?? mappedTask2?.band ?? mappedTask1?.band ?? 6.5,
                feedback: buildBilingual(data.overallBand ?? mappedTask2?.band ?? mappedTask1?.band ?? 6.5, count),
                date: new Date().toLocaleString(),
                textbook_citations: Array.isArray(data.textbook_citations) ? data.textbook_citations : [],
            };
            setResultsTab(mappedTask1 ? 1 : 2);
            setResult(evalResult);

            const t1Band = evalResult.task1?.band;
            const t2Band = evalResult.task2?.band;
            let computedOverall = evalResult.overallBand;
            if (t1Band != null && t2Band != null) {
                const weightedMean = (t1Band + (2.0 * t2Band)) / 3.0;
                const frac = weightedMean - Math.floor(weightedMean);
                if (frac < 0.25) computedOverall = Math.floor(weightedMean);
                else if (frac < 0.75) computedOverall = Math.floor(weightedMean) + 0.5;
                else computedOverall = Math.floor(weightedMean) + 1;
            }
            evalResult.overallBand = computedOverall;

            const totalElapsedSeconds = Math.max(1, timeLimit - seconds);
            const formatDuration = (secs: number) => {
                const m = Math.floor(secs / 60);
                const s = secs % 60;
                return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
            };
            const examId = `c${String(bookNumber).padStart(2, '0')}_w_t${String(testNumber).padStart(2, '0')}`;
            const generatedWritingUuid = (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function')
                ? crypto.randomUUID()
                : null;
            let attemptId = generatedWritingUuid || `wri-${Date.now()}`;

            const unifiedAttemptRecord = {
                id: attemptId,
                test_id: examId,
                module: 'writing',
                category: moduleType || 'academic',
                exam_name: `Cambridge ${bookNumber} · Writing Test ${String(testNumber).padStart(2, '0')}`,
                book_number: Number(bookNumber),
                test_number: Number(testNumber),
                date: new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
                time_spent: formatDuration(totalElapsedSeconds),
                overall_band: computedOverall,
                status: 'COMPLETED',
                criteria_status: `T1: Band ${evalResult.task1?.band ?? '—'} · T2: Band ${evalResult.task2?.band ?? '—'}`,
                evaluation: {
                    overallBand: computedOverall,
                    task1: evalResult.task1,
                    task2: evalResult.task2,
                    textbook_citations: evalResult.textbook_citations ?? [],
                },
                tasks_data: {
                    task1: {
                        prompt: t1Prompt,
                        essayText: t1Text,
                        wordCount: t1WordCount,
                        evaluation: evalResult.task1,
                    },
                    task2: {
                        prompt: t2Prompt,
                        essayText: t2Text,
                        wordCount: t2WordCount,
                        evaluation: evalResult.task2,
                    },
                },
            };

            // Check mode === 'part-practice'. If true, bypass direct exam_attempts insertion and execute recordPartPracticeAttempt
            if (isPartPractice) {
                const isTask1 = (practicePart === 1) || (showT1 && !showT2);
                const taskEval = isTask1 ? evalResult.task1 : evalResult.task2;
                const resolvedDrillName = drillName || (isTask1 ? 'Writing Task 1' : 'Writing Task 2');
                const resolvedScopedTarget = attemptType === 'question_type' && drillName
                    ? drillName
                    : (isTask1 ? 'Task 1 (Academic Report)' : 'Task 2 (Discursive Essay)');
                try {
                    await recordPartPracticeAttempt({
                        attempt_type: attemptType || 'part',
                        book_number: bookNumber || 17,
                        test_number: testNumber || 1,
                        module: 'writing',
                        part_number: isTask1 ? 1 : 2,
                        scoped_target: resolvedScopedTarget,
                        exam_title: `Cambridge ${bookNumber || 17} Test ${testNumber || 1} — ${isTask1 ? 'Task 1' : 'Task 2'}`,
                        drill_name: resolvedDrillName,
                        source_exam: `Cambridge ${bookNumber || 17} Test ${testNumber || 1} Writing`,
                        category: moduleType || 'academic',
                        source_type: sourceType || 'cambridge',
                        band_score: taskEval?.band || computedOverall || 6.5,
                        raw_score: 0,
                        total_questions: 1,
                        accuracy_percentage: 100,
                        time_spent_seconds: totalElapsedSeconds,
                        status: 'TARGET',
                        user_responses: {
                            essay: isTask1 ? t1Text : t2Text,
                            wordCount: isTask1 ? t1WordCount : t2WordCount,
                        },
                        detailed_results: {
                            evaluation: taskEval,
                            taskResponse: taskEval?.criteria?.taskAchievement ?? taskEval?.band,
                            coherenceCohesion: taskEval?.criteria?.coherence ?? taskEval?.band,
                            lexicalResource: taskEval?.criteria?.lexical ?? taskEval?.band,
                            grammaticalRange: taskEval?.criteria?.grammar ?? taskEval?.band,
                            feedback: taskEval?.summary || 'Single-part practice evaluation completed.',
                            corrections: taskEval?.grammarCorrections || [],
                            candidate_essay: isTask1 ? t1Text : t2Text,
                            four_pillars: {
                                ta: taskEval?.criteria?.taskAchievement ?? taskEval?.band,
                                cc: taskEval?.criteria?.coherence ?? taskEval?.band,
                                lr: taskEval?.criteria?.lexical ?? taskEval?.band,
                                gra: taskEval?.criteria?.grammar ?? taskEval?.band,
                            },
                            textbook_citations: taskEval?.textbook_citations ?? evalResult.textbook_citations ?? [],
                        },
                        metadata: questionTypeFilter ? { question_type: questionTypeFilter } : undefined,
                    });
                } finally {
                    setActivePartPracticeContext(null);
                    setIsSubmitting(false);
                    setTestState('completed');
                }
                return;
            }

            // 1. Insert canonical scored row into Supabase writing_submissions (NO duplicate exam_attempts write)
            const evaluationToPersist = {
                ...unifiedAttemptRecord.evaluation,
                time_spent_seconds: totalElapsedSeconds,
                time_spent_minutes: timeSpent,
            };
            if (session?.user?.id) {
                try {
                    const { data: insertedSub, error: subInsertErr } = await (supabase as any)
                        .from('writing_submissions')
                        .insert({
                            ...(generatedWritingUuid ? { id: generatedWritingUuid } : {}),
                            user_id: session.user.id,
                            user_email: candidateEmail ?? session.user.email ?? null,
                            source_type: sourceType,
                            book_or_set_number: bookNumber,
                            test_number: testNumber,
                            module_type: moduleType,
                            task1_prompt: showT1 ? t1Prompt : null,
                            task1_response: showT1 ? t1Text || null : null,
                            task1_word_count: showT1 ? t1WordCount : null,
                            task2_prompt: showT2 ? t2Prompt : null,
                            task2_response: showT2 ? t2Text || null : null,
                            task2_word_count: showT2 ? t2WordCount : null,
                            overall_band: computedOverall,
                            evaluation: evaluationToPersist,
                            org_id: wsTag.org_id,
                            workspace_scope: wsTag.workspace_scope,
                        })
                        .select('id')
                        .maybeSingle();

                    if (subInsertErr) {
                        console.warn('[WritingExam] writing_submissions insert warning:', subInsertErr);
                    } else if (insertedSub?.id) {
                        attemptId = insertedSub.id;
                        unifiedAttemptRecord.id = insertedSub.id;
                        setSubmissionId(insertedSub.id);
                    }
                } catch (subErr) {
                    console.warn('[WritingExam] writing_submissions insert warning:', subErr);
                }
            }

            // 2. Persist to user-scoped localStorage and dispatch custom event
            try {
                const writingStorageKey = getWorkspaceScopedStorageKey(
                    session?.user?.id
                        ? `stephen_${session.user.id}_writing_attempts`
                        : 'stephen_guest_writing_attempts'
                );
                const historyRaw = localStorage.getItem(writingStorageKey);
                const historyList = historyRaw ? JSON.parse(historyRaw) : [];
                historyList.unshift(unifiedAttemptRecord);
                localStorage.setItem(writingStorageKey, JSON.stringify(historyList));
                window.dispatchEvent(new CustomEvent('writing_attempts_updated', { detail: unifiedAttemptRecord }));
            } catch (storeErr) {
                console.warn('[WritingExam] localStorage history warning:', storeErr);
            }

            // 3. Update unified client localStorage cache for immediate UI reactivity (skip duplicate DB sync)
            addAttempt({
                id: `writing-${attemptId}`,
                skill: 'writing',
                module: 'writing',
                band: computedOverall,
                taskType: showT1 && showT2 ? 'full_mock' : showT1 ? 'task1' : 'task2',
                timeSpent,
                timeSpentSeconds: totalElapsedSeconds,
                book_number: Number(bookNumber),
                test_number: Number(testNumber),
                is_general: moduleType === 'general',
                title: `Cambridge ${bookNumber} · Writing Test ${String(testNumber).padStart(2, '0')}`,
                evaluation_payload_json: unifiedAttemptRecord,
                tasks_data: unifiedAttemptRecord.tasks_data,
                evaluation: evaluationToPersist,
                criteria: [
                    ...(evalResult.task1 ? [{ label: 'Task 1', band: evalResult.task1.band }] : []),
                    ...(evalResult.task2 ? [{ label: 'Task 2', band: evalResult.task2.band }] : []),
                ],
                date: new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
            }, { skipRemoteSync: true });

            setIsSubmitting(false);
            setTestState('completed');
        } catch (err: any) {
            if (err?.isServerBlocked || err?.code === 'ORG_SUSPENDED' || err?.code === 'AI_CREDITS_EXHAUSTED' || err?.status === 402 || err?.status === 403 || err?.status === 429 || err?.status === 503) {
                console.error('Evaluation blocked or AI service unavailable:', err);
                toast.error(err?.message || 'Evaluation service unavailable. Please try again.');
                setIsSubmitting(false);
                setTestState('active');
                return;
            }
            console.error('Gemini evaluation failed, falling back to local grading:', err);
            toast.error('AI evaluation unavailable — using local grading');

            const evaluateTask = (text: string, taskNum: 1 | 2) => {
                const { criteria, band } = evaluateWritingText(text);
                return {
                    prompt: taskNum === 1 ? t1Prompt : t2Prompt,
                    text,
                    wordCount: taskNum === 1 ? t1WordCount : t2WordCount,
                    band,
                    criteria,
                    strengths: [
                        'Competent paragraph development adhering to prompt parameters.',
                        'Adequate thematic lexical coverage for the target task.',
                    ],
                    improvements: [
                        'Expand variety of cohesive transition markers between paragraphs.',
                        'Incorporate more varied complex sentence structures.',
                    ],
                    grammarCorrections: [],
                    modelAnswer: { en: '', bn: '' },
                    summary: 'Locally assessed submission using standard Cambridge analytical heuristics.',
                };
            };

            const t1Result = showT1 ? evaluateTask(t1Text || ' ', 1) : null;
            const t2Result = showT2 ? evaluateTask(t2Text || ' ', 2) : null;
            
            let overallBand = 6.5;
            if (t1Result && t2Result) {
                const weightedMean = (t1Result.band + (2.0 * t2Result.band)) / 3.0;
                const frac = weightedMean - Math.floor(weightedMean);
                if (frac < 0.25) overallBand = Math.floor(weightedMean);
                else if (frac < 0.75) overallBand = Math.floor(weightedMean) + 0.5;
                else overallBand = Math.floor(weightedMean) + 1;
            } else if (t2Result) {
                overallBand = t2Result.band;
            } else if (t1Result) {
                overallBand = t1Result.band;
            }

            setResultsTab(t1Result ? 1 : 2);
            setResult({
                task1: t1Result,
                task2: t2Result,
                overallBand,
                feedback: buildBilingual(overallBand, count),
                date: new Date().toLocaleString(),
            });

            let fbId = submissionId || `wri-${Date.now()}`;
            const examId = `c${String(bookNumber).padStart(2, '0')}_w_t${String(testNumber).padStart(2, '0')}`;
            const totalElapsedSeconds = Math.max(1, timeLimit - seconds);
            const formatDuration = (secs: number) => {
                const m = Math.floor(secs / 60);
                const s = secs % 60;
                return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
            };

            const fbAttemptRecord = {
                id: fbId,
                test_id: examId,
                module: 'writing',
                category: moduleType || 'academic',
                exam_name: `Cambridge ${bookNumber} · Writing Test ${String(testNumber).padStart(2, '0')}`,
                book_number: Number(bookNumber),
                test_number: Number(testNumber),
                date: new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
                time_spent: formatDuration(totalElapsedSeconds),
                overall_band: overallBand,
                status: 'COMPLETED',
                criteria_status: `T1: Band ${t1Result?.band ?? '—'} · T2: Band ${t2Result?.band ?? '—'}`,
                evaluation: {
                    overallBand,
                    task1: t1Result,
                    task2: t2Result,
                    time_spent_seconds: totalElapsedSeconds,
                    time_spent_minutes: timeSpent,
                },
                tasks_data: {
                    task1: {
                        prompt: t1Prompt,
                        essayText: t1Text,
                        wordCount: t1WordCount,
                        evaluation: t1Result,
                    },
                    task2: {
                        prompt: t2Prompt,
                        essayText: t2Text,
                        wordCount: t2WordCount,
                        evaluation: t2Result,
                    },
                },
            };

            if (isPartPractice) {
                const isTask1 = (practicePart === 1) || (showT1 && !showT2);
                const taskEval = isTask1 ? t1Result : t2Result;
                const resolvedDrillName = drillName || (isTask1 ? 'Writing Task 1' : 'Writing Task 2');
                const resolvedScopedTarget = attemptType === 'question_type' && drillName
                    ? drillName
                    : (isTask1 ? 'Task 1 (Academic Report)' : 'Task 2 (Discursive Essay)');
                try {
                    await recordPartPracticeAttempt({
                        attempt_type: attemptType || 'part',
                        book_number: bookNumber || 17,
                        test_number: testNumber || 1,
                        module: 'writing',
                        part_number: isTask1 ? 1 : 2,
                        scoped_target: resolvedScopedTarget,
                        exam_title: `Cambridge ${bookNumber || 17} Test ${testNumber || 1} — ${isTask1 ? 'Task 1' : 'Task 2'}`,
                        drill_name: resolvedDrillName,
                        source_exam: `Cambridge ${bookNumber || 17} Test ${testNumber || 1} Writing`,
                        category: moduleType || 'academic',
                        source_type: sourceType || 'cambridge',
                        band_score: taskEval?.band || overallBand || 6.5,
                        raw_score: 0,
                        total_questions: 1,
                        accuracy_percentage: 100,
                        time_spent_seconds: totalElapsedSeconds,
                        status: 'TARGET',
                        user_responses: {
                            essay: isTask1 ? t1Text : t2Text,
                            wordCount: isTask1 ? t1WordCount : t2WordCount,
                        },
                        detailed_results: {
                            evaluation: taskEval,
                            taskResponse: taskEval?.criteria?.taskAchievement ?? taskEval?.band,
                            coherenceCohesion: taskEval?.criteria?.coherence ?? taskEval?.band,
                            lexicalResource: taskEval?.criteria?.lexical ?? taskEval?.band,
                            grammaticalRange: taskEval?.criteria?.grammar ?? taskEval?.band,
                            feedback: taskEval?.summary || 'Single-part practice evaluation completed.',
                            corrections: taskEval?.grammarCorrections || [],
                            candidate_essay: isTask1 ? t1Text : t2Text,
                            four_pillars: {
                                ta: taskEval?.criteria?.taskAchievement ?? taskEval?.band,
                                cc: taskEval?.criteria?.coherence ?? taskEval?.band,
                                lr: taskEval?.criteria?.lexical ?? taskEval?.band,
                                gra: taskEval?.criteria?.grammar ?? taskEval?.band,
                            },
                            textbook_citations: [],
                        },
                        metadata: questionTypeFilter ? { question_type: questionTypeFilter } : undefined,
                    });
                } finally {
                    setActivePartPracticeContext(null);
                    setIsSubmitting(false);
                    setTestState('completed');
                }
                return;
            }

            try {
                const { data: { session } } = await supabase.auth.getSession();
                const wsTag = getActiveWorkspaceTag();
                if (session?.user?.id) {
                    const { data: insertedSub } = await (supabase as any)
                        .from('writing_submissions')
                        .insert({
                            user_id: session.user.id,
                            user_email: candidateEmail ?? session.user.email ?? null,
                            source_type: sourceType,
                            book_or_set_number: bookNumber,
                            test_number: testNumber,
                            module_type: moduleType,
                            task1_prompt: showT1 ? t1Prompt : null,
                            task1_response: showT1 ? t1Text || null : null,
                            task1_word_count: showT1 ? t1WordCount : null,
                            task2_prompt: showT2 ? t2Prompt : null,
                            task2_response: showT2 ? t2Text || null : null,
                            task2_word_count: showT2 ? t2WordCount : null,
                            overall_band: overallBand,
                            evaluation: fbAttemptRecord.evaluation,
                            org_id: wsTag.org_id,
                            workspace_scope: wsTag.workspace_scope,
                        })
                        .select('id')
                        .maybeSingle();
                    if (insertedSub?.id) {
                        fbId = insertedSub.id;
                        fbAttemptRecord.id = insertedSub.id;
                        setSubmissionId(insertedSub.id);
                    }
                }
                const writingStorageKey = getWorkspaceScopedStorageKey(
                    session?.user?.id
                        ? `stephen_${session.user.id}_writing_attempts`
                        : 'stephen_guest_writing_attempts'
                );
                const historyRaw = localStorage.getItem(writingStorageKey);
                const historyList = historyRaw ? JSON.parse(historyRaw) : [];
                historyList.unshift(fbAttemptRecord);
                localStorage.setItem(writingStorageKey, JSON.stringify(historyList));
                window.dispatchEvent(new CustomEvent('writing_attempts_updated', { detail: fbAttemptRecord }));
            } catch (e) {}

            addAttempt({
                id: `writing-${fbId}`,
                skill: 'writing',
                module: 'writing',
                band: overallBand,
                taskType: showT1 && showT2 ? 'full_mock' : showT1 ? 'task1' : 'task2',
                timeSpent,
                timeSpentSeconds: totalElapsedSeconds,
                book_number: Number(bookNumber),
                test_number: Number(testNumber),
                is_general: moduleType === 'general',
                title: `Cambridge ${bookNumber} · Writing Test ${String(testNumber).padStart(2, '0')}`,
                evaluation_payload_json: fbAttemptRecord,
                tasks_data: fbAttemptRecord.tasks_data,
                evaluation: fbAttemptRecord.evaluation,
                criteria: [
                    ...(t1Result ? [{ label: 'Task 1', band: t1Result.band }] : []),
                    ...(t2Result ? [{ label: 'Task 2', band: t2Result.band }] : []),
                ],
                date: new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
            }, { skipRemoteSync: true });

            setIsSubmitting(false);
            setTestState('completed');
        }
    };

    const startExam = () => { setTestState('active'); };

    const resetExam = () => {
        setEssayPart1('');
        setEssayPart2('');
        setActivePart(1);
        setSeconds(simulation ? simulation.timeLimitSeconds : 60 * 60);
        setResult(null);
        setLang('en');
        setTestState('lobby');
        setShowExitModal(false);
        setShowSubmitModal(false);
        setIsSubmitting(false);
        setSubmissionId(null);
    };

    const handleExit = () => {
        setShowExitModal(false);
        setShowSubmitModal(false);
        onActiveChange?.(false);
        if (isPartPractice && onExit) {
            setActivePartPracticeContext(null);
            onExit();
            return;
        }
        if (simulation?.onExit) {
            simulation.onExit();
        } else if (onExit) {
            onExit();
        } else {
            resetExam();
            onActiveChange?.(false);
        }
    };

    if (testState === 'lobby') {
        if (isPartPractice) {
            startExam();
            return null;
        }
        return (
            <IELTSLobbyCard
                skill="writing"
                candidateEmail={candidateEmail || ''}
                title="Writing Lab"
                subtitle="Computer-delivered academic writing with bilingual band evaluation."
                onStart={startExam}
            />
        );
    }

    const overallBand = result?.overallBand ?? 7.5;
    const activeTaskData = resultsTab === 1 ? (result?.task1 ?? result?.task2) : (result?.task2 ?? result?.task1);
    const activeFallbackBand = activeTaskData?.band ?? overallBand;
    const criteriaScores = {
        task: activeTaskData?.criteria?.taskAchievement ?? activeFallbackBand,
        coherence: activeTaskData?.criteria?.coherence ?? activeFallbackBand,
        lexical: activeTaskData?.criteria?.lexical ?? activeFallbackBand,
        grammar: activeTaskData?.criteria?.grammar ?? activeFallbackBand,
    };

    if (testState === 'saving' || testState === 'evaluating') {
        return (
            <div className="flex flex-col h-full w-full items-center justify-center bg-white min-h-[60vh]">
                <div className="w-12 h-12 rounded-full border-4 border-neutral-200 border-t-orange-500 animate-spin mb-6" />
                <h2 className="text-xl font-bold text-neutral-900 mb-2">
                    {testState === 'saving' ? 'Saving your test...' : 'Evaluating your responses...'}
                </h2>
                <p className="text-sm text-neutral-500">
                    {testState === 'saving'
                        ? 'Recording your answers.'
                        : 'AI is analyzing your writing against IELTS criteria.'}
                </p>
            </div>
        );
    }

    if (testState === 'completed') {
        const activeAnswer = activeTaskData?.text || (resultsTab === 1 ? essayPart1 : essayPart2);
        const activeWords = activeTaskData?.wordCount ?? (resultsTab === 1 ? wordCount1 : wordCount2);
        const strengths = activeTaskData?.strengths ?? [];
        const improvements = activeTaskData?.improvements ?? [];
        const corrections = activeTaskData?.grammarCorrections ?? [];
        const modelAnswer = activeTaskData?.modelAnswer?.en ?? '';
        const modelAnswerBn = activeTaskData?.modelAnswer?.bn ?? '';
        const aiSummary = activeTaskData?.summary ?? '';
        const totalWords = (result?.task1?.wordCount ?? 0) + (result?.task2?.wordCount ?? 0);
        const cefrBadge =
            overallBand >= 8.5 ? 'C2 Expert User' :
            overallBand >= 7.0 ? 'C1 Proficient User' :
            overallBand >= 5.5 ? 'B2 Independent User' : 'B1 Intermediate User';

        return (
            <div className="flex flex-col h-full w-full bg-[#0D0F12] text-slate-100 overflow-hidden font-sans">
                {/* ── STICKY TOP HEADER ── */}
                <header className="shrink-0 h-14 bg-[#15181E] border-b border-[#222732] flex items-center justify-between px-4 sm:px-6 z-20">
                    <div className="flex items-center gap-3 sm:gap-4">
                        <button
                            onClick={handleExit}
                            className="text-slate-400 hover:text-white flex items-center justify-center w-8 h-8 rounded-xl border border-[#222732] hover:bg-[#1C212B] transition-colors cursor-pointer"
                            aria-label="Back to Writing Hub"
                        >
                            <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round"><path d="M19 12H5M12 19l-7-7 7-7"/></svg>
                        </button>
                        <div>
                            <p className="text-[10px] uppercase tracking-wider text-slate-500 font-bold">Cambridge Writing · Test {testNumber || 1}</p>
                            <p className="text-sm font-bold text-white leading-tight">Writing Diagnostic &amp; Evaluation Analysis</p>
                        </div>
                    </div>
                    <div className="flex items-center gap-3">
                        <StudentDisputeButtonAndModal
                            testTitle={`Cambridge Writing — Task ${resultsTab}`}
                            module="writing"
                            originalBand={overallBand}
                            studentName={candidateEmail || 'Writing Scholar'}
                            rawAnswers={{ task1: essayPart1, task2: essayPart2 }}
                        />
                        <button
                            onClick={handleExit}
                            className="text-xs font-semibold text-slate-300 hover:text-white bg-[#1E232D] hover:bg-[#252B38] border border-[#2B3242] px-4 py-2 rounded-xl transition-all cursor-pointer shadow-xs"
                        >
                            Back to Writing Hub
                        </button>
                    </div>
                </header>

                {/* ── MAIN SCROLLABLE DASHBOARD ── */}
                <div className="flex-1 min-h-0 overflow-y-auto bg-[#0D0F12] p-4 sm:p-6 custom-scrollbar">
                    <div className="max-w-6xl mx-auto space-y-6 pb-12">
                        {/* ── 1. TOP TELEMETRY ROW (OBSIDIAN GRID) ── */}
                        <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                            {/* Overall Band Card */}
                            <div className="md:col-span-4 rounded-2xl bg-[#15181E] border border-[#222732] p-6 flex flex-col justify-between shadow-xl relative overflow-hidden">
                                <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-rose-500 via-amber-500 to-emerald-500" />
                                <div>
                                    <div className="flex items-center justify-between">
                                        <p className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">Overall Writing Band</p>
                                        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-rose-500/10 text-rose-400 border border-rose-500/30">
                                            {cefrBadge}
                                        </span>
                                    </div>
                                    <div className="flex items-baseline gap-3 mt-3">
                                        <span className="text-5xl font-black text-white tracking-tight">{overallBand.toFixed(1)}</span>
                                        <span className="text-xs text-slate-400 font-medium">/ 9.0 Band Scale</span>
                                    </div>
                                </div>
                                <div className="pt-4 border-t border-[#222732] mt-4 flex items-center justify-between text-xs text-slate-400">
                                    <span>⏱️ Time: {formatClock(seconds)}</span>
                                    <span>📝 Total: {totalWords} words</span>
                                </div>
                            </div>

                            {/* 4 Criteria Sub-Score Cards */}
                            <div className="md:col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-3">
                                {[
                                    { code: 'TR/TA', label: 'Task Achievement / Response', value: criteriaScores.task },
                                    { code: 'CC', label: 'Coherence & Cohesion', value: criteriaScores.coherence },
                                    { code: 'LR', label: 'Lexical Resource', value: criteriaScores.lexical },
                                    { code: 'GRA', label: 'Grammatical Range & Accuracy', value: criteriaScores.grammar },
                                ].map((c) => (
                                    <div key={c.label} className="rounded-2xl bg-[#15181E] border border-[#222732] p-4 flex flex-col justify-between shadow-sm">
                                        <div className="flex items-center justify-between mb-1">
                                            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">{c.code}</span>
                                            <span className="text-lg font-black text-white">{c.value.toFixed(1)}</span>
                                        </div>
                                        <p className="text-xs text-slate-300 font-medium truncate">{c.label}</p>
                                        <div className="h-1.5 rounded-full bg-[#222732] overflow-hidden mt-3">
                                            <div
                                                className="h-full bg-gradient-to-r from-rose-500 to-amber-500 rounded-full transition-all duration-500"
                                                style={{ width: `${(c.value / 9) * 100}%` }}
                                            />
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>

                        {/* ── 2. TASK TAB SELECTOR ── */}
                        <div className="flex items-center gap-2 p-1.5 bg-[#15181E] border border-[#222732] rounded-2xl w-fit">
                            {([1, 2] as (1 | 2)[]).map((t) => (
                                <button
                                    key={t}
                                    onClick={() => { setResultsTab(t); setExpandedAnswer(false); }}
                                    className={`px-5 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer flex items-center gap-2 ${
                                        resultsTab === t
                                            ? 'bg-rose-600 text-white shadow-md'
                                            : 'text-slate-400 hover:text-slate-200 hover:bg-[#181C24]'
                                    }`}
                                >
                                    <span>Task {t} Analysis</span>
                                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                                        resultsTab === t ? 'bg-black/30 text-white' : 'bg-rose-950/60 text-rose-400 border border-rose-800/40'
                                    }`}>
                                        {t === 1 ? (result?.task1?.band?.toFixed(1) || '6.5') : (result?.task2?.band?.toFixed(1) || '6.5')}
                                    </span>
                                </button>
                            ))}
                        </div>

                        {/* ── 3. MAIN 2-COLUMN OBSIDIAN WORKSPACE ── */}
                        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                            {/* Left Column (Student Response & Prompt Canvas) */}
                            <div className="lg:col-span-7 bg-[#15181E] border border-[#222732] rounded-2xl p-6 shadow-xl space-y-4">
                                <div className="flex items-center justify-between pb-3 border-b border-[#222732]">
                                    <h3 className="text-base font-bold text-white flex items-center gap-2">
                                        <span>📝</span> Student Response — Task {resultsTab}
                                    </h3>
                                    <span className="text-xs font-semibold px-3 py-1 rounded-full bg-[#0D0F12] border border-[#222732] text-slate-300">
                                        {activeWords} words · Min {resultsTab === 1 ? 150 : 250}
                                    </span>
                                </div>

                                {/* Official Prompt Display */}
                                <div className="bg-[#0D0F12] border border-[#222732] rounded-xl p-4 text-xs text-slate-300 leading-relaxed space-y-1">
                                    <p className="text-[10px] uppercase font-bold text-slate-500 tracking-wider">Official Prompt</p>
                                    <p className="font-medium text-slate-200">{activeTaskData?.prompt || (resultsTab === 1 ? TASK1_ACADEMIC_TITLE : 'Task 2 Essay Prompt')}</p>
                                </div>

                                {/* Student Submitted Essay Text */}
                                <div>
                                    <div className="flex items-center justify-between mb-2">
                                        <span className="text-xs font-bold text-slate-300">Submitted Essay Text</span>
                                        <button
                                            onClick={() => setExpandedAnswer(!expandedAnswer)}
                                            className="text-[11px] text-slate-400 hover:text-white transition-colors cursor-pointer"
                                        >
                                            {expandedAnswer ? 'Collapse' : 'Expand full view'}
                                        </button>
                                    </div>
                                    <div className={`bg-[#0D0F12] border border-[#222732] rounded-xl p-5 text-sm leading-relaxed text-slate-200 whitespace-pre-wrap font-normal ${expandedAnswer ? '' : 'max-h-[320px] overflow-y-auto custom-scrollbar'}`}>
                                        {activeAnswer.trim() || '(No answer submitted for this task)'}
                                    </div>
                                </div>

                                {/* Inline Diagnostic Highlight Preview */}
                                <div className="bg-[#0D0F12] border border-[#222732] rounded-xl p-4">
                                    <div className="flex items-center justify-between mb-2">
                                        <p className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">Diagnostic Highlight Preview</p>
                                        <div className="flex items-center gap-3 text-[10px]">
                                            <span className="text-yellow-300">■ Lexical Choice</span>
                                            <span className="text-rose-400">■ Grammatical Form</span>
                                        </div>
                                    </div>
                                    <p className="text-xs leading-relaxed text-slate-300 whitespace-pre-wrap">
                                        {activeAnswer.trim() ? buildSegments(activeAnswer).map((seg, i) =>
                                            seg.kind === 'plain' ? (
                                                <span key={i}>{seg.text}</span>
                                            ) : seg.kind === 'vocab' ? (
                                                <span key={i} className="bg-yellow-400/15 border-b border-yellow-400/50 text-yellow-200 px-0.5 rounded-xs">{seg.text}</span>
                                            ) : (
                                                <span key={i} className="bg-rose-500/20 border-b border-rose-500/60 text-rose-200 px-0.5 rounded-xs">{seg.text}</span>
                                            )
                                        ) : <span className="text-slate-500">No text to highlight</span>}
                                    </p>
                                </div>
                            </div>

                            {/* Right Column (AI Diagnostic Breakdown & Upgrades) */}
                            <div className="lg:col-span-5 space-y-4">
                                {/* Grammar Corrections */}
                                <div className="bg-[#15181E] border border-[#222732] rounded-2xl p-5 shadow-xl space-y-3">
                                    <div className="flex items-center justify-between pb-2 border-b border-[#222732]">
                                        <h4 className="text-xs font-bold text-white flex items-center gap-2">
                                            <span>🔍</span> Grammar &amp; Spelling Corrections
                                        </h4>
                                        <span className="text-[10px] font-bold text-slate-400 bg-[#0D0F12] px-2 py-0.5 rounded-full border border-[#222732]">
                                            {corrections.length} Issues
                                        </span>
                                    </div>
                                    {corrections.length > 0 ? (
                                        <div className="space-y-2 max-h-[220px] overflow-y-auto custom-scrollbar pr-1">
                                            {corrections.map((c, i) => (
                                                <div key={i} className="rounded-xl border border-[#222732] bg-[#0D0F12] p-3 text-xs space-y-1">
                                                    <div className="flex items-center gap-2">
                                                        <span className="text-[9px] uppercase font-bold text-rose-400 bg-rose-500/10 border border-rose-500/20 px-1.5 py-0.5 rounded">Original</span>
                                                        <span className="text-slate-400 line-through decoration-rose-500/70">{c.original}</span>
                                                    </div>
                                                    <div className="flex items-center gap-2">
                                                        <span className="text-[9px] uppercase font-bold text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-1.5 py-0.5 rounded">Suggested</span>
                                                        <span className="text-emerald-300 font-medium">{c.suggested}</span>
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    ) : (
                                        <div className="p-3 rounded-xl bg-[#0D0F12] border border-[#222732] text-xs text-slate-400 text-center">
                                            ✓ No critical grammar errors detected.
                                        </div>
                                    )}
                                </div>

                                {/* Textbook RAG Citations */}
                                {(activeTaskData?.textbook_citations?.length ?? 0) > 0 && (
                                    <div className="bg-[#15181E] border border-[#222732] rounded-2xl p-5 shadow-xl space-y-3">
                                        <div className="flex items-center justify-between pb-2 border-b border-[#222732]">
                                            <h4 className="text-xs font-bold text-white flex items-center gap-2">
                                                <span>📚</span> Grounded Textbook Citations
                                            </h4>
                                            <span className="text-[10px] font-bold text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/20">
                                                {activeTaskData!.textbook_citations!.length} References
                                            </span>
                                        </div>
                                        <div className="space-y-2 max-h-[240px] overflow-y-auto custom-scrollbar pr-1">
                                            {activeTaskData!.textbook_citations!.map((cit, i) => (
                                                <div key={cit.id || i} className="rounded-xl border border-[#222732] bg-[#0D0F12] p-3 text-xs space-y-1.5">
                                                    <div className="flex items-center justify-between gap-2 flex-wrap">
                                                        <span className="text-[10px] font-bold text-amber-400">
                                                            {cit.book_title} · {cit.chapter}, p.{cit.page}
                                                        </span>
                                                        <span className="text-[9px] font-mono uppercase px-1.5 py-0.5 rounded bg-[#15181E] text-slate-300 border border-[#222732]">
                                                            {cit.criterion_code || cit.rule_category}
                                                        </span>
                                                    </div>
                                                    <p className="text-slate-300 text-[11px] leading-relaxed">{cit.exact_excerpt}</p>
                                                    {(cit.bad_example || cit.good_example) && (
                                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1 text-[10px]">
                                                            {cit.bad_example && (
                                                                <div className="p-2 rounded bg-rose-950/30 border border-rose-900/40 text-rose-300">
                                                                    <span className="font-bold block uppercase text-[9px] text-rose-400">Avoid</span>
                                                                    {cit.bad_example}
                                                                </div>
                                                            )}
                                                            {cit.good_example && (
                                                                <div className="p-2 rounded bg-emerald-950/30 border border-emerald-900/40 text-emerald-300">
                                                                    <span className="font-bold block uppercase text-[9px] text-emerald-400">Band 8+ Fix</span>
                                                                    {cit.good_example}
                                                                </div>
                                                            )}
                                                        </div>
                                                    )}
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )}

                                {/* Strengths and Improvements */}
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    <div className="rounded-2xl bg-emerald-950/20 border border-emerald-800/30 p-4">
                                        <h4 className="text-xs font-bold text-emerald-300 mb-2">Key Strengths</h4>
                                        <ul className="list-disc ml-4 space-y-1 text-xs text-emerald-200/90">
                                            {strengths.slice(0, 3).map((s, i) => <li key={i}>{s}</li>)}
                                        </ul>
                                    </div>
                                    <div className="rounded-2xl bg-amber-950/20 border border-amber-800/30 p-4">
                                        <h4 className="text-xs font-bold text-amber-300 mb-2">Improvements</h4>
                                        <ul className="list-disc ml-4 space-y-1 text-xs text-amber-200/90">
                                            {improvements.slice(0, 3).map((s, i) => <li key={i}>{s}</li>)}
                                        </ul>
                                    </div>
                                </div>

                                {/* Model Answer (Band 8.0+) */}
                                <div className="bg-[#15181E] border border-[#222732] rounded-2xl p-5 shadow-xl space-y-3">
                                    <div className="flex items-center justify-between pb-2 border-b border-[#222732]">
                                        <h4 className="text-xs font-bold text-white flex items-center gap-1.5">
                                            <span>🌟</span> Model Answer (Band 8.0+)
                                        </h4>
                                        <div className="flex items-center gap-1 rounded-lg bg-[#0D0F12] border border-[#222732] p-0.5">
                                            {(['en', 'bn'] as const).map((l) => (
                                                <button
                                                    key={l}
                                                    onClick={() => setLang(l)}
                                                    className={`px-2.5 py-0.5 rounded text-[10px] font-bold transition-all cursor-pointer ${
                                                        lang === l ? 'bg-rose-600 text-white' : 'text-slate-400 hover:text-white'
                                                    }`}
                                                >
                                                    {l.toUpperCase()}
                                                </button>
                                            ))}
                                        </div>
                                    </div>
                                    <div className="bg-[#0D0F12] border border-[#222732] rounded-xl p-3.5 max-h-[200px] overflow-y-auto custom-scrollbar text-xs leading-relaxed text-slate-300 whitespace-pre-wrap">
                                        {lang === 'en' ? modelAnswer : (modelAnswerBn || modelAnswer)}
                                    </div>
                                    {aiSummary && (
                                        <p className="text-[11px] text-slate-400 leading-relaxed italic bg-[#0D0F12]/60 p-2.5 rounded-lg border border-[#222732]">
                                            {aiSummary}
                                        </p>
                                    )}
                                </div>
                            </div>
                        </div>

                        {/* Back action */}
                        <div className="text-center pt-4">
                            <button
                                onClick={handleExit}
                                className="px-6 py-3 bg-[#15181E] hover:bg-[#1C212B] border border-[#222732] text-white rounded-xl text-xs font-bold transition-all cursor-pointer shadow-md"
                            >
                                ← Return to Writing Hub
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        );
    }

    const progressPct = `${wordCount} / ${minWords}`;

    return (
        <div className="flex flex-col h-full w-full relative bg-[#FFFFFF] text-black font-sans min-w-0 overflow-hidden">
            {/* ── Clean Minimalist Top Header Bar ── */}
            <header className="shrink-0 h-14 bg-[#121212] border-b border-neutral-800 flex items-center justify-between px-6">
                {/* Left: Back arrow + Test info */}
                <div className="flex items-center gap-4">
                    <button onClick={handleExit} className="text-gray-400 hover:text-white transition-colors flex items-center justify-center w-8 h-8 rounded-lg hover:bg-neutral-800">
                        <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round"><path d="M19 12H5M12 19l-7-7 7-7"/></svg>
                    </button>
                    <div>
                        <p className="text-[10px] uppercase tracking-wider text-gray-500 font-medium">Cambridge · Test 1</p>
                        <p className="text-sm font-bold text-white leading-tight">Writing Test</p>
                    </div>
                </div>
                {/* Right: Autosave + Timer + Submit */}
                <div className="flex items-center gap-4">
                    <span className="text-[10px] text-emerald-400 bg-emerald-500/10 px-2.5 py-1 rounded-full font-medium">✓ Autosave ready</span>
                    <div className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full ${timerLow ? 'bg-red-500/10 animate-pulse' : 'bg-neutral-800'}`}>
                        <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={timerLow ? '#ef4444' : '#9ca3af'} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
                        <span className={`font-mono text-sm ${timerLow ? 'text-red-400' : 'text-white'}`}>{formatClock(seconds)}</span>
                    </div>
                    <button onClick={openSubmitModal} className="bg-orange-500 hover:bg-orange-600 text-white px-5 py-2 rounded-xl text-sm font-bold transition-colors shadow-lg shadow-orange-500/20">
                        Submit
                    </button>
                </div>
            </header>

            <IeltsExamOptionsModal open={isOptionsOpen} onClose={() => setIsOptionsOpen(false)} />

            {/* ── Main Content: 50/50 Split ── */}
            <div className="flex-1 min-h-0 flex overflow-hidden bg-[#FFFFFF]">
                {/* Left Column — Prompt & Question Panel */}
                <div className="w-1/2 h-full overflow-y-auto pr-6 pt-4 pb-20 custom-scrollbar border-r border-neutral-100">
                    {/* Pill Badge */}
                    <div className="mb-3">
                        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#FFF7ED] border border-orange-200 text-orange-700 text-xs font-semibold">
                            {pillText} · Min. {minWords} words
                        </span>
                    </div>

                    {/* Question Text Container */}
                    <div className="text-neutral-800 space-y-3">
                        {isSingleTask ? (
                            <p className="text-[15px] leading-relaxed whitespace-pre-wrap">{prompt}</p>
                        ) : effectivePart === 1 ? (
                            <>
                                <h3 className="text-[16px] font-bold mb-1">{prompt}</h3>
                                <p className="text-[15px] font-medium mb-3">{instructionForPart}</p>
                                {showChart && (
                                    <div className="rounded-md border border-neutral-200 p-2 mt-3">
                                        {t1ImageUrl ? (
                                            <img
                                                src={t1ImageUrl}
                                                alt="Task 1 chart or diagram"
                                                className="w-full h-auto max-h-[400px] object-contain rounded"
                                                onError={(e) => {
                                                    const img = e.target as HTMLImageElement;
                                                    img.style.display = 'none';
                                                    const fb = document.createElement('p');
                                                    fb.textContent = 'No chart diagram available for this question';
                                                    fb.className = 'text-sm text-neutral-500 text-center py-4';
                                                    img.parentElement?.appendChild(fb);
                                                }}
                                            />
                                        ) : (
                                            <ChartSVG />
                                        )}
                                    </div>
                                )}
                                <p className="text-xs text-neutral-500 mt-3">{TASK1_WORD_HINT}</p>
                            </>
                        ) : (
                            <>
                                <h3 className="text-[16px] font-bold mb-3">Task 2 — Essay</h3>
                                <p className="text-[15px] leading-relaxed text-neutral-900 whitespace-pre-wrap mb-3">{prompt}</p>
                                <p className="text-[15px] font-medium">Write at least 250 words.</p>
                            </>
                        )}
                    </div>
                </div>

                {/* Right Column — Response Area */}
                <div className="w-1/2 h-full overflow-y-auto pl-6 pt-4 pb-20 bg-[#F9F9F9] relative">
                    {/* Header Row */}
                    <div className="flex items-center justify-between mb-4">
                        <h3 className="text-sm font-bold text-neutral-900">Your Answer</h3>
                        <span className="text-[10px] font-mono text-neutral-500 bg-white border border-neutral-200 px-2 py-1 rounded-full">{progressPct}</span>
                    </div>

                    {/* Text Input Box */}
                    <div className="max-w-3xl bg-white rounded-xl border border-neutral-200 shadow-sm p-4">
                        <textarea
                            value={text}
                            onChange={(e) => updatePart(e.target.value)}
                            disabled={locked}
                            placeholder="Enter your response here..."
                            className="w-full min-h-[400px] p-4 text-base focus:outline-none rounded-lg font-sans leading-relaxed resize-y border border-transparent focus:border-orange-400 disabled:opacity-50 bg-[#FAFAFA]"
                        />
                        <div className="flex justify-between mt-2">
                            <span className="text-sm font-mono text-neutral-500">{wordCount} words</span>
                        </div>
                    </div>
                </div>
            </div>

            {/* ── Bottom Task Navigation Bar ── */}
            <footer className="shrink-0 h-12 bg-white border-t border-neutral-200 flex items-center justify-between px-4 z-10">
                <div className="flex items-center gap-6 h-full flex-1 px-4">
                    {(showTaskSwitcher ? [1, 2] : [effectivePart] as (1 | 2)[]).map((p: 1 | 2) => {
                        const isActive = effectivePart === p;
                        const liveCount = p === 1 ? wordCount1 : wordCount2;
                        return (
                            <div key={p} className="flex items-center gap-3 shrink-0">
                                <button
                                    onClick={() => setActivePart(p)}
                                    className={`text-sm font-bold transition-colors ${isActive ? 'text-black' : 'text-neutral-500 hover:text-black'}`}
                                >
                                    Task {p}
                                </button>
                                <span className={`text-sm ${isActive ? 'text-black font-semibold' : 'text-neutral-500'}`}>
                                    {liveCount} words
                                </span>
                            </div>
                        );
                    })}
                </div>
                <div className="shrink-0 flex items-center h-full border-l border-neutral-200 pl-2">
                    <button onClick={openSubmitModal} className="w-[60px] h-full bg-orange-500 hover:bg-orange-600 flex items-center justify-center transition-colors text-white" aria-label="Submit test">
                        <Check size={24} strokeWidth={3} />
                    </button>
                </div>
            </footer>

            <IELTSExitModal open={showExitModal} onConfirm={handleExit} onCancel={() => setShowExitModal(false)} />

            {showSubmitModal && (
                <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
                    <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setShowSubmitModal(false)} />
                    <div className="relative w-full max-w-[480px] bg-white rounded-[24px] p-8 shadow-2xl text-center">
                        <h2 className="text-2xl font-black text-neutral-900 mb-2">Submit Test?</h2>
                        <p className="text-sm text-neutral-500 mb-6">You have {formatClock(seconds)} remaining. Once submitted, you cannot edit your answers.</p>
                        <div className="grid grid-cols-2 gap-3 mb-6">
                            <div className="rounded-2xl border border-neutral-200 bg-[#FAFAFA] p-4">
                                <p className="text-[10px] font-bold tracking-wider text-neutral-500 mb-1">TASK 1</p>
                                <p className="text-2xl font-black text-emerald-600">{wordCount1} words</p>
                            </div>
                            <div className="rounded-2xl border border-neutral-200 bg-[#FAFAFA] p-4">
                                <p className="text-[10px] font-bold tracking-wider text-neutral-500 mb-1">TASK 2</p>
                                <p className="text-2xl font-black text-emerald-600">{wordCount2} words</p>
                            </div>
                        </div>
                        <div className="flex gap-3">
                            <button onClick={() => setShowSubmitModal(false)} className="flex-1 py-3 rounded-full font-bold text-sm bg-neutral-100 hover:bg-neutral-200 text-neutral-700 transition-colors">Continue Writing</button>
                            <button onClick={() => finalizeSubmit()} className="flex-1 py-3 rounded-full font-bold text-sm bg-orange-500 hover:bg-orange-600 text-white transition-colors shadow-lg shadow-orange-500/20">Submit Test</button>
                        </div>
                    </div>
                </div>
            )}

            <style>{`
                .custom-scrollbar::-webkit-scrollbar { width: 8px; height: 8px; }
                .custom-scrollbar::-webkit-scrollbar-track { background: transparent; }
                .custom-scrollbar::-webkit-scrollbar-thumb { background-color: #CCCCCC; border-radius: 4px; }
                .custom-scrollbar::-webkit-scrollbar-thumb:hover { background-color: #AAAAAA; }
            `}</style>
        </div>
    );
};

export default IELTSWritingExam;
