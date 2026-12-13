import React, { useState, useRef, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Mic,
  ArrowUp,
  Square,
  X,
  Maximize2,
  Sparkles,
  Plus,
  SlidersHorizontal,
  ChevronDown,
  Upload,
  FolderOpen,
  MessageCircle,
  BookOpen,
  Zap,
  Presentation,
  Scale,
  Search,
} from 'lucide-react';
import { DORMANT_NAV_ENABLED } from './dormantNav';
import { useRayanChat } from '../context/RayanChatContext';
import { useWorkspace } from '../workspaceContext';
import RayanMessageFormatter from './chat/RayanMessageFormatter';
import {
  SquircleIcon,
  AudioWaveformPill,
  ThinkingGlassPill,
  GlassErrorBanner,
  useVoiceInput,
} from './chatbot/LiquidGlassPrimitives';
import './chatbot/chatbotMotion.css';

interface HawkingFabProps {
  onNavigate: (view: string, data?: any) => void;
}

const QUICK_ACTION_CHIPS = [
  {
    label: 'Upgrade sentence',
    prompt: 'Upgrade my IELTS sentence to Band 8.5 academic prose with better lexical precision.',
  },
  {
    label: 'Explain grammar',
    prompt: 'Explain the key IELTS Band 8 grammar structures I should use in Writing Task 2.',
  },
  {
    label: 'Band 8 vocab',
    prompt: 'Give me high-scoring Band 8+ IELTS collocations for common Task 2 topics.',
  },
  {
    label: 'Speaking warmup',
    prompt: 'Give me a quick IELTS Speaking Part 2 cue card warmup and evaluate my fluency.',
  },
];

const QUICK_STARTERS = [
  'Explain why I got a 0.0 on my reading test',
  'Help me structure a Band 8 Task 2 essay',
  'Practice IELTS Speaking Part 2 with me',
];

