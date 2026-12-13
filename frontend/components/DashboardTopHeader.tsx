import React, { useState, useEffect, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Users,
  Search,
  Bell,
  X,
  BookOpen,
  Headphones,
  Mic,
  PenTool,
  ExternalLink,
  Sparkles,
} from 'lucide-react';
import { useAuth } from '../authContext';
import UpdatesDropdown from './UpdatesDropdown';
import {
  getStudentNotifications,
  markNotificationsRead,
  type StudentNotificationItem,
} from '../services/orgService';
import { useWorkspace } from '../workspaceContext';
import { STUDY_SPRING, StudySquircle } from './shared/StudyGlassPrimitives';

interface DashboardTopHeaderProps {
  userEmail?: string;
  onNavigate?: (view: string) => void;
}

const SEARCH_ITEMS = [
  { title: 'Cambridge 18 - Test 2: Writing Task 2', category: 'Writing Module', icon: PenTool, key: 'writing_lab' },
  { title: 'Academic Reading Full Mock Test', category: 'Reading Hub', icon: BookOpen, key: 'reading_hub' },
  { title: 'Speaking Simulation Part 2 Cue Cards', category: 'Speaking Studio', icon: Mic, key: 'speaking_studio' },
  { title: 'Listening Section 1-4 Complete Exam', category: 'Listening Engine', icon: Headphones, key: 'listening_engine' },
  { title: 'Cohort Delta Community Hub', category: 'Community', icon: Users, key: 'community' },
  { title: 'Daily Mission & Study Plan', category: 'Study Plan', icon: Sparkles, key: 'study_plan' },
  { title: 'Billing & Subscriptions (Pro Upgrade)', category: 'Account & Plans', icon: Sparkles, key: 'subscriptions' },
  { title: 'Free Content Library (Curated Videos)', category: 'Study Material', icon: BookOpen, key: 'content_library' },
];

