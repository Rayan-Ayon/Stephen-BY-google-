import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Bell,
  Check,
  ChevronsUpDown,
  Compass,
  MessageCircle,
  Plus,
  Search,
  X,
} from 'lucide-react';
import { CohortTabId } from './cohortTypes';
import {
  INDIVIDUAL_WORKSPACE,
  useWorkspace,
  type Workspace,
} from '../../workspaceContext';
import {
  getStudentNotifications,
  markNotificationsRead,
  type StudentNotificationItem,
} from '../../services/orgService';
import { useAuth } from '../../authContext';
import { GlassSquircle, LIQUID_SPRING } from './CohortGlassPrimitives';

interface CohortHeaderProps {
  activeTab: CohortTabId;
  onSelectTab: (tab: CohortTabId) => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  communityName: string;
  communityMonogram: string;
  unreadMessagesCount: number;
  isScrolled: boolean;
  onOpenMessages: () => void;
  onOpenJoinCodeModal: () => void;
}

const PRIMARY_TABS: Array<{ id: Exclude<CohortTabId, 'discover'>; label: string }> = [
  { id: 'community', label: 'Community' },
  { id: 'classroom', label: 'Classroom' },
  { id: 'calendar', label: 'Calendar' },
  { id: 'members', label: 'Members' },
  { id: 'leaderboards', label: 'Leaderboards' },
  { id: 'about', label: 'About' },
];

