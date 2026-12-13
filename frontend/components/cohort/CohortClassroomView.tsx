import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeft,
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  Download,
  FileText,
  Play,
  Video,
  Volume2,
} from 'lucide-react';
import { toast } from 'sonner';
import { CohortCourse, CohortCourseLesson } from './cohortTypes';
import { CohortCoverGraphic } from './CohortPrimitives';
import { GlassSurface, LIQUID_SPRING } from './CohortGlassPrimitives';

interface CohortClassroomViewProps {
  courses: CohortCourse[];
  searchQuery: string;
  onToggleLessonComplete: (courseId: string, lessonId: string) => void;
}

const LESSON_ICON: Record<CohortCourseLesson['contentType'], React.FC<{ className?: string; strokeWidth?: number }>> = {
  video: Video,
  pdf: FileText,
  text: BookOpen,
  audio: Volume2,
};

const MiniProgressRing: React.FC<{ percent: number }> = ({ percent }) => {
  const r = 13;
  const c = 2 * Math.PI * r;
  const offset = c - (percent / 100) * c;
  return (
    <svg className="w-8 h-8 -rotate-90 shrink-0" viewBox="0 0 32 32">
      <circle
        cx="16"
        cy="16"
        r={r}
        fill="none"
        stroke="rgba(255,255,255,0.08)"
        strokeWidth="2.5"
      />
      <motion.circle
        cx="16"
        cy="16"
        r={r}
        fill="none"
        stroke="#F59E0B"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeDasharray={c}
        initial={{ strokeDashoffset: c }}
        animate={{ strokeDashoffset: offset }}
        transition={LIQUID_SPRING}
      />
    </svg>
  );
};

