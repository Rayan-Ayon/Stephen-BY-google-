import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { AlertTriangle, Building2, Compass, KeyRound, RefreshCw, X } from 'lucide-react';
import { useWorkspace } from '../../workspaceContext';
import { AppLink, COHORT_TABS, usePathSubTab } from '../../utils/appRoutes';
import './cohortMotion.css';
import {
  buildCohortAbout,
  INITIAL_RESOURCES,
  useCohortState,
} from './cohortMockStore';
import { CohortMember, CohortTabId } from './cohortTypes';
import { CohortHeader } from './CohortHeader';
import { CohortCommunityFeed } from './CohortCommunityFeed';
import { CohortRightRail } from './CohortRightRail';
import { CohortClassroomView } from './CohortClassroomView';
import { CohortCalendarView } from './CohortCalendarView';
import { CohortMembersView } from './CohortMembersView';
import { CohortLeaderboardView } from './CohortLeaderboardView';
import { CohortAboutView } from './CohortAboutView';
import { CohortDiscoverView } from './CohortDiscoverView';
import { CohortMessagesDrawer } from './CohortMessagesDrawer';
import { CohortJoinCodeModal } from './CohortJoinCodeModal';
import { GlassSquircle, GlassSurface, LIQUID_SPRING } from './CohortGlassPrimitives';

interface CohortCommunityWorkspaceProps {
  userEmail?: string;
}

