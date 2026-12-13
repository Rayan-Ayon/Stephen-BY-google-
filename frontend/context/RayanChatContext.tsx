import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { supabase } from '@/supabaseClient';
import { API_BASE_URL } from '@/src/config/api';
import {
  WORKSPACES_UPDATED_EVENT,
  getWorkspaceHeaders,
  getWorkspaceScopedStorageKey,
} from '@/workspaceContext';
import {
  ChatMessage as ApiChatMessage,
  ChatbotApiError,
  ModelAnswerResult,
  RewriterResultPayload,
  RewriterTargetBand,
  WritingDiagnosticResult,
  WritingTaskType,
  sendChatMessage,
  runWritingDiagnostic,
  runWritingGenerateModel,
  fetchConversations,
  fetchConversationDetails,
  deleteConversation,
} from '@/services/chatbotService';

export interface Citation {
  label: string;
  href: string;
}

export interface ChatAttachment {
  id: string;
  name: string;
  kind: 'image' | 'document';
  mimeType: string;
  size: number;
  previewUrl?: string;
  base64Data?: string;
  textContent?: string;
  source?: 'upload' | 'camera';
}

export interface ChatMessageAttachmentMeta {
  id: string;
  name: string;
  kind: 'image' | 'document';
  mimeType: string;
  size: number;
  previewUrl?: string;
  source?: 'upload' | 'camera';
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  citations?: Citation[];
  attachments?: ChatMessageAttachmentMeta[];
  toolTag?: string;
  modelTag?: string;
  rewriterResult?: RewriterResultPayload;
}

export interface SendMessageOptions {
  attachments?: ChatAttachment[];
  tool?: string | null;
  model?: string;
  rewriterTaskType?: WritingTaskType;
  rewriterTargetBand?: RewriterTargetBand;
}

export interface ChatSession {
  id: string;
  title: string;
  updated_at: string;
  message_count?: number;
}

export interface ChatErrorInfo {
  code: string;
  status?: number;
  message: string;
  retryable: boolean;
  failedText: string;
}

interface RayanChatContextType {
  messages: ChatMessage[];
  currentSessionId: string | null;
  sessions: ChatSession[];
  isLoading: boolean;
  isHistoryOpen: boolean;
  setIsHistoryOpen: (open: boolean) => void;
  sendMessage: (text: string, options?: SendMessageOptions) => Promise<void>;
  startNewChat: () => void;
  switchSession: (sessionId: string) => Promise<void>;
  deleteSession: (sessionId: string) => Promise<void>;
  renameSession: (sessionId: string, newTitle: string) => void;
  userEmail: string;
  setUserEmail: (email: string) => void;
  chatError: ChatErrorInfo | null;
  clearChatError: () => void;
  retryLastMessage: () => Promise<void>;
  stopGenerating: () => void;
  regenerateLastResponse: () => Promise<void>;
  hasUnreadResponse: boolean;
  markResponsesRead: () => void;
}

const RayanChatContext = createContext<RayanChatContextType | undefined>(undefined);

function extractCitations(text: string): Citation[] {
  const citations: Citation[] = [];
  const regex = /\[([^\]]+)\]\((#[^)]+)\)/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    citations.push({
      label: match[1],
      href: match[2],
    });
  }
  return citations;
}

