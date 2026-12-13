import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Compass, KeyRound, X } from 'lucide-react';
import { useWorkspace } from '../../workspaceContext';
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

interface CohortCommunityWorkspaceProps {
  userEmail?: string;
}

export const CohortCommunityWorkspace: React.FC<CohortCommunityWorkspaceProps> = ({
  userEmail,
}) => {
  const { activeWorkspace } = useWorkspace();
  const isEnterprise = activeWorkspace.type === 'enterprise';

  const communityName = isEnterprise
    ? activeWorkspace.name
    : 'Executive IELTS — Morning Batch';

  const branchLabel =
    isEnterprise && activeWorkspace.batchName
      ? activeWorkspace.batchName
      : 'Dhaka Cohort Preview';

  const [activeTab, setActiveTab] = useState<CohortTabId>('community');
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
  });

  const aboutInfo = useMemo(
    () => buildCohortAbout(communityName, state.monogram, branchLabel, isEnterprise),
    [communityName, state.monogram, branchLabel, isEnterprise]
  );

  const missionSummary = isEnterprise
    ? `${activeWorkspace.batchName || 'Active Batch'} · Live instructor reviews, timed Cambridge mocks, and Writing/Speaking feedback.`
    : 'Daily Writing Task 2 feedback, Speaking Part 2 & 3 mock clinics, and structured Cambridge exam prep.';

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
                Previewing Demo Cohort · Join a coaching center with a Secret Code or browse Discover to unlock your private batch.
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
                <button
                  type="button"
                  onClick={() => setActiveTab('discover')}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full cohort-glass-well hover:border-white/[0.16] text-xs font-medium text-[#F4F4F5] transition-colors"
                >
                  <Compass className="w-3 h-3 text-[#F59E0B]" strokeWidth={1.75} />
                  <span>Explore Discover</span>
                </button>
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
            key={activeTab}
            initial={{ opacity: 0, y: 10, filter: 'blur(4px)' }}
            animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
            exit={{ opacity: 0, y: -6, filter: 'blur(3px)' }}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
          >
            {activeTab === 'community' && (
              <div className="flex flex-col lg:flex-row gap-6 items-start">
                <div className="flex-1 min-w-0 w-full">
                  <CohortCommunityFeed
                    posts={state.posts}
                    myInitials={state.myInitials}
                    myDisplayName={state.myDisplayName}
                    searchQuery={searchQuery}
                    onCreatePost={state.createPost}
                    onToggleLike={state.togglePostLike}
                    onVotePoll={state.votePoll}
                    onAddComment={state.addComment}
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
                  onNavigateTab={setActiveTab}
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

            {activeTab === 'discover' && (
              <CohortDiscoverView globalSearchQuery={searchQuery} />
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
