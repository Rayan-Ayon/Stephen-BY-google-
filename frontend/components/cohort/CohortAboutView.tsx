import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { Calendar, Check, Lock, MapPin, Play, ShieldCheck, Users } from 'lucide-react';
import { toast } from 'sonner';
import { CohortAboutInfo, CohortSummaryStats } from './cohortTypes';
import { CohortAvatar, CohortCoverGraphic } from './CohortPrimitives';
import { GlassSquircle, GlassSurface } from './CohortGlassPrimitives';

interface CohortAboutViewProps {
  about: CohortAboutInfo;
  stats: CohortSummaryStats;
  isEnterpriseActive: boolean;
  onOpenJoinCodeModal: () => void;
}

const GALLERY_VARIANTS: Array<{
  variant: 'grid' | 'lines' | 'waves' | 'steps';
  title: string;
  subtitle: string;
}> = [
  { variant: 'grid', title: 'Orientation & Rubric Calibration', subtitle: 'Intro Video' },
  { variant: 'lines', title: 'Writing Task 2 Evaluation Studio', subtitle: 'Workshop Preview' },
  { variant: 'waves', title: 'Speaking Part 2 & 3 Mock Clinic', subtitle: 'Breakout Lab' },
  { variant: 'steps', title: 'Cambridge Full Mock Analytics', subtitle: 'Scorecard' },
];