function formatRelativeTime(iso?: string): string {
  if (!iso) return '';
  const diff = Math.max(0, Date.now() - Date.parse(iso));
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

export const CohortHeader: React.FC<CohortHeaderProps> = ({
  activeTab,
  onSelectTab,
  searchQuery,
  onSearchChange,
  communityName,
  communityMonogram,
  unreadMessagesCount,
  isScrolled,
  onOpenMessages,
  onOpenJoinCodeModal,
}) => {
  const { user } = useAuth();
  const { activeWorkspace, workspaces, setActiveWorkspace, refreshWorkspaces } = useWorkspace();

  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<StudentNotificationItem[]>([]);
  const [unreadNotifs, setUnreadNotifs] = useState(0);
  const [loadingNotifs, setLoadingNotifs] = useState(false);

  const switcherRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const loadNotifications = useCallback(async () => {
    if (!user) {
      setNotifications([]);
      setUnreadNotifs(0);
      return;
    }
    setLoadingNotifs(true);
    try {
      const res = await getStudentNotifications();
      const list = Array.isArray(res?.notifications) ? res.notifications : [];
      setNotifications(list);
      setUnreadNotifs(
        typeof res?.unread_count === 'number'
          ? res.unread_count
          : list.filter((n) => !n.is_read).length
      );
      if (list.some((n) => !n.is_read && n.type === 'join_request_accepted')) {
        refreshWorkspaces().catch(() => {});
      }
    } catch {
      setNotifications([]);
      setUnreadNotifs(0);
    } finally {
      setLoadingNotifs(false);
    }
  }, [user, refreshWorkspaces]);

  useEffect(() => {
    loadNotifications();
    const onMembership = () => loadNotifications();
    window.addEventListener('stephen_org_membership_changed', onMembership);
    return () => window.removeEventListener('stephen_org_membership_changed', onMembership);
  }, [loadNotifications]);

  useEffect(() => {
    if (notifOpen) {
      loadNotifications();
    }
  }, [notifOpen, loadNotifications]);

  useEffect(() => {
    const onMouseDown = (e: MouseEvent) => {
      if (switcherRef.current && !switcherRef.current.contains(e.target as Node)) {
        setSwitcherOpen(false);
      }
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.key === 'Escape') {
        setSwitcherOpen(false);
        setNotifOpen(false);
      }
    };
    document.addEventListener('mousedown', onMouseDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const handleMarkAllRead = async () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
    setUnreadNotifs(0);
    try {
      await markNotificationsRead({ mark_all: true });
    } catch {}
  };

  const handleMarkOneRead = async (id: string) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)));
    setUnreadNotifs((c) => Math.max(0, c - 1));
    try {
      await markNotificationsRead({ notification_id: id });
    } catch {}
  };

  const enterpriseWorkspaces = workspaces.filter((w) => w.type === 'enterprise');

  const handleSelectWorkspace = (ws: Workspace) => {
    setActiveWorkspace(ws);
    setSwitcherOpen(false);
  };

  return (
    <header
      className={`sticky top-0 z-30 border-x-0 border-t-0 rounded-none cohort-glass-floating ${
        isScrolled ? 'is-scrolled' : ''
      }`}
    >
      {/* Row 1: Top Utility Bar (Scroll-Adaptive Compression) */}
      <div
        className={`border-b border-white/[0.06] transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          isScrolled ? 'h-14' : 'h-16'
        }`}
      >
        <div className="max-w-[1160px] h-full mx-auto px-4 sm:px-6 flex items-center justify-between gap-4">
          {/* Left: Workspace / Community Switcher */}
          <div ref={switcherRef} className="relative shrink-0">
            <motion.button
              type="button"
              whileTap={{ scale: 0.97 }}
              onClick={() => setSwitcherOpen((o) => !o)}
              className="flex items-center gap-2.5 pr-3 pl-1.5 py-1.5 rounded-[14px] hover:bg-white/[0.06] border border-transparent hover:border-white/[0.1] transition-colors"
            >
              <GlassSquircle size="sm" tone="amber">
                {communityMonogram}
              </GlassSquircle>
              <span className="text-sm font-semibold text-[#F4F4F5] max-w-[155px] sm:max-w-[225px] truncate">
                {communityName}
              </span>
              <ChevronsUpDown className="w-4 h-4 text-[#71717A] shrink-0" strokeWidth={1.75} />
            </motion.button>

            <AnimatePresence>
              {switcherOpen && (
                <motion.div
                  initial={{ opacity: 0, scale: 0.94, y: -6, filter: 'blur(6px)' }}
                  animate={{ opacity: 1, scale: 1, y: 0, filter: 'blur(0px)' }}
                  exit={{ opacity: 0, scale: 0.95, y: -6, filter: 'blur(4px)' }}
                  transition={LIQUID_SPRING}
                  className="absolute left-0 mt-2 w-80 rounded-[18px] cohort-glass-floating p-2 z-50 origin-top-left"
                >
                  <div className="px-2.5 py-1.5 text-[11px] font-medium uppercase tracking-wider text-[#71717A]">
                    Joined Coaching Workspaces
                  </div>

                  {enterpriseWorkspaces.length === 0 ? (
                    <div className="px-2.5 py-2 text-xs text-[#71717A]">
                      No joined coaching centers yet. Enter an invite code below or browse Discover.
                    </div>
                  ) : (
                    <div className="space-y-0.5">
                      {enterpriseWorkspaces.map((ws) => {
                        const active = activeWorkspace.id === ws.id;
                        return (
                          <button
                            key={ws.id}
                            type="button"
                            onClick={() => handleSelectWorkspace(ws)}
                            className={`w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-[12px] text-left transition-colors ${
                              active
                                ? 'bg-white/[0.09] text-[#F4F4F5]'
                                : 'text-[#A1A1AA] hover:bg-white/[0.05] hover:text-[#F4F4F5]'
                            }`}
                          >
                            <div className="min-w-0">
                              <p className="text-sm font-medium truncate">{ws.name}</p>
                              {ws.batchName && (
                                <p className="text-[11px] text-[#71717A] truncate">{ws.batchName}</p>
                              )}
                            </div>
                            {active && <Check className="w-4 h-4 text-[#F59E0B] shrink-0" strokeWidth={2} />}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  <div className="my-2 border-t border-white/[0.07]" />

                  <button
                    type="button"
                    onClick={() => handleSelectWorkspace(INDIVIDUAL_WORKSPACE)}
                    className={`w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-[12px] text-left transition-colors ${
                      activeWorkspace.type === 'individual'
                        ? 'bg-white/[0.09] text-[#F4F4F5]'
                        : 'text-[#A1A1AA] hover:bg-white/[0.05] hover:text-[#F4F4F5]'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium">Personal Sandbox</p>
                      <p className="text-[11px] text-[#71717A]">
                        Join a coaching workspace to unlock your live cohort
                      </p>
                    </div>
                    {activeWorkspace.type === 'individual' && (
                      <Check className="w-4 h-4 text-[#F59E0B] shrink-0" strokeWidth={2} />
                    )}
                  </button>

                  <div className="my-2 border-t border-white/[0.07]" />

                  <button
                    type="button"
                    onClick={() => {
                      setSwitcherOpen(false);
                      onSelectTab('discover');
                    }}
                    className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-[12px] text-sm text-[#A1A1AA] hover:text-[#F4F4F5] hover:bg-white/[0.05] transition-colors"
                  >
                    <Compass className="w-4 h-4 text-[#F59E0B]" strokeWidth={1.75} />
                    <span>Discover Communities</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSwitcherOpen(false);
                      onOpenJoinCodeModal();
                    }}
                    className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-[12px] text-sm text-[#A1A1AA] hover:text-[#F4F4F5] hover:bg-white/[0.05] transition-colors"
                  >
                    <Plus className="w-4 h-4 text-[#A1A1AA]" strokeWidth={1.75} />
                    <span>Join with Invite Code</span>
                  </button>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Center: Recessed Liquid Glass Global Search Bar with Focus Expansion */}
          <div className="flex-1 flex justify-center max-w-[440px] hidden sm:flex">
            <div className="relative flex items-center w-full max-w-[380px] focus-within:max-w-[440px] rounded-full cohort-glass-well focus-within:border-white/[0.2] focus-within:shadow-[0_0_0_2px_rgba(245,158,11,0.12)] transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]">
              <Search className="w-4 h-4 text-[#71717A] absolute left-3.5 pointer-events-none" strokeWidth={1.75} />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder="Search posts, lessons, or members..."
                className="w-full h-9 pl-10 pr-14 rounded-full bg-transparent text-sm text-[#F4F4F5] placeholder:text-[#71717A] focus:outline-none"
              />
              {searchQuery ? (
                <button
                  type="button"
                  onClick={() => onSearchChange('')}
                  className="absolute right-3 text-[#71717A] hover:text-[#F4F4F5]"
                  aria-label="Clear search"
                >
                  <X className="w-3.5 h-3.5" strokeWidth={1.75} />
                </button>
              ) : (
                <kbd className="absolute right-3 px-1.5 py-0.5 rounded-md bg-white/[0.06] border border-white/[0.08] text-[10px] font-mono text-[#71717A]">
                  ⌘K
                </kbd>
              )}
            </div>
          </div>

          {/* Right: Circular Liquid Glass Icon Controls (NO User Profile Menu) */}
          <div className="flex items-center gap-2 shrink-0">
            <motion.button
              type="button"
              whileTap={{ scale: 0.91 }}
              onClick={onOpenMessages}
              className="relative w-9 h-9 rounded-full cohort-glass-icon-btn text-[#A1A1AA] hover:text-[#F4F4F5] flex items-center justify-center"
              aria-label="Direct messages"
            >
              <MessageCircle className="w-[17px] h-[17px]" strokeWidth={1.75} />
              {unreadMessagesCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-[#F59E0B] text-[#0B0C0F] text-[10px] font-bold tabular-nums flex items-center justify-center shadow-sm">
                  {unreadMessagesCount > 9 ? '9+' : unreadMessagesCount}
                </span>
              )}
            </motion.button>

            <div ref={notifRef} className="relative">
              <motion.button
                type="button"
                whileTap={{ scale: 0.91 }}
                onClick={() => setNotifOpen((o) => !o)}
                className="relative w-9 h-9 rounded-full cohort-glass-icon-btn text-[#A1A1AA] hover:text-[#F4F4F5] flex items-center justify-center"
                aria-label="Notifications"
              >
                <Bell className="w-[17px] h-[17px]" strokeWidth={1.75} />
                {unreadNotifs > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-[#F59E0B] text-[#0B0C0F] text-[10px] font-bold tabular-nums flex items-center justify-center ring-2 ring-amber-400/30">
                    {unreadNotifs > 9 ? '9+' : unreadNotifs}
                  </span>
                )}
              </motion.button>

              <AnimatePresence>
                {notifOpen && (
                  <motion.div
                    initial={{ opacity: 0, scale: 0.94, y: -6, filter: 'blur(6px)' }}
                    animate={{ opacity: 1, scale: 1, y: 0, filter: 'blur(0px)' }}
                    exit={{ opacity: 0, scale: 0.95, y: -6, filter: 'blur(4px)' }}
                    transition={LIQUID_SPRING}
                    className="absolute right-0 mt-2 w-80 sm:w-96 rounded-[18px] cohort-glass-floating overflow-hidden z-50 origin-top-right"
                  >
                    <div className="px-4 py-3 border-b border-white/[0.07] flex items-center justify-between">
                      <span className="text-xs font-semibold text-[#F4F4F5]">Notifications</span>
                      {unreadNotifs > 0 && (
                        <button
                          type="button"
                          onClick={handleMarkAllRead}
                          className="text-[11px] font-medium text-[#F59E0B] hover:text-[#D97706]"
                        >
                          Mark all read
                        </button>
                      )}
                    </div>
                    <div className="max-h-80 overflow-y-auto divide-y divide-white/[0.06]">
                      {loadingNotifs && notifications.length === 0 ? (
                        <div className="p-4 text-xs text-[#71717A] text-center">
                          Loading notifications...
                        </div>
                      ) : notifications.length === 0 ? (
                        <div className="p-6 text-xs text-[#71717A] text-center">
                          No workspace notifications yet.
                        </div>
                      ) : (
                        notifications.slice(0, 12).map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => handleMarkOneRead(item.id)}
                            className={`w-full text-left px-4 py-3 hover:bg-white/[0.05] transition-colors ${
                              !item.is_read ? 'bg-amber-500/[0.05]' : ''
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <p className="text-xs font-semibold text-[#F4F4F5]">{item.title}</p>
                              <span className="text-[10px] text-[#71717A] shrink-0">
                                {formatRelativeTime(item.created_at)}
                              </span>
                            </div>
                            <p className="text-xs text-[#A1A1AA] mt-1 leading-relaxed">
                              {item.message}
                            </p>
                          </button>
                        ))
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </div>
      </div>

      {/* Mobile Search Bar */}
      <div className="sm:hidden px-4 py-2 border-b border-white/[0.06]">
        <div className="relative flex items-center rounded-full cohort-glass-well">
          <Search className="w-4 h-4 text-[#71717A] absolute left-3.5 pointer-events-none" strokeWidth={1.75} />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search posts, lessons, or members..."
            className="w-full h-9 pl-10 pr-8 rounded-full bg-transparent text-sm text-[#F4F4F5] placeholder:text-[#71717A] focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              className="absolute right-3 text-[#71717A] hover:text-[#F4F4F5]"
            >
              <X className="w-3.5 h-3.5" strokeWidth={1.75} />
            </button>
          )}
        </div>
      </div>

      {/* Row 2: Morphing Liquid Glass Capsule Tab Bar */}
      <nav
        className={`border-b border-white/[0.08] transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          isScrolled ? 'py-1.5' : 'py-2.5'
        }`}
      >
        <div className="max-w-[1160px] mx-auto px-4 sm:px-6 flex items-center justify-between gap-3 overflow-x-auto no-scrollbar">
          {/* Unified Liquid Glass Capsule Container */}
          <div className="inline-flex items-center rounded-full p-1 cohort-glass-well shrink-0">
            {PRIMARY_TABS.map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onSelectTab(tab.id)}
                  className={`relative px-3.5 py-1.5 rounded-full text-xs sm:text-sm font-medium whitespace-nowrap transition-colors z-10 ${
                    isActive ? 'text-[#F4F4F5]' : 'text-[#A1A1AA] hover:text-[#F4F4F5]'
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="cohortActiveTabPill"
                      transition={LIQUID_SPRING}
                      className="absolute inset-0 rounded-full bg-gradient-to-b from-amber-500/[0.2] to-amber-500/[0.08] border border-amber-400/[0.32] shadow-[inset_0_1px_0_rgba(255,255,255,0.22)] -z-10"
                    />
                  )}
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* Separate Discover Frosted Glass Capsule */}
          <div className="flex items-center gap-3 shrink-0">
            <motion.button
              type="button"
              whileTap={{ scale: 0.95 }}
              onClick={() => onSelectTab('discover')}
              className={`group relative h-9 px-3.5 rounded-full text-xs sm:text-sm font-medium inline-flex items-center gap-1.5 whitespace-nowrap border transition-colors ${
                activeTab === 'discover'
                  ? 'bg-gradient-to-b from-amber-500/[0.2] to-amber-500/[0.08] border-amber-400/[0.35] text-[#F4F4F5] shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
                  : 'cohort-glass-well text-[#A1A1AA] hover:text-[#F4F4F5] hover:border-white/[0.16]'
              }`}
            >
              <Compass
                className={`w-4 h-4 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:rotate-45 ${
                  activeTab === 'discover' ? 'text-[#F59E0B]' : 'text-[#71717A] group-hover:text-[#F59E0B]'
                }`}
                strokeWidth={1.75}
              />
              <span>Discover</span>
            </motion.button>
          </div>
        </div>
      </nav>
    </header>
  );
};
