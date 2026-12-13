import React, { useRef, useEffect, useState, useMemo, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ArrowUp,
  Mic,
  Plus,
  Square,
  X,
  SlidersHorizontal,
  ChevronDown,
  Upload,
  Image as ImageIcon,
  Camera,
  FolderOpen,
  BookOpen,
  Scale,
  MessageCircle,
  Zap,
  Presentation,
  Sparkles,
  FileText,
  Check,
  Cpu,
} from 'lucide-react';
import { DORMANT_NAV_ENABLED } from '../dormantNav';
import type { ChatAttachment } from '@/context/RayanChatContext';
import type { WritingTaskType } from '@/services/chatbotService';
import { AudioWaveformPill } from './LiquidGlassPrimitives';
import './chatbotMotion.css';

export interface ComposerToolDef {
  name: string;
  description: string;
  badge?: string;
  icon: React.ReactNode;
}

export interface ModelOptionDef {
  id: string;
  label: string;
  pillLabel: string;
  subtitle: string;
  byokProvider?: 'gemini' | 'anthropic' | 'openai';
}

export const MODEL_OPTIONS: ModelOptionDef[] = [
  {
    id: 'auto',
    label: 'Auto (Smart Routing)',
    pillLabel: 'Auto · Stephen Pro',
    subtitle: 'Dynamically picks best model for IELTS criteria',
  },
  {
    id: 'gemini-2.5-pro',
    label: 'Gemini 2.5 Pro',
    pillLabel: 'Gemini 2.5 Pro',
    subtitle: 'Deep academic reasoning & rubric critique',
    byokProvider: 'gemini',
  },
  {
    id: 'gemini-2.5-flash',
    label: 'Gemini 2.5 Flash',
    pillLabel: 'Gemini 2.5 Flash',
    subtitle: 'Low-latency drills & rapid feedback',
    byokProvider: 'gemini',
  },
  {
    id: 'claude-3-7-sonnet',
    label: 'Claude 3.7 Sonnet (BYOK)',
    pillLabel: 'Claude 3.7 Sonnet',
    subtitle: 'Nuanced prose & structural refinement',
    byokProvider: 'anthropic',
  },
  {
    id: 'gpt-4o',
    label: 'GPT-4o (BYOK)',
    pillLabel: 'GPT-4o',
    subtitle: 'Multimodal dialogue & general synthesis',
    byokProvider: 'openai',
  },
];

const COMPOSER_TOOLS: ComposerToolDef[] = [
  {
    name: 'AI Rewriter',
    description: 'Rewrite pasted text or attached question paper to Band 8.5+',
    badge: 'Band 8.5+',
    icon: <Sparkles className="w-3.5 h-3.5 text-emerald-300" strokeWidth={1.75} />,
  },
  {
    name: 'Add Project',
    description: 'Draft or structure an academic research project',
    icon: <FolderOpen className="w-3.5 h-3.5" strokeWidth={1.75} />,
  },
  {
    name: 'Add Content',
    description: 'Generate study notes, flashcards, or vocabulary packs',
    icon: <Plus className="w-3.5 h-3.5" strokeWidth={1.75} />,
  },
  ...(!DORMANT_NAV_ENABLED
    ? [
        {
          name: 'Add Courses',
          description: 'Build a structured IELTS learning module',
          icon: <BookOpen className="w-3.5 h-3.5" strokeWidth={1.75} />,
        },
      ]
    : []),
  {
    name: 'Debate',
    description: 'Stress-test arguments for Task 2 & Speaking Part 3',
    icon: <Scale className="w-3.5 h-3.5" strokeWidth={1.75} />,
  },
  {
    name: 'Q&A',
    description: 'Direct examiner Q&A on rubrics and trap logic',
    icon: <MessageCircle className="w-3.5 h-3.5" strokeWidth={1.75} />,
  },
  {
    name: 'Instant describe',
    description: 'Analyze charts, graphs, or diagrams concisely',
    icon: <Zap className="w-3.5 h-3.5" strokeWidth={1.75} />,
  },
  {
    name: 'Presentation',
    description: 'Outline speaking or academic presentation slides',
    icon: <Presentation className="w-3.5 h-3.5" strokeWidth={1.75} />,
  },
];

