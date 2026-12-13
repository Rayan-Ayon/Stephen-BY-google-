import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { COHORT_LEVELS } from './cohortMockStore';
import { CohortMember } from './cohortTypes';
import { CohortAvatar } from './CohortPrimitives';
import {
  GlassSegmentedControl,
  GlassSurface,
  LIQUID_SPRING,
} from './CohortGlassPrimitives';

interface CohortLeaderboardViewProps {
  members: CohortMember[];
  myInitials: string;
  myDisplayName: string;
}

type LeaderboardScope = 'batch' | 'institute';

export const CohortLeaderboardView: React.FC<CohortLeaderboardViewProps> = ({
  members,
  myInitials,
  myDisplayName,
}) => {
  const [scope, setScope] = useState<LeaderboardScope>('batch');
  const [showLevels, setShowLevels] = useState(true);

  const studentList = useMemo(() => {
    const base = members.filter((m) => m.role === 'student');
    if (scope === 'batch') {
      return base.filter((m) => m.batchScope === 'batch' || m.id === 'stu-me');
    }
    return base;
  }, [members, scope]);

  const rank7d = useMemo(
    () => [...studentList].sort((a, b) => b.points7d - a.points7d),
    [studentList]
  );
  const rank30d = useMemo(
    () => [...studentList].sort((a, b) => b.points30d - a.points30d),
    [studentList]
  );
  const rankAll = useMemo(
    () => [...studentList].sort((a, b) => b.pointsAllTime - a.pointsAllTime),
    [studentList]
  );

  const meMember = useMemo(
    () => studentList.find((m) => m.id === 'stu-me') || studentList[0],
    [studentList]
  );
  const myBatchRank = rankAll.findIndex((m) => m.id === 'stu-me') + 1;

  const myPoints = meMember?.pointsAllTime ?? 340;
  const currentLevelDef =
    [...COHORT_LEVELS].reverse().find((l) => myPoints >= l.minPoints) || COHORT_LEVELS[0];
  const nextLevelDef = COHORT_LEVELS.find((l) => l.level === currentLevelDef.level + 1) || null;
  const pointsToNext = nextLevelDef ? Math.max(0, nextLevelDef.minPoints - myPoints) : 0;
  const levelProgressPct = nextLevelDef
    ? Math.min(
        100,
        Math.round(
          ((myPoints - currentLevelDef.minPoints) /
            Math.max(1, nextLevelDef.minPoints - currentLevelDef.minPoints)) *
            100
        )
      )
    : 100;

  const renderColumn = (
    title: string,
    rows: CohortMember[],
    metricKey: 'points7d' | 'points30d' | 'pointsAllTime',
    colIndex: number
  ) => {
    const topRows = rows.slice(0, 10);
    const myRank = rows.findIndex((r) => r.id === 'stu-me');
    const meOutOfTop10 = myRank >= 10 ? rows[myRank] : null;

    return (
      <GlassSurface staggerIndex={colIndex} className="rounded-[22px] overflow-hidden flex flex-col">
        <div className="px-5 py-3.5 border-b border-white/[0.06] flex items-center justify-between">
          <h3 className="text-sm font-semibold text-[#F4F4F5]">{title}</h3>
          <span className="text-[11px] text-[#71717A] tabular-nums">Top {topRows.length}</span>
        </div>

        <div className="divide-y divide-white/[0.06] flex-1">
          {topRows.map((member, idx) => {
            const rankNum = idx + 1;
            const isMe = member.id === 'stu-me';
            const rankTone =
              rankNum === 1
                ? 'text-[#F59E0B]'
                : rankNum === 2
                  ? 'text-[#E4E4E7]'
                  : rankNum === 3
                    ? 'text-[#D6D3D1]'
                    : 'text-[#71717A]';

            return (
              <motion.div
                key={member.id}
                initial={{ opacity: 0, x: -6 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.22, delay: Math.min(idx, 8) * 0.03 }}
                className={`px-5 py-3 flex items-center justify-between gap-3 ${
                  isMe ? 'bg-amber-500/[0.07]' : ''
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className={`w-5 text-xs font-semibold tabular-nums shrink-0 ${rankTone}`}>
                    {rankNum}
                  </span>
                  <CohortAvatar initials={member.initials} size="sm" isOnline={member.isOnline} />
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-[#F4F4F5] truncate">{member.name}</p>
                    <p className="text-[11px] text-[#71717A] truncate">Level {member.level}</p>
                  </div>
                </div>
                <span className="text-xs font-semibold tabular-nums text-[#F4F4F5] shrink-0">
                  +{member[metricKey]}
                </span>
              </motion.div>
            );
          })}

          {meOutOfTop10 && (
            <div className="px-5 py-3 cohort-glass-well border-t border-white/[0.12] flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-5 text-xs font-semibold tabular-nums text-[#F59E0B]">
                  {myRank + 1}
                </span>
                <CohortAvatar initials={meOutOfTop10.initials} size="sm" />
                <span className="text-xs font-semibold text-[#F4F4F5] truncate">
                  {meOutOfTop10.name}
                </span>
              </div>
              <span className="text-xs font-semibold tabular-nums text-[#F59E0B]">
                +{meOutOfTop10[metricKey]}
              </span>
            </div>
          )}
        </div>
      </GlassSurface>
    );
  };

  return (
    <div className="space-y-6">
      {/* Top Personal Level Progress Card with Shimmering Bar */}
      <GlassSurface staggerIndex={0} className="rounded-[22px] p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <CohortAvatar initials={myInitials} size="lg" isOnline />
            <div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <h2 className="text-base font-semibold text-[#F4F4F5]">{myDisplayName}</h2>
                <span className="px-2.5 py-0.5 rounded-full bg-[rgba(245,158,11,0.12)] border border-[#F59E0B]/30 text-[#F59E0B] text-xs font-medium tabular-nums">
                  #{myBatchRank || 1} in {scope === 'batch' ? 'Batch' : 'Institute'}
                </span>
              </div>
              <p className="text-xs text-[#A1A1AA] mt-1">
                Level {currentLevelDef.level} — {currentLevelDef.title}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="text-right">
              <p className="text-sm font-semibold text-[#F4F4F5] tabular-nums">{myPoints} pts</p>
              <p className="text-[11px] text-[#71717A] tabular-nums">
                {nextLevelDef
                  ? `${pointsToNext} pts to Level ${nextLevelDef.level}`
                  : 'Maximum level reached'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowLevels((v) => !v)}
              className="h-8 px-3 rounded-full cohort-glass-well hover:border-white/[0.16] text-xs font-medium text-[#A1A1AA] hover:text-[#F4F4F5] inline-flex items-center gap-1 transition-colors"
            >
              <span>9 Levels</span>
              {showLevels ? (
                <ChevronUp className="w-3.5 h-3.5" strokeWidth={1.75} />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" strokeWidth={1.75} />
              )}
            </button>
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="h-2 rounded-full cohort-glass-well overflow-hidden">
            <motion.div
              className="h-full rounded-full bg-[#F59E0B] cohort-shimmer-bar"
              initial={{ width: 0 }}
              animate={{ width: `${levelProgressPct}%` }}
              transition={LIQUID_SPRING}
            />
          </div>
          <p className="text-[11px] text-[#71717A]">
            Points are earned from completed mock exams, Writing/Speaking drills, and helpful batch answers.
          </p>
        </div>

        {showLevels && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2 border-t border-white/[0.06]">
            {COHORT_LEVELS.map((lvl) => {
              const unlocked = myPoints >= lvl.minPoints;
              const isCurrent = lvl.level === currentLevelDef.level;
              return (
                <div
                  key={lvl.level}
                  className={`rounded-[14px] border p-3 transition-colors ${
                    isCurrent
                      ? 'bg-[rgba(245,158,11,0.09)] border-[#F59E0B]/40'
                      : unlocked
                        ? 'cohort-glass-well'
                        : 'bg-[#090A0E]/60 border-white/[0.04] opacity-55'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#F4F4F5]">
                      Level {lvl.level} · {lvl.title}
                    </span>
                    <span className="text-[11px] font-mono tabular-nums text-[#71717A]">
                      {lvl.minPoints}+
                    </span>
                  </div>
                  <p className="text-[11px] text-[#71717A] mt-1">{lvl.unlockHint}</p>
                </div>
              );
            })}
          </div>
        )}
      </GlassSurface>

      {/* Scope Toggle with Sliding Glass Pill */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <h2 className="text-sm font-semibold text-[#F4F4F5]">Cohort Rankings</h2>
        <GlassSegmentedControl
          value={scope}
          onChange={setScope}
          layoutId="cohortLeaderboardScopePill"
          options={[
            { id: 'batch', label: 'My Batch' },
            { id: 'institute', label: 'Entire Institute' },
          ]}
        />
      </div>

      {/* 3-Column Skool Leaderboard Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {renderColumn('Leaderboard (7-Day)', rank7d, 'points7d', 0)}
        {renderColumn('Leaderboard (30-Day)', rank30d, 'points30d', 1)}
        {renderColumn('Leaderboard (All-Time)', rankAll, 'pointsAllTime', 2)}
      </div>
    </div>
  );
};