function readTitleOverrides(): Record<string, string> {
  try {
    const raw = localStorage.getItem(getWorkspaceScopedStorageKey('rayan_session_titles'));
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeTitleOverride(sessionId: string, title: string): void {
  try {
    const key = getWorkspaceScopedStorageKey('rayan_session_titles');
    const current = readTitleOverrides();
    current[sessionId] = title;
    localStorage.setItem(key, JSON.stringify(current));
  } catch {
    // ignore storage errors
  }
}

function readRewriterCache(): Record<string, RewriterResultPayload> {
  try {
    const raw = localStorage.getItem(getWorkspaceScopedStorageKey('rayan_rewriter_cache_v1'));
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeRewriterCache(key: string, payload: RewriterResultPayload): void {
  try {
    const storageKey = getWorkspaceScopedStorageKey('rayan_rewriter_cache_v1');
    const current = readRewriterCache();
    const entries = Object.entries(current).slice(-24);
    const next = Object.fromEntries(entries);
    next[key] = payload;
    localStorage.setItem(storageKey, JSON.stringify(next));
  } catch {
    // ignore quota errors
  }
}

function hashSummaryKey(text: string): string {
  return text.slice(0, 140).trim();
}

function formatDiagnosticMarkdown(res: WritingDiagnosticResult, taskType: WritingTaskType, targetBand: string): string {
  const { tr, cc, lr, gra } = res.criteria_scores;
  const collocations = res.high_yield_collocations?.slice(0, 8).join(', ') || 'Academic precision upgrades';
  return [
    `## AI Rewriter Diagnostic (Estimated Band ${res.overall_band.toFixed(1)} → Target ${targetBand})`,
    `**Task:** ${taskType.replace('_', ' ').toUpperCase()} · **TR/TA:** ${tr.score.toFixed(1)} · **CC:** ${cc.score.toFixed(1)} · **LR:** ${lr.score.toFixed(1)} · **GRA:** ${gra.score.toFixed(1)}`,
    '',
    `### Band ${targetBand} Upgraded Rewrite`,
    res.band_9_full_text,
    '',
    `### High-Yield Collocations`,
    collocations,
  ].join('\n');
}

function formatModelAnswerMarkdown(res: ModelAnswerResult, targetBand: string): string {
  const collocations = res.key_collocations?.slice(0, 8).join(', ') || '';
  return [
    `## AI Rewriter Model Answer (Band ${targetBand} Benchmark)`,
    `**Task:** ${res.task_type.replace('_', ' ').toUpperCase()} · **Words:** ${res.word_count} · **Topic:** ${res.prompt_summary}`,
    '',
    res.full_text,
    collocations ? `\n### Key Collocations\n${collocations}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

function buildOutgoingPayloadText(trimmed: string, options?: SendMessageOptions): string {
  const parts: string[] = [];
  if (options?.tool && options.tool !== 'AI Rewriter') {
    parts.push(`[Tool: ${options.tool}]`);
  }
  if (trimmed) {
    parts.push(trimmed);
  }
  const attachments = options?.attachments || [];
  for (const att of attachments) {
    if (att.kind === 'document' && att.textContent?.trim()) {
      const excerpt = att.textContent.trim().slice(0, 6000);
      parts.push(`[Attached Document: ${att.name}]\n\`\`\`\n${excerpt}\n\`\`\``);
    } else {
      parts.push(`[Attached ${att.kind === 'image' ? 'Image' : 'File'}: ${att.name} (${att.mimeType || 'unknown'})]`);
    }
  }
  return parts.join('\n\n').trim() || 'Help me with the attached file.';
}

export const RayanChatProvider: React.FC<{ children: React.ReactNode; initialEmail?: string }> = ({
  children,
  initialEmail = '',
}) => {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [currentSessionId, setCurrentSessionId] = useState<string | null>(null);
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [userEmail, setUserEmail] = useState<string>(initialEmail);
  const [chatError, setChatError] = useState<ChatErrorInfo | null>(null);
  const [hasUnreadResponse, setHasUnreadResponse] = useState(false);

  const abortControllerRef = useRef<AbortController | null>(null);
  const lastOptionsRef = useRef<SendMessageOptions | undefined>(undefined);
  const messagePayloadMapRef = useRef<Record<string, { outgoingText: string; options?: SendMessageOptions }>>({});

  // Sync user email from Supabase Auth if not provided
  useEffect(() => {
    let isMounted = true;
    const fetchUser = async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (session?.user?.email && isMounted && !userEmail) {
          setUserEmail(session.user.email);
        }
      } catch (err) {
        console.warn('[RAYAN_CHAT] Could not get user auth session:', err);
      }
    };
    fetchUser();
    return () => {
      isMounted = false;
    };
  }, [userEmail]);

  // Load user conversation sessions from backend and/or Supabase
  const loadSessions = useCallback(async () => {
    let resolvedEmail = userEmail;
    let hasToken = false;
    try {
      const { data: { session } } = await supabase.auth.getSession();
      hasToken = Boolean(session?.access_token);
      if (!resolvedEmail) {
        resolvedEmail = session?.user?.email || '';
      }
    } catch {
      // ignore
    }

    if (!hasToken) {
      setSessions([]);
      return;
    }

    try {
      const backendSummaries = await fetchConversations(resolvedEmail);
      if (backendSummaries) {
        const overrides = readTitleOverrides();
        setSessions(
          backendSummaries.map((s) => ({
            id: s.conversation_id,
            title: overrides[s.conversation_id] || s.title || 'Conversation',
            updated_at: s.updated_at || s.created_at || new Date().toISOString(),
            message_count: s.message_count,
          }))
        );
        return;
      }
    } catch (backendErr) {
      console.warn('[RAYAN_CHAT] Backend fetchConversations notice:', backendErr);
    }
  }, [userEmail]);

  useEffect(() => {
    loadSessions();
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session?.user?.email) {
        setUserEmail(session.user.email);
      }
      loadSessions();
    });
    const onWorkspaceChanged = () => {
      abortControllerRef.current?.abort();
      setMessages([]);
      setCurrentSessionId(null);
      setChatError(null);
      setHasUnreadResponse(false);
      loadSessions();
    };
    window.addEventListener(WORKSPACES_UPDATED_EVENT, onWorkspaceChanged);
    return () => {
      subscription.unsubscribe();
      window.removeEventListener(WORKSPACES_UPDATED_EVENT, onWorkspaceChanged);
    };
  }, [loadSessions]);

  const clearChatError = useCallback(() => {
    setChatError(null);
  }, []);

  const markResponsesRead = useCallback(() => {
    setHasUnreadResponse(false);
  }, []);

  const stopGenerating = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setIsLoading(false);
  }, []);

  const executeChatRequest = useCallback(
    async (
      outgoingText: string,
      conversationHistory: ChatMessage[],
      sessionIdToUse: string | null,
      options?: SendMessageOptions
    ) => {
      let resolvedEmail = userEmail;
      let token: string | undefined = undefined;

      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (session?.user?.email) resolvedEmail = session.user.email;
        if (session?.access_token) token = session.access_token;
      } catch {
        // ignore
      }

      abortControllerRef.current?.abort();
      const controller = new AbortController();
      abortControllerRef.current = controller;

      setChatError(null);
      setIsLoading(true);

      const attachmentsMeta = options?.attachments?.map((a) => ({
        name: a.name,
        kind: a.kind,
        mimeType: a.mimeType,
      }));

      try {
        const historyPayload: ApiChatMessage[] = conversationHistory.map((m) => ({
          id: m.id,
          role: m.role === 'assistant' ? 'model' : 'user',
          content: m.content,
          timestamp: m.timestamp,
        }));

        const res = await sendChatMessage(
          outgoingText,
          sessionIdToUse || undefined,
          historyPayload,
          resolvedEmail,
          controller.signal,
          {
            model: options?.model,
            tool: options?.tool,
            attachmentsMeta,
          }
        );

        const replyContent = res.response || '';
        const citations = extractCitations(replyContent);

        const aiMsg: ChatMessage = {
          id: crypto.randomUUID(),
          role: 'assistant',
          content: replyContent,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          citations,
          modelTag: options?.model && options.model !== 'auto' ? options.model : undefined,
        };

        setMessages((prev) => [...prev, aiMsg]);
        setHasUnreadResponse(true);
        if (res.conversation_id) {
          setCurrentSessionId(res.conversation_id);
        }
        loadSessions();
      } catch (err: any) {
        if (err?.name === 'AbortError' || controller.signal.aborted) {
          return;
        }

        const apiErr = err instanceof ChatbotApiError ? err : null;
        const errCode = apiErr?.code || err?.code || '';
        const errStatus = apiErr?.status || err?.status;

        // Preserve & surface workspace suspension / AI credit exhaustion directly
        if (
          apiErr?.isQuotaOrSuspension ||
          errCode === 'ORG_SUSPENDED' ||
          errCode === 'AI_CREDITS_EXHAUSTED' ||
          errStatus === 402 ||
          errStatus === 403
        ) {
          setChatError({
            code: errCode || (errStatus === 402 ? 'AI_CREDITS_EXHAUSTED' : 'ORG_SUSPENDED'),
            status: errStatus,
            message: err?.message || 'Workspace quota or access restriction encountered.',
            retryable: false,
            failedText: outgoingText,
          });
          return;
        }

        console.error('[RAYAN_CHAT] Send failed, attempting secondary route:', err);

        // Attempt secondary generic `/api/chat/message` fallback if available
        try {
          const response = await fetch(`${API_BASE_URL}/api/chat/message`, {
            method: 'POST',
            signal: controller.signal,
            headers: {
              'Content-Type': 'application/json',
              ...getWorkspaceHeaders(),
              ...(token ? { Authorization: `Bearer ${token}` } : {}),
            },
            body: JSON.stringify({
              message: outgoingText,
              session_id: sessionIdToUse,
              model_preference: options?.model && options.model !== 'auto' ? options.model : undefined,
            }),
          });

          if (!response.ok) throw new Error(`HTTP ${response.status}`);
          const data = await response.json();

          const replyContent = data.reply || data.content || data.response || '';
          const citations = data.citations || extractCitations(replyContent);

          const aiMsg: ChatMessage = {
            id: crypto.randomUUID(),
            role: 'assistant',
            content: replyContent,
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            citations,
          };

          setMessages((prev) => [...prev, aiMsg]);
          setHasUnreadResponse(true);
          if (data.session_id) setCurrentSessionId(data.session_id);
          loadSessions();
        } catch (secondErr: any) {
          if (secondErr?.name === 'AbortError' || controller.signal.aborted) {
            return;
          }
          console.error('[RAYAN_CHAT] Secondary endpoint failed:', secondErr);
          setChatError({
            code: errCode || (errStatus === 503 ? 'AI_SERVICE_UNAVAILABLE' : 'NETWORK_ERROR'),
            status: errStatus || 503,
            message:
              err?.message ||
              'Stephen AI Advisor is temporarily unreachable. Please check your connection and retry.',
            retryable: true,
            failedText: outgoingText,
          });
        }
      } finally {
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null;
        }
        setIsLoading(false);
      }
    },
    [userEmail, loadSessions]
  );

  const executeRewriterRequest = useCallback(
    async (
      rawText: string,
      conversationHistory: ChatMessage[],
      sessionIdToUse: string | null,
      options: SendMessageOptions
    ) => {
      const attachments = options.attachments || [];
      const imageAttachment = attachments.find(
        (a) => a.kind === 'image' && (a.base64Data || a.previewUrl)
      );
      const docTextParts = attachments
        .filter((a) => a.kind === 'document' && a.textContent?.trim())
        .map((a) => a.textContent!.trim());
      const hasBinaryOnlyDoc = attachments.some(
        (a) => a.kind === 'document' && !a.textContent?.trim()
      );

      const combinedText = [rawText, ...docTextParts].filter(Boolean).join('\n\n').trim();
      const wordCount = combinedText ? combinedText.split(/\s+/).filter(Boolean).length : 0;
      const taskType: WritingTaskType = options.rewriterTaskType || 'task2';
      const targetBand: RewriterTargetBand = options.rewriterTargetBand || '8.5';

      // Non-image binary documents (.pdf/.doc/.docx) without enough text fall back cleanly to chat pipeline
      if (!imageAttachment && hasBinaryOnlyDoc && wordCount < 25 && wordCount === 0) {
        const fallbackPayload = buildOutgoingPayloadText(
          rawText || 'Please review and rewrite the attached document to IELTS Band 8.5+.',
          { ...options, tool: 'AI Rewriter' }
        );
        await executeChatRequest(fallbackPayload, conversationHistory, sessionIdToUse, options);
        return;
      }

      abortControllerRef.current?.abort();
      const controller = new AbortController();
      abortControllerRef.current = controller;

      setChatError(null);
      setIsLoading(true);

      try {
        let rewriterPayload: RewriterResultPayload;
        let markdownSummary: string;

        if (!imageAttachment && wordCount >= 25) {
          const diagnostic = await runWritingDiagnostic({
            essay_text: combinedText,
            task_type: taskType,
            target_band: targetBand,
            prompt_text: null,
            signal: controller.signal,
          });
          rewriterPayload = {
            mode: 'diagnostic',
            data: diagnostic,
            taskType,
            targetBand,
          };
          markdownSummary = formatDiagnosticMarkdown(diagnostic, taskType, targetBand);
        } else if (imageAttachment || wordCount > 0) {
          const modelBand: RewriterTargetBand = options.rewriterTargetBand || '9.0';
          const modelRes = await runWritingGenerateModel({
            task_type: taskType,
            prompt_text:
              combinedText ||
              'Analyze the attached IELTS Writing question paper or chart and compose a Band 9.0 model answer.',
            image_base64: imageAttachment?.base64Data || imageAttachment?.previewUrl || null,
            target_band: modelBand,
            signal: controller.signal,
          });
          rewriterPayload = {
            mode: 'model',
            data: modelRes,
            taskType,
            targetBand: modelBand,
          };
          markdownSummary = formatModelAnswerMarkdown(modelRes, modelBand);
        } else {
          // Nothing text/image provided — fall back to chat pipeline
          const fallbackPayload = buildOutgoingPayloadText(rawText, options);
          if (abortControllerRef.current === controller) {
            abortControllerRef.current = null;
          }
          setIsLoading(false);
          await executeChatRequest(fallbackPayload, conversationHistory, sessionIdToUse, options);
          return;
        }

        const aiMsg: ChatMessage = {
          id: crypto.randomUUID(),
          role: 'assistant',
          content: markdownSummary,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          toolTag: 'AI Rewriter',
          rewriterResult: rewriterPayload,
        };

        writeRewriterCache(hashSummaryKey(markdownSummary), rewriterPayload);
        setMessages((prev) => [...prev, aiMsg]);
        setHasUnreadResponse(true);
      } catch (err: any) {
        if (err?.name === 'AbortError' || controller.signal.aborted) {
          return;
        }

        const apiErr = err instanceof ChatbotApiError ? err : null;
        const errCode = apiErr?.code || err?.code || '';
        const errStatus = apiErr?.status || err?.status;

        if (
          apiErr?.isQuotaOrSuspension ||
          errCode === 'ORG_SUSPENDED' ||
          errCode === 'AI_CREDITS_EXHAUSTED' ||
          errStatus === 402 ||
          errStatus === 403
        ) {
          setChatError({
            code: errCode || (errStatus === 402 ? 'AI_CREDITS_EXHAUSTED' : 'ORG_SUSPENDED'),
            status: errStatus,
            message: err?.message || 'Workspace quota or access restriction encountered.',
            retryable: false,
            failedText: rawText,
          });
          return;
        }

        // Graceful fallback to chat pipeline carrying attachment & text context
        console.warn('[RAYAN_CHAT] AI Rewriter endpoint fallback to chat pipeline:', err);
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null;
        }
        setIsLoading(false);
        const fallbackPayload = [
          '[Tool: AI Rewriter · Fallback Mode]',
          buildOutgoingPayloadText(
            rawText || 'Please rewrite or generate a Band 8.5+ IELTS Writing model response for the attached item.',
            options
          ),
        ].join('\n\n');
        await executeChatRequest(fallbackPayload, conversationHistory, sessionIdToUse, options);
        return;
      } finally {
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null;
        }
        setIsLoading(false);
      }
    },
    [executeChatRequest]
  );

  const sendMessage = useCallback(
    async (userText: string, options?: SendMessageOptions) => {
      const trimmed = userText.trim();
      const attachments = options?.attachments || [];
      if ((!trimmed && attachments.length === 0) || isLoading) return;

      lastOptionsRef.current = options;

      const visibleContent =
        trimmed ||
        (attachments.length === 1
          ? `Attached ${attachments[0].name}`
          : `Attached ${attachments.length} files`);

      const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      const userMsgId = crypto.randomUUID();
      const userMsg: ChatMessage = {
        id: userMsgId,
        role: 'user',
        content: visibleContent,
        timestamp: timeStr,
        attachments: attachments.length
          ? attachments.map((a) => ({
              id: a.id,
              name: a.name,
              kind: a.kind,
              mimeType: a.mimeType,
              size: a.size,
              previewUrl: a.previewUrl,
              source: a.source,
            }))
          : undefined,
        toolTag: options?.tool || undefined,
        modelTag: options?.model && options.model !== 'auto' ? options.model : undefined,
      };

      const outgoingText = buildOutgoingPayloadText(trimmed, options);
      messagePayloadMapRef.current[userMsgId] = { outgoingText, options };

      const nextMessages = [...messages, userMsg];
      setMessages(nextMessages);

      if (options?.tool === 'AI Rewriter') {
        await executeRewriterRequest(trimmed, nextMessages, currentSessionId, options);
      } else {
        await executeChatRequest(outgoingText, nextMessages, currentSessionId, options);
      }
    },
    [isLoading, messages, currentSessionId, executeChatRequest, executeRewriterRequest]
  );

  const retryLastMessage = useCallback(async () => {
    if (!chatError?.failedText || isLoading) return;
    const failedText = chatError.failedText;
    const lastMsg = messages[messages.length - 1];
    if (lastMsg?.role === 'user') {
      const cached = messagePayloadMapRef.current[lastMsg.id];
      const opts = cached?.options || lastOptionsRef.current;
      if (opts?.tool === 'AI Rewriter') {
        await executeRewriterRequest(lastMsg.content, messages, currentSessionId, opts);
      } else {
        await executeChatRequest(cached?.outgoingText || failedText, messages, currentSessionId, opts);
      }
    } else {
      await sendMessage(failedText, lastOptionsRef.current);
    }
  }, [chatError, isLoading, messages, currentSessionId, executeChatRequest, executeRewriterRequest, sendMessage]);

  const regenerateLastResponse = useCallback(async () => {
    if (isLoading || messages.length === 0) return;

    // Find the last user message and truncate any assistant message(s) after it
    let lastUserIdx = -1;
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].role === 'user') {
        lastUserIdx = i;
        break;
      }
    }
    if (lastUserIdx === -1) return;

    const baseHistory = messages.slice(0, lastUserIdx + 1);
    const targetUserMsg = baseHistory[lastUserIdx];
    const cached = messagePayloadMapRef.current[targetUserMsg.id];
    const opts = cached?.options || (targetUserMsg.toolTag ? { tool: targetUserMsg.toolTag } : undefined);

    setMessages(baseHistory);
    if (opts?.tool === 'AI Rewriter') {
      await executeRewriterRequest(targetUserMsg.content, baseHistory, currentSessionId, opts);
    } else {
      await executeChatRequest(
        cached?.outgoingText || targetUserMsg.content,
        baseHistory,
        currentSessionId,
        opts
      );
    }
  }, [isLoading, messages, currentSessionId, executeChatRequest, executeRewriterRequest]);

  const startNewChat = useCallback(() => {
    abortControllerRef.current?.abort();
    setMessages([]);
    setCurrentSessionId(null);
    setChatError(null);
    setHasUnreadResponse(false);
  }, []);

  const switchSession = useCallback(async (sessionId: string) => {
    if (!sessionId) return;
    abortControllerRef.current?.abort();
    setChatError(null);
    setIsLoading(true);
    setCurrentSessionId(sessionId);

    try {
      const detail = await fetchConversationDetails(sessionId);
      if (detail && detail.messages && detail.messages.length > 0) {
        const rewriterCache = readRewriterCache();
        setMessages(
          detail.messages.map((m: any, idx: number) => {
            const content = m.content || '';
            const cachedRewriter = rewriterCache[hashSummaryKey(content)];
            return {
              id: m.id || `msg-${idx}-${Date.now()}`,
              role: m.role === 'model' || m.role === 'assistant' ? 'assistant' : 'user',
              content,
              timestamp: m.timestamp
                ? new Date(m.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                : '',
              citations: extractCitations(content),
              rewriterResult: cachedRewriter,
            };
          })
        );
        return;
      }
      setMessages([]);
    } catch (err) {
      console.warn('[RAYAN_CHAT] fetchConversationDetails failed:', err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  const deleteSession = useCallback(
    async (sessionId: string) => {
      try {
        await deleteConversation(sessionId);
      } catch (err) {
        console.warn('[RAYAN_CHAT] Backend delete error:', err);
      }

      setSessions((prev) => prev.filter((s) => s.id !== sessionId));
      if (currentSessionId === sessionId) {
        startNewChat();
      }
    },
    [currentSessionId, startNewChat]
  );

  const renameSession = useCallback((sessionId: string, newTitle: string) => {
    const clean = newTitle.trim();
    if (!clean) return;
    writeTitleOverride(sessionId, clean);
    setSessions((prev) =>
      prev.map((s) => (s.id === sessionId ? { ...s, title: clean } : s))
    );
  }, []);

  return (
    <RayanChatContext.Provider
      value={{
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
        userEmail,
        setUserEmail,
        chatError,
        clearChatError,
        retryLastMessage,
        stopGenerating,
        regenerateLastResponse,
        hasUnreadResponse,
        markResponsesRead,
      }}
    >
      {children}
    </RayanChatContext.Provider>
  );
};

export const useRayanChat = () => {
  const ctx = useContext(RayanChatContext);
  if (!ctx) {
    throw new Error('useRayanChat must be used within a RayanChatProvider');
  }
  return ctx;
};

export default RayanChatContext;
