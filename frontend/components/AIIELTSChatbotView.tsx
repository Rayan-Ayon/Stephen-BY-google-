import React, { useState, useRef, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  PanelLeft,
  ChevronDown,
  SquarePen,
  ArrowDown,
  Copy,
  Check,
  RotateCcw,
  Volume2,
  VolumeX,
  GraduationCap,
  Search,
  Sparkles,
  ShieldCheck,
  Building2,
  BookOpen,
  FileText,
} from 'lucide-react';
import { supabase } from '@/supabaseClient';
import { applySupabaseWorkspaceFilter, useWorkspace } from '@/workspaceContext';
import { useRayanChat, type ChatAttachment } from '@/context/RayanChatContext';
import type { WritingTaskType } from '@/services/chatbotService';
import RayanMessageFormatter from './chat/RayanMessageFormatter';
import ChatbotThreadRail from './chatbot/ChatbotThreadRail';
import ChatbotBentoEmptyState from './chatbot/ChatbotBentoEmptyState';
import ChatbotComposerDock from './chatbot/ChatbotComposerDock';
import ChatbotCameraModal from './chatbot/ChatbotCameraModal';
import ChatbotRewriterCard from './chatbot/ChatbotRewriterCard';
import {
  SquircleIcon,
  ThinkingGlassPill,
  GlassErrorBanner,
  useVoiceInput,
} from './chatbot/LiquidGlassPrimitives';
import './chatbot/chatbotMotion.css';
import AIRewriterHistoryModal from './enterprise/writing/AIRewriterHistoryModal';
import SpeakingEvaluationCanvas from './enterprise/speaking/SpeakingEvaluationCanvas';
import WritingAnalysisModal from './enterprise/ielts/WritingAnalysisModal';
import HistoryAnalysisModal from './enterprise/history/HistoryAnalysisModal';

interface AIIELTSChatbotViewProps {
  userEmail?: string;
}