export const CohortAboutView: React.FC<CohortAboutViewProps> = ({
  about,
  stats,
  isEnterpriseActive,
  onOpenJoinCodeModal,
}) => {
  const [activeSlideIdx, setActiveSlideIdx] = useState(0);
  const currentSlide = GALLERY_VARIANTS[activeSlideIdx];

  return (
    <div className="flex flex-col lg:flex-row gap-6 items-start">
      {/* Left Main Story */}
      <div className="flex-1 min-w-0 space-y-5">
        <GlassSurface staggerIndex={0} className="rounded-[22px] overflow-hidden">
          <div className="relative">
            <CohortCoverGraphic
              variant={currentSlide.variant}
              sublabel={currentSlide.subtitle}
              label={currentSlide.title}
            />
            {activeSlideIdx === 0 && (
              <button
                type="button"
                onClick={() =>
                  toast.success(`Playing "${about.introVideoTitle}" (${about.introVideoDuration})`)
                }
                className="absolute inset-0 flex items-center justify-center group"
                aria-label="Play cohort orientation video"
              >
                <motion.span
                  whileHover={{ scale: 1.07 }}
                  whileTap={{ scale: 0.92 }}
                  className="w-14 h-14 rounded-full bg-[#F59E0B] group-hover:bg-[#D97706] text-[#0B0C0F] flex items-center justify-center shadow-[inset_0_1px_0_rgba(255,255,255,0.45)] transition-colors"
                >
                  <Play className="w-6 h-6 ml-0.5" strokeWidth={2} />
                </motion.span>
              </button>
            )}
          </div>

          <div className="p-3 border-t border-white/[0.06] grid grid-cols-4 gap-2.5">
            {GALLERY_VARIANTS.map((item, idx) => (
              <button
                key={item.title}
                type="button"
                onClick={() => setActiveSlideIdx(idx)}
                className={`rounded-[12px] overflow-hidden border text-left transition-colors ${
                  idx === activeSlideIdx
                    ? 'border-[#F59E0B]'
                    : 'border-white/[0.08] hover:border-white/[0.16]'
                }`}
              >
                <CohortCoverGraphic variant={item.variant} />
              </button>
            ))}
          </div>
        </GlassSurface>

        <GlassSurface staggerIndex={1} className="rounded-[22px] p-6 space-y-3">
          <h2 className="text-lg font-semibold text-[#F4F4F5]">{about.instituteName}</h2>
          <p className="text-sm text-[#A1A1AA] leading-relaxed">{about.overview}</p>
        </GlassSurface>

        <GlassSurface staggerIndex={2} className="rounded-[22px] p-6 space-y-3">
          <span className="text-xs font-semibold uppercase tracking-wider text-[#71717A]">
            Lead Instructor
          </span>
          <div className="flex items-start gap-4">
            <CohortAvatar initials={about.leadInstructor.initials} size="lg" isInstructor />
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm font-semibold text-[#F4F4F5]">{about.leadInstructor.name}</h3>
                <span className="px-2 py-0.5 rounded-[8px] bg-[rgba(245,158,11,0.12)] text-[#F59E0B] text-[11px] font-medium">
                  Instructor
                </span>
              </div>
              <p className="text-xs text-[#A1A1AA] mt-0.5">{about.leadInstructor.title}</p>
              <p className="text-[11px] text-[#71717A] mt-0.5">{about.leadInstructor.credentials}</p>
              <p className="text-xs text-[#A1A1AA] mt-3 leading-relaxed">{about.leadInstructor.bio}</p>
            </div>
          </div>
        </GlassSurface>

        <GlassSurface staggerIndex={3} className="rounded-[22px] p-6 space-y-3">
          <h3 className="text-sm font-semibold text-[#F4F4F5]">What&apos;s Included in This Cohort</h3>
          <ul className="space-y-2.5">
            {about.includedItems.map((item) => (
              <li key={item} className="flex items-start gap-2.5 text-xs text-[#A1A1AA] leading-relaxed">
                <Check className="w-4 h-4 text-[#F59E0B] shrink-0 mt-0.5" strokeWidth={2} />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </GlassSurface>

        <GlassSurface staggerIndex={4} className="rounded-[22px] p-6 space-y-3">
          <h3 className="text-sm font-semibold text-[#F4F4F5]">Community Guidelines</h3>
          <ol className="space-y-2 list-decimal list-inside text-xs text-[#A1A1AA] leading-relaxed">
            {about.guidelines.map((rule) => (
              <li key={rule}>{rule}</li>
            ))}
          </ol>
        </GlassSurface>
      </div>

      {/* Right Sticky Summary Card */}
      <aside className="w-full lg:w-[330px] shrink-0 lg:sticky lg:top-[128px]">
        <GlassSurface staggerIndex={0} className="rounded-[22px] overflow-hidden">
          <CohortCoverGraphic variant="grid" sublabel={about.branch} label={about.instituteName} />
          <div className="p-5 space-y-4">
            <div className="flex items-center gap-3">
              <GlassSquircle size="lg" tone="amber">
                {about.monogram}
              </GlassSquircle>
              <div className="min-w-0">
                <h3 className="text-sm font-semibold text-[#F4F4F5] truncate">{about.instituteName}</h3>
                <p className="text-xs text-[#71717A] truncate">{about.accessType}</p>
              </div>
            </div>

            <div className="space-y-2.5 text-xs text-[#A1A1AA] border-t border-white/[0.06] pt-3.5">
              <div className="flex items-center gap-2">
                <MapPin className="w-3.5 h-3.5 text-[#71717A]" strokeWidth={1.75} />
                <span>{about.branch}</span>
              </div>
              <div className="flex items-center gap-2">
                <Users className="w-3.5 h-3.5 text-[#71717A]" strokeWidth={1.75} />
                <span className="tabular-nums">
                  {stats.memberCount} Members · {stats.mentorCount} Instructors
                </span>
              </div>
              <div className="flex items-center gap-2">
                <Calendar className="w-3.5 h-3.5 text-[#71717A]" strokeWidth={1.75} />
                <span>{about.scheduleSummary}</span>
              </div>
              <div className="flex items-center gap-2">
                <Lock className="w-3.5 h-3.5 text-[#71717A]" strokeWidth={1.75} />
                <span>{about.accessType}</span>
              </div>
            </div>

            {isEnterpriseActive ? (
              <div className="w-full h-10 rounded-full bg-[rgba(245,158,11,0.12)] border border-[#F59E0B]/30 text-[#F59E0B] text-xs font-semibold flex items-center justify-center gap-2">
                <ShieldCheck className="w-4 h-4" strokeWidth={1.75} />
                <span>Active Member</span>
              </div>
            ) : (
              <motion.button
                type="button"
                whileTap={{ scale: 0.97 }}
                onClick={onOpenJoinCodeModal}
                className="w-full h-10 rounded-full bg-[#F59E0B] hover:bg-[#D97706] text-[#0B0C0F] text-xs font-semibold shadow-[inset_0_1px_0_rgba(255,255,255,0.4)] transition-colors"
              >
                Request Access with Invite Code
              </motion.button>
            )}
          </div>
        </GlassSurface>
      </aside>
    </div>
  );
};
