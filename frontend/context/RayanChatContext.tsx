import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { supabase } from '@/supabaseClient';
import { API_BASE_URL } from '@/src/config/api';
import { WORKSPACES_UPDATED_EVENT } from '@/workspaceContext';
import {
  ChatMessage as ApiChatMessage,
  sendChatMessage,
  fetchConversations,
  fetchConversationDetails,
  deleteConversation,
} from '@/services/chatbotService';

export interface Citation {
  label: string;
  href: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  citations?: Citation[];
}

export interface ChatSession {
  id: string;
  title: string;
  updated_at: string;
  message_count?: number;
}

interface RayanChatContextType {
  messages: ChatMessage[];
  currentSessionId: string | null;
  sessions: ChatSession[];
  isLoading: boolean;
  isHistoryOpen: boolean;
  setIsHistoryOpen: (open: boolean) => void;
  sendMessage: (text: string) => Promise<void>;
  startNewChat: () => void;
  switchSession: (sessionId: string) => Promise<void>;
  deleteSession: (sessionId: string) => Promise<void>;
  userEmail: string;
  setUserEmail: (email: string) => void;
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
    } catch (e) {
      // ignore
    }

    if (!hasToken) {
      setSessions([]);
      return;
    }

    try {
      // 1. Fetch from backend advisor conversations API (auth token attached in chatbotService)
      const backendSummaries = await fetchConversations(resolvedEmail);
      if (backendSummaries) {
        setSessions(
          backendSummaries.map((s) => ({
            id: s.conversation_id,
            title: s.title || 'Conversation',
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
      setMessages([]);
      setCurrentSessionId(null);
      loadSessions();
    };
    window.addEventListener(WORKSPACES_UPDATED_EVENT, onWorkspaceChanged);
    return () => {
      subscription.unsubscribe();
      window.removeEventListener(WORKSPACES_UPDATED_EVENT, onWorkspaceChanged);
    };
  }, [loadSessions]);

  const sendMessage = async (userText: string) => {
    const trimmed = userText.trim();
    if (!trimmed || isLoading) return;

    let resolvedEmail = userEmail;
    let token: string | undefined = undefined;

    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (session?.user?.email) resolvedEmail = session.user.email;
      if (session?.access_token) token = session.access_token;
    } catch (e) {
      // ignore
    }

    const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const userMsg: ChatMessage = {
      id: crypto.randomUUID(),
      role: 'user',
      content: trimmed,
      timestamp: timeStr,
    };

    const previousMessages = [...messages, userMsg];
    setMessages(previousMessages);
    setIsLoading(true);

    try {
      // Format history payload for backend
      const historyPayload: ApiChatMessage[] = previousMessages.map((m) => ({
        id: m.id,
        role: m.role === 'assistant' ? 'model' : 'user',
        content: m.content,
        timestamp: m.timestamp,
      }));

      // Call canonical backend endpoint
      const res = await sendChatMessage(
        trimmed,
        currentSessionId || undefined,
        historyPayload,
        resolvedEmail
      );

      const replyContent = res.response || '';
      const citations = extractCitations(replyContent);

      const aiMsg: ChatMessage = {
        id: crypto.randomUUID(),
        role: 'assistant',
        content: replyContent,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        citations,
      };

      setMessages((prev) => [...prev, aiMsg]);
      if (res.conversation_id) {
        setCurrentSessionId(res.conversation_id);
      }
      loadSessions();
    } catch (err) {
      console.error('[RAYAN_CHAT] Send failed, attempting secondary route:', err);

      // Attempt secondary generic `/api/chat/message` fallback if available
      try {
        const response = await fetch(`${API_BASE_URL}/api/chat/message`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({
            message: trimmed,
            session_id: currentSessionId,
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
        if (data.session_id) setCurrentSessionId(data.session_id);
        loadSessions();
      } catch (secondErr) {
        console.error('[RAYAN_CHAT] Secondary endpoint failed:', secondErr);
        setMessages((prev) => [
          ...prev,
          {
            id: crypto.randomUUID(),
            role: 'assistant',
            content:
              "Sorry, I encountered an issue processing your request. Please check your connection and try again.",
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          },
        ]);
      }
    } finally {
      setIsLoading(false);
    }
  };

  const startNewChat = () => {
    setMessages([]);
    setCurrentSessionId(null);
  };

  const switchSession = async (sessionId: string) => {
    if (!sessionId) return;
    setIsLoading(true);
    setCurrentSessionId(sessionId);

    try {
      // 1. First attempt to load via chatbotService
      const detail = await fetchConversationDetails(sessionId);
      if (detail && detail.messages && detail.messages.length > 0) {
        setMessages(
          detail.messages.map((m: any, idx: number) => ({
            id: m.id || `msg-${idx}-${Date.now()}`,
            role: m.role === 'model' || m.role === 'assistant' ? 'assistant' : 'user',
            content: m.content || '',
            timestamp: m.timestamp
              ? new Date(m.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
              : '',
            citations: extractCitations(m.content || ''),
          }))
        );
        return;
      }
    } catch (err) {
      console.warn('[RAYAN_CHAT] fetchConversationDetails failed:', err);
    } finally {
      setIsLoading(false);
    }
  };

  const deleteSession = async (sessionId: string) => {
    try {
      await deleteConversation(sessionId);
    } catch (err) {
      console.warn('[RAYAN_CHAT] Backend delete error:', err);
    }

    setSessions((prev) => prev.filter((s) => s.id !== sessionId));
    if (currentSessionId === sessionId) {
      startNewChat();
    }
  };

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
        userEmail,
        setUserEmail,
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