function formatRelativeTime(iso?: string): string {
  if (!iso) return '';
  const diff = Math.max(0, Date.now() - Date.parse(iso));
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

export const DashboardTopHeader: React.FC<DashboardTopHeaderProps> = ({ userEmail, onNavigate }) => {
  const { user } = useAuth();
  const { refreshWorkspaces } = useWorkspace();
  const [notifications, setNotifications] = useState<StudentNotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [loadingNotifs, setLoadingNotifs] = useState<boolean>(false);
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [avatarError, setAvatarError] = useState(false);

  const notifRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const loadNotifications = useCallback(async () => {
    if (!user && !userEmail) {
      setNotifications([]);
      setUnreadCount(0);
      return;
    }
    setLoadingNotifs(true);
    try {
      const res = await getStudentNotifications();
      const list = Array.isArray(res?.notifications) ? res.notifications : [];
      setNotifications(list);
      setUnreadCount(typeof res?.unread_count === 'number' ? res.unread_count : list.filter((n) => !n.is_read).length);
      if (list.some((n) => !n.is_read && n.type === 'join_request_accepted')) {
        refreshWorkspaces().catch(() => {});
      }
    } catch {
      setNotifications([]);
      setUnreadCount(0);
    } finally {
      setLoadingNotifs(false);
    }
  }, [user, userEmail, refreshWorkspaces]);

  useEffect(() => {
    loadNotifications();
    const handler = () => loadNotifications();
    window.addEventListener('stephen_org_membership_changed', handler);
    return () => window.removeEventListener('stephen_org_membership_changed', handler);
  }, [loadNotifications]);

  useEffect(() => {
    if (isNotificationsOpen) {
      loadNotifications();
    }
  }, [isNotificationsOpen, loadNotifications]);

  const unreadTeacherCount = notifications.filter((n) => !n.is_read && n.type === 'teacher_review').length;

  // Resolve user display name and avatar
  const resolvedUsername =
    user?.user_metadata?.full_name ||
    user?.user_metadata?.name ||
    user?.user_metadata?.user_name ||
    (userEmail ? userEmail.split('@')[0] : 'ayonburg');

  const avatarUrl =
    user?.user_metadata?.avatar_url ||
    user?.user_metadata?.picture ||
    (user as any)?.avatar_url;

  // Global key listener for Ctrl+K or Cmd+K
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsSearchOpen((prev) => !prev);
      }
      if (e.key === 'Escape') {
        setIsSearchOpen(false);
        setIsNotificationsOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Auto-focus search input when opened
  useEffect(() => {
    if (isSearchOpen) {
      setTimeout(() => searchInputRef.current?.focus(), 50);
    }
  }, [isSearchOpen]);

  // Click outside listener for notifications dropdown
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setIsNotificationsOpen(false);
      }
    };
    if (isNotificationsOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isNotificationsOpen]);

  const handleCommunityNavigation = () => {
    if (onNavigate) {
      onNavigate('community');
    }
    try {
      window.history.pushState({}, '', '/portal/community');
    } catch {}
  };

  const markAllAsRead = async () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
    setUnreadCount(0);
    try {
      await markNotificationsRead({ mark_all: true });
    } catch {}
  };

  const handleNotificationClick = async (n: StudentNotificationItem) => {
    if (!n.is_read) {
      setNotifications((prev) => prev.map((item) => (item.id === n.id ? { ...item, is_read: true } : item)));
      setUnreadCount((c) => Math.max(0, c - 1));
      try {
        await markNotificationsRead({ notification_id: n.id });
      } catch {}
    }
    if (n.type === 'join_request_accepted') {
      await refreshWorkspaces();
    } else if (n.type === 'org_invite' && n.metadata?.token && onNavigate) {
      window.history.pushState({}, '', `/join-org?token=${encodeURIComponent(String(n.metadata.token))}`);
      window.dispatchEvent(new PopStateEvent('popstate'));
    } else if (n.type === 'teacher_review' && onNavigate) {
      setIsNotificationsOpen(false);
      onNavigate('writing_lab');
    }
  };

  const filteredSearchResults = SEARCH_ITEMS.filter(
    (item) =>
      item.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      item.category.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="w-full mb-6 relative z-30">
      <div className="study-glass-floating rounded-[22px] px-4 py-2.5 flex items-center justify-between gap-4 flex-wrap">
        {/* =========================================================================
            LEFT CLUSTER: [ Community ] & [ Search ⌘K ]
            ========================================================================= */}
        <div className="flex items-center gap-2.5 flex-wrap">
          {/* Community Quick Gateway */}
          <motion.button
            type="button"
            whileHover={{ y: -1 }}
            whileTap={{ scale: 0.97 }}
            transition={STUDY_SPRING}
            onClick={handleCommunityNavigation}
            className="study-glass-well hover:border-white/15 text-zinc-200 hover:text-white px-3.5 py-2 rounded-[14px] text-xs sm:text-sm font-medium flex items-center gap-2 transition-colors group cursor-pointer"
          >
            <Users className="w-4 h-4 text-zinc-400 group-hover:text-amber-400 transition-colors" strokeWidth={1.75} />
            <span>Community</span>
          </motion.button>

          {/* Global Search Bar Trigger */}
          <button
            type="button"
            onClick={() => setIsSearchOpen(true)}
            className="study-glass-well hover:border-white/15 text-zinc-300 rounded-[14px] px-3.5 py-2 text-sm w-64 sm:w-72 flex items-center justify-between cursor-pointer transition-colors group"
          >
            <div className="flex items-center gap-2.5 text-zinc-400 text-sm min-w-0">
              <Search className="w-4 h-4 text-zinc-400 group-hover:text-amber-400 transition-colors shrink-0" strokeWidth={1.75} />
              <span className="text-zinc-400 text-xs sm:text-sm truncate select-none">
                Search tests, modules...
              </span>
            </div>
            <kbd className="bg-white/[0.05] border border-white/10 text-zinc-400 text-[10px] px-1.5 py-0.5 rounded-[6px] font-mono shrink-0 tabular-nums">
              ⌘K
            </kbd>
          </button>
        </div>

        {/* =========================================================================
            RIGHT CLUSTER: [ Updates ] & [ Bell ] & [ User Profile Chip ]
            ========================================================================= */}
        <div className="flex items-center gap-2.5 relative ml-auto">
          {/* Top Header "Updates" Button & Quick Dropdown */}
          <UpdatesDropdown onNavigate={onNavigate} />

          {/* Notification Bell Button */}
          <div className="relative" ref={notifRef}>
            <motion.button
              type="button"
              whileTap={{ scale: 0.94 }}
              transition={STUDY_SPRING}
              onClick={() => setIsNotificationsOpen((prev) => !prev)}
              aria-label="Notifications"
              className="study-glass-well hover:border-white/15 text-zinc-300 hover:text-white p-2.5 rounded-[14px] relative transition-colors cursor-pointer"
            >
              <Bell className="w-4 h-4 text-zinc-300" strokeWidth={1.75} />
              {unreadCount > 0 && (
                <span
                  className={`text-[10px] font-bold px-1.5 py-0.2 rounded-full absolute -top-1 -right-1 border border-[#090A0E] tabular-nums shadow-sm ${
                    unreadTeacherCount > 0
                      ? 'bg-[#F59E0B] text-[#090A0E]'
                      : 'bg-[#FAFAFA] text-[#090A0E]'
                  }`}
                >
                  +{unreadCount}
                </span>
              )}
            </motion.button>

            {/* Notification Dropdown Drawer */}
            <AnimatePresence>
              {isNotificationsOpen && (
                <motion.div
                  initial={{ opacity: 0, y: 8, scale: 0.97 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 6, scale: 0.97 }}
                  transition={STUDY_SPRING}
                  className="study-glass-floating absolute right-0 top-12 w-80 sm:w-96 rounded-[22px] p-4 z-50"
                >
                  <div className="flex items-center justify-between pb-3 border-b border-white/[0.08] mb-3">
                    <div className="flex items-center gap-2">
                      <StudySquircle tone="amber" size="sm">
                        <Bell className="w-3.5 h-3.5" strokeWidth={1.75} />
                      </StudySquircle>
                      <span className="text-xs font-semibold text-zinc-100 uppercase tracking-wider">
                        Recent Activity &amp; Alerts
                      </span>
                    </div>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={markAllAsRead}
                        className="text-[11px] text-amber-400 hover:text-amber-300 font-semibold cursor-pointer transition-colors"
                      >
                        Mark all read
                      </button>
                    )}
                  </div>

                  <div className="space-y-2 max-h-80 overflow-y-auto study-scrollbar pr-0.5">
                    {loadingNotifs && notifications.length === 0 ? (
                      <div className="py-6 text-center text-xs text-zinc-400">
                        Loading live notifications...
                      </div>
                    ) : notifications.length === 0 ? (
                      <div className="py-6 text-center text-xs text-zinc-500">
                        No notifications yet. Coaching approvals, Gmail invites, and instructor reviews appear here.
                      </div>
                    ) : (
                      notifications.map((n) => {
                        const isAccepted = n.type === 'join_request_accepted';
                        const isTeacher = n.type === 'teacher_review';
                        const isDeclined = n.type === 'join_request_declined';
                        return (
                          <button
                            key={n.id}
                            type="button"
                            onClick={() => handleNotificationClick(n)}
                            className={`w-full text-left p-3 rounded-[14px] border transition-colors ${
                              !n.is_read
                                ? isTeacher
                                  ? 'bg-amber-500/10 border-amber-500/35'
                                  : isAccepted
                                    ? 'bg-emerald-500/10 border-emerald-500/30'
                                    : 'bg-white/[0.05] border-white/15'
                                : 'study-glass-well opacity-75'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2 mb-1">
                              <span
                                className={`text-xs font-semibold ${
                                  isAccepted
                                    ? 'text-emerald-300'
                                    : isTeacher
                                      ? 'text-amber-300'
                                      : isDeclined
                                        ? 'text-rose-300'
                                        : 'text-zinc-100'
                                }`}
                              >
                                {n.title}
                              </span>
                              <span className="text-[10px] text-zinc-500 font-mono shrink-0 tabular-nums">
                                {formatRelativeTime(n.created_at)}
                              </span>
                            </div>
                            <p className="text-[11px] text-zinc-400 leading-relaxed">{n.message}</p>
                          </button>
                        );
                      })
                    )}
                  </div>

                  <div className="pt-3 mt-3 border-t border-white/[0.08] text-center">
                    <button
                      type="button"
                      onClick={() => {
                        setIsNotificationsOpen(false);
                        if (onNavigate) onNavigate('history');
                      }}
                      className="text-xs font-medium text-zinc-400 hover:text-white transition-colors cursor-pointer"
                    >
                      View All Audit Records →
                    </button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* User Profile Chip */}
          <motion.button
            type="button"
            whileHover={{ y: -1 }}
            whileTap={{ scale: 0.98 }}
            transition={STUDY_SPRING}
            onClick={() => onNavigate && onNavigate('profile_workspace')}
            className="study-glass-well hover:border-white/15 flex items-center gap-3 px-3 py-1.5 rounded-[16px] transition-colors cursor-pointer group text-left"
          >
            <div className="text-right hidden sm:block">
              <div className="text-xs sm:text-sm font-semibold text-zinc-100 leading-tight group-hover:text-amber-300 transition-colors">
                {resolvedUsername}
              </div>
              <div className="text-[11px] text-zinc-400 font-medium leading-tight tabular-nums">
                Free Plan · Band 7.5
              </div>
            </div>

            <div className="relative shrink-0">
              {avatarUrl && !avatarError ? (
                <img
                  src={avatarUrl}
                  alt={resolvedUsername}
                  onError={() => setAvatarError(true)}
                  className="w-8 h-8 rounded-[11px] object-cover border border-white/15 group-hover:border-amber-400/50 transition-colors"
                />
              ) : (
                <StudySquircle tone="amber" size="sm" className="font-bold">
                  {resolvedUsername.charAt(0).toUpperCase()}
                </StudySquircle>
              )}
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 border-2 border-[#090A0E] absolute -bottom-0.5 -right-0.5" />
            </div>
          </motion.button>
        </div>
      </div>

      {/* =========================================================================
          GLOBAL SEARCH COMMAND PALETTE MODAL (Ctrl+K / ⌘K)
          ========================================================================= */}
      <AnimatePresence>
        {isSearchOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="fixed inset-0 z-50 bg-[#090A0E]/80 backdrop-blur-md flex items-start justify-center pt-20 p-4"
            onClick={() => setIsSearchOpen(false)}
          >
            <motion.div
              initial={{ opacity: 0, y: 12, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.97 }}
              transition={STUDY_SPRING}
              onClick={(e) => e.stopPropagation()}
              className="study-glass-floating rounded-[22px] w-full max-w-xl overflow-hidden"
            >
              {/* Search Input Bar */}
              <div className="p-4 border-b border-white/[0.08] flex items-center gap-3 bg-white/[0.02]">
                <Search className="w-5 h-5 text-amber-400 shrink-0" strokeWidth={1.75} />
                <input
                  ref={searchInputRef}
                  type="text"
                  placeholder="Search Cambridge tests, modules, vocabulary drills, community..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full bg-transparent border-none text-white text-sm placeholder-zinc-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setIsSearchOpen(false)}
                  className="p-1.5 rounded-[10px] text-zinc-400 hover:text-white hover:bg-white/[0.06] transition-colors"
                >
                  <X className="w-4 h-4" strokeWidth={1.75} />
                </button>
              </div>

              {/* Filtered Search Results */}
              <div className="p-3 max-h-80 overflow-y-auto study-scrollbar space-y-1">
                <div className="text-[10px] text-zinc-500 font-mono uppercase tracking-wider px-3 py-1">
                  Suggested Platforms &amp; Tests
                </div>
                {filteredSearchResults.map((item, idx) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => {
                        setIsSearchOpen(false);
                        if (onNavigate) onNavigate(item.key);
                      }}
                      className="w-full p-2.5 rounded-[14px] hover:bg-white/[0.05] transition-colors flex items-center justify-between text-left group"
                    >
                      <div className="flex items-center gap-3">
                        <StudySquircle tone="neutral" size="sm" className="group-hover:border-amber-400/35 transition-colors">
                          <Icon className="w-4 h-4 text-zinc-300 group-hover:text-amber-400 transition-colors" strokeWidth={1.75} />
                        </StudySquircle>
                        <div>
                          <p className="text-xs font-semibold text-zinc-100 group-hover:text-amber-300 transition-colors">
                            {item.title}
                          </p>
                          <p className="text-[10px] text-zinc-400 font-mono">{item.category}</p>
                        </div>
                      </div>
                      <ExternalLink className="w-3.5 h-3.5 text-zinc-500 opacity-0 group-hover:opacity-100 transition-opacity" strokeWidth={1.75} />
                    </button>
                  );
                })}

                {filteredSearchResults.length === 0 && (
                  <div className="p-6 text-center text-zinc-500 text-xs">
                    No matching IELTS modules found for &ldquo;{searchQuery}&rdquo;.
                  </div>
                )}
              </div>

              {/* Modal Footer */}
              <div className="px-4 py-3 bg-black/30 border-t border-white/[0.08] flex items-center justify-between text-[11px] text-zinc-500 font-mono">
                <div className="flex items-center gap-3">
                  <span>
                    Navigate:{' '}
                    <kbd className="px-1.5 py-0.5 rounded bg-white/[0.06] border border-white/10 text-zinc-300">↑</kbd>{' '}
                    <kbd className="px-1.5 py-0.5 rounded bg-white/[0.06] border border-white/10 text-zinc-300">↓</kbd>
                  </span>
                  <span>
                    Select:{' '}
                    <kbd className="px-1.5 py-0.5 rounded bg-white/[0.06] border border-white/10 text-zinc-300">↵</kbd>
                  </span>
                </div>
                <div>
                  Press{' '}
                  <kbd className="px-1.5 py-0.5 rounded bg-white/[0.06] border border-white/10 text-zinc-300">ESC</kbd>{' '}
                  to close
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default DashboardTopHeader;
