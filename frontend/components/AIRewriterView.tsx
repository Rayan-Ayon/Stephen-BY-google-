import React, { useState, useRef, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
    Sparkles,
    PenTool,
    FileText,
    CheckCircle2,
    ArrowRight,
    Upload,
    Camera,
    Copy,
    Download,
    Zap,
    Check,
    X,
    RefreshCw,
    BookOpen,
    Eye,
    TrendingUp,
    ShieldCheck,
    Info,
    History,
} from 'lucide-react';
import {
    STUDY_SPRING,
    STUDY_TAB_SPRING,
    StudyAmbientField,
    StudyGlassCard,
    StudySquircle,
} from './shared/StudyGlassPrimitives';
import { toast } from 'sonner';
import { supabase } from '@/supabaseClient';
import AIRewriterHistoryModal, { RewriterHistoryRecord } from './enterprise/writing/AIRewriterHistoryModal';
import { API_BASE_URL, parseApiError } from '@/src/config/api';
import { getActiveWorkspaceTag, getWorkspaceHeaders } from '@/workspaceContext';

// ── Types ──

export type StudioMode = 'rewrite' | 'generate';
export type TaskType = 'academic_task1' | 'gt_task1' | 'task2';
export type TargetBand = '7.0' | '8.0' | '9.0';
export type DiffDisplayMode = 'unified' | 'side_by_side' | 'clean';

interface CriterionDetail {
    score: number;
    feedback: string;
    fixes: string[];
}

interface CriteriaScores {
    tr: CriterionDetail;
    cc: CriterionDetail;
    lr: CriterionDetail;
    gra: CriterionDetail;
}

interface DiffChunk {
    type: 'unchanged' | 'removed' | 'added';
    text: string;
    explanation?: string;
}

interface WritingDiagnosticResult {
    overall_band: number;
    criteria_scores: CriteriaScores;
    diff_chunks: DiffChunk[];
    band_9_full_text: string;
    high_yield_collocations: string[];
    lexical_index: number;
    complexity_ratio: number;
}

interface ModelAnswerSection {
    section_key: string;
    title: string;
    text: string;
    highlight_type: 'overview' | 'thesis' | 'body' | 'conclusion';
    examiner_notes: string;
}

interface SyntacticAnnotation {
    feature: string;
    example: string;
    explanation: string;
}

interface ModelAnswerResult {
    task_type: string;
    prompt_summary: string;
    extracted_data_trends: string[];
    sections: ModelAnswerSection[];
    why_scores_band_9: SyntacticAnnotation[];
    key_collocations: string[];
    full_text: string;
    word_count: number;
}

// ── Sample Data ──

const SAMPLE_ESSAYS: Record<TaskType, { prompt: string; text: string }> = {
    task2: {
        prompt: "Some people argue that technological advancements have made modern life more complicated and disconnected. To what extent do you agree or disagree?",
        text: `Technology has become an integral part of modern society, fundamentally changing how people communicate, work, and access information. While some argue that technology has made life easier and more connected, others believe it has created new problems that did not exist before. This essay will discuss both perspectives and provide examples to support each view.

On the one hand, technology has brought numerous benefits to society. The internet, for example, has made information accessible to anyone with a connection, enabling people to learn new skills and stay informed about global events. Additionally, communication tools like email and social media have made it possible to maintain relationships across long distances, which was much harder in the past. Furthermore, automation has increased productivity in many industries, saving time and effort.

On the other hand, there are negative consequences of technological growth. Many people spend too much time on their phones and computers, leading to less face-to-face interaction and feelings of loneliness. In the workplace, artificial intelligence is replacing human workers, causing anxiety about unemployment and job security. Moreover, false information can spread rapidly online, misleading people and damaging trust in institutions.

In conclusion, while technology has caused some problems in terms of mental health and job displacement, I believe its benefits are much bigger. If people learn to use devices in moderation and governments make good rules, technology will continue to improve human existence.`
    },
    academic_task1: {
        prompt: "The bar chart illustrates the percentage of energy generated from renewable sources across four European nations between 2015 and 2023.",
        text: `The chart shows information about how much renewable energy was produced in four European countries from 2015 to 2023.

Overall, it can be seen that Germany and Sweden produced the most renewable energy over the period, while Spain and Poland had lower figures. Renewable energy increased in all countries except Poland.

In 2015, Sweden had the highest percentage of renewable energy at around 48%, followed by Germany with 35%. By 2023, Sweden rose to 58%, and Germany also increased substantially to 51%. In contrast, Spain started at 22% in 2015 and reached 32% in 2023. Poland remained almost unchanged, starting at 14% and ending at 15%.`
    },
    gt_task1: {
        prompt: "You recently stayed at a hotel and experienced severe noise disruptions during the night. Write a formal letter to the hotel manager.",
        text: `Dear Sir or Madam,

I am writing to express my dissatisfaction with my recent stay at your hotel on 4th October in Room 402.

During my stay, there was loud construction work going on next door until 2 AM, which made it impossible for me to sleep before an important job interview the next morning. When I called the reception desk, the clerk said there was nothing they could do.

I expect a full refund for that night's accommodation as well as a written apology. I look forward to your prompt response.

Yours faithfully,
John Doe`
    }
};

// ── Academic C1/C2 Lexical Wordlist ──
const C1_C2_WORDS = new Set([
    'integral', 'fundamentally', 'unprecedented', 'democratize', 'proliferation', 'judicious',
    'externalities', 'mitigate', 'disproportionate', 'paradigm', 'catalyst', 'exacerbate',
    'concomitant', 'salient', 'underpin', 'substantiate', 'socioeconomic', 'indispensable',
    'imperative', 'ubiquitous', 'ameliorate', 'dismantle', 'sequestration', 'empirically',
    'trajectory', 'contraction', 'nominal', 'plateau', 'volatility', 'precipitate', 'contingent'
]);

interface AIRewriterViewProps {
    userEmail?: string;
    onNavigate?: (view: string) => void;
}

