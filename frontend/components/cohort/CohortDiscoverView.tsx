import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { Calendar, Check, Lock, MapPin, Search, Users, X } from 'lucide-react';
import { toast } from 'sonner';
import { getDiscoverCommunities } from '../../services/cohortService';
import { DiscoverCategory, DiscoverCommunity } from './cohortTypes';
import { CohortCoverGraphic } from './CohortPrimitives';
import {
  GlassDraggableModal,
  GlassSquircle,
  GlassSurface,
  LIQUID_SPRING,
} from './CohortGlassPrimitives';
import { useWorkspace } from '../../workspaceContext';

interface CohortDiscoverViewProps {
  globalSearchQuery: string;
}

const DISCOVER_CATEGORIES: DiscoverCategory[] = [
  'All',
  'Dhaka Coaching Centers',
  'Academic Writing',
  'Speaking Clubs',
  'Band 8+ Bootcamps',
  'Free Open Cohorts',
];

export const CohortDiscoverView: React.FC<CohortDiscoverViewProps> = ({ globalSearchQuery }) => {
  const { requestJoinWorkspace } = useWorkspace();
  const [communities, setCommunities] = useState<DiscoverCommunity[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedCategory, setSelectedCategory] = useState<DiscoverCategory>('All');
  const [localSearch, setLocalSearch] = useState('');
  const [previewCommunity, setPreviewCommunity] = useState<DiscoverCommunity | null>(null);

  const [joinCode, setJoinCode] = useState('');
  const [joinNote, setJoinNote] = useState('');
  const [submittingJoin, setSubmittingJoin] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    getDiscoverCommunities()
      .then((res) => {
        if (!cancelled) {
          setCommunities(res.communities || []);
        }
      })
      .catch(() => {
        if (!cancelled) setCommunities([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const q = (localSearch || globalSearchQuery).trim().toLowerCase();

  const filtered = useMemo(() => {
    return communities.filter((c) => {
      if (selectedCategory !== 'All' && c.category !== selectedCategory) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.pitch.toLowerCase().includes(q) ||
        c.branch.toLowerCase().includes(q) ||
        c.category.toLowerCase().includes(q)
      );
    });
  }, [communities, selectedCategory, q]);

  const handleJoinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!joinCode.trim()) {
      toast.error('Enter your coaching center secret invite code.');
      return;
    }
    setSubmittingJoin(true);
    const res = await requestJoinWorkspace(joinCode.trim(), joinNote.trim());
    setSubmittingJoin(false);
    if (res.ok) {
      toast.success(
        `Join request sent to ${res.orgName || previewCommunity?.name || 'the coaching center'}.`
      );
      setJoinCode('');
      setJoinNote('');
      setPreviewCommunity(null);
    } else {
      toast.error(res.error || 'Invalid or expired join code.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Editorial Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-[#F4F4F5]">Discover IELTS Communities</h1>
          <p className="text-sm text-[#A1A1AA] mt-1">
            Browse verified coaching centers, writing clinics, and peer study cohorts.
          </p>
        </div>

        <div className="relative w-full sm:w-72 rounded-full cohort-glass-well">
          <Search className="w-4 h-4 text-[#71717A] absolute left-3.5 top-1/2 -translate-y-1/2" strokeWidth={1.75} />
          <input
            type="text"
            value={localSearch}
            onChange={(e) => setLocalSearch(e.target.value)}
            placeholder="Filter by institute or city..."
            className="w-full h-9 pl-10 pr-3.5 rounded-full bg-transparent text-sm text-[#F4F4F5] placeholder:text-[#71717A] focus:outline-none"
          />
        </div>
      </div>

      {/* Category Pills with Liquid Morphing Indicator */}
      <div className="inline-flex items-center gap-1 rounded-full p-1 cohort-glass-well overflow-x-auto no-scrollbar max-w-full">
        {DISCOVER_CATEGORIES.map((cat) => {
          const active = selectedCategory === cat;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`relative px-3.5 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-colors z-10 ${
                active ? 'text-[#0B0C0F]' : 'text-[#A1A1AA] hover:text-[#F4F4F5]'
              }`}
            >
              {active && (
                <motion.span
                  layoutId="cohortDiscoverCategoryPill"
                  transition={LIQUID_SPRING}
                  className="absolute inset-0 rounded-full bg-[#FAFAFA] shadow-[inset_0_1px_0_rgba(255,255,255,0.85)] -z-10"
                />
              )}
              {cat}
            </button>
          );
        })}
      </div>

      {/* 3-Column Community Grid */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {[0, 1, 2].map((i) => (
            <div key={i} className="rounded-[22px] cohort-glass-well h-64 animate-pulse" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <GlassSurface className="rounded-[22px] p-10 text-center">
          <p className="text-sm font-medium text-[#F4F4F5]">No communities match your filter</p>
        </GlassSurface>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filtered.map((item, idx) => (
            <GlassSurface
              key={item.id}
              interactive
              staggerIndex={idx}
              onClick={() => {
                setPreviewCommunity(item);
                setJoinCode('');
                setJoinNote('');
              }}
              className="rounded-[22px] overflow-hidden flex flex-col"
            >
              <CohortCoverGraphic
                variant={item.coverVariant}
                sublabel={item.branch}
                label={item.name}
              />
              <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
                <div className="space-y-2.5">
                  <div className="flex items-center gap-2.5">
                    <GlassSquircle size="sm" tone="amber">
                      {item.monogram}
                    </GlassSquircle>
                    <h2 className="text-sm font-semibold text-[#F4F4F5] line-clamp-1">
                      {item.name}
                    </h2>
                  </div>
                  <p className="text-xs text-[#A1A1AA] leading-relaxed line-clamp-2">
                    {item.pitch}
                  </p>
                </div>

                <div className="pt-3 border-t border-white/[0.06] flex items-center justify-between gap-2 text-[11px]">
                  <span className="text-[#71717A] tabular-nums">{item.memberCount} Members</span>
                  <span
                    className={`px-2 py-0.5 rounded-[8px] font-medium ${
                      item.alreadyJoined
                        ? 'bg-emerald-500/15 text-emerald-300'
                        : item.pendingRequest
                          ? 'bg-amber-500/15 text-amber-300'
                          : item.accessType === 'Verified Institute'
                            ? 'bg-[rgba(245,158,11,0.12)] text-[#F59E0B]'
                            : 'bg-white/[0.06] text-[#A1A1AA]'
                    }`}
                  >
                    {item.alreadyJoined ? 'Joined' : item.pendingRequest ? 'Pending Approval' : item.accessType}
                  </span>
                </div>
              </div>
            </GlassSurface>
          ))}
        </div>
      )}

      {/* Community Preview & Secret Join Code Draggable Modal */}
      <GlassDraggableModal
        open={Boolean(previewCommunity)}
        onClose={() => setPreviewCommunity(null)}
        maxWidthClass="max-w-lg"
      >
        {previewCommunity && (
          <div className="flex flex-col min-h-0 flex-1 overflow-hidden">
            <div className="relative shrink-0">
              <CohortCoverGraphic
                variant={previewCommunity.coverVariant}
                sublabel={previewCommunity.category}
                label={previewCommunity.name}
              />
              <button
                type="button"
                onClick={() => setPreviewCommunity(null)}
                className="absolute top-3 right-3 w-8 h-8 rounded-full cohort-glass-icon-btn text-[#F4F4F5] flex items-center justify-center"
                aria-label="Close community preview"
              >
                <X className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              <p className="text-xs text-[#A1A1AA] leading-relaxed">{previewCommunity.pitch}</p>

              <div className="grid grid-cols-2 gap-2.5 text-xs text-[#A1A1AA]">
                <div className="flex items-center gap-2">
                  <MapPin className="w-3.5 h-3.5 text-[#71717A]" strokeWidth={1.75} />
                  <span>{previewCommunity.branch}</span>
                </div>
                <div className="flex items-center gap-2">
                  <Users className="w-3.5 h-3.5 text-[#71717A]" strokeWidth={1.75} />
                  <span className="tabular-nums">
                    {previewCommunity.memberCount} Members · {previewCommunity.instructorCount} Mentors
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <Calendar className="w-3.5 h-3.5 text-[#71717A]" strokeWidth={1.75} />
                  <span>{previewCommunity.scheduleSummary}</span>
                </div>
                <div className="flex items-center gap-2">
                  <Lock className="w-3.5 h-3.5 text-[#71717A]" strokeWidth={1.75} />
                  <span>{previewCommunity.accessType}</span>
                </div>
              </div>

              <div className="space-y-1.5 pt-2 border-t border-white/[0.06]">
                {previewCommunity.highlights.map((h) => (
                  <div key={h} className="flex items-center gap-2 text-xs text-[#F4F4F5]">
                    <Check className="w-3.5 h-3.5 text-[#F59E0B] shrink-0" strokeWidth={2} />
                    <span>{h}</span>
                  </div>
                ))}
              </div>

              <form
                onSubmit={handleJoinSubmit}
                className="pt-3 border-t border-white/[0.06] space-y-2.5"
              >
                <label className="block text-xs font-medium text-[#F4F4F5]">
                  Join with Secret Code
                </label>
                <input
                  type="text"
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value)}
                  placeholder="Enter invite code (e.g., STPH-XXXX-2026)"
                  className="w-full h-9 px-3 rounded-[10px] cohort-glass-well text-xs font-mono text-[#F4F4F5] placeholder:text-[#71717A] focus:outline-none focus:border-white/[0.2]"
                />
                <input
                  type="text"
                  value={joinNote}
                  onChange={(e) => setJoinNote(e.target.value)}
                  placeholder="Short note for instructor (your name, target band, batch)"
                  className="w-full h-9 px-3 rounded-[10px] cohort-glass-well text-xs text-[#F4F4F5] placeholder:text-[#71717A] focus:outline-none focus:border-white/[0.2]"
                />
                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setPreviewCommunity(null)}
                    className="px-3 py-2 rounded-lg text-xs text-[#A1A1AA] hover:text-[#F4F4F5]"
                  >
                    Close
                  </button>
                  <motion.button
                    type="submit"
                    whileTap={{ scale: 0.96 }}
                    disabled={submittingJoin || !joinCode.trim()}
                    className="h-9 px-4 rounded-full bg-[#F59E0B] hover:bg-[#D97706] text-[#0B0C0F] text-xs font-semibold disabled:opacity-40 transition-colors"
                  >
                    {submittingJoin ? 'Submitting...' : 'Request Access'}
                  </motion.button>
                </div>
              </form>
            </div>
          </div>
        )}
      </GlassDraggableModal>
    </div>
  );
};