export const CohortClassroomView: React.FC<CohortClassroomViewProps> = ({
  courses,
  searchQuery,
  onToggleLessonComplete,
}) => {
  const [activeCourseId, setActiveCourseId] = useState<string | null>(null);
  const [activeLessonId, setActiveLessonId] = useState<string | null>(null);
  const [collapsedModules, setCollapsedModules] = useState<Record<string, boolean>>({});
  const [activeChapterTime, setActiveChapterTime] = useState<string>('00:00');

  const q = searchQuery.trim().toLowerCase();

  const filteredCourses = useMemo(() => {
    if (!q) return courses;
    return courses.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        c.description.toLowerCase().includes(q) ||
        c.instructorName.toLowerCase().includes(q) ||
        c.modules.some((m) =>
          m.lessons.some((l) => l.title.toLowerCase().includes(q))
        )
    );
  }, [courses, q]);

  const activeCourse = useMemo(
    () => courses.find((c) => c.id === activeCourseId) || null,
    [courses, activeCourseId]
  );

  const activeLesson = useMemo(() => {
    if (!activeCourse) return null;
    for (const mod of activeCourse.modules) {
      const found = mod.lessons.find((l) => l.id === activeLessonId);
      if (found) return found;
    }
    return activeCourse.modules[0]?.lessons[0] || null;
  }, [activeCourse, activeLessonId]);

  const getCourseProgress = (course: CohortCourse) => {
    const allLessons = course.modules.flatMap((m) => m.lessons);
    const total = allLessons.length;
    const done = allLessons.filter((l) => l.completed).length;
    const pct = total > 0 ? Math.round((done / total) * 100) : 0;
    return { done, total, pct };
  };

  const openCourse = (course: CohortCourse) => {
    setActiveCourseId(course.id);
    const firstIncomplete = course.modules
      .flatMap((m) => m.lessons)
      .find((l) => !l.completed);
    const firstLesson = firstIncomplete || course.modules[0]?.lessons[0] || null;
    setActiveLessonId(firstLesson?.id || null);
    setActiveChapterTime(firstLesson?.chapters?.[0]?.time || '00:00');
  };

  return (
    <AnimatePresence mode="wait">
      {activeCourse && activeLesson ? (
        <motion.div
          key="lesson-player"
          initial={{ opacity: 0, x: 16, filter: 'blur(4px)' }}
          animate={{ opacity: 1, x: 0, filter: 'blur(0px)' }}
          exit={{ opacity: 0, x: -16, filter: 'blur(4px)' }}
          transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
          className="space-y-5"
        >
          {(() => {
            const progress = getCourseProgress(activeCourse);
            return (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => setActiveCourseId(null)}
                  className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full cohort-glass-well text-xs font-medium text-[#A1A1AA] hover:text-[#F4F4F5] transition-colors"
                >
                  <ArrowLeft className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>Back to Classroom</span>
                </button>

                <div className="flex items-center gap-3">
                  <span className="text-xs text-[#A1A1AA] tabular-nums">
                    {progress.done} of {progress.total} completed ({progress.pct}%)
                  </span>
                  <div className="w-28 h-1.5 rounded-full cohort-glass-well overflow-hidden">
                    <motion.div
                      className="h-full rounded-full bg-[#F59E0B]"
                      initial={false}
                      animate={{ width: `${progress.pct}%` }}
                      transition={LIQUID_SPRING}
                    />
                  </div>
                </div>
              </div>
            );
          })()}

          <div className="flex flex-col lg:flex-row gap-6 items-start">
            {/* Left Lesson Sidebar */}
            <GlassSurface className="w-full lg:w-[320px] shrink-0 rounded-[22px] overflow-hidden">
              <div className="p-4 border-b border-white/[0.06]">
                <h2 className="text-sm font-semibold text-[#F4F4F5]">{activeCourse.title}</h2>
                <p className="text-xs text-[#71717A] mt-0.5">{activeCourse.instructorName}</p>
              </div>

              <div className="divide-y divide-white/[0.06]">
                {activeCourse.modules.map((mod) => {
                  const isCollapsed = !!collapsedModules[mod.id];
                  return (
                    <div key={mod.id}>
                      <button
                        type="button"
                        onClick={() =>
                          setCollapsedModules((prev) => ({
                            ...prev,
                            [mod.id]: !prev[mod.id],
                          }))
                        }
                        className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left hover:bg-white/[0.04] transition-colors"
                      >
                        <span className="text-xs font-semibold text-[#F4F4F5]">{mod.title}</span>
                        {isCollapsed ? (
                          <ChevronRight className="w-4 h-4 text-[#71717A] shrink-0" strokeWidth={1.75} />
                        ) : (
                          <ChevronDown className="w-4 h-4 text-[#71717A] shrink-0" strokeWidth={1.75} />
                        )}
                      </button>

                      {!isCollapsed && (
                        <div className="px-2 pb-2 space-y-1">
                          {mod.lessons.map((lesson) => {
                            const isCurrent = lesson.id === activeLesson.id;
                            const Icon = LESSON_ICON[lesson.contentType];
                            return (
                              <div
                                key={lesson.id}
                                className={`flex items-start gap-2.5 px-2.5 py-2 rounded-[12px] transition-colors ${
                                  isCurrent ? 'cohort-glass-well' : 'hover:bg-white/[0.04]'
                                }`}
                              >
                                <motion.button
                                  type="button"
                                  whileTap={{ scale: 0.85 }}
                                  onClick={() => onToggleLessonComplete(activeCourse.id, lesson.id)}
                                  aria-label={`Mark ${lesson.title} complete`}
                                  className={`mt-0.5 w-4 h-4 rounded-full border flex items-center justify-center shrink-0 transition-colors ${
                                    lesson.completed
                                      ? 'bg-[#F59E0B] border-[#F59E0B] text-[#0B0C0F]'
                                      : 'border-white/[0.2] hover:border-white/[0.4]'
                                  }`}
                                >
                                  {lesson.completed && <Check className="w-2.5 h-2.5" strokeWidth={2.5} />}
                                </motion.button>

                                <button
                                  type="button"
                                  onClick={() => {
                                    setActiveLessonId(lesson.id);
                                    setActiveChapterTime(lesson.chapters?.[0]?.time || '00:00');
                                  }}
                                  className="flex-1 min-w-0 text-left"
                                >
                                  <p
                                    className={`text-xs font-medium leading-snug ${
                                      isCurrent ? 'text-[#F4F4F5]' : 'text-[#A1A1AA]'
                                    }`}
                                  >
                                    {lesson.title}
                                  </p>
                                  <div className="flex items-center gap-1.5 mt-1 text-[11px] text-[#71717A]">
                                    <Icon className="w-3 h-3" strokeWidth={1.75} />
                                    <span>{lesson.durationLabel}</span>
                                  </div>
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </GlassSurface>

            {/* Right Lesson Stage */}
            <GlassSurface className="flex-1 min-w-0 rounded-[22px] p-6 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <span className="text-xs font-medium text-[#F59E0B] uppercase tracking-wider">
                    {activeLesson.contentType} · {activeLesson.durationLabel}
                  </span>
                  <h1 className="text-xl font-semibold text-[#F4F4F5] mt-1">
                    {activeLesson.title}
                  </h1>
                  <p className="text-sm text-[#A1A1AA] mt-1">{activeLesson.summary}</p>
                </div>

                <motion.button
                  type="button"
                  whileTap={{ scale: 0.94 }}
                  animate={activeLesson.completed ? { scale: [1, 1.05, 1] } : { scale: 1 }}
                  transition={{ duration: 0.25 }}
                  onClick={() => onToggleLessonComplete(activeCourse.id, activeLesson.id)}
                  className={`h-9 px-4 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 border transition-colors shrink-0 ${
                    activeLesson.completed
                      ? 'bg-[rgba(245,158,11,0.14)] border-[#F59E0B]/40 text-[#F59E0B]'
                      : 'bg-[#FAFAFA] hover:bg-white border-[#FAFAFA] text-[#0B0C0F]'
                  }`}
                >
                  <Check className="w-3.5 h-3.5" strokeWidth={2.2} />
                  <span>{activeLesson.completed ? 'Completed' : 'Mark as Complete'}</span>
                </motion.button>
              </div>

              {/* Media Stage */}
              {(activeLesson.contentType === 'video' || activeLesson.contentType === 'audio') && (
                <div className="rounded-[16px] cohort-glass-well overflow-hidden">
                  <div className="aspect-video flex flex-col items-center justify-center p-6 text-center bg-[#0F1116]">
                    <motion.button
                      type="button"
                      whileHover={{ scale: 1.06 }}
                      whileTap={{ scale: 0.92 }}
                      onClick={() =>
                        toast.success(`Playing "${activeLesson.title}" from ${activeChapterTime}`)
                      }
                      className="w-14 h-14 rounded-full bg-[#F59E0B] hover:bg-[#D97706] text-[#0B0C0F] flex items-center justify-center shadow-[inset_0_1px_0_rgba(255,255,255,0.45)] transition-colors mb-3"
                      aria-label="Play lesson media"
                    >
                      <Play className="w-6 h-6 ml-0.5" strokeWidth={2} />
                    </motion.button>
                    <p className="text-sm font-medium text-[#F4F4F5]">{activeLesson.title}</p>
                    <p className="text-xs font-mono tabular-nums text-[#71717A] mt-1">
                      Cue position: {activeChapterTime} · {activeLesson.durationLabel}
                    </p>
                  </div>

                  {activeLesson.chapters && activeLesson.chapters.length > 0 && (
                    <div className="p-3 border-t border-white/[0.06] flex flex-wrap gap-2">
                      {activeLesson.chapters.map((ch) => {
                        const active = activeChapterTime === ch.time;
                        return (
                          <button
                            key={ch.time}
                            type="button"
                            onClick={() => setActiveChapterTime(ch.time)}
                            className={`px-3 py-1.5 rounded-full text-xs border transition-colors inline-flex items-center gap-1.5 ${
                              active
                                ? 'bg-[rgba(245,158,11,0.14)] border-[#F59E0B]/40 text-[#F59E0B]'
                                : 'bg-white/[0.04] border-white/[0.08] text-[#A1A1AA] hover:text-[#F4F4F5]'
                            }`}
                          >
                            <span className="font-mono tabular-nums">{ch.time}</span>
                            <span>{ch.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* Lesson Text */}
              <div className="space-y-3 pt-1">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#71717A]">
                  Lesson Notes
                </h3>
                <div className="space-y-3 text-sm text-[#A1A1AA] leading-relaxed">
                  {activeLesson.bodyParagraphs.map((para, idx) => (
                    <p key={idx}>{para}</p>
                  ))}
                </div>
              </div>

              {/* Handouts */}
              {activeLesson.attachments && activeLesson.attachments.length > 0 && (
                <div className="pt-4 border-t border-white/[0.06] space-y-2.5">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[#71717A]">
                    Handouts &amp; Downloads
                  </h3>
                  <div className="flex flex-wrap gap-2.5">
                    {activeLesson.attachments.map((att) => (
                      <button
                        key={att.name}
                        type="button"
                        onClick={() => toast.success(`Downloaded ${att.name}`)}
                        className="inline-flex items-center gap-2 px-3.5 py-2 rounded-[12px] cohort-glass-well hover:border-white/[0.16] text-xs text-[#F4F4F5] transition-colors"
                      >
                        <FileText className="w-3.5 h-3.5 text-[#F59E0B]" strokeWidth={1.75} />
                        <span>{att.name}</span>
                        <span className="text-[#71717A]">{att.size}</span>
                        <Download className="w-3.5 h-3.5 text-[#71717A]" strokeWidth={1.75} />
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </GlassSurface>
          </div>
        </motion.div>
      ) : (
        <motion.div
          key="course-grid"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
          className="space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-xl font-semibold text-[#F4F4F5]">Classroom</h1>
              <p className="text-sm text-[#A1A1AA] mt-0.5">
                Structured IELTS modules, handouts, and recorded batch workshops.
              </p>
            </div>
            <span className="text-xs text-[#71717A] tabular-nums">
              {filteredCourses.length} modules available
            </span>
          </div>

          {filteredCourses.length === 0 ? (
            <GlassSurface className="rounded-[22px] p-10 text-center">
              <p className="text-sm font-medium text-[#F4F4F5]">No classroom modules match your search</p>
            </GlassSurface>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {filteredCourses.map((course, idx) => {
                const prog = getCourseProgress(course);
                return (
                  <GlassSurface
                    key={course.id}
                    interactive
                    staggerIndex={idx}
                    onClick={() => openCourse(course)}
                    className="rounded-[22px] overflow-hidden flex flex-col"
                  >
                    <CohortCoverGraphic
                      variant={course.coverVariant}
                      sublabel={course.instructorName}
                      label={course.title}
                    />
                    <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <h2 className="text-base font-semibold text-[#F4F4F5] leading-snug">
                            {course.title}
                          </h2>
                          <p className="text-xs text-[#A1A1AA] mt-1.5 leading-relaxed line-clamp-2">
                            {course.description}
                          </p>
                        </div>
                        <MiniProgressRing percent={prog.pct} />
                      </div>

                      <div className="space-y-2.5 pt-2 border-t border-white/[0.06]">
                        <div className="flex items-center justify-between text-xs text-[#71717A] tabular-nums">
                          <span>
                            {course.lessonCount} lessons · {course.pdfCount} PDFs
                          </span>
                          <span className="font-medium text-[#A1A1AA]">{prog.pct}% completed</span>
                        </div>
                        <div className="h-1.5 rounded-full cohort-glass-well overflow-hidden">
                          <motion.div
                            className="h-full rounded-full bg-[#F59E0B]"
                            initial={false}
                            animate={{ width: `${prog.pct}%` }}
                            transition={LIQUID_SPRING}
                          />
                        </div>
                      </div>
                    </div>
                  </GlassSurface>
                );
              })}
            </div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
};