export const AIRewriterView: React.FC<AIRewriterViewProps> = ({ userEmail, onNavigate }) => {
    // Workspace state
    const [mode, setMode] = useState<StudioMode>('rewrite');
    const [taskType, setTaskType] = useState<TaskType>('task2');
    const [targetBand, setTargetBand] = useState<TargetBand>('9.0');

    // Mode A: Rewrite State
    const [inputText, setInputText] = useState('');
    const [isAnalyzing, setIsAnalyzing] = useState(false);
    const [diagnosticResult, setDiagnosticResult] = useState<WritingDiagnosticResult | null>(null);
    const [diffDisplayMode, setDiffDisplayMode] = useState<DiffDisplayMode>('unified');
    const [activeInspectionIndex, setActiveInspectionIndex] = useState<number | null>(null);

    // Mode B: Generate State
    const [promptInput, setPromptInput] = useState('');
    const [uploadedImageBase64, setUploadedImageBase64] = useState<string | null>(null);
    const [isGenerating, setIsGenerating] = useState(false);
    const [modelResult, setModelResult] = useState<ModelAnswerResult | null>(null);
    const [expandedAnnotation, setExpandedAnnotation] = useState<number | null>(null);

    // History Modal State
    const [showHistoryModal, setShowHistoryModal] = useState(false);
    const [copiedTag, setCopiedTag] = useState<string | null>(null);

    const triggerCopyFeedback = (tag: string) => {
        setCopiedTag(tag);
        window.setTimeout(() => {
            setCopiedTag((prev) => (prev === tag ? null : prev));
        }, 1600);
    };

    const handleLoadFromHistory = (item: any) => {
        if (item.task_type) {
            setTaskType(item.task_type as TaskType);
        }
        if (item.target_band) {
            setTargetBand(String(item.target_band) as TargetBand);
        }
        if (item.original_text) {
            setInputText(item.original_text);
        }
        if (item.prompt_text) {
            setPromptInput(item.prompt_text);
        }
        if (item.criteria_scores && item.rewritten_text) {
            setDiagnosticResult({
                overall_band: Number(item.overall_band) || 7.0,
                criteria_scores: item.criteria_scores,
                band_9_full_text: item.rewritten_text,
                diff_chunks: item.diff_chunks || [],
                high_yield_collocations: item.high_yield_collocations || [],
                lexical_index: Number(item.lexical_index) || 70,
                complexity_ratio: Number(item.complexity_ratio) || 65,
            });
            setMode('rewrite');
        }
        setShowHistoryModal(false);
    };

    // OCR & Upload
    const [isScanningOCR, setIsScanningOCR] = useState(false);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const chartInputRef = useRef<HTMLInputElement>(null);

    // ── Telemetry Calculations ──
    const wordCount = useMemo(() => {
        return inputText.trim() ? inputText.trim().split(/\s+/).filter(Boolean).length : 0;
    }, [inputText]);

    const minWords = taskType === 'task2' ? 250 : 150;
    const isWordCountSufficient = wordCount >= minWords;

    const lexicalIndex = useMemo(() => {
        if (!inputText.trim()) return 0;
        const words = inputText.toLowerCase().match(/\b[a-z]{3,}\b/g) || [];
        if (words.length === 0) return 0;
        const c1Count = words.filter(w => C1_C2_WORDS.has(w)).length;
        const ratio = Math.min(100, Math.round((c1Count / words.length) * 500));
        return Math.max(25, ratio);
    }, [inputText]);

    const sentenceComplexity = useMemo(() => {
        if (!inputText.trim()) return 0;
        const sentences = inputText.split(/[.!?]+/).filter(s => s.trim().length > 0);
        if (sentences.length === 0) return 0;
        const complexIndicators = ['which', 'that', 'although', 'while', 'because', 'whereas', 'however', 'moreover', 'furthermore', 'since', 'despite', 'consequently'];
        let complexCount = 0;
        sentences.forEach(s => {
            const lower = s.toLowerCase();
            if (complexIndicators.some(ind => lower.includes(ind)) || s.includes(',')) {
                complexCount++;
            }
        });
        return Math.min(100, Math.round((complexCount / sentences.length) * 100));
    }, [inputText]);

    // ── Handlers ──

    const handleLoadSample = (targetTask: TaskType = taskType) => {
        const sample = SAMPLE_ESSAYS[targetTask];
        if (mode === 'rewrite') {
            setInputText(sample.text);
            setDiagnosticResult(null);
            toast.success(`Loaded Cambridge sample for ${targetTask.replace('_', ' ').toUpperCase()}`);
        } else {
            setPromptInput(sample.prompt);
            setModelResult(null);
            toast.success(`Loaded prompt for ${targetTask.replace('_', ' ').toUpperCase()}`);
        }
    };

    const handleRunDiagnostic = async () => {
        if (!inputText.trim()) {
            toast.error("Please enter or paste an essay before running the diagnostic.");
            return;
        }

        setIsAnalyzing(true);
        setActiveInspectionIndex(null);

        try {
            const { data: { session } } = await supabase.auth.getSession();
            const token = session?.access_token;
            const wsTag = getActiveWorkspaceTag();
            const res = await fetch(`${API_BASE_URL}/api/ielts/writing/diagnostic`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    ...getWorkspaceHeaders(),
                    ...(token ? { "Authorization": `Bearer ${token}` } : {})
                },
                body: JSON.stringify({
                    essay_text: inputText,
                    task_type: taskType,
                    target_band: targetBand,
                    prompt_text: SAMPLE_ESSAYS[taskType]?.prompt || null,
                    org_id: wsTag.org_id,
                    workspace_scope: wsTag.workspace_scope,
                })
            });

            if (!res.ok) {
                const parsed = await parseApiError(res, 'Writing diagnostic failed');
                throw new Error(parsed.message);
            }

            const data: WritingDiagnosticResult = await res.json();
            setDiagnosticResult(data);
            toast.success("Cambridge 4-pillar evaluation complete!");
        } catch (err: any) {
            console.error("Backend diagnostic call failed:", err);
            toast.error(err?.message || "Writing diagnostic AI service unavailable. Please retry.");
        } finally {
            setIsAnalyzing(false);
        }
    };

    const handleRunGenerate = async () => {
        if (!promptInput.trim() && !uploadedImageBase64) {
            toast.error("Please provide prompt text or upload a Cambridge chart/diagram image.");
            return;
        }

        setIsGenerating(true);
        setModelResult(null);

        try {
            const { data: { session } } = await supabase.auth.getSession();
            const token = session?.access_token;
            const wsTag = getActiveWorkspaceTag();
            const res = await fetch(`${API_BASE_URL}/api/ielts/writing/generate-model`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    ...getWorkspaceHeaders(),
                    ...(token ? { "Authorization": `Bearer ${token}` } : {})
                },
                body: JSON.stringify({
                    task_type: taskType,
                    prompt_text: promptInput,
                    image_base64: uploadedImageBase64,
                    target_band: targetBand,
                    org_id: wsTag.org_id,
                    workspace_scope: wsTag.workspace_scope,
                })
            });

            if (!res.ok) {
                const parsed = await parseApiError(res, 'Model answer generation failed');
                throw new Error(parsed.message);
            }

            const data: ModelAnswerResult = await res.json();
            setModelResult(data);
            toast.success("Band 9.0 benchmark synthesized!");
        } catch (err: any) {
            console.error("Backend model generator call failed:", err);
            toast.error(err?.message || "Model answer AI service unavailable. Please retry.");
        } finally {
            setIsGenerating(false);
        }
    };

    // ── Vision OCR Handlers ──

    const handleOCRFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onload = async () => {
            const b64 = reader.result as string;
            setIsScanningOCR(true);
            toast.loading("Scanning handwritten script via Gemini Vision OCR...");

            try {
                const { data: { session } } = await supabase.auth.getSession();
                const token = session?.access_token;
                const wsTag = getActiveWorkspaceTag();
                const res = await fetch(`${API_BASE_URL}/api/ielts/writing/ocr-transcribe`, {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                        ...getWorkspaceHeaders(),
                        ...(token ? { "Authorization": `Bearer ${token}` } : {})
                    },
                    body: JSON.stringify({
                        image_base64: b64,
                        task_type: taskType,
                        org_id: wsTag.org_id,
                        workspace_scope: wsTag.workspace_scope,
                    })
                });

                if (!res.ok) {
                    const parsed = await parseApiError(res, 'OCR transcription failed');
                    throw new Error(parsed.message);
                }

                const data = await res.json();
                setInputText(data.transcribed_text);
                toast.dismiss();
                toast.success(`OCR Complete: Transcribed ${data.detected_word_count} words.`);
            } catch (err: any) {
                toast.dismiss();
                toast.error(err?.message || "OCR transcription failed. Please ensure you are signed in and try again.");
            } finally {
                setIsScanningOCR(false);
            }
        };
        reader.readAsDataURL(file);
    };

    const handleChartImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onload = () => {
            setUploadedImageBase64(reader.result as string);
            toast.success("Cambridge chart image attached for multimodal vision analysis.");
        };
        reader.readAsDataURL(file);
    };

    const handleCopyCollocations = (colls: string[]) => {
        navigator.clipboard.writeText(colls.join(", "));
        toast.success("High-yield collocations copied to clipboard!");
    };

    const handleCopyFullText = (text: string) => {
        navigator.clipboard.writeText(text);
        toast.success("Formatted text copied to clipboard!");
    };

    const handleExportPDF = () => {
        window.print();
    };

    const handlePracticeInExamRoom = () => {
        if (onNavigate) {
            onNavigate('writing_hub');
        } else {
            window.history.pushState({}, '', '/ielts/writing');
            window.dispatchEvent(new PopStateEvent('popstate'));
        }
    };

    return (
        <div className="study-shell min-h-screen text-zinc-200 font-sans p-4 sm:p-6 lg:p-8">
            <StudyAmbientField />

            <div className="relative z-10 space-y-6 max-w-7xl mx-auto">
                {/* Hidden file inputs */}
                <input
                    type="file"
                    ref={fileInputRef}
                    accept="image/*"
                    className="hidden"
                    onChange={handleOCRFileUpload}
                />
                <input
                    type="file"
                    ref={chartInputRef}
                    accept="image/*"
                    className="hidden"
                    onChange={handleChartImageUpload}
                />

                {/* ══════════════════════════════════════════════════════════════════════
                    1. TOP BAR: TITLE, STATUS & GLOBAL CONTROLS
                   ══════════════════════════════════════════════════════════════════════ */}
                <header className="study-glass-floating rounded-[22px] p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div className="space-y-1.5">
                        <div className="flex items-center gap-3 flex-wrap">
                            <StudySquircle tone="amber" size="md">
                                <PenTool className="w-4 h-4" strokeWidth={1.75} />
                            </StudySquircle>
                            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
                                IELTS Writing Studio
                            </h1>
                            <span className="study-glass-well inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-mono font-medium tracking-wide text-emerald-300">
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                                MULTIMODAL GEMINI 2.0 FLASH
                            </span>
                        </div>
                        <p className="text-xs text-zinc-400">
                            Cambridge 4-Pillar Diagnostic Engine · Interactive Redline Diff · Multimodal Band 9.0 Synthesis
                        </p>
                    </div>

                    {/* Right controls: Task and Band dials */}
                    <div className="flex flex-wrap items-center gap-2.5">
                        {/* Task Selector */}
                        <div className="study-glass-well p-1 rounded-full flex items-center gap-1 text-xs" role="tablist">
                            {[
                                { id: 'academic_task1' as TaskType, label: 'Academic Task 1' },
                                { id: 'gt_task1' as TaskType, label: 'GT Task 1' },
                                { id: 'task2' as TaskType, label: 'Task 2 Essay' },
                            ].map((t) => {
                                const active = taskType === t.id;
                                return (
                                    <button
                                        key={t.id}
                                        type="button"
                                        role="tab"
                                        aria-selected={active}
                                        onClick={() => { setTaskType(t.id); setDiagnosticResult(null); }}
                                        className={`relative px-3 py-1.5 rounded-full font-semibold transition-colors cursor-pointer z-10 ${
                                            active ? 'text-[#090A0E]' : 'text-zinc-400 hover:text-white'
                                        }`}
                                    >
                                        {active && (
                                            <motion.span
                                                layoutId="rewriterTaskPill"
                                                transition={STUDY_TAB_SPRING}
                                                className="absolute inset-0 rounded-full bg-[#FAFAFA] shadow-sm -z-10"
                                            />
                                        )}
                                        <span>{t.label}</span>
                                    </button>
                                );
                            })}
                        </div>

                        {/* Target Band Dial */}
                        <div className="study-glass-well p-1 rounded-full flex items-center gap-1 text-xs" role="tablist">
                            <span className="text-[10px] uppercase font-mono text-zinc-500 px-2 font-semibold">Target</span>
                            {(['7.0', '8.0', '9.0'] as TargetBand[]).map((b) => {
                                const active = targetBand === b;
                                return (
                                    <button
                                        key={b}
                                        type="button"
                                        role="tab"
                                        aria-selected={active}
                                        onClick={() => setTargetBand(b)}
                                        className={`relative px-2.5 py-1.5 rounded-full font-mono text-xs font-semibold transition-colors cursor-pointer tabular-nums z-10 ${
                                            active ? 'text-amber-200' : 'text-zinc-400 hover:text-white'
                                        }`}
                                    >
                                        {active && (
                                            <motion.span
                                                layoutId="rewriterBandPill"
                                                transition={STUDY_TAB_SPRING}
                                                className="absolute inset-0 rounded-full bg-amber-500/20 border border-amber-500/40 -z-10"
                                            />
                                        )}
                                        <span>{b === '9.0' ? '9.0 Benchmark' : `Band ${b}`}</span>
                                    </button>
                                );
                            })}
                        </div>

                        {/* Rewriter History Button */}
                        <button
                            type="button"
                            onClick={() => setShowHistoryModal(true)}
                            className="study-glass-well hover:border-white/20 px-3.5 py-2 rounded-[14px] text-xs font-semibold text-zinc-200 hover:text-white transition-colors flex items-center gap-2 cursor-pointer"
                        >
                            <History className="w-3.5 h-3.5 text-amber-400" strokeWidth={1.75} />
                            <span>Rewriter History</span>
                        </button>
                    </div>
                </header>

                {/* ══════════════════════════════════════════════════════════════════════
                    2. WORKSPACE MODE SWITCHER (MODE A vs MODE B)
                   ══════════════════════════════════════════════════════════════════════ */}
                <div className="flex justify-center">
                    <div className="study-glass-well p-1.5 rounded-full inline-flex items-center gap-1.5" role="tablist">
                        {[
                            { id: 'rewrite' as StudioMode, label: 'Mode A: Rewrite & Diagnostic Studio', icon: Zap },
                            { id: 'generate' as StudioMode, label: 'Mode B: Band 9 Model Answer Generator', icon: Sparkles },
                        ].map((m) => {
                            const Icon = m.icon;
                            const active = mode === m.id;
                            return (
                                <button
                                    key={m.id}
                                    type="button"
                                    role="tab"
                                    aria-selected={active}
                                    onClick={() => setMode(m.id)}
                                    className={`relative flex items-center gap-2 px-5 py-2 rounded-full text-xs sm:text-sm font-semibold transition-colors cursor-pointer z-10 ${
                                        active ? 'text-[#090A0E]' : 'text-zinc-400 hover:text-white'
                                    }`}
                                >
                                    {active && (
                                        <motion.span
                                            layoutId="rewriterModePill"
                                            transition={STUDY_TAB_SPRING}
                                            className="absolute inset-0 rounded-full bg-[#FAFAFA] shadow-sm -z-10"
                                        />
                                    )}
                                    <Icon className={`w-4 h-4 ${active ? 'text-amber-600' : 'text-zinc-400'}`} strokeWidth={1.75} />
                                    <span>{m.label}</span>
                                </button>
                            );
                        })}
                    </div>
                </div>

                {/* ══════════════════════════════════════════════════════════════════════
                    3. MODE A: REWRITE & DIAGNOSTIC STUDIO
                   ══════════════════════════════════════════════════════════════════════ */}
                <AnimatePresence mode="wait">
                    {mode === 'rewrite' && (
                        <motion.div
                            key="mode-rewrite"
                            initial={{ opacity: 0, y: 8 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: -8 }}
                            transition={STUDY_SPRING}
                            className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start"
                        >
                            {/* LEFT PANE: INPUT & SOURCE TELEMETRY */}
                            <StudyGlassCard className="p-5 space-y-4 flex flex-col justify-between min-h-[640px]">
                                <div className="space-y-3.5">
                                    {/* Header row */}
                                    <div className="flex items-center justify-between gap-2 flex-wrap">
                                        <div className="flex items-center gap-2.5">
                                            <StudySquircle tone="amber" size="sm">
                                                <FileText className="w-4 h-4" strokeWidth={1.75} />
                                            </StudySquircle>
                                            <h2 className="text-xs font-bold text-white uppercase tracking-wider">
                                                Candidate Draft Script
                                            </h2>
                                        </div>
                                        <div className="flex items-center gap-2">
                                            <button
                                                type="button"
                                                onClick={() => fileInputRef.current?.click()}
                                                disabled={isScanningOCR}
                                                className="study-glass-well hover:border-white/20 text-xs flex items-center gap-1.5 px-3 py-1.5 rounded-[10px] text-zinc-200 hover:text-white transition-colors cursor-pointer"
                                                title="Scan photo of handwritten IELTS paper sheet"
                                            >
                                                <Camera className="w-3.5 h-3.5 text-amber-400" strokeWidth={1.75} />
                                                <span>{isScanningOCR ? 'Transcribing...' : 'Scan Handwritten Script'}</span>
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => handleLoadSample(taskType)}
                                                className="text-xs text-amber-400 hover:text-amber-300 font-semibold px-2.5 py-1.5 transition-colors cursor-pointer"
                                            >
                                                Try Sample
                                            </button>
                                        </div>
                                    </div>

                                    {/* Rich Editor Canvas */}
                                    <div className="study-glass-well relative rounded-[16px] overflow-hidden focus-within:border-amber-500/45 transition-colors">
                                        <textarea
                                            value={inputText}
                                            onChange={(e) => {
                                                setInputText(e.target.value);
                                                if (diagnosticResult) setDiagnosticResult(null);
                                            }}
                                            placeholder={`Paste or draft your ${taskType.replace('_', ' ')} essay here... (Minimum ${minWords} words required)`}
                                            className="w-full h-[400px] p-4 text-sm font-mono text-zinc-100 placeholder:text-zinc-500 bg-transparent resize-none focus:outline-none leading-relaxed study-scrollbar"
                                            spellCheck={false}
                                        />
                                    </div>
                                </div>

                                {/* Real-time Telemetry Bar */}
                                <div className="space-y-4 pt-3 border-t border-white/[0.07]">
                                    <div className="grid grid-cols-3 gap-3 text-center">
                                        {/* Word Count Dial */}
                                        <div className="study-glass-well rounded-[14px] p-2.5">
                                            <p className="text-[10px] font-mono uppercase text-zinc-400">Word Count</p>
                                            <p
                                                className={`text-base font-bold font-mono mt-0.5 tabular-nums ${
                                                    isWordCountSufficient ? 'text-emerald-400' : 'text-amber-400'
                                                }`}
                                            >
                                                {wordCount} <span className="text-xs text-zinc-400">/ {minWords}</span>
                                            </p>
                                            <p className="text-[10px] text-zinc-400 mt-0.5">
                                                {isWordCountSufficient ? 'Clears threshold' : 'Below minimum'}
                                            </p>
                                        </div>

                                        {/* Lexical Sophistication Index */}
                                        <div className="study-glass-well rounded-[14px] p-2.5">
                                            <p className="text-[10px] font-mono uppercase text-zinc-400">Lexical Index</p>
                                            <p className="text-base font-bold font-mono text-sky-300 mt-0.5 tabular-nums">
                                                {lexicalIndex}%
                                            </p>
                                            <p className="text-[10px] text-zinc-400 mt-0.5">C1/C2 density</p>
                                        </div>

                                        {/* Sentence Complexity */}
                                        <div className="study-glass-well rounded-[14px] p-2.5">
                                            <p className="text-[10px] font-mono uppercase text-zinc-400">Complexity</p>
                                            <p className="text-base font-bold font-mono text-amber-300 mt-0.5 tabular-nums">
                                                {sentenceComplexity}%
                                            </p>
                                            <p className="text-[10px] text-zinc-400 mt-0.5">Complex vs simple</p>
                                        </div>
                                    </div>

                                    {/* Action Button */}
                                    <motion.button
                                        type="button"
                                        whileTap={{ scale: 0.985 }}
                                        transition={STUDY_SPRING}
                                        onClick={handleRunDiagnostic}
                                        disabled={isAnalyzing || !inputText.trim()}
                                        className={`w-full py-3.5 px-6 rounded-[14px] font-bold text-sm text-[#090A0E] bg-[#FAFAFA] hover:bg-white disabled:opacity-40 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-2 tracking-wide shadow-sm cursor-pointer ${
                                            isAnalyzing ? 'study-thinking-shimmer' : ''
                                        }`}
                                    >
                                        {isAnalyzing ? (
                                            <>
                                                <RefreshCw className="w-4 h-4 animate-spin text-[#090A0E]" strokeWidth={2} />
                                                <span>Auditing Cambridge Band Descriptors...</span>
                                            </>
                                        ) : (
                                            <>
                                                <Zap className="w-4 h-4 text-amber-600" strokeWidth={2} />
                                                <span>Rewrite &amp; Diagnostic Audit</span>
                                            </>
                                        )}
                                    </motion.button>
                                </div>
                            </StudyGlassCard>

                            {/* RIGHT PANE: 4-PILLAR SCORECARD & INTERACTIVE DIFF VIEWER */}
                            <StudyGlassCard
                                className={`p-5 space-y-5 min-h-[640px] ${
                                    isAnalyzing ? 'study-thinking-shimmer' : ''
                                }`}
                            >
                                {!diagnosticResult ? (
                                    /* Empty / Thinking State */
                                    <div className="study-glass-well h-[590px] flex flex-col items-center justify-center text-center p-8 border-dashed rounded-[16px]">
                                        <StudySquircle tone="amber" size="lg" className="mb-4">
                                            <PenTool className="w-5 h-5" strokeWidth={1.75} />
                                        </StudySquircle>
                                        <h3 className="text-lg font-bold text-white">
                                            {isAnalyzing ? 'Evaluating Script Against Band Descriptors...' : 'Examiner Diagnostic Studio Ready'}
                                        </h3>
                                        <p className="text-xs text-zinc-400 max-w-sm mt-1.5 leading-relaxed">
                                            {isAnalyzing
                                                ? 'Synthesizing 4-pillar scores, examiner rationale, and Band 9 lexical upgrades.'
                                                : 'Paste your essay on the left and run the audit to receive the official Cambridge 4-pillar scorecard, side-by-side redline diffs, and Band 9 upgrades.'}
                                        </p>
                                        {!isAnalyzing && (
                                            <button
                                                type="button"
                                                onClick={() => handleLoadSample(taskType)}
                                                className="mt-5 text-xs font-semibold px-4 py-2 rounded-[12px] bg-[#FAFAFA] hover:bg-white text-[#090A0E] transition-colors cursor-pointer"
                                            >
                                                Load Cambridge Sample Essay
                                            </button>
                                        )}
                                    </div>
                                ) : (
                                    /* Evaluated State */
                                    <div className="space-y-5">
                                        {/* Cambridge 4-Pillar Scorecard Header */}
                                        <div className="study-glass-well p-4 rounded-[16px] flex items-center justify-between gap-4">
                                            <div>
                                                <p className="text-[10px] font-mono uppercase text-zinc-400 font-semibold tracking-wider">
                                                    Predicted Overall IELTS Band
                                                </p>
                                                <div className="flex items-baseline gap-2 mt-0.5 tabular-nums">
                                                    <span className="text-3xl font-extrabold font-mono text-white">
                                                        Band {diagnosticResult.overall_band.toFixed(1)}
                                                    </span>
                                                    <span className="text-xs text-zinc-400">/ 9.0</span>
                                                </div>
                                            </div>
                                            <div className="text-right space-y-1">
                                                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-mono font-semibold bg-amber-500/15 text-amber-300 border border-amber-500/35 tabular-nums">
                                                    <TrendingUp className="w-3.5 h-3.5" strokeWidth={1.75} />
                                                    +{(9.0 - diagnosticResult.overall_band).toFixed(1)} Band Uplift Potential
                                                </span>
                                                <p className="text-[10px] text-zinc-400 tabular-nums">
                                                    Targeting {targetBand} Benchmark
                                                </p>
                                            </div>
                                        </div>

                                        {/* 4 Cambridge Criteria Metric Tiles */}
                                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                                            {[
                                                {
                                                    key: 'tr',
                                                    label: taskType === 'task2' ? 'Task Response (TR)' : 'Task Achievement (TA)',
                                                    borderClass: 'border-amber-500/25 bg-amber-500/[0.06]',
                                                    criterion: diagnosticResult.criteria_scores.tr,
                                                },
                                                {
                                                    key: 'cc',
                                                    label: 'Coherence & Cohesion (CC)',
                                                    borderClass: 'border-sky-500/25 bg-sky-500/[0.06]',
                                                    criterion: diagnosticResult.criteria_scores.cc,
                                                },
                                                {
                                                    key: 'lr',
                                                    label: 'Lexical Resource (LR)',
                                                    borderClass: 'border-emerald-500/25 bg-emerald-500/[0.06]',
                                                    criterion: diagnosticResult.criteria_scores.lr,
                                                },
                                                {
                                                    key: 'gra',
                                                    label: 'Grammatical Range (GRA)',
                                                    borderClass: 'border-slate-400/25 bg-slate-400/[0.06]',
                                                    criterion: diagnosticResult.criteria_scores.gra,
                                                },
                                            ].map((col) => (
                                                <div
                                                    key={col.key}
                                                    className={`p-3 rounded-[14px] border ${col.borderClass} space-y-1`}
                                                >
                                                    <div className="flex items-center justify-between">
                                                        <span className="text-[10px] font-mono uppercase tracking-wider text-zinc-400">
                                                            {col.key.toUpperCase()}
                                                        </span>
                                                        <span className="text-sm font-bold font-mono text-white tabular-nums">
                                                            {col.criterion.score.toFixed(1)}
                                                        </span>
                                                    </div>
                                                    <p className="text-[11px] font-semibold text-zinc-200 line-clamp-1">
                                                        {col.label}
                                                    </p>
                                                    <p className="text-[10px] text-zinc-400 line-clamp-2 leading-relaxed">
                                                        {col.criterion.feedback}
                                                    </p>
                                                </div>
                                            ))}
                                        </div>

                                        {/* Interactive Redline / Diff View Toolbar */}
                                        <div className="space-y-3">
                                            <div className="flex items-center justify-between flex-wrap gap-2">
                                                <div className="flex items-center gap-2">
                                                    <Eye className="w-4 h-4 text-amber-400" strokeWidth={1.75} />
                                                    <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-200">
                                                        Examiner Redline &amp; Diff Engine
                                                    </h3>
                                                </div>
                                                {/* Toggle Diff Modes */}
                                                <div className="study-glass-well p-1 rounded-full flex items-center gap-1 text-[11px]" role="tablist">
                                                    {[
                                                        { id: 'unified' as DiffDisplayMode, label: 'Unified Redline' },
                                                        { id: 'side_by_side' as DiffDisplayMode, label: 'Side-by-Side Diff' },
                                                        { id: 'clean' as DiffDisplayMode, label: 'Clean Band 9 Polish' },
                                                    ].map((d) => {
                                                        const active = diffDisplayMode === d.id;
                                                        return (
                                                            <button
                                                                key={d.id}
                                                                type="button"
                                                                role="tab"
                                                                aria-selected={active}
                                                                onClick={() => setDiffDisplayMode(d.id)}
                                                                className={`relative px-3 py-1 rounded-full font-semibold transition-colors cursor-pointer z-10 ${
                                                                    active ? 'text-[#090A0E]' : 'text-zinc-400 hover:text-white'
                                                                }`}
                                                            >
                                                                {active && (
                                                                    <motion.span
                                                                        layoutId="rewriterDiffPill"
                                                                        transition={STUDY_TAB_SPRING}
                                                                        className="absolute inset-0 rounded-full bg-[#FAFAFA] shadow-sm -z-10"
                                                                    />
                                                                )}
                                                                <span>{d.label}</span>
                                                            </button>
                                                        );
                                                    })}
                                                </div>
                                            </div>

                                            {/* Diff Container */}
                                            <div className="study-glass-well p-4 rounded-[16px] text-sm leading-relaxed max-h-[300px] overflow-y-auto study-scrollbar">
                                                {diffDisplayMode === 'unified' && (
                                                    <div className="whitespace-pre-wrap font-sans">
                                                        {diagnosticResult.diff_chunks.map((chunk, idx) => {
                                                            if (chunk.type === 'removed') {
                                                                return (
                                                                    <span
                                                                        key={idx}
                                                                        onClick={() => setActiveInspectionIndex(activeInspectionIndex === idx ? null : idx)}
                                                                        className="cursor-pointer bg-rose-500/15 text-rose-300 line-through px-1 rounded mx-0.5 hover:bg-rose-500/25 transition-colors"
                                                                        title={chunk.explanation || "Click to view examiner rationale"}
                                                                    >
                                                                        {chunk.text}
                                                                    </span>
                                                                );
                                                            }
                                                            if (chunk.type === 'added') {
                                                                return (
                                                                    <span
                                                                        key={idx}
                                                                        onClick={() => setActiveInspectionIndex(activeInspectionIndex === idx ? null : idx)}
                                                                        className="cursor-pointer bg-emerald-500/18 text-emerald-300 font-medium px-1 rounded mx-0.5 border-b border-emerald-400/70 hover:bg-emerald-500/28 transition-colors"
                                                                        title={chunk.explanation || "Click to view examiner rationale"}
                                                                    >
                                                                        {chunk.text}
                                                                    </span>
                                                                );
                                                            }
                                                            return <span key={idx} className="text-zinc-300">{chunk.text}</span>;
                                                        })}
                                                    </div>
                                                )}

                                                {diffDisplayMode === 'side_by_side' && (
                                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs leading-relaxed">
                                                        <div className="p-3.5 rounded-[14px] bg-white/[0.025] border border-white/[0.07] space-y-2">
                                                            <p className="text-[10px] font-mono uppercase font-bold text-zinc-400 pb-1.5 border-b border-white/[0.07]">
                                                                Before · Original Draft
                                                            </p>
                                                            <p className="text-zinc-400 whitespace-pre-wrap">{inputText}</p>
                                                        </div>
                                                        <div className="p-3.5 rounded-[14px] bg-amber-500/[0.06] border border-amber-500/25 space-y-2">
                                                            <div className="flex items-center justify-between pb-1.5 border-b border-amber-500/20">
                                                                <p className="text-[10px] font-mono uppercase font-bold text-amber-300">
                                                                    After · Band {targetBand} Upgrade
                                                                </p>
                                                                <motion.button
                                                                    type="button"
                                                                    whileTap={{ scale: 0.92 }}
                                                                    transition={STUDY_SPRING}
                                                                    onClick={() => {
                                                                        handleCopyFullText(diagnosticResult.band_9_full_text);
                                                                        triggerCopyFeedback('side_by_side');
                                                                    }}
                                                                    className="text-[10px] font-semibold text-amber-300 hover:text-amber-200 inline-flex items-center gap-1 cursor-pointer"
                                                                >
                                                                    {copiedTag === 'side_by_side' ? (
                                                                        <>
                                                                            <Check className="w-3 h-3 text-emerald-400" strokeWidth={2.5} />
                                                                            <span className="text-emerald-300">Copied</span>
                                                                        </>
                                                                    ) : (
                                                                        <>
                                                                            <Copy className="w-3 h-3" strokeWidth={1.75} />
                                                                            <span>Copy</span>
                                                                        </>
                                                                    )}
                                                                </motion.button>
                                                            </div>
                                                            <p className="text-zinc-100 whitespace-pre-wrap">{diagnosticResult.band_9_full_text}</p>
                                                        </div>
                                                    </div>
                                                )}

                                                {diffDisplayMode === 'clean' && (
                                                    <div className="space-y-3">
                                                        <div className="flex items-center justify-between text-xs text-zinc-400 pb-2 border-b border-white/[0.08]">
                                                            <span className="font-mono text-amber-300 font-semibold">
                                                                Band {targetBand} Exemplar Text
                                                            </span>
                                                            <motion.button
                                                                type="button"
                                                                whileTap={{ scale: 0.94 }}
                                                                transition={STUDY_SPRING}
                                                                onClick={() => {
                                                                    handleCopyFullText(diagnosticResult.band_9_full_text);
                                                                    triggerCopyFeedback('clean_polish');
                                                                }}
                                                                className="flex items-center gap-1.5 text-amber-400 hover:text-amber-300 font-semibold cursor-pointer"
                                                            >
                                                                {copiedTag === 'clean_polish' ? (
                                                                    <>
                                                                        <Check className="w-3.5 h-3.5 text-emerald-400" strokeWidth={2.5} />
                                                                        <span className="text-emerald-300">Copied</span>
                                                                    </>
                                                                ) : (
                                                                    <>
                                                                        <Copy className="w-3.5 h-3.5" strokeWidth={1.75} />
                                                                        <span>Copy Polish</span>
                                                                    </>
                                                                )}
                                                            </motion.button>
                                                        </div>
                                                        <p className="whitespace-pre-wrap text-zinc-100 text-sm leading-relaxed">
                                                            {diagnosticResult.band_9_full_text}
                                                        </p>
                                                    </div>
                                                )}
                                            </div>

                                            {/* Click-to-inspect Examiner Rationale Popover */}
                                            <AnimatePresence>
                                                {activeInspectionIndex !== null && diagnosticResult.diff_chunks[activeInspectionIndex] && (
                                                    <motion.div
                                                        initial={{ opacity: 0, y: 6 }}
                                                        animate={{ opacity: 1, y: 0 }}
                                                        exit={{ opacity: 0, y: 4 }}
                                                        transition={STUDY_SPRING}
                                                        className="study-glass-floating p-3.5 rounded-[14px] text-xs space-y-1.5 border-amber-500/35"
                                                    >
                                                        <div className="flex items-center justify-between">
                                                            <div className="flex items-center gap-1.5 text-amber-300 font-semibold">
                                                                <Info className="w-3.5 h-3.5" strokeWidth={1.75} />
                                                                <span>Examiner Scoring Rationale</span>
                                                            </div>
                                                            <button
                                                                type="button"
                                                                onClick={() => setActiveInspectionIndex(null)}
                                                                className="text-zinc-400 hover:text-white cursor-pointer"
                                                            >
                                                                <X className="w-3.5 h-3.5" strokeWidth={1.75} />
                                                            </button>
                                                        </div>
                                                        <p className="text-zinc-300 leading-relaxed">
                                                            {diagnosticResult.diff_chunks[activeInspectionIndex].explanation ||
                                                             "This lexical revision transforms informal colloquial phrasing into authentic academic collocations to elevate Lexical Resource and Grammatical Accuracy."}
                                                        </p>
                                                    </motion.div>
                                                )}
                                            </AnimatePresence>
                                        </div>

                                        {/* Examiner Collocations & Phrasal Bank */}
                                        <div className="study-glass-well p-4 rounded-[14px] space-y-2.5">
                                            <div className="flex items-center justify-between">
                                                <div className="flex items-center gap-2">
                                                    <BookOpen className="w-4 h-4 text-amber-400" strokeWidth={1.75} />
                                                    <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-200">
                                                        High-Yield Academic Collocations Bank
                                                    </h4>
                                                </div>
                                                <motion.button
                                                    type="button"
                                                    whileTap={{ scale: 0.94 }}
                                                    transition={STUDY_SPRING}
                                                    onClick={() => {
                                                        handleCopyCollocations(diagnosticResult.high_yield_collocations);
                                                        triggerCopyFeedback('diag_colls');
                                                    }}
                                                    className="text-[11px] font-semibold text-amber-400 hover:text-amber-300 flex items-center gap-1 transition-colors cursor-pointer"
                                                >
                                                    {copiedTag === 'diag_colls' ? (
                                                        <>
                                                            <Check className="w-3 h-3 text-emerald-400" strokeWidth={2.5} />
                                                            <span className="text-emerald-300">Copied</span>
                                                        </>
                                                    ) : (
                                                        <>
                                                            <Copy className="w-3 h-3" strokeWidth={1.75} />
                                                            <span>Copy Collocations</span>
                                                        </>
                                                    )}
                                                </motion.button>
                                            </div>
                                            <div className="flex flex-wrap gap-2">
                                                {diagnosticResult.high_yield_collocations.map((phrase, i) => (
                                                    <span
                                                        key={i}
                                                        className="text-xs font-mono px-2.5 py-1 rounded-[8px] bg-amber-500/12 text-amber-200 border border-amber-500/25"
                                                    >
                                                        {phrase}
                                                    </span>
                                                ))}
                                            </div>
                                        </div>
                                    </div>
                                )}
                            </StudyGlassCard>
                        </motion.div>
                    )}

                    {/* ══════════════════════════════════════════════════════════════════════
                        4. MODE B: BAND 9 MODEL ANSWER GENERATOR
                       ══════════════════════════════════════════════════════════════════════ */}
                    {mode === 'generate' && (
                        <motion.div
                            key="mode-generate"
                            initial={{ opacity: 0, y: 8 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: -8 }}
                            transition={STUDY_SPRING}
                            className="space-y-6"
                        >
                            {/* Multimodal Prompt Ingestion Card */}
                            <StudyGlassCard className={`p-6 space-y-5 ${isGenerating ? 'study-thinking-shimmer' : ''}`}>
                                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                                    <div className="flex items-start gap-3">
                                        <StudySquircle tone="amber" size="md">
                                            <Sparkles className="w-4 h-4" strokeWidth={1.75} />
                                        </StudySquircle>
                                        <div>
                                            <h2 className="text-base font-bold text-white">
                                                Multimodal Cambridge Prompt Ingestion
                                            </h2>
                                            <p className="text-xs text-zinc-400 mt-0.5">
                                                Upload official Cambridge chart / table diagrams or paste raw question text for automated Trend Extraction &amp; Band 9 Synthesis.
                                            </p>
                                        </div>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => handleLoadSample(taskType)}
                                        className="study-glass-well hover:border-white/20 text-xs font-semibold px-3.5 py-2 rounded-[12px] text-amber-300 hover:text-amber-200 transition-colors self-start sm:self-auto cursor-pointer"
                                    >
                                        Load Sample Prompt
                                    </button>
                                </div>

                                {/* Image Dropzone & Textarea Grid */}
                                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                    {/* Multimodal Image Dropzone */}
                                    <div
                                        onClick={() => chartInputRef.current?.click()}
                                        className="study-glass-well border-2 border-dashed border-white/10 hover:border-amber-500/45 rounded-[16px] p-5 text-center cursor-pointer transition-colors flex flex-col items-center justify-center min-h-[170px]"
                                    >
                                        {uploadedImageBase64 ? (
                                            <div className="space-y-2">
                                                <img
                                                    src={uploadedImageBase64}
                                                    alt="Uploaded Chart"
                                                    className="max-h-24 mx-auto rounded-[10px] border border-white/10 object-cover"
                                                />
                                                <p className="text-[11px] text-emerald-400 font-mono font-medium">✓ Chart Image Attached</p>
                                                <p className="text-[10px] text-zinc-500">Click to change</p>
                                            </div>
                                        ) : (
                                            <>
                                                <StudySquircle tone="neutral" size="md" className="mb-2.5">
                                                    <Upload className="w-4 h-4 text-zinc-300" strokeWidth={1.75} />
                                                </StudySquircle>
                                                <p className="text-xs font-semibold text-zinc-200">Upload Question Chart Image</p>
                                                <p className="text-[10px] text-zinc-500 mt-1">
                                                    Bar, Line, Pie, Map, or Process (PNG/JPG)
                                                </p>
                                            </>
                                        )}
                                    </div>

                                    {/* Prompt Textarea */}
                                    <div className="md:col-span-2 relative">
                                        <textarea
                                            value={promptInput}
                                            onChange={(e) => setPromptInput(e.target.value)}
                                            placeholder={
                                                taskType.includes('task1')
                                                    ? "Enter Cambridge Task 1 instructions (e.g., 'The chart below gives information about... Summarise the information by selecting and reporting the main features, and make comparisons where relevant.')"
                                                    : "Enter full Task 2 essay prompt (e.g., 'Some people think that universities should provide graduates with knowledge and skills needed in the workplace. Others think that the true function of a university should be to provide knowledge for its own sake...')"
                                            }
                                            className="study-glass-well w-full h-full min-h-[170px] p-4 text-xs sm:text-sm font-mono text-zinc-100 placeholder:text-zinc-500 rounded-[16px] resize-none focus:outline-none focus:border-amber-500/45 leading-relaxed study-scrollbar"
                                        />
                                    </div>
                                </div>

                                {/* Action Synthesizer Button */}
                                <motion.button
                                    type="button"
                                    whileTap={{ scale: 0.985 }}
                                    transition={STUDY_SPRING}
                                    onClick={handleRunGenerate}
                                    disabled={isGenerating || (!promptInput.trim() && !uploadedImageBase64)}
                                    className={`w-full py-3.5 px-6 rounded-[14px] font-bold text-sm text-[#090A0E] bg-[#FAFAFA] hover:bg-white disabled:opacity-40 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-2 shadow-sm cursor-pointer ${
                                        isGenerating ? 'study-thinking-shimmer' : ''
                                    }`}
                                >
                                    {isGenerating ? (
                                        <>
                                            <RefreshCw className="w-4 h-4 animate-spin text-[#090A0E]" strokeWidth={2} />
                                            <span>Synthesizing Band 9 Blueprint &amp; Syntactic Annotations...</span>
                                        </>
                                    ) : (
                                        <>
                                            <Sparkles className="w-4 h-4 text-amber-600" strokeWidth={2} />
                                            <span>Synthesize Band 9 Benchmark Model Answer</span>
                                        </>
                                    )}
                                </motion.button>
                            </StudyGlassCard>

                            {/* Synthesized Band 9 Model Output */}
                            <AnimatePresence>
                                {modelResult && (
                                    <motion.div
                                        initial={{ opacity: 0, y: 10 }}
                                        animate={{ opacity: 1, y: 0 }}
                                        exit={{ opacity: 0, y: -8 }}
                                        transition={STUDY_SPRING}
                                        className="space-y-6"
                                    >
                                        <StudyGlassCard className="p-6 space-y-6">
                                            <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-white/[0.08] gap-3">
                                                <div className="flex items-center gap-3">
                                                    <StudySquircle tone="emerald" size="md">
                                                        <CheckCircle2 className="w-4 h-4" strokeWidth={1.75} />
                                                    </StudySquircle>
                                                    <div>
                                                        <h3 className="text-base font-bold text-white">
                                                            Official Band 9.0 Model Blueprint
                                                        </h3>
                                                        <p className="text-xs text-zinc-400 font-mono tabular-nums">
                                                            {modelResult.word_count} words · Fully aligned with Cambridge Descriptors
                                                        </p>
                                                    </div>
                                                </div>

                                                {/* Utilities: Copy, PDF, Practice */}
                                                <div className="flex flex-wrap items-center gap-2">
                                                    <motion.button
                                                        type="button"
                                                        whileTap={{ scale: 0.95 }}
                                                        transition={STUDY_SPRING}
                                                        onClick={() => {
                                                            handleCopyFullText(modelResult.full_text);
                                                            triggerCopyFeedback('model_full');
                                                        }}
                                                        className="study-glass-well hover:border-white/20 px-3 py-1.5 rounded-[10px] text-xs font-medium text-zinc-200 hover:text-white transition-colors flex items-center gap-1.5 cursor-pointer"
                                                    >
                                                        {copiedTag === 'model_full' ? (
                                                            <>
                                                                <Check className="w-3.5 h-3.5 text-emerald-400" strokeWidth={2.5} />
                                                                <span className="text-emerald-300">Copied</span>
                                                            </>
                                                        ) : (
                                                            <>
                                                                <Copy className="w-3.5 h-3.5 text-amber-400" strokeWidth={1.75} />
                                                                <span>Copy Answer</span>
                                                            </>
                                                        )}
                                                    </motion.button>
                                                    <button
                                                        type="button"
                                                        onClick={handleExportPDF}
                                                        className="study-glass-well hover:border-white/20 px-3 py-1.5 rounded-[10px] text-xs font-medium text-zinc-200 hover:text-white transition-colors flex items-center gap-1.5 cursor-pointer"
                                                    >
                                                        <Download className="w-3.5 h-3.5" strokeWidth={1.75} />
                                                        <span>Export PDF Study Sheet</span>
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={handlePracticeInExamRoom}
                                                        className="px-3.5 py-1.5 rounded-[10px] bg-[#FAFAFA] hover:bg-white text-xs font-semibold text-[#090A0E] transition-colors flex items-center gap-1.5 shadow-sm cursor-pointer"
                                                    >
                                                        <span>Practice in Exam Room</span>
                                                        <ArrowRight className="w-3.5 h-3.5" strokeWidth={2} />
                                                    </button>
                                                </div>
                                            </div>

                                            {/* Structured Paragraph Blueprint */}
                                            <div className="space-y-3.5">
                                                {modelResult.sections.map((section, idx) => {
                                                    const isOverview = section.highlight_type === 'overview';
                                                    const isThesis = section.highlight_type === 'thesis';
                                                    return (
                                                        <div
                                                            key={idx}
                                                            className={`p-4 rounded-[14px] border transition-colors ${
                                                                isOverview
                                                                    ? 'bg-amber-500/[0.09] border-amber-500/35'
                                                                    : isThesis
                                                                      ? 'bg-sky-500/[0.08] border-sky-500/30'
                                                                      : 'study-glass-well'
                                                            }`}
                                                        >
                                                            <div className="flex items-center justify-between mb-2">
                                                                <span
                                                                    className={`text-[11px] font-mono uppercase font-bold tracking-wider ${
                                                                        isOverview
                                                                            ? 'text-amber-300'
                                                                            : isThesis
                                                                              ? 'text-sky-300'
                                                                              : 'text-zinc-400'
                                                                    }`}
                                                                >
                                                                    {section.title}
                                                                </span>
                                                                <span className="text-[10px] text-zinc-500 font-mono tabular-nums">
                                                                    Paragraph {idx + 1}
                                                                </span>
                                                            </div>

                                                            <p className="text-sm text-zinc-100 leading-relaxed font-sans">
                                                                {section.text}
                                                            </p>

                                                            {section.examiner_notes && (
                                                                <div className="mt-3 pt-2.5 border-t border-white/[0.07] flex items-start gap-2 text-xs text-zinc-400">
                                                                    <span className="text-emerald-400 font-semibold text-[10px] uppercase font-mono mt-0.5 shrink-0">
                                                                        Examiner Note:
                                                                    </span>
                                                                    <span className="leading-snug">{section.examiner_notes}</span>
                                                                </div>
                                                            )}
                                                        </div>
                                                    );
                                                })}
                                            </div>

                                            {/* "Why This Scores Band 9" Syntactic Annotations */}
                                            <div className="study-glass-well p-5 rounded-[16px] space-y-4">
                                                <div className="flex items-center gap-2">
                                                    <ShieldCheck className="w-5 h-5 text-emerald-400" strokeWidth={1.75} />
                                                    <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-200">
                                                        Why This Scores Band 9: Syntactic Structures &amp; Discourse Markers
                                                    </h4>
                                                </div>
                                                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                                                    {modelResult.why_scores_band_9.map((item, idx) => (
                                                        <div
                                                            key={idx}
                                                            className="p-3.5 rounded-[14px] bg-white/[0.03] border border-white/[0.07] space-y-1.5"
                                                        >
                                                            <span className="text-[10px] font-mono uppercase font-bold text-amber-300">
                                                                {item.feature}
                                                            </span>
                                                            <p className="text-xs font-mono text-zinc-100 italic">
                                                                &ldquo;{item.example}&rdquo;
                                                            </p>
                                                            <p className="text-[11px] text-zinc-400 leading-relaxed">
                                                                {item.explanation}
                                                            </p>
                                                        </div>
                                                    ))}
                                                </div>
                                            </div>

                                            {/* Key Collocations Bar */}
                                            <div className="study-glass-well p-4 rounded-[14px] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                                <div className="space-y-1.5">
                                                    <p className="text-[10px] font-mono uppercase text-zinc-400 font-semibold">
                                                        High-Yield Academic Collocations Deployed
                                                    </p>
                                                    <div className="flex flex-wrap gap-2 pt-0.5">
                                                        {modelResult.key_collocations.map((c, i) => (
                                                            <span
                                                                key={i}
                                                                className="text-xs font-mono px-2.5 py-1 rounded-[8px] bg-amber-500/12 text-amber-200 border border-amber-500/25"
                                                            >
                                                                {c}
                                                            </span>
                                                        ))}
                                                    </div>
                                                </div>
                                                <motion.button
                                                    type="button"
                                                    whileTap={{ scale: 0.94 }}
                                                    transition={STUDY_SPRING}
                                                    onClick={() => {
                                                        handleCopyCollocations(modelResult.key_collocations);
                                                        triggerCopyFeedback('model_colls');
                                                    }}
                                                    className="text-xs font-semibold text-amber-400 hover:text-amber-300 self-start sm:self-auto shrink-0 inline-flex items-center gap-1.5 cursor-pointer"
                                                >
                                                    {copiedTag === 'model_colls' ? (
                                                        <>
                                                            <Check className="w-3.5 h-3.5 text-emerald-400" strokeWidth={2.5} />
                                                            <span className="text-emerald-300">Copied</span>
                                                        </>
                                                    ) : (
                                                        <>
                                                            <Copy className="w-3.5 h-3.5" strokeWidth={1.75} />
                                                            <span>Copy All Collocations</span>
                                                        </>
                                                    )}
                                                </motion.button>
                                            </div>
                                        </StudyGlassCard>
                                    </motion.div>
                                )}
                            </AnimatePresence>
                        </motion.div>
                    )}
                </AnimatePresence>
            </div>

            {/* Rewriter History Modal */}
            <AIRewriterHistoryModal
                isOpen={showHistoryModal}
                onClose={() => setShowHistoryModal(false)}
                onSelectRewrite={handleLoadFromHistory}
            />
        </div>
    );
};

export default AIRewriterView;
