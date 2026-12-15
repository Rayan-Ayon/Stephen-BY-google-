import React, { useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  Bell,
  Clock,
  FileText,
  Video,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  CohortLiveSession,
  CohortMember,
  CohortResourceItem,
  CohortSummaryStats,
  CohortTabId,
} from './cohortTypes';
import {
  CohortAvatar,
  CohortCoverGraphic,
  formatCountdownParts,
} from './CohortPrimitives';
import {
  GlassDraggableModal,
  GlassSurface,
  LIQUID_SPRING,
} from './CohortGlassPrimitives';

interface CohortRightRailProps {
  communityName: string;
  missionSummary: string;
  stats: CohortSummaryStats;
  liveSession: CohortLiveSession | null;
  members: CohortMember[];
  resources: CohortResourceItem[];
  onTogglePrepTask: (taskId: string) => void;
  onToggleReminder: () => void;
  onNavigateTab: (tab: CohortTabId) => void;
}

export const CohortRightRail: React.FC<CohortRightRailProps> = ({
  communityName,
  missionSummary,
  stats,
  liveSession,
  members,
  resources,
  onTogglePrepTask,
  onToggleReminder,
  onNavigateTab,
}) => {
  const [selectedResource, setSelectedResource] = useState<CohortResourceItem | null>(null);

  const prepDoneCount = liveSession ? liveSession.prepTasks.filter((t) => t.completed).length : 0;
  const prepTotalCount = liveSession ? liveSession.prepTasks.length : 0;
  const prepPct = prepTotalCount > 0 ? Math.round((prepDoneCount / prepTotalCount) * 100) : 0;
  const prepAllDone = prepTotalCount > 0 && prepDoneCount === prepTotalCount;

  const countdown = formatCountdownParts(liveSession ? liveSession.secondsUntilStart : 0);

  const sortedStudents = [...members]
    .filter((m) => m.role === 'student')
    .sort((a, b) => b.points30d - a.points30d);

  const topFive = sortedStudents.slice(0, 5);
  const meIndex = sortedStudents.findIndex((m) => m.isMe || m.id === 'stu-me');
  const meMember = meIndex >= 0 ? sortedStudents[meIndex] : null;
  const showSeparateMe = meIndex >= 5 && meMember !== null;

  return (
    <aside className="w-full lg:w-[330px] shrink-0 lg:sticky lg:top-[128px] lg:max-h-[calc(100vh-144px)] lg:overflow-y-auto cohort-rail-scroll space-y-4 pb-2">
      {/* ABOVE-THE-FOLD 1: Community Identity Card */}
      <GlassSurface staggerIndex={0} className="rounded-[22px] overflow-hidden">
        <CohortCoverGraphic variant="grid" sublabel="Coaching Cohort" label={communityName} />
        <div className="p-5 space-y-4">
          <div>
            <h2 className="text-base font-semibold text-[#F4F4F5]">{communityName}</h2>
            <p className="text-xs text-[#A1A1AA] mt-1 leading-relaxed line-clamp-2">
              {missionSummary}
            </p>
          </div>

          <div className="grid grid-cols-3 border-t border-white/[0.06] pt-3.5 text-center">
            <div>
              <p className="text-sm font-semibold text-[#F4F4F5] tabular-nums">{stats.memberCount}</p>
              <p className="text-[11px] text-[#71717A]">Members</p>
            </div>
            <div className="border-x border-white/[0.06]">
              <p className="text-sm font-semibold text-[#F4F4F5] tabular-nums">{stats.onlineCount}</p>
              <p className="text-[11px] text-[#71717A]">Online</p>
            </div>
            <div>
              <p className="text-sm font-semibold text-[#F4F4F5] tabular-nums">{stats.mentorCount}</p>
              <p className="text-[11px] text-[#71717A]">Mentors</p>
            </div>
          </div>
        </div>
      </GlassSurface>

      {/* ABOVE-THE-FOLD 2: Next Live Session & Pre-Session Prep */}
      {liveSession ? (
      <GlassSurface staggerIndex={1} className="rounded-[22px] p-5 space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-2 text-xs font-medium text-[#F4F4F5]">
            <span className="cohort-live-dot" />
            Next Live Session
          </span>
          <span className="text-[11px] text-[#A1A1AA]">{liveSession.dateTimeLabel}</span>
        </div>

        <h3 className="text-sm font-semibold text-[#F4F4F5] leading-snug">
          {liveSession.title}
        </h3>

        {/* Frosted Glass Countdown Digit Capsules */}
        <div className="rounded-[14px] cohort-glass-well px-3 py-2.5 flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-[11px] text-[#71717A]">
            <Clock className="w-3.5 h-3.5" strokeWidth={1.75} />
            Starts in
          </span>
          <div className="flex items-center gap-1 font-mono tabular-nums text-xs font-semibold text-[#F4F4F5]">
            <span className="px-1.5 py-0.5 rounded-[7px] bg-white/[0.06] border border-white/[0.08]">
              {countdown.hours}h
            </span>
            <span className="text-[#71717A]">:</span>
            <span className="px-1.5 py-0.5 rounded-[7px] bg-white/[0.06] border border-white/[0.08]">
              {countdown.minutes}m
            </span>
            <span className="text-[#71717A]">:</span>
            <span
              key={countdown.seconds}
              className="px-1.5 py-0.5 rounded-[7px] bg-white/[0.06] border border-white/[0.08] text-[#F59E0B] cohort-digit-tick"
            >
              {countdown.seconds}s
            </span>
          </div>
        </div>

        {/* Before Class Prep Checklist with Elastic SVG Stroke Check & Animated Progress */}
        <div className="space-y-2 pt-1">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium uppercase tracking-wider text-[#71717A]">
              Before Class Prep
            </span>
            <span
              className={`text-[11px] font-medium tabular-nums transition-colors ${
                prepAllDone ? 'text-[#22C55E]' : 'text-[#A1A1AA]'
              }`}
            >
              {prepDoneCount}/{prepTotalCount} ready
            </span>
          </div>

          <div className="h-1 rounded-full bg-white/[0.06] overflow-hidden">
            <motion.div
              className={`h-full rounded-full ${prepAllDone ? 'bg-[#22C55E]' : 'bg-[#F59E0B]'}`}
              initial={false}
              animate={{ width: `${prepPct}%` }}
              transition={LIQUID_SPRING}
            />
          </div>

          <div className="space-y-1.5 pt-0.5">
            {liveSession.prepTasks.map((task) => (
              <motion.button
                key={task.id}
                type="button"
                whileTap={{ scale: 0.985 }}
                onClick={() => onTogglePrepTask(task.id)}
                className="w-full flex items-start gap-2.5 px-3 py-2 rounded-[12px] cohort-glass-well hover:border-white/[0.14] text-left transition-colors"
              >
                <span
                  className={`mt-0.5 w-4 h-4 rounded-[5px] border flex items-center justify-center shrink-0 transition-colors ${
                    task.completed
                      ? 'bg-[#F59E0B] border-[#F59E0B] text-[#0B0C0F]'
                      : 'border-white/[0.22] bg-transparent'
                  }`}
                >
                  {task.completed && (
                    <svg className="w-3 h-3" viewBox="0 0 16 16" fill="none">
                      <motion.path
                        d="M3.5 8.5L6.5 11.5L12.5 5"
                        stroke="currentColor"
                        strokeWidth={2.2}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        initial={{ pathLength: 0 }}
                        animate={{ pathLength: 1 }}
                        transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
                      />
                    </svg>
                  )}
                </span>
                <span
                  className={`text-xs leading-snug transition-colors ${
                    task.completed ? 'text-[#71717A] line-through' : 'text-[#F4F4F5]'
                  }`}
                >
                  {task.label}
                </span>
              </motion.button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2 pt-1">
          <motion.button
            type="button"
            whileTap={{ scale: 0.97 }}
            onClick={() => {
              if (liveSession.meetingUrl && liveSession.meetingUrl.startsWith('http')) {
                window.open(liveSession.meetingUrl, '_blank', 'noopener,noreferrer');
              } else {
                toast.success(`Live session room ready (${liveSession.instructorName})`);
              }
            }}
            className="flex-1 h-9 px-3 rounded-full bg-[#FAFAFA] hover:bg-white text-[#0B0C0F] text-xs font-semibold inline-flex items-center justify-center gap-1.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.9)] transition-colors"
          >
            <Video className="w-3.5 h-3.5" strokeWidth={2} />
            <span>Join Live Session</span>
          </motion.button>
          <motion.button
            type="button"
            whileTap={{ scale: 0.92 }}
            onClick={() => {
              onToggleReminder();
              toast.success(
                liveSession.reminderSet
                  ? 'Live class reminder removed'
                  : 'Reminder set for 15 minutes before class'
              );
            }}
            aria-label="Toggle live session reminder"
            className={`w-9 h-9 rounded-full border flex items-center justify-center transition-colors ${
              liveSession.reminderSet
                ? 'bg-[rgba(245,158,11,0.14)] border-[#F59E0B]/40 text-[#F59E0B]'
                : 'cohort-glass-well text-[#A1A1AA] hover:text-[#F4F4F5]'
            }`}
          >
            <Bell className="w-3.5 h-3.5" strokeWidth={1.75} />
          </motion.button>
        </div>
      </GlassSurface>
      ) : (
        <GlassSurface staggerIndex={1} className="rounded-[22px] p-5 space-y-2">
          <span className="inline-flex items-center gap-2 text-xs font-medium text-[#A1A1AA]">
            <Clock className="w-3.5 h-3.5 text-[#F59E0B]" strokeWidth={1.75} />
            Next Live Session
          </span>
          <p className="text-xs text-[#71717A] leading-relaxed">
            No upcoming live sessions scheduled yet. Check the Calendar tab for future workshops.
          </p>
        </GlassSurface>
      )}

      {/* BELOW-THE-FOLD 3: Workspace Leaderboard Snapshot */}
      <GlassSurface staggerIndex={2} className="rounded-[22px] p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[#71717A]">
            Batch Leaderboard (30d)
          </h3>
        </div>

        <div className="space-y-2">
          {topFive.map((member, index) => (
            <div key={member.id} className="flex items-center justify-between gap-2.5 py-1">
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className={`w-5 text-xs font-semibold tabular-nums shrink-0 ${
                    index === 0 ? 'text-[#F59E0B]' : 'text-[#71717A]'
                  }`}
                >
                  #{index + 1}
                </span>
                <CohortAvatar initials={member.initials} size="xs" />
                <span className="text-xs font-medium text-[#F4F4F5] truncate">{member.name}</span>
              </div>
              <span className="text-xs font-medium tabular-nums text-[#A1A1AA] shrink-0">
                {member.points30d} pts
              </span>
            </div>
          ))}

          {showSeparateMe && meMember && (
            <>
              <div className="border-t border-white/[0.06] my-1.5" />
              <div className="flex items-center justify-between gap-2.5 px-2.5 py-1.5 rounded-[12px] cohort-glass-well">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-5 text-xs font-semibold tabular-nums text-[#F59E0B] shrink-0">
                    #{meIndex + 1}
                  </span>
                  <CohortAvatar initials={meMember.initials} size="xs" />
                  <span className="text-xs font-semibold text-[#F4F4F5] truncate">You</span>
                </div>
                <span className="text-xs font-semibold tabular-nums text-[#F59E0B] shrink-0">
                  {meMember.points30d} pts
                </span>
              </div>
            </>
          )}
        </div>

        <button
          type="button"
          onClick={() => onNavigateTab('leaderboards')}
          className="w-full pt-2.5 border-t border-white/[0.06] flex items-center justify-between text-xs font-medium text-[#A1A1AA] hover:text-[#F4F4F5] transition-colors"
        >
          <span>View full leaderboard</span>
          <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} />
        </button>
      </GlassSurface>

      {/* BELOW-THE-FOLD 4: Your Cohort Progress & Study Metrics */}
      <GlassSurface staggerIndex={3} className="rounded-[22px] p-5 space-y-3.5">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-[#71717A]">
          Your Cohort Progress
        </h3>
        <div className="grid grid-cols-2 gap-2.5">
          <div className="rounded-[14px] cohort-glass-well p-3">
            <p className="text-[11px] text-[#71717A]">Cohort Hours</p>
            <p className="text-sm font-semibold text-[#F4F4F5] mt-0.5 tabular-nums">
              {stats.cohortHoursThisWeek}
            </p>
          </div>
          <div className="rounded-[14px] cohort-glass-well p-3">
            <p className="text-[11px] text-[#71717A]">Batch Streak</p>
            <p className="text-sm font-semibold text-[#F4F4F5] mt-0.5 tabular-nums">
              {stats.batchStreakDays} days
            </p>
          </div>
          <div className="rounded-[14px] cohort-glass-well p-3">
            <p className="text-[11px] text-[#71717A]">Tasks Done</p>
            <p className="text-sm font-semibold text-[#F4F4F5] mt-0.5 tabular-nums">
              {stats.tasksDone}/{stats.tasksTotal}
            </p>
          </div>
          <div className="rounded-[14px] cohort-glass-well p-3">
            <p className="text-[11px] text-[#71717A]">Avg Cohort Band</p>
            <p className="text-sm font-semibold text-[#F4F4F5] mt-0.5 tabular-nums">
              {stats.avgCohortBand}
            </p>
          </div>
        </div>
        <div>
          <div className="flex items-center justify-between text-[11px] mb-1.5">
            <span className="text-[#71717A]">Weekly batch goal</span>
            <span className="text-[#A1A1AA] tabular-nums">{stats.weeklyGoalPercent}%</span>
          </div>
          <div className="h-1.5 rounded-full cohort-glass-well overflow-hidden">
            <motion.div
              className="h-full rounded-full bg-[#F59E0B]"
              initial={{ width: 0 }}
              animate={{ width: `${stats.weeklyGoalPercent}%` }}
              transition={LIQUID_SPRING}
            />
          </div>
        </div>
      </GlassSurface>

      {/* BELOW-THE-FOLD 5: Pinned Cohort Resources */}
      <GlassSurface staggerIndex={4} className="rounded-[22px] p-5 space-y-2.5">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-[#71717A]">
          Pinned Cohort Resources
        </h3>
        <div className="space-y-1.5">
          {resources.map((res) => (
            <button
              key={res.id}
              type="button"
              onClick={() => setSelectedResource(res)}
              className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-[12px] hover:bg-white/[0.05] text-left transition-colors"
            >
              <span className="flex items-center gap-2 min-w-0">
                <FileText className="w-3.5 h-3.5 text-[#71717A] shrink-0" strokeWidth={1.75} />
                <span className="text-xs font-medium text-[#F4F4F5] truncate">{res.title}</span>
              </span>
              <span className="text-[11px] text-[#71717A] shrink-0">{res.sizeLabel}</span>
            </button>
          ))}
        </div>
      </GlassSurface>

      {/* Resource Detail Draggable Modal */}
      <GlassDraggableModal
        open={Boolean(selectedResource)}
        onClose={() => setSelectedResource(null)}
        maxWidthClass="max-w-md"
      >
        {selectedResource && (
          <div className="p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs text-[#F59E0B] font-medium">{selectedResource.category}</p>
                <h4 className="text-base font-semibold text-[#F4F4F5] mt-0.5">
                  {selectedResource.title}
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setSelectedResource(null)}
                className="text-[#71717A] hover:text-[#F4F4F5]"
              >
                <X className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>
            <p className="text-xs text-[#A1A1AA] leading-relaxed">{selectedResource.summary}</p>
            <div className="flex items-center justify-between pt-3 border-t border-white/[0.06]">
              <span className="text-[11px] font-mono text-[#71717A]">
                {selectedResource.fileName} ({selectedResource.sizeLabel})
              </span>
              <button
                type="button"
                onClick={() => {
                  toast.success(`Opened ${selectedResource.fileName}`);
                  setSelectedResource(null);
                }}
                className="px-3.5 py-1.5 rounded-full bg-[#FAFAFA] text-[#0B0C0F] text-xs font-semibold"
              >
                Open File
              </button>
            </div>
          </div>
        )}
      </GlassDraggableModal>
    </aside>
  );
};