export const CohortCommunityWorkspace: React.FC<CohortCommunityWorkspaceProps> = ({
  userEmail,
}) => {
  const { activeWorkspace, workspaces, setActiveWorkspace } = useWorkspace();
  const isEnterprise = activeWorkspace.type === 'enterprise';
  const enterpriseWorkspaces = useMemo(
    () => workspaces.filter((w) => w.type === 'enterprise'),
    [workspaces]
  );

  const communityName = isEnterprise
    ? activeWorkspace.name
    : 'Personal Sandbox';

  const branchLabel =
    isEnterprise && activeWorkspace.batchName
      ? activeWorkspace.batchName
      : 'Cohort Community';

  const [activeTab, setActiveTab, getTabHref] = usePathSubTab<CohortTabId>(
    '/cohort',
    COHORT_TABS,
    'community',
    { aliases: ['/community', '/portal/community'] }
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [sandboxNoticeDismissed, setSandboxNoticeDismissed] = useState(false);
  const [isScrolled, setIsScrolled] = useState(false);

  const [messagesOpen, setMessagesOpen] = useState(false);
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [joinCodeOpen, setJoinCodeOpen] = useState(false);

  const rootRef = useRef<HTMLDivElement>(null);

  // Detect scroll offset on the scrollable parent container without modifying Dashboard.tsx
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    let parent: HTMLElement | null = el.parentElement;
    while (parent) {
      const style = window.getComputedStyle(parent);
      if (style.overflowY === 'auto' || style.overflowY === 'scroll') {
        break;
      }
      parent = parent.parentElement;
    }
    const target = parent || window;
    const onScroll = () => {
      const top = parent ? parent.scrollTop : window.scrollY;
      setIsScrolled(top > 40);
    };
    onScroll();
    target.addEventListener('scroll', onScroll, { passive: true });
    return () => target.removeEventListener('scroll', onScroll);
  }, []);

  const state = useCohortState({
    cohortKey: activeWorkspace.id,
    cohortName: communityName,
    userEmail,
    isEnterprise,
  });

  const aboutInfo = useMemo(
    () => buildCohortAbout(communityName, state.monogram, branchLabel, isEnterprise),
    [communityName, state.monogram, branchLabel, isEnterprise]
  );

  const missionSummary = isEnterprise
    ? `${activeWorkspace.batchName || 'Active Batch'} · Live instructor reviews, timed Cambridge mocks, and Writing/Speaking feedback.`
    : 'Switch to a joined coaching workspace or enter a Secret Code to unlock your live private cohort.';

  const canModerate = state.myRole === 'owner' || state.myRole === 'teacher';

  const handleMessageMember = (member: CohortMember) => {
    const threadId = state.openOrCreateThreadForMember(member);
    setActiveThreadId(threadId);
    setMessagesOpen(true);
  };

  const handleOpenMessages = () => {
    const firstThread = state.threads[0];
    if (firstThread && !activeThreadId) {
      setActiveThreadId(firstThread.id);
      state.markThreadRead(firstThread.id);
    } else if (activeThreadId) {
      state.markThreadRead(activeThreadId);
    }
    setMessagesOpen(true);
  };

  const handleSelectThread = (threadId: string) => {
    setActiveThreadId(threadId);
    state.markThreadRead(threadId);
  };

  const renderPersonalSandboxPrompt = () => (
    <GlassSurface className="rounded-[24px] p-8 sm:p-10 max-w-2xl mx-auto text-center space-y-6">
      <GlassSquircle size="lg" tone="amber" className="mx-auto">
        <Building2 className="w-6 h-6 text-[#F59E0B]" strokeWidth={1.75} />
      </GlassSquircle>

      <div className="space-y-2">
        <h2 className="text-xl font-semibold text-[#F4F4F5]">
          You are currently in Personal Sandbox
        </h2>
        <p className="text-sm text-[#A1A1AA] max-w-lg mx-auto leading-relaxed">
          Cohort feeds, classroom lessons, live event calendars, and peer leaderboards belong to your active coaching center workspace.
        </p>
      </div>

      {enterpriseWorkspaces.length > 0 && (
        <div className="space-y-2.5 text-left max-w-md mx-auto">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#71717A] text-center">
            Switch to Joined Coaching Center
          </p>
          <div className="space-y-2">
            {enterpriseWorkspaces.map((ws) => (
              <motion.button
                key={ws.id}
                type="button"
                whileTap={{ scale: 0.985 }}
                onClick={() => setActiveWorkspace(ws)}
                className="w-full px-4 py-3 rounded-[16px] cohort-glass-well hover:border-[#F59E0B]/40 flex items-center justify-between gap-3 transition-colors text-left"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#F4F4F5] truncate">{ws.name}</p>
                  {ws.batchName && (
                    <p className="text-xs text-[#71717A] truncate">{ws.batchName}</p>
                  )}
                </div>
                <span className="px-3 py-1 rounded-full bg-[#F59E0B] text-[#0B0C0F] text-xs font-semibold shrink-0">
                  Enter Cohort
                </span>
              </motion.button>
            ))}
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
        <button
          type="button"
          onClick={() => setJoinCodeOpen(true)}
          className="h-10 px-5 rounded-full bg-[#F59E0B] hover:bg-[#D97706] text-[#0B0C0F] text-xs font-semibold inline-flex items-center gap-2 shadow-[inset_0_1px_0_rgba(255,255,255,0.4)] transition-colors"
        >
          <KeyRound className="w-4 h-4" strokeWidth={2} />
          <span>Join via Secret Code</span>
        </button>

        <AppLink
          href={getTabHref('discover')}
          className="h-10 px-5 rounded-full cohort-glass-well hover:border-white/[0.18] text-xs font-semibold text-[#F4F4F5] inline-flex items-center gap-2 transition-colors"
        >
          <Compass className="w-4 h-4 text-[#F59E0B]" strokeWidth={1.75} />
          <span>Browse Discover Institutes</span>
        </AppLink>
      </div>
    </GlassSurface>
  );

  const renderLoadingSkeleton = () => (
    <div className="flex flex-col lg:flex-row gap-6 items-start">
      <div className="flex-1 min-w-0 w-full space-y-4">
        <div className="h-16 rounded-[22px] cohort-glass-well animate-pulse" />
        <div className="h-44 rounded-[22px] cohort-glass-well animate-pulse" />
        <div className="h-44 rounded-[22px] cohort-glass-well animate-pulse" />
      </div>
      <div className="w-full lg:w-[330px] shrink-0 space-y-4">
        <div className="h-52 rounded-[22px] cohort-glass-well animate-pulse" />
        <div className="h-60 rounded-[22px] cohort-glass-well animate-pulse" />
      </div>
    </div>
  );

  return (
    <div ref={rootRef} className="min-h-full cohort-shell font-sans">
      {/* Subtle Drifting Ambient Light Field */}
      <div className="cohort-ambient-backdrop" aria-hidden="true">
        <div className="cohort-ambient-orb-cool" />
        <div className="cohort-ambient-orb-warm" />
      </div>

      <CohortHeader
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        getTabHref={getTabHref}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        communityName={communityName}
        communityMonogram={state.monogram}
        unreadMessagesCount={state.unreadMessagesCount}
        isScrolled={isScrolled}
        onOpenMessages={handleOpenMessages}
        onOpenJoinCodeModal={() => setJoinCodeOpen(true)}
      />

      {/* Personal Sandbox Awareness Strip */}
      <AnimatePresence>
        {!isEnterprise && !sandboxNoticeDismissed && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.22 }}
            className="relative z-10 border-b border-white/[0.06] bg-[#121419]/80 overflow-hidden"
          >
            <div className="max-w-[1160px] mx-auto px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-[#A1A1AA]">
                Personal Sandbox · Switch workspaces, enter a Secret Code, or browse Discover to join a live institute cohort.
              </p>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setJoinCodeOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#F59E0B] hover:bg-[#D97706] text-[#0B0C0F] text-xs font-semibold transition-colors"
                >
                  <KeyRound className="w-3 h-3" strokeWidth={2} />
                  <span>Enter Join Code</span>
                </button>
                <AppLink
                  href={getTabHref('discover')}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full cohort-glass-well hover:border-white/[0.16] text-xs font-medium text-[#F4F4F5] transition-colors"
                >
                  <Compass className="w-3 h-3 text-[#F59E0B]" strokeWidth={1.75} />
                  <span>Explore Discover</span>
                </AppLink>
                <button
                  type="button"
                  onClick={() => setSandboxNoticeDismissed(true)}
                  className="p-1 text-[#71717A] hover:text-[#F4F4F5]"
                  aria-label="Dismiss preview notice"
                >
                  <X className="w-3.5 h-3.5" strokeWidth={1.75} />
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Content Container with Blur-to-Sharp Tab Materialization */}
      <main className="relative z-10 max-w-[1160px] mx-auto px-4 sm:px-6 py-6">
        <AnimatePresence mode="wait">
          <motion.div
            key={`${activeWorkspace.id}-${activeTab}`}
            initial={{ opacity: 0, y: 10, filter: 'blur(4px)' }}
            animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
            exit={{ opacity: 0, y: -6, filter: 'blur(3px)' }}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
          >
            {activeTab === 'discover' ? (
              <CohortDiscoverView globalSearchQuery={searchQuery} />
            ) : !isEnterprise ? (
              renderPersonalSandboxPrompt()
            ) : state.loading ? (
              renderLoadingSkeleton()
            ) : state.error ? (
              <GlassSurface className="rounded-[22px] p-8 max-w-lg mx-auto text-center space-y-4">
                <AlertTriangle className="w-8 h-8 text-[#F59E0B] mx-auto" strokeWidth={1.75} />
                <div className="space-y-1">
                  <h2 className="text-base font-semibold text-[#F4F4F5]">Unable to Load Cohort</h2>
                  <p className="text-xs text-[#A1A1AA]">{state.error}</p>
                </div>
                <button
                  type="button"
                  onClick={state.reload}
                  className="h-9 px-4 rounded-full bg-[#F59E0B] hover:bg-[#D97706] text-[#0B0C0F] text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <RefreshCw className="w-3.5 h-3.5" strokeWidth={2} />
                  <span>Retry</span>
                </button>
              </GlassSurface>
            ) : (
              <>
                {activeTab === 'community' && (
                  <div className="flex flex-col lg:flex-row gap-6 items-start">
                    <div className="flex-1 min-w-0 w-full">
                      <CohortCommunityFeed
                        posts={state.posts}
                        myInitials={state.myInitials}
                        myDisplayName={state.myDisplayName}
                        myEmail={userEmail}
                        canModerate={canModerate}
                        searchQuery={searchQuery}
                        onCreatePost={state.createPost}
                        onToggleLike={state.togglePostLike}
                        onVotePoll={state.votePoll}
                        onAddComment={state.addComment}
                        onDeletePost={state.deletePost}
                        onTogglePinPost={state.togglePinPost}
                      />
                    </div>

                    <CohortRightRail
                      communityName={communityName}
                      missionSummary={missionSummary}
                      stats={state.summaryStats}
                      liveSession={state.liveSession}
                      members={state.members}
                      resources={INITIAL_RESOURCES}
                      onTogglePrepTask={state.togglePrepTask}
                      onToggleReminder={state.toggleSessionReminder}
                      onNavigateTab={(tab) => setActiveTab(tab)}
                    />
                  </div>
                )}

                {activeTab === 'classroom' && (
                  <CohortClassroomView
                    courses={state.courses}
                    searchQuery={searchQuery}
                    onToggleLessonComplete={state.toggleLessonComplete}
                  />
                )}

                {activeTab === 'calendar' && (
                  <CohortCalendarView
                    events={state.events}
                    searchQuery={searchQuery}
                    onToggleRsvp={state.toggleEventRsvp}
                    onToggleReminder={state.toggleEventReminder}
                    onToggleEventPrepTask={state.toggleEventPrepTask}
                  />
                )}

                {activeTab === 'members' && (
                  <CohortMembersView
                    members={state.members}
                    globalSearchQuery={searchQuery}
                    onMessageMember={handleMessageMember}
                  />
                )}

                {activeTab === 'leaderboards' && (
                  <CohortLeaderboardView
                    members={state.members}
                    myInitials={state.myInitials}
                    myDisplayName={state.myDisplayName}
                    myStats={state.myStats}
                    onScopeChange={state.loadLeaderboardScope}
                  />
                )}

                {activeTab === 'about' && (
                  <CohortAboutView
                    about={aboutInfo}
                    stats={state.summaryStats}
                    isEnterpriseActive={isEnterprise}
                    onOpenJoinCodeModal={() => setJoinCodeOpen(true)}
                  />
                )}
              </>
            )}
          </motion.div>
        </AnimatePresence>
      </main>

      {/* Drag-Right Slide-Over Direct Messages Drawer */}
      <CohortMessagesDrawer
        open={messagesOpen}
        threads={state.threads}
        activeThreadId={activeThreadId}
        onSelectThread={handleSelectThread}
        onSendMessage={state.sendDirectMessage}
        onClose={() => setMessagesOpen(false)}
      />

      {/* Draggable Secret Join Code Sheet */}
      <CohortJoinCodeModal open={joinCodeOpen} onClose={() => setJoinCodeOpen(false)} />
    </div>
  );
};

export default CohortCommunityWorkspace;
