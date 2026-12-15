import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { MessageCircle, Search } from 'lucide-react';
import { CohortMember } from './cohortTypes';
import { CohortAvatar } from './CohortPrimitives';
import { GlassSurface, LIQUID_SPRING } from './CohortGlassPrimitives';

interface CohortMembersViewProps {
  members: CohortMember[];
  globalSearchQuery: string;
  onMessageMember: (member: CohortMember) => void;
}

type MemberFilter = 'all' | 'instructors' | 'students' | 'online';
type MemberSort = 'active' | 'band' | 'recent';

export const CohortMembersView: React.FC<CohortMembersViewProps> = ({
  members,
  globalSearchQuery,
  onMessageMember,
}) => {
  const [filter, setFilter] = useState<MemberFilter>('all');
  const [sortBy, setSortBy] = useState<MemberSort>('active');
  const [localQuery, setLocalQuery] = useState('');

  const effectiveQuery = (localQuery || globalSearchQuery).trim().toLowerCase();

  const counts = useMemo(() => {
    const instructors = members.filter((m) => m.role === 'instructor' || m.role === 'admin').length;
    const students = members.filter((m) => m.role === 'student').length;
    const online = members.filter((m) => m.isOnline).length;
    return {
      all: members.length,
      instructors,
      students,
      online,
    };
  }, [members]);

  const visibleMembers = useMemo(() => {
    const list = members.filter((m) => {
      if (filter === 'instructors' && m.role === 'student') return false;
      if (filter === 'students' && m.role !== 'student') return false;
      if (filter === 'online' && !m.isOnline) return false;
      if (!effectiveQuery) return true;
      return (
        m.name.toLowerCase().includes(effectiveQuery) ||
        m.bio.toLowerCase().includes(effectiveQuery) ||
        m.location.toLowerCase().includes(effectiveQuery)
      );
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'band') return b.targetBand - a.targetBand || b.pointsAllTime - a.pointsAllTime;
      if (sortBy === 'recent') return b.joinedOrder - a.joinedOrder;
      return b.points30d - a.points30d;
    });
  }, [members, filter, sortBy, effectiveQuery]);

  return (
    <div className="space-y-5">
      {/* Header + Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 rounded-full p-1 cohort-glass-well flex-wrap">
          {(
            [
              { id: 'all', label: `All (${counts.all})` },
              { id: 'instructors', label: `Instructors (${counts.instructors})` },
              { id: 'students', label: `Students (${counts.students})` },
              { id: 'online', label: `Online (${counts.online})` },
            ] as const
          ).map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`relative px-3 py-1.5 rounded-full text-xs font-medium transition-colors z-10 ${
                  active ? 'text-[#0B0C0F]' : 'text-[#A1A1AA] hover:text-[#F4F4F5]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="cohortMemberFilterPill"
                    transition={LIQUID_SPRING}
                    className="absolute inset-0 rounded-full bg-[#FAFAFA] shadow-[inset_0_1px_0_rgba(255,255,255,0.85)] -z-10"
                  />
                )}
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2.5">
          <div className="relative rounded-full cohort-glass-well">
            <Search className="w-3.5 h-3.5 text-[#71717A] absolute left-3 top-1/2 -translate-y-1/2" strokeWidth={1.75} />
            <input
              type="text"
              value={localQuery}
              onChange={(e) => setLocalQuery(e.target.value)}
              placeholder="Filter members..."
              className="h-8 w-44 sm:w-56 pl-8 pr-3 rounded-full bg-transparent text-xs text-[#F4F4F5] placeholder:text-[#71717A] focus:outline-none"
            />
          </div>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as MemberSort)}
            aria-label="Sort members"
            className="h-8 px-3 rounded-full cohort-glass-well text-xs font-medium text-[#A1A1AA] focus:outline-none"
          >
            <option value="active" className="bg-[#121419]">Most Active</option>
            <option value="band" className="bg-[#121419]">Highest Band</option>
            <option value="recent" className="bg-[#121419]">Recently Joined</option>
          </select>
        </div>
      </div>

      {/* Horizontal Skool Member Rows inside Concentric Glass Surface */}
      <GlassSurface className="rounded-[22px] divide-y divide-white/[0.06] overflow-hidden">
        {visibleMembers.length === 0 ? (
          <div className="p-8 text-center text-xs text-[#71717A]">
            No cohort members match your current filters.
          </div>
        ) : (
          visibleMembers.map((member, idx) => {
            const isStaff = member.role === 'instructor' || member.role === 'admin';
            return (
              <motion.div
                key={member.id}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.22, delay: Math.min(idx, 8) * 0.03 }}
                className="p-4 sm:px-5 flex flex-wrap sm:flex-nowrap items-center justify-between gap-4 hover:bg-white/[0.03] transition-colors"
              >
                <div className="flex items-start gap-3.5 min-w-0 flex-1">
                  <CohortAvatar
                    initials={member.initials}
                    size="lg"
                    isInstructor={isStaff}
                    isOnline={member.isOnline}
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-semibold text-[#F4F4F5] truncate">
                        {member.name}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-[8px] text-[11px] font-medium ${
                          isStaff
                            ? 'bg-[rgba(245,158,11,0.12)] text-[#F59E0B]'
                            : 'bg-white/[0.06] text-[#A1A1AA]'
                        }`}
                      >
                        {member.role === 'instructor'
                          ? 'Instructor'
                          : member.role === 'admin'
                            ? 'Batch Admin'
                            : `Level ${member.level}`}
                      </span>
                    </div>

                    <p className="text-xs text-[#A1A1AA] mt-1 line-clamp-1">{member.bio}</p>

                    <div className="flex items-center gap-3 mt-1.5 text-[11px] text-[#71717A]">
                      <span>
                        {member.bandLabel} · Target {member.targetBand.toFixed(1)}
                      </span>
                      <span>Joined {member.joinedLabel}</span>
                    </div>
                  </div>
                </div>

                {!member.isMe && member.id !== 'stu-me' && (
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.9 }}
                    onClick={() => onMessageMember(member)}
                    aria-label={`Message ${member.name}`}
                    className="w-9 h-9 rounded-full cohort-glass-icon-btn text-[#A1A1AA] hover:text-[#F4F4F5] flex items-center justify-center shrink-0"
                  >
                    <MessageCircle className="w-4 h-4" strokeWidth={1.75} />
                  </motion.button>
                )}
              </motion.div>
            );
          })
        )}
      </GlassSurface>
    </div>
  );
};