const SETTINGS_STORAGE_KEY = 'stephen_ielts_dynasty_settings_v1';
const MAX_TEXT_EXTRACT_BYTES = 250 * 1024;

function readByokHints(): Partial<Record<'gemini' | 'anthropic' | 'openai', boolean>> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    const apiKeys = parsed?.ai?.apiKeys;
    const oauth = parsed?.ai?.oauthProviders;
    return {
      gemini: Boolean(apiKeys?.gemini?.hasKey || oauth?.google_oauth?.connected),
      anthropic: Boolean(apiKeys?.anthropic?.hasKey),
      openai: Boolean(apiKeys?.openai?.hasKey || oauth?.openai_oauth?.connected),
    };
  } catch {
    return {};
  }
}

function formatFileSize(bytes: number): string {
  if (!bytes || bytes < 1024) return `${Math.max(1, bytes)} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error || new Error('File read failed'));
    reader.readAsDataURL(file);
  });
}

function isPlainTextDocument(file: File): boolean {
  const lower = file.name.toLowerCase();
  return (
    file.type.startsWith('text/') ||
    lower.endsWith('.txt') ||
    lower.endsWith('.md') ||
    lower.endsWith('.csv')
  );
}

interface ChatbotComposerDockProps {
  value: string;
  onChange: (next: string) => void;
  onSubmit: () => void;
  onStop?: () => void;
  isLoading: boolean;
  isRecording: boolean;
  onToggleRecording: () => void;
  onStopRecording?: () => void;
  onQuickDiagnostic?: () => void;
  placeholder?: string;
  compact?: boolean;
  inputRef?: React.RefObject<HTMLTextAreaElement | null>;
  attachments?: ChatAttachment[];
  onAddAttachments?: (items: ChatAttachment[]) => void;
  onRemoveAttachment?: (id: string) => void;
  activeTool?: string | null;
  onSelectTool?: (toolName: string | null) => void;
  selectedModel?: string;
  onSelectModel?: (modelId: string) => void;
  onOpenCamera?: () => void;
  rewriterTaskType?: WritingTaskType;
  onChangeRewriterTaskType?: (taskType: WritingTaskType) => void;
  onRegisterPhotoPicker?: (trigger: () => void) => void;
}

type PopoverKind = 'plus' | 'tools' | 'model' | null;

export const ChatbotComposerDock: React.FC<ChatbotComposerDockProps> = ({
  value,
  onChange,
  onSubmit,
  onStop,
  isLoading,
  isRecording,
  onToggleRecording,
  onStopRecording,
  placeholder = 'Ask Stephen about IELTS Writing, Speaking, Reading, or scores...',
  compact = false,
  inputRef: externalRef,
  attachments = [],
  onAddAttachments,
  onRemoveAttachment,
  activeTool = null,
  onSelectTool,
  selectedModel = 'auto',
  onSelectModel,
  onOpenCamera,
  rewriterTaskType = 'task2',
  onChangeRewriterTaskType,
  onRegisterPhotoPicker,
}) => {
  const internalRef = useRef<HTMLTextAreaElement>(null);
  const textareaRef = externalRef || internalRef;
  const dockWrapperRef = useRef<HTMLDivElement>(null);
  const docInputRef = useRef<HTMLInputElement>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);

  const [openPopover, setOpenPopover] = useState<PopoverKind>(null);
  const byokHints = useMemo(() => readByokHints(), [openPopover]);

  useEffect(() => {
    onRegisterPhotoPicker?.(() => {
      photoInputRef.current?.click();
    });
  }, [onRegisterPhotoPicker]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const maxH = compact ? 104 : 168;
    el.style.height = `${Math.min(el.scrollHeight, maxH)}px`;
  }, [value, compact, textareaRef]);

  useEffect(() => {
    if (!openPopover) return;
    const handleOutside = (e: MouseEvent) => {
      if (dockWrapperRef.current && !dockWrapperRef.current.contains(e.target as Node)) {
        setOpenPopover(null);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenPopover(null);
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEscape);
    };
  }, [openPopover]);

  const processSelectedFiles = useCallback(
    async (fileList: FileList | null) => {
      if (!fileList || fileList.length === 0 || !onAddAttachments) return;
      const items: ChatAttachment[] = [];

      for (const file of Array.from(fileList)) {
        const isImage = file.type.startsWith('image/');
        try {
          if (isImage) {
            const dataUrl = await readFileAsDataUrl(file);
            items.push({
              id: crypto.randomUUID(),
              name: file.name,
              kind: 'image',
              mimeType: file.type || 'image/png',
              size: file.size,
              previewUrl: dataUrl,
              base64Data: dataUrl,
              source: 'upload',
            });
          } else {
            let textContent: string | undefined;
            if (isPlainTextDocument(file) && file.size <= MAX_TEXT_EXTRACT_BYTES) {
              try {
                textContent = await file.text();
              } catch {
                // ignore text extraction errors
              }
            }
            let base64Data: string | undefined;
            if (file.size <= 3 * 1024 * 1024) {
              try {
                base64Data = await readFileAsDataUrl(file);
              } catch {
                // ignore base64 read error
              }
            }
            items.push({
              id: crypto.randomUUID(),
              name: file.name,
              kind: 'document',
              mimeType: file.type || 'application/octet-stream',
              size: file.size,
              textContent,
              base64Data,
              source: 'upload',
            });
          }
        } catch {
          // ignore unreadable individual file
        }
      }

      if (items.length > 0) {
        onAddAttachments(items);
      }
    },
    [onAddAttachments]
  );

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (!isLoading && (value.trim().length > 0 || attachments.length > 0)) {
        setOpenPopover(null);
        onSubmit();
      }
    }
  };

  const canSend = (value.trim().length > 0 || attachments.length > 0) && !isLoading;
  const activeToolObj = useMemo(
    () => COMPOSER_TOOLS.find((t) => t.name === activeTool) || null,
    [activeTool]
  );
  const currentModelObj = useMemo(
    () => MODEL_OPTIONS.find((m) => m.id === selectedModel) || MODEL_OPTIONS[0],
    [selectedModel]
  );

  const effectivePlaceholder =
    activeTool === 'AI Rewriter'
      ? 'Paste your essay (25+ words) to rewrite, or enter prompt / attach a question paper...'
      : activeTool
      ? `Ask using ${activeTool}...`
      : placeholder;

  return (
    <div ref={dockWrapperRef} className="relative">
      {/* Hidden File Inputs */}
      <input
        ref={docInputRef}
        type="file"
        accept=".pdf,.txt,.doc,.docx,image/*"
        multiple
        className="hidden"
        onChange={async (e) => {
          await processSelectedFiles(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={photoInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={async (e) => {
          await processSelectedFiles(e.target.files);
          e.target.value = '';
        }}
      />

      {/* ════════════════════════════════════════════════════════════
          SIBLING FROSTED SPRING POPOVERS (NO NESTED BACKDROP-FILTER)
      ════════════════════════════════════════════════════════════ */}
      <AnimatePresence>
        {openPopover === 'plus' && (
          <motion.div
            initial={{ opacity: 0, y: 10, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 420, damping: 30 }}
            style={{ transformOrigin: 'bottom left' }}
            className="lg-popover absolute bottom-full left-0 mb-2.5 w-[256px] rounded-[20px] p-1.5 z-40 space-y-0.5"
          >
            <button
              type="button"
              onClick={() => {
                setOpenPopover(null);
                docInputRef.current?.click();
              }}
              className="chatbot-spring-btn w-full flex items-center gap-2.5 px-3 py-2.5 rounded-[14px] text-left hover:bg-white/[0.08] cursor-pointer"
            >
              <span className="w-7 h-7 rounded-[9px] lg-recessed flex items-center justify-center text-sky-300 shrink-0">
                <Upload className="w-3.5 h-3.5" strokeWidth={1.75} />
              </span>
              <div className="min-w-0">
                <div className="text-[12.5px] font-medium text-[#F4F4F5]">
                  Upload File / Document
                </div>
                <div className="text-[10.5px] text-[#9CA3AF] truncate">
                  PDF, TXT, DOCX, or image
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                setOpenPopover(null);
                photoInputRef.current?.click();
              }}
              className="chatbot-spring-btn w-full flex items-center gap-2.5 px-3 py-2.5 rounded-[14px] text-left hover:bg-white/[0.08] cursor-pointer"
            >
              <span className="w-7 h-7 rounded-[9px] lg-recessed flex items-center justify-center text-emerald-300 shrink-0">
                <ImageIcon className="w-3.5 h-3.5" strokeWidth={1.75} />
              </span>
              <div className="min-w-0">
                <div className="text-[12.5px] font-medium text-[#F4F4F5]">
                  Upload Photo / Essay Image
                </div>
                <div className="text-[10.5px] text-[#9CA3AF] truncate">
                  Question paper, chart, or diagram
                </div>
              </div>
            </button>

            {onOpenCamera && (
              <button
                type="button"
                onClick={() => {
                  setOpenPopover(null);
                  onOpenCamera();
                }}
                className="chatbot-spring-btn w-full flex items-center gap-2.5 px-3 py-2.5 rounded-[14px] text-left hover:bg-white/[0.08] cursor-pointer"
              >
                <span className="w-7 h-7 rounded-[9px] lg-recessed flex items-center justify-center text-amber-300 shrink-0">
                  <Camera className="w-3.5 h-3.5" strokeWidth={1.75} />
                </span>
                <div className="min-w-0">
                  <div className="text-[12.5px] font-medium text-[#F4F4F5]">Open Camera</div>
                  <div className="text-[10.5px] text-[#9CA3AF] truncate">
                    Capture live question paper
                  </div>
                </div>
              </button>
            )}
          </motion.div>
        )}

        {openPopover === 'tools' && (
          <motion.div
            initial={{ opacity: 0, y: 10, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 420, damping: 30 }}
            style={{ transformOrigin: 'bottom left' }}
            className="lg-popover absolute bottom-full left-0 sm:left-10 mb-2.5 w-[310px] max-w-[calc(100vw-32px)] rounded-[22px] p-2 z-40 max-h-[340px] overflow-y-auto chatbot-scroll space-y-1"
          >
            <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.07em] text-[#9CA3AF]/75">
              Stephen Intelligence Tools
            </div>
            {COMPOSER_TOOLS.map((tool) => {
              const isSelected = activeTool === tool.name;
              const isRewriter = tool.name === 'AI Rewriter';
              return (
                <button
                  key={tool.name}
                  type="button"
                  onClick={() => {
                    onSelectTool?.(isSelected ? null : tool.name);
                    setOpenPopover(null);
                    textareaRef.current?.focus();
                  }}
                  className={`chatbot-spring-btn w-full flex items-start gap-2.5 px-2.5 py-2 rounded-[14px] text-left cursor-pointer ${
                    isSelected
                      ? 'bg-emerald-400/[0.14] border border-emerald-300/[0.25]'
                      : isRewriter
                      ? 'bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.07]'
                      : 'hover:bg-white/[0.07] border border-transparent'
                  }`}
                >
                  <span className="w-7 h-7 rounded-[9px] lg-recessed flex items-center justify-center shrink-0 mt-0.5 text-[#D4D4D8]">
                    {tool.icon}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="text-[12.5px] font-semibold text-[#F4F4F5] truncate">
                        {tool.name}
                      </span>
                      {tool.badge && (
                        <span className="px-1.5 py-0.5 rounded-full text-[9.5px] font-semibold bg-emerald-400/[0.14] text-emerald-300 border border-emerald-300/[0.2] shrink-0">
                          {tool.badge}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-[#9CA3AF] leading-snug mt-0.5">
                      {tool.description}
                    </p>
                  </div>
                </button>
              );
            })}
          </motion.div>
        )}

        {openPopover === 'model' && (
          <motion.div
            initial={{ opacity: 0, y: 10, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 420, damping: 30 }}
            style={{ transformOrigin: 'bottom left' }}
            className="lg-popover absolute bottom-full left-0 sm:left-28 mb-2.5 w-[290px] max-w-[calc(100vw-32px)] rounded-[22px] p-2 z-40 space-y-1"
          >
            <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.07em] text-[#9CA3AF]/75">
              Model Routing
            </div>
            {MODEL_OPTIONS.map((opt) => {
              const isSelected = currentModelObj.id === opt.id;
              const hasLocalKey = opt.byokProvider ? Boolean(byokHints[opt.byokProvider]) : false;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    onSelectModel?.(opt.id);
                    setOpenPopover(null);
                  }}
                  className={`chatbot-spring-btn w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-[14px] text-left cursor-pointer ${
                    isSelected
                      ? 'bg-white/[0.1] border border-white/[0.14]'
                      : 'hover:bg-white/[0.07] border border-transparent'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-[12.5px] font-medium text-[#F4F4F5] truncate">
                        {opt.label}
                      </span>
                      {hasLocalKey && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9.5px] font-medium bg-emerald-400/15 text-emerald-300">
                          <span className="w-1 h-1 rounded-full bg-emerald-400" />
                          Ready
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-[#9CA3AF] truncate mt-0.5">{opt.subtitle}</p>
                  </div>
                  {isSelected && <Check className="w-3.5 h-3.5 text-emerald-300 shrink-0" />}
                </button>
              );
            })}
          </motion.div>
        )}
      </AnimatePresence>

      {/* ════════════════════════════════════════════════════════════
          MAIN COMPOSER SHELL (.lg-surface-elevated)
      ════════════════════════════════════════════════════════════ */}
      <div
        className={`lg-surface-elevated transition-all duration-200 ${
          compact ? 'rounded-[22px] p-2.5' : 'rounded-[26px] px-4 py-3'
        } focus-within:border-white/[0.16]`}
      >
        {/* TOP DYNAMIC ZONE: Active Tool Capsule & Attachment Preview Strip */}
        <AnimatePresence initial={false}>
          {(activeToolObj || attachments.length > 0) && (
            <motion.div
              initial={{ opacity: 0, height: 0, marginBottom: 0 }}
              animate={{ opacity: 1, height: 'auto', marginBottom: 8 }}
              exit={{ opacity: 0, height: 0, marginBottom: 0 }}
              transition={{ type: 'spring', stiffness: 400, damping: 32 }}
              className="overflow-hidden space-y-2"
            >
              {/* Active Tool Capsule Pill */}
              {activeToolObj && (
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div
                    className={`inline-flex items-center gap-2 px-3 py-1 rounded-full text-[11.5px] font-medium border ${
                      activeToolObj.name === 'AI Rewriter'
                        ? 'bg-emerald-400/[0.12] text-emerald-200 border-emerald-300/[0.24]'
                        : 'bg-white/[0.08] text-[#F4F4F5] border-white/[0.12]'
                    }`}
                  >
                    <span>
                      ✦ {activeToolObj.name} Active
                      {activeToolObj.name === 'AI Rewriter'
                        ? ' · Paste essay or snap question paper'
                        : ` · ${activeToolObj.description}`}
                    </span>
                    <button
                      type="button"
                      onClick={() => onSelectTool?.(null)}
                      className="p-0.5 rounded-full hover:bg-white/[0.14] text-current/80 hover:text-white cursor-pointer"
                      title="Exit active tool"
                      aria-label="Exit active tool"
                    >
                      <X className="w-3 h-3" strokeWidth={2.25} />
                    </button>
                  </div>

                  {activeToolObj.name === 'AI Rewriter' && onChangeRewriterTaskType && (
                    <div className="inline-flex items-center gap-0.5 p-0.5 rounded-full lg-recessed text-[10.5px]">
                      {(
                        [
                          { id: 'task2', label: 'Task 2' },
                          { id: 'academic_task1', label: 'Ac. T1' },
                          { id: 'gt_task1', label: 'GT T1' },
                        ] as const
                      ).map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => onChangeRewriterTaskType(t.id)}
                          className={`px-2 py-0.5 rounded-full font-medium transition-colors cursor-pointer ${
                            rewriterTaskType === t.id
                              ? 'bg-white/[0.14] text-[#F4F4F5]'
                              : 'text-[#9CA3AF] hover:text-[#F4F4F5]'
                          }`}
                        >
                          {t.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Attachment Preview Strip */}
              {attachments.length > 0 && (
                <div className="flex items-center gap-2 overflow-x-auto chatbot-scroll pb-1">
                  {attachments.map((att) =>
                    att.kind === 'image' && att.previewUrl ? (
                      <div
                        key={att.id}
                        className="relative group shrink-0 flex items-center gap-2 pr-2.5 pl-1 py-1 rounded-[16px] lg-recessed"
                      >
                        <img
                          src={att.previewUrl}
                          alt={att.name}
                          className="w-11 h-11 rounded-[12px] object-cover border border-white/[0.1]"
                        />
                        <div className="max-w-[130px] min-w-0">
                          <div className="text-[11.5px] font-medium text-[#F4F4F5] truncate">
                            {att.name}
                          </div>
                          <div className="text-[10px] text-[#9CA3AF]">
                            {att.source === 'camera' ? 'Camera' : formatFileSize(att.size)}
                          </div>
                        </div>
                        {onRemoveAttachment && (
                          <button
                            type="button"
                            onClick={() => onRemoveAttachment(att.id)}
                            className="p-1 rounded-full bg-white/[0.08] hover:bg-white/[0.18] text-[#D4D4D8] cursor-pointer"
                            title="Remove attachment"
                            aria-label={`Remove ${att.name}`}
                          >
                            <X className="w-3 h-3" strokeWidth={2} />
                          </button>
                        )}
                      </div>
                    ) : (
                      <div
                        key={att.id}
                        className="shrink-0 flex items-center gap-2 px-2.5 py-1.5 rounded-[14px] lg-recessed"
                      >
                        <span className="w-7 h-7 rounded-[9px] bg-white/[0.06] flex items-center justify-center text-sky-300 shrink-0">
                          <FileText className="w-3.5 h-3.5" strokeWidth={1.75} />
                        </span>
                        <div className="max-w-[150px] min-w-0">
                          <div className="text-[11.5px] font-medium text-[#F4F4F5] truncate">
                            {att.name}
                          </div>
                          <div className="text-[10px] text-[#9CA3AF]">
                            {formatFileSize(att.size)}
                            {att.textContent ? ' · Text ready' : ''}
                          </div>
                        </div>
                        {onRemoveAttachment && (
                          <button
                            type="button"
                            onClick={() => onRemoveAttachment(att.id)}
                            className="p-1 rounded-full hover:bg-white/[0.14] text-[#9CA3AF] hover:text-[#F4F4F5] cursor-pointer"
                            title="Remove attachment"
                            aria-label={`Remove ${att.name}`}
                          >
                            <X className="w-3 h-3" strokeWidth={2} />
                          </button>
                        )}
                      </div>
                    )
                  )}
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Multi-line Auto-Expanding Textarea */}
        <textarea
          ref={textareaRef}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={effectivePlaceholder}
          rows={1}
          className={`w-full bg-transparent border-none focus:outline-none resize-none text-[#F4F4F5] placeholder-[#9CA3AF]/60 leading-relaxed chatbot-scroll ${
            compact
              ? 'text-[13px] px-2 pt-1 pb-1.5 min-h-[36px]'
              : 'text-[15px] px-1 pt-1 pb-2 min-h-[40px]'
          }`}
        />

        {/* Bottom Controls Bar */}
        <div className="flex items-center justify-between gap-2 pt-1 flex-wrap sm:flex-nowrap">
          {/* BOTTOM-LEFT CONTROLS: +, Tools, Model Selector */}
          <div className="flex items-center gap-1.5 flex-wrap">
            {/* + Attachment Menu Button */}
            <button
              type="button"
              onClick={() => setOpenPopover((p) => (p === 'plus' ? null : 'plus'))}
              className={`chatbot-spring-btn inline-flex items-center justify-center rounded-full cursor-pointer ${
                compact ? 'w-8 h-8' : 'w-9 h-9'
              } ${
                openPopover === 'plus'
                  ? 'bg-white/[0.16] text-[#F4F4F5] border border-white/[0.2]'
                  : 'lg-recessed text-[#9CA3AF] hover:text-[#F4F4F5] hover:bg-white/[0.08]'
              }`}
              title="Add files, photos, or camera capture"
              aria-label="Add attachment"
              aria-expanded={openPopover === 'plus'}
            >
              <Plus
                className={`w-4 h-4 transition-transform duration-200 ${
                  openPopover === 'plus' ? 'rotate-45' : ''
                }`}
                strokeWidth={1.9}
              />
            </button>

            {/* Tools Dropdown Button */}
            <button
              type="button"
              onClick={() => setOpenPopover((p) => (p === 'tools' ? null : 'tools'))}
              className={`chatbot-spring-btn inline-flex items-center gap-1.5 rounded-full cursor-pointer ${
                compact ? 'px-2.5 py-1.5 text-[11px]' : 'px-3 py-1.5 text-[12px]'
              } ${
                activeTool || openPopover === 'tools'
                  ? 'bg-white/[0.12] text-[#F4F4F5] border border-white/[0.18]'
                  : 'lg-recessed text-[#9CA3AF] hover:text-[#F4F4F5] hover:bg-white/[0.08]'
              }`}
              title="Select Stephen AI tool"
              aria-expanded={openPopover === 'tools'}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span className="font-medium">Tools</span>
              <ChevronDown
                className={`w-3 h-3 opacity-70 transition-transform duration-200 ${
                  openPopover === 'tools' ? 'rotate-180' : ''
                }`}
                strokeWidth={1.75}
              />
            </button>

            {/* Model Selector Pill */}
            <button
              type="button"
              onClick={() => setOpenPopover((p) => (p === 'model' ? null : 'model'))}
              className={`chatbot-spring-btn inline-flex items-center gap-1.5 rounded-full cursor-pointer ${
                compact ? 'px-2.5 py-1.5 text-[11px]' : 'px-3 py-1.5 text-[12px]'
              } ${
                openPopover === 'model'
                  ? 'bg-white/[0.12] text-[#F4F4F5] border border-white/[0.18]'
                  : 'lg-recessed text-[#9CA3AF] hover:text-[#F4F4F5] hover:bg-white/[0.08]'
              }`}
              title="Choose AI routing model"
              aria-expanded={openPopover === 'model'}
            >
              <Cpu className="w-3.5 h-3.5 opacity-80 hidden sm:inline" strokeWidth={1.75} />
              <span className="font-medium truncate max-w-[130px] sm:max-w-[165px]">
                {currentModelObj.pillLabel}
              </span>
              <ChevronDown
                className={`w-3 h-3 opacity-70 transition-transform duration-200 ${
                  openPopover === 'model' ? 'rotate-180' : ''
                }`}
                strokeWidth={1.75}
              />
            </button>
          </div>

          {/* BOTTOM-RIGHT CONTROLS: Microphone / Waveform Pill + Send / Stop */}
          <div className="flex items-center gap-2 ml-auto">
            {isRecording ? (
              <motion.div
                layout
                initial={{ opacity: 0, scale: 0.92 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ type: 'spring', stiffness: 420, damping: 30 }}
              >
                <AudioWaveformPill
                  compact={true}
                  onStop={onStopRecording || onToggleRecording}
                />
              </motion.div>
            ) : (
              <button
                type="button"
                onClick={onToggleRecording}
                className={`chatbot-spring-btn inline-flex items-center justify-center rounded-full lg-recessed text-[#9CA3AF] hover:text-[#F4F4F5] hover:bg-white/[0.08] cursor-pointer ${
                  compact ? 'w-8 h-8' : 'w-9 h-9'
                }`}
                title="Start voice input"
                aria-label="Start voice input"
              >
                <Mic className="w-4 h-4" strokeWidth={1.75} />
              </button>
            )}

            {/* High-Contrast Send / Stop Button */}
            {isLoading && onStop ? (
              <button
                type="button"
                onClick={onStop}
                className={`chatbot-spring-btn inline-flex items-center justify-center rounded-full bg-white/[0.14] hover:bg-white/[0.22] border border-white/[0.14] text-[#F4F4F5] cursor-pointer shrink-0 ${
                  compact ? 'w-8 h-8' : 'w-9 h-9'
                }`}
                title="Stop generating"
                aria-label="Stop generating"
              >
                <Square className="w-3.5 h-3.5 fill-current" strokeWidth={1.75} />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setOpenPopover(null);
                  onSubmit();
                }}
                disabled={!canSend}
                className={`chatbot-spring-btn inline-flex items-center justify-center rounded-full shrink-0 ${
                  compact ? 'w-8 h-8' : 'w-9 h-9'
                } ${
                  canSend
                    ? 'bg-[#FAFAFA] text-[#090A0D] hover:bg-white shadow-[0_6px_18px_-4px_rgba(255,255,255,0.35)] cursor-pointer'
                    : 'lg-recessed text-[#9CA3AF]/45 cursor-not-allowed'
                }`}
                title="Send message"
                aria-label="Send message"
              >
                <ArrowUp className="w-4 h-4" strokeWidth={2.25} />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default ChatbotComposerDock;
