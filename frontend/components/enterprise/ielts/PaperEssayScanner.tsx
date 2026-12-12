import React, { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { supabase } from '@/lib/supabaseClient';
import { API_BASE_URL, parseApiError } from '@/src/config/api';
import { getActiveWorkspaceTag, getWorkspaceHeaders } from '@/workspaceContext';
import { uploadHandwrittenEssay } from '@/lib/telemetryEgress';
import { evaluateWritingText } from './ieltsShared';

type Stage = 'idle' | 'scanning' | 'done';

export interface PaperEssayScannerProps {
    defaultTaskType?: 'task1' | 'task2';
    contextLabel?: string;
    onClose?: () => void;
}

const PARAGRAPH_RE = /\n\s*\n/g;

const QR_PATTERN = [
    '1111111010001111111',
    '1000001011101000001',
    '1011101000101011101',
    '1011101110101011101',
    '1011101001101011101',
    '1000001010101000001',
    '1111111010101111111',
    '0000000011100000000',
    '1101011100011010111',
    '0100010011101000101',
    '1110101110010111010',
    '0001110011010011100',
    '1010011101001010011',
    '1101100010110110110',
    '0010011010101001001',
    '1111111010101111111',
    '1000001011101000001',
    '1011101000101011101',
    '1011101110101011101',
    '1011101001101011101',
    '1000001010101000001',
    '1111111010101111111',
];

const PaperEssayScanner: React.FC<PaperEssayScannerProps> = ({
    defaultTaskType = 'task2',
    contextLabel,
    onClose,
}) => {
    const [taskType, setTaskType] = useState<'task1' | 'task2'>(defaultTaskType);
    const [customPrompt, setCustomPrompt] = useState('');
    const [stage, setStage] = useState<Stage>('idle');
    const [imageSrc, setImageSrc] = useState<string | null>(null);
    const [imageBase64, setImageBase64] = useState<string | null>(null);
    const [selectedFile, setSelectedFile] = useState<File | null>(null);
    const [ocrText, setOcrText] = useState('');
    const [zoom, setZoom] = useState(1);
    const [rotate, setRotate] = useState(0);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [submitted, setSubmitted] = useState(false);
    const [gradedBand, setGradedBand] = useState<number | null>(null);
    const [gradedSummary, setGradedSummary] = useState<string | null>(null);
    const [gradedCitations, setGradedCitations] = useState<any[]>([]);
    const [dragOver, setDragOver] = useState(false);

    // Live camera state
    const [cameraOpen, setCameraOpen] = useState(false);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const cameraInputRef = useRef<HTMLInputElement>(null);
    const videoRef = useRef<HTMLVideoElement>(null);
    const streamRef = useRef<MediaStream | null>(null);

    const wordTarget = taskType === 'task1' ? 150 : 250;
    const wordCount = ocrText.trim() ? ocrText.trim().split(/\s+/).length : 0;
    const paragraphCount = ocrText.trim() ? ocrText.trim().split(PARAGRAPH_RE).filter(Boolean).length : 0;

    const stopCamera = () => {
        if (streamRef.current) {
            streamRef.current.getTracks().forEach((track) => track.stop());
            streamRef.current = null;
        }
        setCameraOpen(false);
    };

    useEffect(() => {
        return () => {
            if (streamRef.current) {
                streamRef.current.getTracks().forEach((track) => track.stop());
                streamRef.current = null;
            }
        };
    }, []);

    useEffect(() => {
        if (cameraOpen && videoRef.current && streamRef.current) {
            videoRef.current.srcObject = streamRef.current;
            videoRef.current.play().catch(() => {});
        }
    }, [cameraOpen]);

    const runVisionOCR = async (
        base64DataUrl: string,
        previewUrl: string | null,
        fileObj: File | null,
    ) => {
        setImageSrc(previewUrl);
        setImageBase64(base64DataUrl);
        setSelectedFile(fileObj);
        setOcrText('');
        setSubmitted(false);
        setGradedBand(null);
        setGradedSummary(null);
        setGradedCitations([]);
        setStage('scanning');

        const loadingId = toast.loading('Scanning image via Gemini Vision OCR...');
        try {
            const { data: { session } } = await supabase.auth.getSession();
            const token = session?.access_token;

            const wsTag = getActiveWorkspaceTag();
            const res = await fetch(`${API_BASE_URL}/api/ielts/writing/ocr-transcribe`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    ...getWorkspaceHeaders(),
                    ...(token ? { Authorization: `Bearer ${token}` } : {}),
                },
                body: JSON.stringify({
                    image_base64: base64DataUrl,
                    task_type: taskType,
                    org_id: wsTag.org_id,
                    workspace_scope: wsTag.workspace_scope,
                }),
            });

            if (!res.ok) {
                const parsed = await parseApiError(res, 'OCR service failed');
                throw new Error(parsed.message);
            }

            const data = await res.json();
            const transcribed = (data.transcribed_text || '').trim();
            if (!transcribed) {
                throw new Error('No readable text detected in the uploaded image.');
            }

            const detectedWords = data.detected_word_count ?? transcribed.split(/\s+/).filter(Boolean).length;
            setOcrText(transcribed);
            setStage('done');
            toast.dismiss(loadingId);
            toast.success(`OCR Complete: Transcribed ${detectedWords} words.`);
        } catch (err: any) {
            toast.dismiss(loadingId);
            toast.error(err?.message || 'Gemini Vision OCR failed. Please try a clearer image.');
            setStage('idle');
        }
    };

    const handleFile = (file: File | undefined) => {
        if (!file) return;
        const previewUrl = file.type.startsWith('image/') ? URL.createObjectURL(file) : null;
        const reader = new FileReader();
        reader.onload = () => {
            const b64 = reader.result as string;
            if (!b64) {
                toast.error('Failed to read file bytes.');
                return;
            }
            void runVisionOCR(b64, previewUrl, file);
        };
        reader.onerror = () => {
            toast.error('Could not read the selected file.');
        };
        reader.readAsDataURL(file);
    };

    const handleDrop = (e: React.DragEvent) => {
        e.preventDefault();
        setDragOver(false);
        const file = e.dataTransfer.files?.[0];
        handleFile(file);
    };

    const handleCameraCaptureClick = async () => {
        if (typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
            try {
                const stream = await navigator.mediaDevices.getUserMedia({
                    video: { facingMode: 'environment' },
                    audio: false,
                });
                streamRef.current = stream;
                setCameraOpen(true);
                return;
            } catch {
                // Fall back to native camera/image picker input
            }
        }
        cameraInputRef.current?.click();
    };

    const captureCameraFrame = () => {
        const video = videoRef.current;
        if (!video) return;
        const width = video.videoWidth || 1280;
        const height = video.videoHeight || 720;
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
            toast.error('Could not initialize camera canvas.');
            return;
        }
        ctx.drawImage(video, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
        stopCamera();
        void runVisionOCR(dataUrl, dataUrl, null);
    };

    const rescan = () => {
        stopCamera();
        setStage('idle');
        setImageSrc(null);
        setImageBase64(null);
        setSelectedFile(null);
        setOcrText('');
        setSubmitted(false);
        setGradedBand(null);
        setGradedSummary(null);
        setGradedCitations([]);
        setZoom(1);
        setRotate(0);
    };

    const submit = async () => {
        const cleanedText = ocrText.trim();
        if (!cleanedText) {
            toast.error('No transcribed text available to grade or submit.');
            return;
        }

        setIsSubmitting(true);
        const promptTitle =
            customPrompt.trim() ||
            (taskType === 'task1'
                ? 'Custom Task 1 Visual/Report Submission'
                : 'Custom Task 2 Essay Submission');

        let realBand: number | null = null;
        let evalSummary: string | null = null;
        let citations: any[] = [];

        const gradingToast = toast.loading('Evaluating transcribed text with Gemini AI...');
        try {
            const { data: { session } } = await supabase.auth.getSession();
            const token = session?.access_token;

            const wsTag = getActiveWorkspaceTag();
            const evalBody =
                taskType === 'task1'
                    ? {
                        task1Prompt: promptTitle,
                        task1Response: cleanedText,
                        moduleType: 'academic',
                        taskType: 'task_1',
                        task1MinWords: 150,
                        task2MinWords: 250,
                        org_id: wsTag.org_id,
                        workspace_scope: wsTag.workspace_scope,
                    }
                    : {
                        task2Prompt: promptTitle,
                        task2Response: cleanedText,
                        moduleType: 'academic',
                        taskType: 'task_2',
                        task1MinWords: 150,
                        task2MinWords: 250,
                        org_id: wsTag.org_id,
                        workspace_scope: wsTag.workspace_scope,
                    };

            if (token) {
                const res = await fetch(`${API_BASE_URL}/api/ielts/evaluate`, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        ...getWorkspaceHeaders(),
                        Authorization: `Bearer ${token}`,
                    },
                    body: JSON.stringify(evalBody),
                });

                if (res.ok) {
                    const evalData = await res.json();
                    const taskPayload = taskType === 'task1' ? evalData.task1 : evalData.task2;
                    realBand = Number(evalData.overallBand ?? taskPayload?.band);
                    evalSummary = taskPayload?.summary || null;
                    citations = Array.isArray(taskPayload?.textbook_citations)
                        ? taskPayload.textbook_citations
                        : (Array.isArray(evalData.textbook_citations) ? evalData.textbook_citations : []);
                } else {
                    const parsed = await parseApiError(res, 'Evaluation failed');
                    if (res.status === 402 || res.status === 403 || res.status === 429 || res.status === 503 || res.status === 401) {
                        toast.error(parsed.message);
                        setIsSubmitting(false);
                        return;
                    }
                }
            }

            if (realBand === null || Number.isNaN(realBand)) {
                realBand = evaluateWritingText(cleanedText).band;
                evalSummary = 'Evaluated with local Cambridge rubric (sign in for live Gemini grading).';
            }

            setGradedBand(realBand);
            setGradedSummary(evalSummary);
            setGradedCitations(citations);

            await uploadHandwrittenEssay({
                imageBlobOrFile: selectedFile || imageBase64 || imageSrc || '',
                promptTitle,
                ocrExtractedText: cleanedText,
                aiBandScore: realBand,
                studentName: session?.user?.user_metadata?.full_name || session?.user?.email || 'Candidate Scholar',
                userId: session?.user?.id,
            });

            toast.dismiss(gradingToast);
            toast.success(`Graded Band ${realBand.toFixed(1)} & queued for Teacher Evaluation.`);
            setSubmitted(true);
        } catch (err) {
            toast.dismiss(gradingToast);
            const fallbackBand = evaluateWritingText(cleanedText).band;
            setGradedBand(fallbackBand);
            setSubmitted(true);
            toast.error('Saved locally; server evaluation could not be reached.');
            console.warn('[Telemetry] Error evaluating/uploading handwritten essay:', err);
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <div className="h-full w-full overflow-y-auto bg-neutral-950 text-neutral-200 p-5 custom-scrollbar">
            {/* Mode Toggle Header */}
            <div className="flex items-center justify-between gap-3 mb-5 flex-wrap">
                <div>
                    <h2 className="text-lg font-bold text-white flex items-center gap-2">
                        <span className="text-cyan-400">📷</span> Paper Essay Capture &amp; OCR Scan
                    </h2>
                    <p className="text-[11px] font-mono text-neutral-500 mt-0.5">
                        {contextLabel || 'MODULE · GEMINI_VISION_OCR_INGESTION'}
                    </p>
                </div>
                <div className="flex items-center gap-2">
                    <span className="flex items-center gap-1.5 text-[11px] font-mono px-3 py-1.5 rounded-md bg-emerald-500/10 border border-emerald-500/30 text-emerald-300">
                        <span className="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)] animate-pulse" />
                        GEMINI OCR ONLINE
                    </span>
                    {onClose && (
                        <button
                            onClick={() => {
                                stopCamera();
                                onClose();
                            }}
                            className="px-3 py-1.5 rounded-md bg-neutral-900 border border-neutral-700 text-neutral-300 hover:text-white text-xs font-semibold transition-colors"
                        >
                            Close
                        </button>
                    )}
                </div>
            </div>

            {/* Task & Optional Prompt Selector */}
            <div className="rounded-2xl bg-[#050505] border border-neutral-800 p-4 mb-5 grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
                <div className="md:col-span-4 flex items-center gap-2">
                    {(['task2', 'task1'] as const).map((t) => (
                        <button
                            key={t}
                            type="button"
                            onClick={() => setTaskType(t)}
                            className={`flex-1 px-3 py-2 rounded-lg text-xs font-mono border transition-colors ${
                                taskType === t
                                    ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-300 font-semibold'
                                    : 'border-neutral-800 bg-[#0a0a0a] text-neutral-400 hover:border-neutral-600'
                            }`}
                        >
                            {t === 'task1' ? 'Task 1 (150+ words)' : 'Task 2 (250+ words)'}
                        </button>
                    ))}
                </div>
                <div className="md:col-span-8">
                    <input
                        type="text"
                        value={customPrompt}
                        onChange={(e) => setCustomPrompt(e.target.value)}
                        placeholder="Optional: Paste your IELTS question prompt for targeted grading..."
                        className="w-full px-3 py-2 rounded-lg bg-neutral-900 border border-neutral-800 text-xs text-neutral-200 placeholder-neutral-500 focus:outline-none focus:border-emerald-500/60"
                    />
                </div>
            </div>

            {/* 1. Dual-Input Capture Selector */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-5">
                {/* Mode A: Live Camera Capture */}
                <div className="rounded-2xl bg-[#050505] border border-neutral-800 p-5 relative overflow-hidden">
                    <p className="text-[10px] uppercase tracking-widest text-neutral-500 font-semibold mb-3">Mode A · Live Camera Capture</p>

                    {cameraOpen ? (
                        <div className="space-y-3">
                            <div className="relative w-full h-48 rounded-lg border border-cyan-500/40 bg-black overflow-hidden">
                                <video
                                    ref={videoRef}
                                    autoPlay
                                    playsInline
                                    muted
                                    className="w-full h-full object-cover"
                                />
                            </div>
                            <div className="flex gap-2">
                                <button
                                    type="button"
                                    onClick={captureCameraFrame}
                                    className="flex-1 py-2.5 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-500 transition-all"
                                >
                                    📸 Capture &amp; Scan OCR
                                </button>
                                <button
                                    type="button"
                                    onClick={stopCamera}
                                    className="px-4 py-2.5 rounded-lg bg-neutral-800 border border-neutral-700 text-neutral-300 text-sm font-semibold hover:text-white transition-all"
                                >
                                    Cancel
                                </button>
                            </div>
                        </div>
                    ) : (
                        <>
                            <div className="relative w-36 h-36 mx-auto mb-4 rounded-lg border border-neutral-800 bg-neutral-900 flex items-center justify-center">
                                <div
                                    className="grid gap-px"
                                    style={{ gridTemplateColumns: `repeat(${QR_PATTERN[0].length}, 1fr)`, width: 120, height: 120 }}
                                >
                                    {QR_PATTERN.flatMap((row, r) =>
                                        row.split('').map((cell, c) => (
                                            <div key={`${r}-${c}`} className={cell === '1' ? 'bg-white' : 'bg-transparent'} />
                                        ))
                                    )}
                                </div>
                                {(['left-1 top-1 border-l-2 border-t-2', 'right-1 top-1 border-r-2 border-t-2', 'left-1 bottom-1 border-l-2 border-b-2', 'right-1 bottom-1 border-r-2 border-b-2'] as const).map((pos) => (
                                    <span key={pos} className={`absolute ${pos} w-4 h-4 border-cyan-400/70`} />
                                ))}
                                <div className="absolute inset-x-2 top-0 h-px bg-cyan-400/60 shadow-[0_0_10px_rgba(34,211,238,0.8)] animate-pulse" />
                            </div>
                            <p className="text-xs text-neutral-400 text-center leading-relaxed mb-4">
                                Capture your handwritten sheet or printed question with your camera for instant Gemini Vision transcription.
                            </p>
                            <div className="flex items-center justify-center gap-2 mb-4">
                                <span className="flex items-center gap-1.5 text-[11px] font-mono px-3 py-1.5 rounded-md bg-emerald-500/10 border border-emerald-500/30 text-emerald-300">
                                    🟢 Vision OCR Ready
                                </span>
                            </div>
                            <button
                                type="button"
                                onClick={handleCameraCaptureClick}
                                className="w-full py-2.5 rounded-lg bg-cyan-500/10 border border-cyan-500/40 text-cyan-300 text-sm font-semibold hover:bg-cyan-500/20 transition-all"
                            >
                                📷 Capture Photo for Live OCR
                            </button>
                            <input
                                ref={cameraInputRef}
                                type="file"
                                accept="image/*"
                                capture="environment"
                                className="hidden"
                                onChange={(e) => handleFile(e.target.files?.[0] ?? undefined)}
                            />
                        </>
                    )}
                </div>

                {/* Mode B: Desktop Dropzone */}
                <div className="rounded-2xl bg-[#050505] border border-neutral-800 p-5 flex flex-col">
                    <p className="text-[10px] uppercase tracking-widest text-neutral-500 font-semibold mb-3">Mode B · Desktop Image / PDF Upload</p>
                    <div
                        onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
                        onDragLeave={() => setDragOver(false)}
                        onDrop={handleDrop}
                        onClick={() => fileInputRef.current?.click()}
                        className={`flex-1 min-h-[190px] flex flex-col items-center justify-center rounded-xl border-2 border-dashed cursor-pointer transition-colors text-center px-4 ${
                            dragOver ? 'border-emerald-500 bg-emerald-500/5' : 'border-neutral-700 bg-[#050505] hover:border-emerald-500'
                        }`}
                    >
                        <p className="text-3xl mb-2 opacity-60">📄</p>
                        <p className="text-sm text-neutral-300">Drag &amp; drop your handwritten paper or prompt image here</p>
                        <p className="text-[11px] font-mono text-neutral-500 mt-2">
                            PDF, PNG, JPG, WEBP (Processed via live Gemini Vision OCR)
                        </p>
                        <button
                            type="button"
                            className="mt-4 px-4 py-2 rounded-lg bg-neutral-800 border border-neutral-700 text-neutral-200 text-xs font-semibold hover:border-emerald-500 transition-colors"
                        >
                            📁 Browse Handwritten Essay Image
                        </button>
                        <input
                            ref={fileInputRef}
                            type="file"
                            accept=".pdf,.png,.jpg,.jpeg,.webp,image/*"
                            className="hidden"
                            onChange={(e) => handleFile(e.target.files?.[0] ?? undefined)}
                        />
                    </div>
                </div>
            </div>

            {/* 2. OCR Processing & Transcription Canvas */}
            {stage !== 'idle' && (
                <div className="rounded-2xl bg-[#050505] border border-neutral-800 p-5 mb-5">
                    <div className="flex items-center justify-between mb-4">
                        <p className="text-[10px] uppercase tracking-widest text-neutral-500 font-semibold">OCR Ingestion Canvas</p>
                        {stage === 'scanning' && (
                            <span className="flex items-center gap-2 text-[11px] font-mono text-cyan-300">
                                <span className="w-2 h-2 rounded-full bg-cyan-400 animate-ping" />
                                Transcribing via Gemini Vision OCR…
                            </span>
                        )}
                    </div>

                    {stage === 'scanning' ? (
                        <div className="relative h-64 rounded-xl bg-neutral-900 border border-neutral-800 overflow-hidden flex items-center justify-center">
                            <div className="text-neutral-400 font-mono text-sm">Running multimodal Vision OCR on your upload…</div>
                            <div className="absolute inset-x-0 h-0.5 bg-emerald-400/80 shadow-[0_0_16px_rgba(52,211,153,0.9)] animate-[scanline_1.5s_ease-in-out_infinite]" />
                            <style>{`@keyframes scanline {0%{top:8%}50%{top:92%}100%{top:8%}}`}</style>
                        </div>
                    ) : (
                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                            {/* Left: captured sheet preview */}
                            <div className="rounded-xl bg-neutral-900 border border-neutral-800 p-4">
                                <div className="flex items-center justify-between mb-3">
                                    <p className="text-[11px] font-mono text-neutral-400">Captured Sheet</p>
                                    <div className="flex items-center gap-1">
                                        <button type="button" onClick={() => setZoom((z) => Math.max(0.5, +(z - 0.1).toFixed(2)))} className="w-7 h-7 rounded bg-neutral-800 border border-neutral-700 text-neutral-300 hover:border-emerald-500 transition-colors">−</button>
                                        <button type="button" onClick={() => setZoom((z) => Math.min(2, +(z + 0.1).toFixed(2)))} className="w-7 h-7 rounded bg-neutral-800 border border-neutral-700 text-neutral-300 hover:border-emerald-500 transition-colors">+</button>
                                        <button type="button" onClick={() => setRotate((r) => r + 90)} className="w-7 h-7 rounded bg-neutral-800 border border-neutral-700 text-neutral-300 hover:border-emerald-500 transition-colors">⟳</button>
                                    </div>
                                </div>
                                <div className="h-72 rounded-lg bg-neutral-950 border border-neutral-800 overflow-hidden flex items-center justify-center">
                                    {imageSrc ? (
                                        <img
                                            src={imageSrc}
                                            alt="Captured handwritten paper"
                                            className="max-w-full max-h-full object-contain transition-transform"
                                            style={{ transform: `scale(${zoom}) rotate(${rotate}deg)` }}
                                        />
                                    ) : (
                                        <div className="text-center text-xs font-mono text-neutral-400 p-4">
                                            <p className="text-2xl mb-2">📄</p>
                                            <p>{selectedFile?.name || 'Document transcribed via Gemini Vision'}</p>
                                        </div>
                                    )}
                                </div>
                            </div>

                            {/* Right: OCR transcription editor */}
                            <div className="rounded-xl bg-neutral-900 border border-neutral-800 p-4 flex flex-col">
                                <p className="text-[11px] font-mono text-neutral-400 mb-3">AI OCR Transcription Editor</p>
                                <textarea
                                    value={ocrText}
                                    onChange={(e) => setOcrText(e.target.value)}
                                    spellCheck={false}
                                    className="flex-1 min-h-[260px] w-full bg-neutral-900 border border-neutral-800 rounded-lg p-3 text-[13px] font-mono leading-relaxed text-emerald-100 focus:outline-none focus:border-emerald-500/60 resize-none custom-scrollbar"
                                />
                            </div>
                        </div>
                    )}
                </div>
            )}

            {/* 3. Validation & Ingestion Control Bar */}
            {stage === 'done' && (
                <div className="rounded-2xl bg-[#050505] border border-neutral-800 p-5">
                    <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
                        <div className="flex flex-wrap items-center gap-3">
                            <span className="flex items-center gap-1.5 text-[11px] font-mono px-3 py-1.5 rounded-md bg-emerald-500/10 border border-emerald-500/30 text-emerald-300">
                                ✓ Live Gemini Vision Transcription
                            </span>
                            <span className="flex items-center gap-1.5 text-[11px] font-mono px-3 py-1.5 rounded-md bg-neutral-900 border border-neutral-800 text-neutral-300">
                                🔢 {wordCount} Words
                                {wordCount >= wordTarget && (
                                    <span className="text-emerald-400 font-semibold"> · ✓ Minimum Met ({wordTarget}+)</span>
                                )}
                            </span>
                            <span className="flex items-center gap-1.5 text-[11px] font-mono px-3 py-1.5 rounded-md bg-neutral-900 border border-neutral-800 text-neutral-300">
                                📑 {paragraphCount} Paragraphs
                            </span>
                        </div>

                        <div className="flex items-center gap-2">
                            <button
                                type="button"
                                onClick={rescan}
                                className="px-4 py-2 rounded-lg bg-neutral-800 border border-neutral-700 text-neutral-200 text-sm font-semibold hover:border-cyan-500 transition-colors"
                            >
                                🔄 Re-scan Page
                            </button>
                            <button
                                type="button"
                                onClick={submit}
                                disabled={submitted || isSubmitting}
                                className="px-4 py-2 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-500 disabled:opacity-50 disabled:cursor-not-allowed transition-colors shadow-[0_0_15px_rgba(16,185,129,0.35)]"
                            >
                                {isSubmitting ? '⏳ Grading...' : submitted ? `✓ Graded (Band ${gradedBand?.toFixed(1) ?? '—'})` : '🚀 Grade with AI & Submit'}
                            </button>
                        </div>
                    </div>

                    {submitted && (
                        <div className="mt-4 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-[12px] font-mono text-emerald-300 space-y-2">
                            <div className="flex items-center justify-between flex-wrap gap-2">
                                <span>✓ Graded Band {gradedBand?.toFixed(1) ?? '—'} &amp; queued for Teacher Evaluation.</span>
                            </div>
                            {gradedSummary && (
                                <p className="text-neutral-200 font-sans text-xs">{gradedSummary}</p>
                            )}
                            {gradedCitations.length > 0 && (
                                <div className="pt-2 border-t border-emerald-500/20 space-y-1">
                                    <p className="text-[10px] uppercase tracking-wider text-amber-300 font-bold">Textbook References Matched:</p>
                                    {gradedCitations.slice(0, 2).map((cit, idx) => (
                                        <p key={cit.id || idx} className="text-[11px] text-neutral-200 font-sans">
                                            • <span className="text-amber-300 font-semibold">{cit.book_title} ({cit.chapter}, p.{cit.page})</span>: {cit.exact_excerpt}
                                        </p>
                                    ))}
                                </div>
                            )}
                        </div>
                    )}
                </div>
            )}

            <style>{`
                .custom-scrollbar::-webkit-scrollbar { width: 8px; height: 8px; }
                .custom-scrollbar::-webkit-scrollbar-track { background: transparent; }
                .custom-scrollbar::-webkit-scrollbar-thumb { background-color: #333; border-radius: 4px; }
                .custom-scrollbar::-webkit-scrollbar-thumb:hover { background-color: #555; }
            `}</style>
        </div>
    );
};

export default PaperEssayScanner;