const HawkingFab: React.FC<HawkingFabProps> = ({ onNavigate }) => {
  const [isOpen, setIsOpen] = useState(false);
  const {
    messages,
    sendMessage,
    isLoading,
    chatError,
    clearChatError,
    retryLastMessage,
    stopGenerating,
    hasUnreadResponse,
    markResponsesRead,
  } = useRayanChat();
  const { activeWorkspace } = useWorkspace();
  const isEnterprise = activeWorkspace.type === 'enterprise';

  const [inputValue, setInputValue] = useState('');
  const [isToolsOpen, setIsToolsOpen] = useState(false);
  const [isPlusMenuOpen, setIsPlusMenuOpen] = useState(false);
  const [activeTool, setActiveTool] = useState<{
    name: string;
    icon: React.ReactNode;
  } | null>(null);

  // Real iOS Pointer Drag-Down Physics state
  const [dragY, setDragY] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const dragStateRef = useRef<{
    active: boolean;
    pointerId: number | null;
    startY: number;
    lastY: number;
    lastTime: number;
    velocityY: number;
  }>({
    active: false,
    pointerId: null,
    startY: 0,
    lastY: 0,
    lastTime: 0,
    velocityY: 0,
  });

  const chatContainerRef = useRef<HTMLDivElement>(null);
  const toolsMenuRef = useRef<HTMLDivElement>(null);
  const plusMenuRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const { isRecording, toggleRecording, stopRecording } = useVoiceInput(setInputValue);

  // Clear unread indicator when sheet opens
  useEffect(() => {
    if (isOpen) {
      markResponsesRead();
      setDragY(0);
      setIsDragging(false);
    }
  }, [isOpen, messages.length, markResponsesRead]);

  // Outside click handling for Plus / Tools menus
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (toolsMenuRef.current && !toolsMenuRef.current.contains(event.target as Node)) {
        setIsToolsOpen(false);
      }
      if (plusMenuRef.current && !plusMenuRef.current.contains(event.target as Node)) {
        setIsPlusMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Auto-scroll messages
  useEffect(() => {
    if (chatContainerRef.current && isOpen) {
      chatContainerRef.current.scrollTop = chatContainerRef.current.scrollHeight;
    }
  }, [messages.length, isOpen, isLoading]);

  // Auto-resize compact textarea
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 96)}px`;
  }, [inputValue]);

  // Pointer drag-down handlers on top grabber / header
  const handlePointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const target = e.target as HTMLElement;
    if (target.closest('button')) return;

    e.currentTarget.setPointerCapture(e.pointerId);
    const now = performance.now();
    dragStateRef.current = {
      active: true,
      pointerId: e.pointerId,
      startY: e.clientY,
      lastY: e.clientY,
      lastTime: now,
      velocityY: 0,
    };
    setIsDragging(true);
  }, []);

  const handlePointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const st = dragStateRef.current;
    if (!st.active || st.pointerId !== e.pointerId) return;

    const rawDelta = e.clientY - st.startY;
    // Rubber-band slight resistance when dragging upward; 1:1 follow downward
    const clamped = rawDelta < 0 ? Math.max(rawDelta * 0.18, -14) : rawDelta;

    const now = performance.now();
    const dt = Math.max(now - st.lastTime, 1);
    st.velocityY = (e.clientY - st.lastY) / dt;
    st.lastY = e.clientY;
    st.lastTime = now;

    setDragY(clamped);
  }, []);

  const handlePointerUpOrCancel = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const st = dragStateRef.current;
      if (!st.active || st.pointerId !== e.pointerId) return;

      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }

      const shouldDismiss = dragY > 110 || (st.velocityY > 0.55 && dragY > 36);
      st.active = false;
      st.pointerId = null;
      setIsDragging(false);

      if (shouldDismiss) {
        setDragY(0);
        setIsOpen(false);
      } else {
        setDragY(0);
      }
    },
    [dragY]
  );

  const handleSendMessage = async (textToSend?: string) => {
    const text = (textToSend || inputValue).trim();
    if (!text || isLoading) return;

    // Preserved tool redirection logic
    if (activeTool?.name === 'Debate') {
      setIsOpen(false);
      onNavigate('debate', { initialMessage: text });
      setInputValue('');
      setActiveTool(null);
      return;
    }
    if (!DORMANT_NAV_ENABLED && activeTool?.name === 'Add Courses') {
      setIsOpen(false);
      onNavigate('add_courses', { topic: text });
      setInputValue('');
      setActiveTool(null);
      return;
    }

    if (isRecording) stopRecording();
    setInputValue('');
    await sendMessage(text);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  };

  const toolsList = [
    { name: 'Add Project', icon: <FolderOpen className="w-3.5 h-3.5" strokeWidth={1.75} /> },
    { name: 'Add Content', icon: <Plus className="w-3.5 h-3.5" strokeWidth={1.75} /> },
    ...(DORMANT_NAV_ENABLED
      ? []
      : [{ name: 'Add Courses', icon: <BookOpen className="w-3.5 h-3.5" strokeWidth={1.75} /> }]),
    { name: 'Debate', icon: <Scale className="w-3.5 h-3.5" strokeWidth={1.75} /> },
    { name: 'Q&A', icon: <MessageCircle className="w-3.5 h-3.5" strokeWidth={1.75} /> },
    { name: 'Instant describe', icon: <Zap className="w-3.5 h-3.5" strokeWidth={1.75} /> },
    { name: 'Presentation', icon: <Presentation className="w-3.5 h-3.5" strokeWidth={1.75} /> },
  ];

  const handleToolClick = (toolName: string) => {
    setIsToolsOpen(false);
    const tool = toolsList.find((t) => t.name === toolName);
    if (tool) {
      setActiveTool(tool);
    }
  };

  const sheetOpacity = isDragging ? Math.max(0.55, 1 - Math.max(dragY, 0) / 300) : 1;

  return (
    <>
      {/* ════════════════════════════════════════════════════════════
          INTERACTIVE LIQUID GLASS QUICK-CHAT SHEET (EXPANDED STATE)
      ════════════════════════════════════════════════════════════ */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, scale: 0.92, y: 24 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.92, y: 28 }}
            transition={{ type: 'spring', stiffness: 380, damping: 32 }}
            style={{ transformOrigin: 'bottom right' }}
            className="fixed bottom-[86px] right-5 w-[390px] max-w-[calc(100vw-24px)] h-[580px] max-h-[78vh] z-50"
          >
            <div
              style={{
                transform: `translate3d(0, ${dragY}px, 0)`,
                opacity: sheetOpacity,
                transition: isDragging
                  ? 'none'
                  : 'transform 380ms cubic-bezier(0.22, 1, 0.36, 1), opacity 240ms ease',
              }}
              className="w-full h-full lg-surface-elevated rounded-[28px] flex flex-col overflow-hidden"
            >
              {/* ── Top Drag-Down Grabber & Quick-Chat Header ── */}
              <div
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUpOrCancel}
                onPointerCancel={handlePointerUpOrCancel}
                className="select-none touch-none cursor-grab active:cursor-grabbing px-4 pt-2.5 pb-3 border-b border-white/[0.08] bg-white/[0.02]"
              >
                {/* Centered 36px x 4px Translucent Grab Bar */}
                <div className="flex justify-center mb-2.5">
                  <div className="w-9 h-1 rounded-full bg-white/[0.22]" />
                </div>

                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <SquircleIcon tone="neutral" size="sm">
                      <Sparkles className="w-4 h-4" strokeWidth={1.75} />
                    </SquircleIcon>
                    <div className="min-w-0">
                      <h3 className="text-[13.5px] font-semibold tracking-[-0.015em] text-[#F4F4F5] truncate">
                        Stephen Quick Assist
                      </h3>
                      <div className="flex items-center gap-1.5 text-[11px] text-[#9CA3AF]">
                        <span
                          className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                            isEnterprise ? 'bg-amber-400' : 'bg-emerald-400'
                          }`}
                        />
                        <span className="truncate">
                          {isEnterprise ? activeWorkspace.name : 'Personal'}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setIsOpen(false);
                        onNavigate('ai_ielts_chatbot');
                      }}
                      className="chatbot-spring-btn w-8 h-8 rounded-full lg-recessed flex items-center justify-center text-[#9CA3AF] hover:text-[#F4F4F5] hover:bg-white/[0.08] cursor-pointer"
                      title="Open Full Chat"
                      aria-label="Open Full Chat"
                    >
                      <Maximize2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                    </button>

                    <button
                      type="button"
                      onClick={() => setIsOpen(false)}
                      className="chatbot-spring-btn w-8 h-8 rounded-full lg-recessed flex items-center justify-center text-[#9CA3AF] hover:text-[#F4F4F5] hover:bg-white/[0.08] cursor-pointer"
                      title="Close Quick Assist"
                      aria-label="Close Quick Assist"
                    >
                      <X className="w-3.5 h-3.5" strokeWidth={1.75} />
                    </button>
                  </div>
                </div>
              </div>

              {/* ── Synced Live Message Stream ── */}
              <div
                ref={chatContainerRef}
                className="flex-1 overflow-y-auto chatbot-scroll px-4 py-4 space-y-4 bg-[#090A0D]/55"
              >
                {messages.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-center px-2 py-4">
                    <SquircleIcon tone="emerald" size="lg" className="mb-3.5">
                      <Sparkles className="w-5 h-5" strokeWidth={1.75} />
                    </SquircleIcon>
                    <h4 className="text-[16px] font-semibold tracking-[-0.02em] text-[#F4F4F5]">
                      Ask Stephen anything
                    </h4>
                    <p className="text-[12px] text-[#9CA3AF] mt-1 mb-5 max-w-[260px] leading-relaxed">
                      Synced with your full IELTS advisor history and workspace memory.
                    </p>

                    <div className="w-full space-y-2">
                      {QUICK_STARTERS.map((prompt, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => handleSendMessage(prompt)}
                          className="chatbot-spring-btn lg-surface w-full rounded-[16px] px-3.5 py-2.5 text-[12px] text-left text-[#E4E4E7] hover:text-[#F4F4F5] hover:border-white/[0.15] cursor-pointer truncate"
                        >
                          {prompt}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <>
                    {messages.map((msg, idx) => {
                      const isUser = msg.role === 'user';
                      return (
                        <div
                          key={msg.id || idx}
                          className={`chatbot-msg-enter flex ${
                            isUser ? 'justify-end' : 'justify-start items-start gap-2.5'
                          }`}
                        >
                          {!isUser && (
                            <SquircleIcon tone="neutral" size="xs" className="mt-0.5">
                              <Sparkles className="w-3.5 h-3.5" strokeWidth={1.75} />
                            </SquircleIcon>
                          )}

                          <div
                            className={
                              isUser
                                ? 'max-w-[82%] lg-surface rounded-[18px] rounded-br-[5px] px-3.5 py-2.5 text-[13px] text-[#F4F4F5] leading-relaxed'
                                : 'flex-1 min-w-0 text-[13px] text-[#E4E4E7]'
                            }
                          >
                            {isUser ? (
                              <div className="whitespace-pre-wrap">{msg.content}</div>
                            ) : (
                              <>
                                <RayanMessageFormatter
                                  content={msg.content}
                                  compact={true}
                                  onCitationClick={(href) => {
                                    setIsOpen(false);
                                    if (href.startsWith('#attempt/')) {
                                      onNavigate('ai_ielts_chatbot');
                                    } else if (href.startsWith('#rewrite/')) {
                                      onNavigate('ai_rewriter');
                                    }
                                  }}
                                />
                                {msg.citations && msg.citations.length > 0 && (
                                  <div className="mt-2 flex flex-wrap gap-1.5">
                                    {msg.citations.map((c, cIdx) => (
                                      <button
                                        key={cIdx}
                                        type="button"
                                        onClick={() => {
                                          setIsOpen(false);
                                          onNavigate('ai_ielts_chatbot');
                                        }}
                                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-400/10 text-emerald-300 border border-emerald-300/20 cursor-pointer"
                                      >
                                        <Search className="w-2.5 h-2.5" strokeWidth={1.75} />
                                        <span>{c.label}</span>
                                      </button>
                                    ))}
                                  </div>
                                )}
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })}

                    {isLoading && (
                      <div className="flex items-start gap-2.5">
                        <SquircleIcon tone="neutral" size="xs">
                          <Sparkles className="w-3.5 h-3.5" strokeWidth={1.75} />
                        </SquircleIcon>
                        <ThinkingGlassPill label="Reviewing IELTS criteria..." />
                      </div>
                    )}
                  </>
                )}

                {chatError && (
                  <GlassErrorBanner
                    compact={true}
                    error={chatError}
                    onRetry={retryLastMessage}
                    onDismiss={clearChatError}
                  />
                )}
              </div>

              {/* ── Quick-Action Glass Chips (Above Composer when empty/idle) ── */}
              {!isLoading && !isRecording && (
                <div className="px-3 pt-2 pb-1 flex items-center gap-1.5 overflow-x-auto chatbot-scroll border-t border-white/[0.05] bg-[#090A0D]/70">
                  {QUICK_ACTION_CHIPS.map((chip) => (
                    <button
                      key={chip.label}
                      type="button"
                      onClick={() => handleSendMessage(chip.prompt)}
                      className="chatbot-spring-btn shrink-0 px-2.5 py-1 rounded-full lg-recessed hover:bg-white/[0.08] text-[11px] font-medium text-[#D4D4D8] hover:text-[#F4F4F5] cursor-pointer"
                    >
                      {chip.label}
                    </button>
                  ))}
                </div>
              )}

              {/* ── Compact Liquid Glass Composer ── */}
              <div className="p-3 bg-[#090A0D]/80 border-t border-white/[0.06]">
                {isRecording && (
                  <div className="mb-2">
                    <AudioWaveformPill compact={true} onStop={stopRecording} />
                  </div>
                )}

                <div className="lg-surface rounded-[20px] px-3 py-2 focus-within:border-white/[0.16] transition-colors">
                  <textarea
                    ref={textareaRef}
                    value={inputValue}
                    onChange={(e) => setInputValue(e.target.value)}
                    onKeyDown={handleKeyDown}
                    placeholder="Ask Stephen..."
                    rows={1}
                    className="w-full bg-transparent border-none focus:outline-none text-[13px] text-[#F4F4F5] placeholder-[#9CA3AF]/60 resize-none leading-relaxed min-h-[34px] max-h-[96px] chatbot-scroll"
                  />

                  <div className="flex items-center justify-between pt-1">
                    <div className="flex items-center gap-1">
                      {/* Plus Attachments Popover */}
                      <div className="relative" ref={plusMenuRef}>
                        <button
                          type="button"
                          onClick={() => setIsPlusMenuOpen((v) => !v)}
                          className="chatbot-spring-btn w-7 h-7 rounded-full lg-recessed flex items-center justify-center text-[#9CA3AF] hover:text-[#F4F4F5] cursor-pointer"
                          title="Add attachments"
                        >
                          <Plus className="w-3.5 h-3.5" strokeWidth={1.75} />
                        </button>
                        <AnimatePresence>
                          {isPlusMenuOpen && (
                            <motion.div
                              initial={{ opacity: 0, y: 8, scale: 0.95 }}
                              animate={{ opacity: 1, y: 0, scale: 1 }}
                              exit={{ opacity: 0, y: 8, scale: 0.95 }}
                              transition={{ type: 'spring', stiffness: 400, damping: 30 }}
                              className="lg-surface-elevated absolute bottom-full left-0 mb-2 w-44 rounded-[16px] overflow-hidden py-1 z-50"
                            >
                              {[
                                {
                                  label: 'Upload files',
                                  icon: <Upload className="w-3.5 h-3.5" strokeWidth={1.75} />,
                                },
                                {
                                  label: 'Add from Drive',
                                  icon: <FolderOpen className="w-3.5 h-3.5" strokeWidth={1.75} />,
                                },
                              ].map((item) => (
                                <button
                                  key={item.label}
                                  type="button"
                                  onClick={() => setIsPlusMenuOpen(false)}
                                  className="w-full flex items-center gap-2.5 px-3 py-2 text-[12px] text-[#D4D4D8] hover:text-[#F4F4F5] hover:bg-white/[0.06] transition-colors cursor-pointer"
                                >
                                  <span className="text-[#9CA3AF]">{item.icon}</span>
                                  <span className="font-medium">{item.label}</span>
                                </button>
                              ))}
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </div>

                      {/* Tools Popover */}
                      <div className="relative" ref={toolsMenuRef}>
                        <button
                          type="button"
                          onClick={() => setIsToolsOpen((v) => !v)}
                          className={`chatbot-spring-btn inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium cursor-pointer ${
                            isToolsOpen
                              ? 'bg-white/[0.12] text-[#F4F4F5] border border-white/[0.14]'
                              : 'lg-recessed text-[#9CA3AF] hover:text-[#F4F4F5]'
                          }`}
                        >
                          <SlidersHorizontal className="w-3 h-3" strokeWidth={1.75} />
                          <span>Tools</span>
                          <ChevronDown
                            className={`w-2.5 h-2.5 transition-transform ${
                              isToolsOpen ? 'rotate-180' : ''
                            }`}
                            strokeWidth={1.75}
                          />
                        </button>

                        <AnimatePresence>
                          {isToolsOpen && (
                            <motion.div
                              initial={{ opacity: 0, y: 8, scale: 0.95 }}
                              animate={{ opacity: 1, y: 0, scale: 1 }}
                              exit={{ opacity: 0, y: 8, scale: 0.95 }}
                              transition={{ type: 'spring', stiffness: 400, damping: 30 }}
                              className="lg-surface-elevated absolute bottom-full left-0 mb-2 w-48 rounded-[16px] overflow-hidden py-1 z-50"
                            >
                              {toolsList.map((tool) => (
                                <button
                                  key={tool.name}
                                  type="button"
                                  onClick={() => handleToolClick(tool.name)}
                                  className="w-full flex items-center gap-2.5 px-3 py-2 text-[12px] text-[#D4D4D8] hover:text-[#F4F4F5] hover:bg-white/[0.06] transition-colors cursor-pointer"
                                >
                                  <span className="text-[#9CA3AF]">{tool.icon}</span>
                                  <span className="font-medium">{tool.name}</span>
                                </button>
                              ))}
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </div>

                      {/* Active Tool Chip */}
                      <AnimatePresence>
                        {activeTool && (
                          <motion.div
                            initial={{ opacity: 0, scale: 0.9, x: -6 }}
                            animate={{ opacity: 1, scale: 1, x: 0 }}
                            exit={{ opacity: 0, scale: 0.9, x: -6 }}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/[0.09] border border-white/[0.12] text-[10.5px] font-medium text-[#F4F4F5]"
                          >
                            <span>{activeTool.name}</span>
                            <button
                              type="button"
                              onClick={() => setActiveTool(null)}
                              className="p-0.5 rounded-full hover:bg-white/[0.12] text-[#9CA3AF] hover:text-[#F4F4F5] cursor-pointer"
                            >
                              <X className="w-2.5 h-2.5" strokeWidth={2} />
                            </button>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>

                    {/* Right Side: Mic & High-Contrast Send / Stop */}
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={toggleRecording}
                        className={`chatbot-spring-btn w-8 h-8 rounded-full flex items-center justify-center cursor-pointer ${
                          isRecording
                            ? 'bg-rose-500/20 text-rose-300 border border-rose-400/30'
                            : 'lg-recessed text-[#9CA3AF] hover:text-[#F4F4F5]'
                        }`}
                        title={isRecording ? 'Stop listening' : 'Start voice input'}
                        aria-label={isRecording ? 'Stop listening' : 'Start voice input'}
                      >
                        <Mic className="w-3.5 h-3.5" strokeWidth={1.75} />
                      </button>

                      {isLoading ? (
                        <button
                          type="button"
                          onClick={stopGenerating}
                          className="chatbot-spring-btn w-8 h-8 rounded-full bg-white/[0.14] hover:bg-white/[0.22] border border-white/[0.14] text-[#F4F4F5] flex items-center justify-center cursor-pointer"
                          title="Stop generating"
                        >
                          <Square className="w-3 h-3 fill-current" strokeWidth={1.75} />
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleSendMessage()}
                          disabled={!inputValue.trim()}
                          className={`chatbot-spring-btn w-8 h-8 rounded-full flex items-center justify-center cursor-pointer ${
                            inputValue.trim()
                              ? 'bg-[#FAFAFA] text-[#090A0D] hover:bg-white shadow-[0_4px_14px_-4px_rgba(255,255,255,0.4)]'
                              : 'lg-recessed text-[#9CA3AF]/45 cursor-not-allowed'
                          }`}
                          title="Send message"
                        >
                          <ArrowUp className="w-3.5 h-3.5" strokeWidth={2.25} />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ════════════════════════════════════════════════════════════
          LIQUID GLASS FLOATING MIC ORB (COLLAPSED TRIGGER)
      ════════════════════════════════════════════════════════════ */}
      <motion.button
        type="button"
        onClick={() => setIsOpen((v) => !v)}
        whileHover={{ scale: 1.06 }}
        whileTap={{ scale: 0.92 }}
        transition={{ type: 'spring', stiffness: 380, damping: 28 }}
        className="fixed bottom-5 right-5 w-[54px] h-[54px] rounded-full lg-surface-elevated flex items-center justify-center z-50 cursor-pointer group"
        title={isOpen ? 'Minimize Stephen Quick Assist' : 'Open Stephen Quick Assist'}
        aria-label={isOpen ? 'Minimize Stephen Quick Assist' : 'Open Stephen Quick Assist'}
      >
        {/* Subtle Idle Breathing Halo */}
        <span
          aria-hidden="true"
          className="chatbot-orb-halo pointer-events-none absolute inset-0 rounded-full border border-white/[0.16]"
        />

        {/* Animated Voice Pulse Ring when Recording */}
        {isRecording && (
          <span
            aria-hidden="true"
            className="chatbot-mic-ring pointer-events-none absolute inset-0 rounded-full border border-rose-400/60 bg-rose-400/[0.08]"
          />
        )}

        {/* Specular Top Glass Catch */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-[2px] rounded-full bg-gradient-to-b from-white/[0.16] via-transparent to-transparent"
        />

        {isOpen ? (
          <ChevronDown
            className="relative w-5 h-5 text-[#F4F4F5] transition-transform"
            strokeWidth={1.75}
          />
        ) : (
          <Mic
            className={`relative w-5 h-5 transition-colors ${
              isRecording ? 'text-rose-300' : 'text-[#F4F4F5]'
            }`}
            strokeWidth={1.75}
          />
        )}

        {/* Subtle Unread Response Dot while minimized */}
        {hasUnreadResponse && !isOpen && (
          <span className="absolute top-0.5 right-0.5 flex h-2.5 w-2.5">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
            <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-400 border border-[#090A0D]" />
          </span>
        )}
      </motion.button>
    </>
  );
};

export default HawkingFab;
