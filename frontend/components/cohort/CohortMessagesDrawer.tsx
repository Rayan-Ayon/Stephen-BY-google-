import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Send, X } from 'lucide-react';
import { CohortDirectThread } from './cohortTypes';
import { CohortAvatar } from './CohortPrimitives';
import { LIQUID_SPRING } from './CohortGlassPrimitives';

interface CohortMessagesDrawerProps {
  open: boolean;
  threads: CohortDirectThread[];
  activeThreadId: string | null;
  onSelectThread: (threadId: string) => void;
  onSendMessage: (threadId: string, body: string) => void;
  onClose: () => void;
}

export const CohortMessagesDrawer: React.FC<CohortMessagesDrawerProps> = ({
  open,
  threads,
  activeThreadId,
  onSelectThread,
  onSendMessage,
  onClose,
}) => {
  const [replyText, setReplyText] = useState('');
  const [dragX, setDragX] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const startXRef = useRef<number | null>(null);

  const resolvedThread =
    threads.find((t) => t.id === activeThreadId) || threads[0] || null;

  useEffect(() => {
    if (!open) {
      setDragX(0);
      setIsDragging(false);
      startXRef.current = null;
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const handleDragPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    startXRef.current = e.clientX;
    setIsDragging(true);
  };

  const handleDragPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging || startXRef.current === null) return;
    const delta = Math.max(0, e.clientX - startXRef.current);
    setDragX(delta);
  };

  const handleDragPointerUp = () => {
    if (!isDragging) return;
    setIsDragging(false);
    startXRef.current = null;
    if (dragX > 100) {
      onClose();
    } else {
      setDragX(0);
    }
  };

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    if (!resolvedThread || !replyText.trim()) return;
    onSendMessage(resolvedThread.id, replyText);
    setReplyText('');
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.22 }}
          onClick={onClose}
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[10px] flex justify-end"
        >
          <motion.div
            onClick={(e) => e.stopPropagation()}
            initial={{ x: '100%', opacity: 0.9 }}
            animate={{
              x: dragX,
              opacity: Math.max(0.55, 1 - dragX / 420),
            }}
            exit={{ x: '100%', opacity: 0.85 }}
            transition={isDragging ? { duration: 0 } : LIQUID_SPRING}
            className="relative w-full max-w-2xl h-full cohort-glass-floating border-y-0 border-r-0 rounded-l-[24px] flex flex-col overflow-hidden"
          >
            {/* Left Vertical iOS Drag-Right Grabber Rail */}
            <div
              onPointerDown={handleDragPointerDown}
              onPointerMove={handleDragPointerMove}
              onPointerUp={handleDragPointerUp}
              onPointerCancel={handleDragPointerUp}
              className="absolute left-0 top-14 bottom-0 w-3 z-20 flex items-center justify-center cursor-ew-resize touch-none select-none"
              title="Drag right to close"
            >
              <span className="w-1 h-12 rounded-full bg-white/20 hover:bg-white/35 transition-colors" />
            </div>

            {/* Header (also supports drag-right-to-dismiss) */}
            <div
              onPointerDown={handleDragPointerDown}
              onPointerMove={handleDragPointerMove}
              onPointerUp={handleDragPointerUp}
              onPointerCancel={handleDragPointerUp}
              className="h-14 px-5 border-b border-white/[0.07] flex items-center justify-between shrink-0 cursor-grab active:cursor-grabbing touch-none select-none"
            >
              <div className="flex items-center gap-3">
                <span className="sm:hidden w-1 h-6 rounded-full bg-white/25" />
                <div>
                  <h2 className="text-sm font-semibold text-[#F4F4F5]">Cohort Direct Messages</h2>
                  <p className="text-[11px] text-[#71717A]">Instructors &amp; batch classmates</p>
                </div>
              </div>
              <button
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={onClose}
                className="w-8 h-8 rounded-full cohort-glass-icon-btn text-[#A1A1AA] hover:text-[#F4F4F5] flex items-center justify-center"
                aria-label="Close messages"
              >
                <X className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>

            {/* Two-Pane Body */}
            <div className="flex-1 min-h-0 flex flex-col sm:flex-row">
              {/* Thread List */}
              <div className="sm:w-64 border-b sm:border-b-0 sm:border-r border-white/[0.06] overflow-y-auto max-h-48 sm:max-h-none divide-y divide-white/[0.06]">
                {threads.map((thread) => {
                  const selected = resolvedThread?.id === thread.id;
                  const isStaff =
                    thread.participantRole === 'instructor' || thread.participantRole === 'admin';
                  const lastMsg = thread.messages[thread.messages.length - 1];

                  return (
                    <button
                      key={thread.id}
                      type="button"
                      onClick={() => onSelectThread(thread.id)}
                      className={`w-full px-4 py-3 text-left transition-colors flex items-start gap-3 ${
                        selected ? 'bg-white/[0.07]' : 'hover:bg-white/[0.04]'
                      }`}
                    >
                      <CohortAvatar
                        initials={thread.participantInitials}
                        size="sm"
                        isInstructor={isStaff}
                        isOnline={thread.isOnline}
                      />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-[#F4F4F5] truncate">
                            {thread.participantName}
                          </span>
                          {thread.unreadCount > 0 && (
                            <span className="px-1.5 py-0.5 rounded-full bg-[#F59E0B] text-[#0B0C0F] text-[10px] font-bold tabular-nums">
                              {thread.unreadCount}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-[#71717A] truncate mt-0.5">
                          {lastMsg ? lastMsg.body : thread.participantSubtitle}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Active Conversation */}
              <div className="flex-1 min-w-0 flex flex-col">
                {resolvedThread ? (
                  <>
                    <div className="px-5 py-3 border-b border-white/[0.06] flex items-center gap-3 shrink-0">
                      <CohortAvatar
                        initials={resolvedThread.participantInitials}
                        size="sm"
                        isInstructor={
                          resolvedThread.participantRole === 'instructor' ||
                          resolvedThread.participantRole === 'admin'
                        }
                        isOnline={resolvedThread.isOnline}
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="text-xs font-semibold text-[#F4F4F5] truncate">
                            {resolvedThread.participantName}
                          </p>
                          {(resolvedThread.participantRole === 'instructor' ||
                            resolvedThread.participantRole === 'admin') && (
                            <span className="px-1.5 py-0.5 rounded bg-[rgba(245,158,11,0.12)] text-[#F59E0B] text-[10px] font-medium">
                              Instructor
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-[#71717A] truncate">
                          {resolvedThread.participantSubtitle}
                        </p>
                      </div>
                    </div>

                    <div className="flex-1 overflow-y-auto p-5 space-y-3">
                      {resolvedThread.messages.length === 0 ? (
                        <div className="py-10 text-center text-xs text-[#71717A]">
                          Start a conversation with {resolvedThread.participantName}.
                        </div>
                      ) : (
                        resolvedThread.messages.map((msg) => (
                          <motion.div
                            key={msg.id}
                            initial={{ opacity: 0, y: 8, scale: 0.96 }}
                            animate={{ opacity: 1, y: 0, scale: 1 }}
                            transition={LIQUID_SPRING}
                            className={`flex flex-col ${msg.isMe ? 'items-end' : 'items-start'}`}
                          >
                            <div
                              className={`max-w-[82%] rounded-[16px] px-3.5 py-2.5 text-xs leading-relaxed border ${
                                msg.isMe
                                  ? 'bg-[rgba(245,158,11,0.12)] border-[#F59E0B]/35 text-[#F4F4F5]'
                                  : 'cohort-glass-well text-[#A1A1AA]'
                              }`}
                            >
                              {msg.body}
                            </div>
                            <span className="text-[10px] text-[#71717A] mt-1 px-1">
                              {msg.timestampLabel}
                            </span>
                          </motion.div>
                        ))
                      )}
                    </div>

                    <form
                      onSubmit={handleSend}
                      className="p-4 border-t border-white/[0.06] flex items-center gap-2.5 shrink-0"
                    >
                      <input
                        type="text"
                        value={replyText}
                        onChange={(e) => setReplyText(e.target.value)}
                        placeholder={`Message ${resolvedThread.participantName}...`}
                        className="flex-1 h-9 px-3.5 rounded-full cohort-glass-well text-xs text-[#F4F4F5] placeholder:text-[#71717A] focus:outline-none focus:border-white/[0.2]"
                      />
                      <motion.button
                        type="submit"
                        whileTap={{ scale: 0.93 }}
                        disabled={!replyText.trim()}
                        className="h-9 px-4 rounded-full bg-[#F59E0B] hover:bg-[#D97706] text-[#0B0C0F] text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-40 transition-colors"
                      >
                        <Send className="w-3.5 h-3.5" strokeWidth={2} />
                        <span>Send</span>
                      </motion.button>
                    </form>
                  </>
                ) : (
                  <div className="flex-1 flex items-center justify-center text-xs text-[#71717A]">
                    Select a conversation thread
                  </div>
                )}
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
