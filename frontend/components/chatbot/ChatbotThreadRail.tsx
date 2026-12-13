import React, { useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Plus,
  Search,
  Trash2,
  Pencil,
  Check,
  X,
  MessageSquare,
  Building2,
  ShieldCheck,
} from 'lucide-react';
import type { ChatSession } from '@/context/RayanChatContext';
import './chatbotMotion.css';

interface ChatbotThreadRailProps {
  isOpen: boolean;
  onCloseMobile: () => void;
  sessions: ChatSession[];
  currentSessionId: string | null;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onNewChat: () => void;
  onSelectSession: (id: string) => void;
  onDeleteSession: (id: string) => void;
  onRenameSession: (id: string, title: string) => void;
  workspaceLabel: string;
  isEnterprise: boolean;
}

type DateBucket = 'Today' | 'Previous 7 Days' | 'Earlier';

function getDateBucket(isoDate: string): DateBucket {
  if (!isoDate) return 'Earlier';
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return 'Earlier';

  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const sevenDaysAgo = startOfToday - 7 * 24 * 60 * 60 * 1000;
  const t = d.getTime();

  if (t >= startOfToday) return 'Today';
  if (t >= sevenDaysAgo) return 'Previous 7 Days';
  return 'Earlier';
}

export const ChatbotThreadRail: React.FC<ChatbotThreadRailProps> = ({
  isOpen,
  onCloseMobile,
  sessions,
  currentSessionId,
  searchQuery,
  onSearchChange,
  onNewChat,
  onSelectSession,
  onDeleteSession,
  onRenameSession,
  workspaceLabel,
  isEnterprise,
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');

  const filteredSessions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return sessions;
    return sessions.filter((s) => (s.title || '').toLowerCase().includes(q));
  }, [sessions, searchQuery]);

  const grouped = useMemo(() => {
    const buckets: Record<DateBucket, ChatSession[]> = {
      Today: [],
      'Previous 7 Days': [],
      Earlier: [],
    };
    for (const s of filteredSessions) {
      buckets[getDateBucket(s.updated_at)].push(s);
    }
    return (['Today', 'Previous 7 Days', 'Earlier'] as DateBucket[])
      .map((label) => ({ label, items: buckets[label] }))
      .filter((g) => g.items.length > 0);
  }, [filteredSessions]);

  const startRename = (e: React.MouseEvent, s: ChatSession) => {
    e.stopPropagation();
    setEditingId(s.id);
    setEditingTitle(s.title || 'Conversation');
  };

  const commitRename = (e?: React.FormEvent | React.MouseEvent) => {
    e?.stopPropagation();
    e?.preventDefault();
    if (editingId && editingTitle.trim()) {
      onRenameSession(editingId, editingTitle);
    }
    setEditingId(null);
    setEditingTitle('');
  };

  const cancelRename = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    setEditingId(null);
    setEditingTitle('');
  };

  return (
    <>
      {/* Mobile scrim when open */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onCloseMobile}
            className="fixed inset-0 bg-black/55 backdrop-blur-[2px] z-30 md:hidden"
          />
        )}
      </AnimatePresence>

      {/* Collapsible Left Thread Rail */}
      <AnimatePresence initial={false}>
        {isOpen && (
          <motion.aside
            initial={{ width: 0, opacity: 0, x: -16 }}
            animate={{ width: 260, opacity: 1, x: 0 }}
            exit={{ width: 0, opacity: 0, x: -16 }}
            transition={{ type: 'spring', stiffness: 380, damping: 32 }}
            className="fixed md:relative top-0 left-0 h-full w-[260px] shrink-0 z-40 md:z-20 overflow-hidden border-r border-white/[0.08] bg-[#0C0D12]/90 md:bg-[rgba(14,16,21,0.72)] backdrop-blur-2xl flex flex-col"
            style={{
              boxShadow: 'inset -1px 0 0 0 rgba(255,255,255,0.04)',
            }}
          >
            <div className="w-[260px] h-full flex flex-col">
              {/* Top Controls: + New Chat & Search */}
              <div className="p-3.5 space-y-2.5 border-b border-white/[0.06]">
                <button
                  type="button"
                  onClick={() => {
                    onNewChat();
                    onCloseMobile();
                  }}
                  className="chatbot-spring-btn lg-surface w-full flex items-center justify-between px-3.5 py-2.5 rounded-full text-[13px] font-medium text-[#F4F4F5] hover:bg-white/[0.1] cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2">
                    <Plus className="w-4 h-4" strokeWidth={1.75} />
                    <span>New Chat</span>
                  </span>
                  <span className="text-[10px] font-mono text-[#9CA3AF] px-1.5 py-0.5 rounded bg-white/[0.05]">
                    ⌘K
                  </span>
                </button>

                <div className="relative">
                  <Search
                    className="w-3.5 h-3.5 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    strokeWidth={1.75}
                  />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => onSearchChange(e.target.value)}
                    placeholder="Search threads..."
                    className="lg-recessed w-full rounded-[12px] pl-8 pr-3 py-1.5 text-[12px] text-[#F4F4F5] placeholder-[#9CA3AF]/60 focus:outline-none focus:border-white/[0.16]"
                  />
                </div>
              </div>

              {/* Grouped Supabase Conversations */}
              <div className="flex-1 overflow-y-auto chatbot-scroll px-2.5 py-3 space-y-4">
                {grouped.length === 0 ? (
                  <div className="px-3 py-8 text-center">
                    <div className="w-9 h-9 rounded-[12px] lg-recessed flex items-center justify-center mx-auto mb-2.5 text-[#9CA3AF]">
                      <MessageSquare className="w-4 h-4" strokeWidth={1.75} />
                    </div>
                    <p className="text-[12px] font-medium text-[#D4D4D8]">
                      {searchQuery ? 'No matching threads' : 'No saved threads yet'}
                    </p>
                    <p className="text-[11px] text-[#9CA3AF] mt-1 leading-relaxed">
                      {searchQuery
                        ? 'Try a different keyword.'
                        : 'Start a conversation to keep your IELTS history synced.'}
                    </p>
                  </div>
                ) : (
                  grouped.map((group) => (
                    <div key={group.label} className="space-y-1">
                      <div className="px-2.5 pb-1 text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[#9CA3AF]/70">
                        {group.label}
                      </div>
                      {group.items.map((s) => {
                        const isActive = currentSessionId === s.id;
                        const isEditing = editingId === s.id;

                        return (
                          <div
                            key={s.id}
                            onClick={() => {
                              if (!isEditing) {
                                onSelectSession(s.id);
                                onCloseMobile();
                              }
                            }}
                            className={`group flex items-center justify-between gap-2 px-2.5 py-2 rounded-[12px] text-[12.5px] cursor-pointer transition-colors ${
                              isActive
                                ? 'bg-white/[0.09] text-[#F4F4F5] border border-white/[0.1] shadow-[inset_0_1px_0_0_rgba(255,255,255,0.1)]'
                                : 'text-[#9CA3AF] hover:text-[#F4F4F5] hover:bg-white/[0.04] border border-transparent'
                            }`}
                          >
                            {isEditing ? (
                              <form
                                onSubmit={commitRename}
                                onClick={(e) => e.stopPropagation()}
                                className="flex items-center gap-1 flex-1 min-w-0"
                              >
                                <input
                                  type="text"
                                  value={editingTitle}
                                  onChange={(e) => setEditingTitle(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Escape') cancelRename();
                                  }}
                                  autoFocus
                                  className="lg-recessed flex-1 min-w-0 px-2 py-1 rounded-[8px] text-[12px] text-[#F4F4F5] focus:outline-none"
                                />
                                <button
                                  type="submit"
                                  className="p-1 rounded text-emerald-300 hover:bg-white/[0.08] cursor-pointer"
                                  title="Save title"
                                >
                                  <Check className="w-3.5 h-3.5" strokeWidth={2} />
                                </button>
                                <button
                                  type="button"
                                  onClick={cancelRename}
                                  className="p-1 rounded text-[#9CA3AF] hover:text-[#F4F4F5] hover:bg-white/[0.08] cursor-pointer"
                                  title="Cancel"
                                >
                                  <X className="w-3.5 h-3.5" strokeWidth={2} />
                                </button>
                              </form>
                            ) : (
                              <>
                                <span className="truncate flex-1 font-medium leading-snug">
                                  {s.title || 'Untitled Session'}
                                </span>
                                <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                                  <button
                                    type="button"
                                    onClick={(e) => startRename(e, s)}
                                    className="p-1 rounded-md text-[#9CA3AF] hover:text-[#F4F4F5] hover:bg-white/[0.08] cursor-pointer"
                                    title="Rename thread"
                                    aria-label="Rename thread"
                                  >
                                    <Pencil className="w-3 h-3" strokeWidth={1.75} />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onDeleteSession(s.id);
                                    }}
                                    className="p-1 rounded-md text-[#9CA3AF] hover:text-rose-300 hover:bg-rose-500/10 cursor-pointer"
                                    title="Delete thread"
                                    aria-label="Delete thread"
                                  >
                                    <Trash2 className="w-3 h-3" strokeWidth={1.75} />
                                  </button>
                                </div>
                              </>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ))
                )}
              </div>

              {/* Active Workspace Scope Footer */}
              <div className="p-3 border-t border-white/[0.06]">
                <div className="lg-recessed rounded-[14px] px-3 py-2.5 flex items-center gap-2.5">
                  <div
                    className={`w-7 h-7 rounded-[9px] flex items-center justify-center shrink-0 border ${
                      isEnterprise
                        ? 'bg-amber-400/10 border-amber-300/20 text-amber-300'
                        : 'bg-white/[0.06] border-white/[0.1] text-[#D4D4D8]'
                    }`}
                  >
                    {isEnterprise ? (
                      <Building2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                    ) : (
                      <ShieldCheck className="w-3.5 h-3.5" strokeWidth={1.75} />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-[10px] uppercase tracking-[0.06em] text-[#9CA3AF] font-medium">
                      Workspace Scope
                    </div>
                    <div className="text-[12px] font-medium text-[#F4F4F5] truncate">
                      {workspaceLabel}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </motion.aside>
        )}
      </AnimatePresence>
    </>
  );
};

export default ChatbotThreadRail;