const AIIELTSChatbotView: React.FC<AIIELTSChatbotViewProps> = ({ userEmail: _userEmail }) => {
  const {
    messages,
    currentSessionId,
    sessions,
    isLoading,
    isHistoryOpen,
    setIsHistoryOpen,
    sendMessage,
    startNewChat,
    switchSession,
    deleteSession,
    renameSession,
    setUserEmail,
    chatError,
    clearChatError,
    retryLastMessage,
    stopGenerating,
    regenerateLastResponse,
    markResponsesRead,
  } = useRayanChat();

  const { activeWorkspace } = useWorkspace();
  const isEnterprise = activeWorkspace.type === 'enterprise';
  const workspaceLabel = isEnterprise
    ? `Synced · ${activeWorkspace.name}`
    : 'Private Personal Sandbox';

  const [inputText, setInputText] = useState('');
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  const [activeTool, setActiveTool] = useState<string | null>(null);
  const [selectedModel, setSelectedModel] = useState<string>('auto');
  const [rewriterTaskType, setRewriterTaskType] = useState<WritingTaskType>('task2');
  const [isCameraOpen, setIsCameraOpen] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [isScrolled, setIsScrolled] = useState(false);
  const [showScrollToLatest, setShowScrollToLatest] = useState(false);
  const [isIdentityOpen, setIsIdentityOpen] = useState(false);
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);

  const [selectedAttemptIdForModal, setSelectedAttemptIdForModal] = useState<string | null>(null);
  const [selectedRewriteIdForModal, setSelectedRewriteIdForModal] = useState<string | null>(null);
  const [modalAttemptData, setModalAttemptData] = useState<{ type: string; data: any } | null>(null);

  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const composerInputRef = useRef<HTMLTextAreaElement>(null);
  const identityMenuRef = useRef<HTMLDivElement>(null);
  const photoPickerTriggerRef = useRef<(() => void) | null>(null);

  const { isRecording, toggleRecording, stopRecording } = useVoiceInput(setInputText);

  // Sync user email if passed as prop
  useEffect(() => {
    if (_userEmail) {
      setUserEmail(_userEmail);
    }
  }, [_userEmail, setUserEmail]);

  // Clear unread indicator while viewing full-screen chat
  useEffect(() => {
    markResponsesRead();
  }, [messages.length, markResponsesRead]);

  // Stop speech synthesis on unmount
  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  // Outside click for Advisor Identity Pill popover
  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (identityMenuRef.current && !identityMenuRef.current.contains(e.target as Node)) {
        setIsIdentityOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  // Keyboard shortcut Cmd/Ctrl + K for New Chat
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        startNewChat();
        composerInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [startNewChat]);

  const scrollToBottom = useCallback((behavior: ScrollBehavior = 'smooth') => {
    messagesEndRef.current?.scrollIntoView({ behavior });
  }, []);

  // Auto-scroll to bottom on new messages unless user scrolled way up
  useEffect(() => {
    if (!showScrollToLatest) {
      scrollToBottom('smooth');
    }
  }, [messages.length, isLoading, showScrollToLatest, scrollToBottom]);

  // Focus input and check for pre-populated prompt on mount
  useEffect(() => {
    try {
      const pendingPrompt =
        sessionStorage.getItem('pending_rayan_prompt') ||
        localStorage.getItem('pending_rayan_prompt');
      if (pendingPrompt) {
        sessionStorage.removeItem('pending_rayan_prompt');
        localStorage.removeItem('pending_rayan_prompt');
        setInputText(pendingPrompt);
      }
    } catch {
      // ignore
    }
    composerInputRef.current?.focus();
  }, [currentSessionId]);

  const handleScroll = useCallback(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    setIsScrolled(el.scrollTop > 12);
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    setShowScrollToLatest(distanceFromBottom > 160 && messages.length > 0);
  }, [messages.length]);

  /* ── Citation Deep-Link Interceptor ── */
  const handleCitationClick = useCallback((href: string) => {
    if (href.startsWith('#attempt/')) {
      const attemptId = href.replace('#attempt/', '');
      setSelectedAttemptIdForModal(attemptId);
    } else if (href.startsWith('#rewrite/')) {
      const rewriteId = href.replace('#rewrite/', '');
      setSelectedRewriteIdForModal(rewriteId);
    }
  }, []);

  /* ── Load Attempt Data when deep link citation is clicked ── */
  useEffect(() => {
    if (!selectedAttemptIdForModal) {
      setModalAttemptData(null);
      return;
    }
    let cancelled = false;
    const loadAttempt = async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        const currentUserId = session?.user?.id;

        // 1. Try exam_attempts
        let examQ = applySupabaseWorkspaceFilter(
          (supabase as any)
            .from('exam_attempts')
            .select('*')
            .eq('id', selectedAttemptIdForModal)
        );
        if (currentUserId) examQ = examQ.eq('user_id', currentUserId);
        const { data: examData } = await examQ.maybeSingle();

        if (!cancelled && examData) {
          setModalAttemptData({ type: examData.module || 'reading', data: examData });
          return;
        }

        // 2. Try part_practice_attempts
        let drillQ = applySupabaseWorkspaceFilter(
          (supabase as any)
            .from('part_practice_attempts')
            .select('*')
            .eq('id', selectedAttemptIdForModal)
        );
        if (currentUserId) drillQ = drillQ.eq('user_id', currentUserId);
        const { data: drillData } = await drillQ.maybeSingle();

        if (!cancelled && drillData) {
          setModalAttemptData({ type: drillData.module || 'drill', data: drillData });
          return;
        }

        // 3. Try speaking_submissions
        let spkQ = applySupabaseWorkspaceFilter(
          (supabase as any)
            .from('speaking_submissions')
            .select('*')
            .or(`id.eq.${selectedAttemptIdForModal},submission_id.eq.${selectedAttemptIdForModal}`)
        );
        if (currentUserId) spkQ = spkQ.eq('user_id', currentUserId);
        const { data: spkData } = await spkQ.maybeSingle();

        if (!cancelled && spkData) {
          setModalAttemptData({ type: 'speaking', data: spkData });
          return;
        }

        // 4. Try writing_submissions
        let wrtQ = applySupabaseWorkspaceFilter(
          (supabase as any)
            .from('writing_submissions')
            .select('*')
            .eq('id', selectedAttemptIdForModal)
        );
        if (currentUserId) wrtQ = wrtQ.eq('user_id', currentUserId);
        const { data: wrtData } = await wrtQ.maybeSingle();

        if (!cancelled && wrtData) {
          setModalAttemptData({ type: 'writing', data: wrtData });
          return;
        }
      } catch (err) {
        console.warn('[CHATBOT_INTERCEPTOR] Error fetching attempt detail:', err);
      }
    };
    loadAttempt();
    return () => {
      cancelled = true;
    };
  }, [selectedAttemptIdForModal]);

  const handleAddAttachments = useCallback((items: ChatAttachment[]) => {
    setAttachments((prev) => [...prev, ...items]);
  }, []);

  const handleRemoveAttachment = useCallback((id: string) => {
    setAttachments((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const handleCameraCapture = useCallback((file: File, previewDataUrl: string) => {
    const newAtt: ChatAttachment = {
      id: crypto.randomUUID(),
      name: file.name,
      kind: 'image',
      mimeType: file.type || 'image/jpeg',
      size: file.size,
      previewUrl: previewDataUrl,
      base64Data: previewDataUrl,
      source: 'camera',
    };
    setAttachments((prev) => [...prev, newAtt]);
    composerInputRef.current?.focus();
  }, []);

  const handleSend = useCallback(async () => {
    const text = inputText.trim();
    if ((!text && attachments.length === 0) || isLoading) return;
    if (isRecording) stopRecording();

    const currentAttachments = attachments;
    const currentTool = activeTool;
    const currentModel = selectedModel;
    const currentTaskType = rewriterTaskType;

    setInputText('');
    setAttachments([]);
    setActiveTool(null);
    setShowScrollToLatest(false);

    await sendMessage(text, {
      attachments: currentAttachments,
      tool: currentTool,
      model: currentModel,
      rewriterTaskType: currentTaskType,
    });
  }, [
    inputText,
    attachments,
    activeTool,
    selectedModel,
    rewriterTaskType,
    isLoading,
    isRecording,
    stopRecording,
    sendMessage,
  ]);

  const handleQuickPrompt = useCallback(
    async (prompt: string) => {
      if (isLoading) return;
      setShowScrollToLatest(false);
      await sendMessage(prompt);
    },
    [isLoading, sendMessage]
  );

  const handleCopyMessage = useCallback(async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMsgId(id);
      setTimeout(() => {
        setCopiedMsgId((curr) => (curr === id ? null : curr));
      }, 1500);
    } catch {
      // ignore clipboard errors
    }
  }, []);

  const handleReadAloud = useCallback(
    (id: string, text: string) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
      const synth = window.speechSynthesis;
      if (speakingMsgId === id) {
        synth.cancel();
        setSpeakingMsgId(null);
        return;
      }
      synth.cancel();
      const plain = text.replace(/[#*_`>\[\]()]/g, ' ').replace(/\s+/g, ' ').trim();
      const utterance = new SpeechSynthesisUtterance(plain);
      utterance.lang = 'en-US';
      utterance.rate = 1.0;
      utterance.onend = () => setSpeakingMsgId(null);
      utterance.onerror = () => setSpeakingMsgId(null);
      setSpeakingMsgId(id);
      synth.speak(utterance);
    },
    [speakingMsgId]
  );

  const hasMessages = messages.length > 0;
  let lastAssistantIndex = -1;
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].role === 'assistant') {
      lastAssistantIndex = i;
      break;
    }
  }

  return (
    <div className="relative flex h-screen w-full bg-[#090A0D] text-[#F4F4F5] overflow-hidden font-sans">
      {/* ════════════════════════════════════════════════════════════
          COLLAPSIBLE FROSTED GLASS THREAD RAIL (LEFT SUB-SIDEBAR)
      ════════════════════════════════════════════════════════════ */}
      <ChatbotThreadRail
        isOpen={isHistoryOpen}
        onCloseMobile={() => setIsHistoryOpen(false)}
        sessions={sessions}
        currentSessionId={currentSessionId}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        onNewChat={startNewChat}
        onSelectSession={switchSession}
        onDeleteSession={deleteSession}
        onRenameSession={renameSession}
        workspaceLabel={workspaceLabel}
        isEnterprise={isEnterprise}
      />

      {/* ════════════════════════════════════════════════════════════
          MAIN EDITORIAL WORKSPACE COLUMN
      ════════════════════════════════════════════════════════════ */}
      <div className="relative flex-1 flex flex-col min-w-0 h-full bg-[#090A0D]">
        {/* Minimal Scroll-Linked Translucent Top Bar */}
        <header
          className={`sticky top-0 left-0 right-0 h-14 px-4 sm:px-6 flex items-center justify-between z-20 transition-all duration-200 ${
            isScrolled
              ? 'bg-[rgba(9,10,13,0.72)] backdrop-blur-2xl border-b border-white/[0.08] shadow-[inset_0_-1px_0_0_rgba(255,255,255,0.03)]'
              : 'bg-transparent border-b border-transparent'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setIsHistoryOpen(!isHistoryOpen)}
              className="chatbot-spring-btn p-2 rounded-[11px] text-[#9CA3AF] hover:text-[#F4F4F5] hover:bg-white/[0.06] cursor-pointer"
              title={isHistoryOpen ? 'Collapse thread rail' : 'Open thread rail'}
              aria-label="Toggle thread sidebar"
            >
              <PanelLeft className="w-[18px] h-[18px]" strokeWidth={1.75} />
            </button>

            {/* Advisor Identity Pill + Capabilities Popover */}
            <div className="relative" ref={identityMenuRef}>
              <button
                type="button"
                onClick={() => setIsIdentityOpen((v) => !v)}
                className="chatbot-spring-btn inline-flex items-center gap-2 px-3 py-1.5 rounded-full hover:bg-white/[0.06] border border-transparent hover:border-white/[0.08] cursor-pointer"
              >
                <span className="text-[13.5px] font-semibold tracking-[-0.015em] text-[#F4F4F5]">
                  Stephen
                </span>
                <span className="text-[#9CA3AF]/50">·</span>
                <span className="text-[13px] font-medium text-[#9CA3AF]">
                  IELTS Advisor
                </span>
                <ChevronDown
                  className={`w-3.5 h-3.5 text-[#9CA3AF] transition-transform duration-200 ${
                    isIdentityOpen ? 'rotate-180' : ''
                  }`}
                  strokeWidth={1.75}
                />
              </button>

              <AnimatePresence>
                {isIdentityOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: 6, scale: 0.97 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 6, scale: 0.97 }}
                    transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                    className="lg-surface-elevated absolute left-0 top-full mt-2 w-[300px] rounded-[20px] p-3.5 z-40 space-y-3"
                  >
                    <div className="flex items-start gap-3">
                      <SquircleIcon tone="emerald" size="sm">
                        <GraduationCap className="w-4 h-4" strokeWidth={1.75} />
                      </SquircleIcon>
                      <div>
                        <p className="text-[13px] font-semibold text-[#F4F4F5]">
                          Diagnostic IELTS Engine
                        </p>
                        <p className="text-[11.5px] text-[#9CA3AF] leading-relaxed mt-0.5">
                          Grounded in your Cambridge mock attempts, speaking rubrics, and essay rewrites.
                        </p>
                      </div>
                    </div>

                    <div className="lg-recessed rounded-[14px] p-2.5 space-y-2 text-[11.5px]">
                      <div className="flex items-center justify-between text-[#9CA3AF]">
                        <span className="inline-flex items-center gap-1.5">
                          {isEnterprise ? (
                            <Building2 className="w-3.5 h-3.5 text-amber-300" strokeWidth={1.75} />
                          ) : (
                            <ShieldCheck className="w-3.5 h-3.5 text-emerald-300" strokeWidth={1.75} />
                          )}
                          <span>Active Memory</span>
                        </span>
                        <span className="font-medium text-[#F4F4F5] truncate max-w-[140px]">
                          {isEnterprise ? activeWorkspace.name : 'Personal'}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-[#9CA3AF]">
                        <span className="inline-flex items-center gap-1.5">
                          <BookOpen className="w-3.5 h-3.5 text-sky-300" strokeWidth={1.75} />
                          <span>Band Calibration</span>
                        </span>
                        <span className="font-medium text-[#F4F4F5] tabular-nums">
                          IELTS 0.5 – 9.0
                        </span>
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full lg-recessed text-[11px] font-medium text-[#9CA3AF]">
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  isEnterprise ? 'bg-amber-400' : 'bg-emerald-400'
                }`}
              />
              <span>{workspaceLabel}</span>
            </span>

            {!isHistoryOpen && (
              <button
                type="button"
                onClick={startNewChat}
                className="chatbot-spring-btn p-2 rounded-[11px] text-[#9CA3AF] hover:text-[#F4F4F5] hover:bg-white/[0.06] cursor-pointer"
                title="Start New Chat"
                aria-label="Start New Chat"
              >
                <SquarePen className="w-[18px] h-[18px]" strokeWidth={1.75} />
              </button>
            )}
          </div>
        </header>

        {/* Scrollable Editorial Stream */}
        <main
          ref={scrollContainerRef}
          onScroll={handleScroll}
          className="flex-1 overflow-y-auto chatbot-scroll"
        >
          {!hasMessages ? (
            <div className="min-h-full flex flex-col justify-center pb-36">
              <ChatbotBentoEmptyState
                onSelectPrompt={handleQuickPrompt}
                workspaceLabel={workspaceLabel}
                isEnterprise={isEnterprise}
              />
              {chatError && (
                <div className="w-full max-w-[760px] mx-auto px-4 mt-2">
                  <GlassErrorBanner
                    error={chatError}
                    onRetry={retryLastMessage}
                    onDismiss={clearChatError}
                  />
                </div>
              )}
            </div>
          ) : (
            <div className="w-full max-w-[760px] mx-auto px-4 pt-6 pb-40 space-y-7">
              {messages.map((msg, idx) => {
                const isUser = msg.role === 'user';
                const isLastAssistant = idx === lastAssistantIndex;
                const isCopied = copiedMsgId === msg.id;
                const isSpeaking = speakingMsgId === msg.id;

                return (
                  <div
                    key={msg.id}
                    className={`chatbot-msg-enter flex ${
                      isUser ? 'justify-end' : 'justify-start'
                    }`}
                  >
                    {isUser ? (
                      <div className="max-w-[78%] lg-surface rounded-[22px] rounded-br-[6px] px-4 py-3 text-[#F4F4F5] space-y-2.5">
                        {msg.toolTag && (
                          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-400/[0.12] border border-emerald-300/[0.22] text-[11px] font-medium text-emerald-200">
                            <span>✦ {msg.toolTag}</span>
                          </div>
                        )}

                        {msg.attachments && msg.attachments.length > 0 && (
                          <div className="flex flex-wrap gap-2">
                            {msg.attachments.map((att) =>
                              att.kind === 'image' && att.previewUrl ? (
                                <div
                                  key={att.id}
                                  className="overflow-hidden rounded-[14px] border border-white/[0.12] bg-black/30 max-w-[220px]"
                                >
                                  <img
                                    src={att.previewUrl}
                                    alt={att.name}
                                    className="max-h-[160px] w-auto object-cover"
                                  />
                                  <div className="px-2.5 py-1 text-[10.5px] text-[#9CA3AF] truncate">
                                    {att.name}
                                  </div>
                                </div>
                              ) : (
                                <div
                                  key={att.id}
                                  className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-[12px] lg-recessed text-[12px] text-[#E4E4E7]"
                                >
                                  <FileText className="w-3.5 h-3.5 text-sky-300 shrink-0" strokeWidth={1.75} />
                                  <span className="truncate max-w-[180px]">{att.name}</span>
                                </div>
                              )
                            )}
                          </div>
                        )}

                        <p className="text-[14.5px] leading-[1.6] whitespace-pre-wrap">
                          {msg.content}
                        </p>
                      </div>
                    ) : (
                      <div className="group w-full flex items-start gap-3.5">
                        <SquircleIcon tone={msg.rewriterResult ? 'emerald' : 'neutral'} size="sm" className="mt-0.5">
                          <Sparkles className="w-4 h-4" strokeWidth={1.75} />
                        </SquircleIcon>

                        <div className="flex-1 min-w-0">
                          {msg.rewriterResult ? (
                            <ChatbotRewriterCard result={msg.rewriterResult} />
                          ) : (
                            <RayanMessageFormatter
                              content={msg.content}
                              onCitationClick={handleCitationClick}
                            />
                          )}

                          {/* Deep-link Citation Pills */}
                          {msg.citations && msg.citations.length > 0 && (
                            <div className="mt-3.5 pt-3 border-t border-white/[0.06] flex flex-wrap items-center gap-2">
                              <span className="text-[11px] text-[#9CA3AF] font-medium uppercase tracking-[0.06em]">
                                Referenced Evidence
                              </span>
                              {msg.citations.map((c, cIdx) => (
                                <button
                                  key={cIdx}
                                  type="button"
                                  onClick={() => handleCitationClick(c.href)}
                                  className="chatbot-spring-btn inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[12px] font-medium bg-emerald-400/[0.1] text-emerald-300 border border-emerald-300/[0.2] hover:bg-emerald-400/[0.16] cursor-pointer"
                                >
                                  <Search className="w-3 h-3" strokeWidth={1.75} />
                                  <span>{c.label}</span>
                                </button>
                              ))}
                            </div>
                          )}

                          {/* Subtle Hover Action Bar */}
                          <div className="mt-2.5 flex items-center gap-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity duration-150">
                            <button
                              type="button"
                              onClick={() => handleCopyMessage(msg.id, msg.content)}
                              className="chatbot-spring-btn inline-flex items-center gap-1.5 px-2 py-1 rounded-[8px] text-[11.5px] font-medium text-[#9CA3AF] hover:text-[#F4F4F5] hover:bg-white/[0.06] cursor-pointer"
                              title="Copy response"
                            >
                              {isCopied ? (
                                <>
                                  <Check className="w-3.5 h-3.5 text-emerald-400" strokeWidth={2} />
                                  <span className="text-emerald-300">Copied</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3.5 h-3.5" strokeWidth={1.75} />
                                  <span>Copy</span>
                                </>
                              )}
                            </button>

                            {isLastAssistant && !isLoading && (
                              <button
                                type="button"
                                onClick={regenerateLastResponse}
                                className="chatbot-spring-btn inline-flex items-center gap-1.5 px-2 py-1 rounded-[8px] text-[11.5px] font-medium text-[#9CA3AF] hover:text-[#F4F4F5] hover:bg-white/[0.06] cursor-pointer"
                                title="Regenerate response"
                              >
                                <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.75} />
                                <span>Regenerate</span>
                              </button>
                            )}

                            {typeof window !== 'undefined' && 'speechSynthesis' in window && (
                              <button
                                type="button"
                                onClick={() => handleReadAloud(msg.id, msg.content)}
                                className="chatbot-spring-btn inline-flex items-center gap-1.5 px-2 py-1 rounded-[8px] text-[11.5px] font-medium text-[#9CA3AF] hover:text-[#F4F4F5] hover:bg-white/[0.06] cursor-pointer"
                                title={isSpeaking ? 'Stop reading aloud' : 'Read aloud'}
                              >
                                {isSpeaking ? (
                                  <>
                                    <VolumeX className="w-3.5 h-3.5 text-amber-300" strokeWidth={1.75} />
                                    <span className="text-amber-300">Stop</span>
                                  </>
                                ) : (
                                  <>
                                    <Volume2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                                    <span>Listen</span>
                                  </>
                                )}
                              </button>
                            )}

                            {msg.timestamp && (
                              <span className="ml-auto text-[11px] text-[#9CA3AF]/55 tabular-nums">
                                {msg.timestamp}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}

              {/* Fluid Liquid Glass Thinking Indicator */}
              {isLoading && (
                <div className="flex items-start gap-3.5">
                  <SquircleIcon tone="neutral" size="sm">
                    <Sparkles className="w-4 h-4" strokeWidth={1.75} />
                  </SquircleIcon>
                  <ThinkingGlassPill
                    label={
                      messages[messages.length - 1]?.toolTag === 'AI Rewriter'
                        ? 'Synthesizing Band 8.5+ rewrite...'
                        : 'Reviewing IELTS criteria...'
                    }
                  />
                </div>
              )}

              {/* Quota / Suspension / 503 Error Glass Banner */}
              {chatError && (
                <GlassErrorBanner
                  error={chatError}
                  onRetry={retryLastMessage}
                  onDismiss={clearChatError}
                />
              )}

              <div ref={messagesEndRef} />
            </div>
          )}
        </main>

        {/* Scroll-to-Latest Floating Liquid Glass Button */}
        <AnimatePresence>
          {showScrollToLatest && (
            <motion.button
              type="button"
              initial={{ opacity: 0, y: 10, scale: 0.85 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10, scale: 0.85 }}
              transition={{ type: 'spring', stiffness: 420, damping: 28 }}
              onClick={() => {
                setShowScrollToLatest(false);
                scrollToBottom('smooth');
              }}
              className="lg-surface chatbot-spring-btn absolute bottom-32 left-1/2 -translate-x-1/2 w-9 h-9 rounded-full flex items-center justify-center text-[#F4F4F5] hover:bg-white/[0.12] z-20 cursor-pointer"
              title="Scroll to latest"
              aria-label="Scroll to latest message"
            >
              <ArrowDown className="w-4 h-4" strokeWidth={2} />
            </motion.button>
          )}
        </AnimatePresence>

        {/* ════════════════════════════════════════════════════════════
            FLOATING LIQUID GLASS COMPOSER DOCK (BOTTOM)
        ════════════════════════════════════════════════════════════ */}
        <div className="pointer-events-none absolute bottom-0 left-0 right-0 z-20 bg-gradient-to-t from-[#090A0D] via-[#090A0D]/85 to-transparent pt-6 pb-4 px-4">
          <div className="pointer-events-auto w-full max-w-[760px] mx-auto">
            <ChatbotComposerDock
              value={inputText}
              onChange={setInputText}
              onSubmit={handleSend}
              onStop={stopGenerating}
              isLoading={isLoading}
              isRecording={isRecording}
              onToggleRecording={toggleRecording}
              onStopRecording={stopRecording}
              onQuickDiagnostic={() =>
                handleQuickPrompt('Analyze my latest IELTS test scores')
              }
              inputRef={composerInputRef}
              attachments={attachments}
              onAddAttachments={handleAddAttachments}
              onRemoveAttachment={handleRemoveAttachment}
              activeTool={activeTool}
              onSelectTool={setActiveTool}
              selectedModel={selectedModel}
              onSelectModel={setSelectedModel}
              onOpenCamera={() => setIsCameraOpen(true)}
              rewriterTaskType={rewriterTaskType}
              onChangeRewriterTaskType={setRewriterTaskType}
              onRegisterPhotoPicker={(fn) => {
                photoPickerTriggerRef.current = fn;
              }}
            />
            <p className="text-[11px] text-[#9CA3AF]/65 text-center mt-2">
              Stephen synthesizes your Cambridge mock attempts, speaking interviews, and essay rewrites.
            </p>
          </div>
        </div>
      </div>

      {/* ════════════════════════════════════════════════════════════
          CITATION OVERLAY MODALS (100% PRESERVED)
      ════════════════════════════════════════════════════════════ */}
      {modalAttemptData && modalAttemptData.type === 'speaking' && (
        <SpeakingEvaluationCanvas
          attemptId={selectedAttemptIdForModal || undefined}
          isOpen={true}
          evaluation={
            modalAttemptData.data.raw_json_feedback ||
            modalAttemptData.data.evaluation ||
            modalAttemptData.data
          }
          onClose={() => {
            setSelectedAttemptIdForModal(null);
            setModalAttemptData(null);
          }}
        />
      )}

      {modalAttemptData && modalAttemptData.type === 'writing' && (
        <WritingAnalysisModal
          isModal={true}
          attempt={modalAttemptData.data}
          band={modalAttemptData.data.overall_band || modalAttemptData.data.band_score}
          onClose={() => {
            setSelectedAttemptIdForModal(null);
            setModalAttemptData(null);
          }}
        />
      )}

      {modalAttemptData &&
        modalAttemptData.type !== 'speaking' &&
        modalAttemptData.type !== 'writing' && (
          <HistoryAnalysisModal
            isOpen={true}
            isModal={true}
            attemptId={modalAttemptData.data.id}
            bookNumber={modalAttemptData.data.book_number}
            testNumber={modalAttemptData.data.test_number}
            answersPayload={modalAttemptData.data.answers_payload}
            skillModule={modalAttemptData.data.module}
            title={modalAttemptData.data.title || modalAttemptData.data.exam_title}
            onClose={() => {
              setSelectedAttemptIdForModal(null);
              setModalAttemptData(null);
            }}
          />
        )}

      <AIRewriterHistoryModal
        isOpen={Boolean(selectedRewriteIdForModal)}
        onClose={() => setSelectedRewriteIdForModal(null)}
      />

      <ChatbotCameraModal
        isOpen={isCameraOpen}
        onClose={() => setIsCameraOpen(false)}
        onCapture={handleCameraCapture}
        onFallbackUpload={() => photoPickerTriggerRef.current?.()}
      />
    </div>
  );
};

export default AIIELTSChatbotView;
