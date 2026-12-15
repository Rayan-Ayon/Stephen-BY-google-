import React, { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  BookOpen,
  Calendar,
  CheckSquare,
  ExternalLink,
  FileText,
  Lock,
  Megaphone,
  Pin,
  Plus,
  RefreshCw,
  Trash2,
  Video,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  deleteCohortPost,
  getCohortCalendar,
  getCohortClassroom,
  listCohortPosts,
  staffCreateCohortCourse,
  staffCreateCohortEvent,
  staffCreateCohortLesson,
  staffCreateCohortPost,
  staffDeleteCohortCourse,
  staffDeleteCohortEvent,
  staffDeleteCohortLesson,
  togglePinCohortPost,
} from '../../../services/cohortService';
import type {
  CohortCalendarEvent,
  CohortCourse,
  CohortPost,
} from '../../cohort/cohortTypes';
import {
  LIQUID_SPRING,
  LiquidGlassCard,
  SquircleIcon,
} from '../EnterpriseGlassPrimitives';

interface OrgCommunityManagerViewProps {
  orgId: string;
  orgName: string;
  readOnly?: boolean;
}

type ManagerPanel = 'announcements' | 'classroom' | 'calendar';

export const OrgCommunityManagerView: React.FC<OrgCommunityManagerViewProps> = ({
  orgId,
  orgName,
  readOnly = false,
}) => {
  const [panel, setPanel] = useState<ManagerPanel>('announcements');
  const [loading, setLoading] = useState<boolean>(true);
  const [busy, setBusy] = useState<boolean>(false);

  const [posts, setPosts] = useState<CohortPost[]>([]);
  const [courses, setCourses] = useState<CohortCourse[]>([]);
  const [events, setEvents] = useState<CohortCalendarEvent[]>([]);

  // Announcement form state
  const [postCategory, setPostCategory] = useState<string>('Announcements');
  const [postTitle, setPostTitle] = useState<string>('');
  const [postBody, setPostBody] = useState<string>('');
  const [postAttachmentName, setPostAttachmentName] = useState<string>('');
  const [postAttachmentUrl, setPostAttachmentUrl] = useState<string>('');
  const [postPinned, setPostPinned] = useState<boolean>(true);

  // Course & Lesson form state
  const [courseTitle, setCourseTitle] = useState<string>('');
  const [courseDesc, setCourseDesc] = useState<string>('');
  const [courseCategory, setCourseCategory] = useState<string>('Academic Writing');
  const [lessonCourseId, setLessonCourseId] = useState<string>('');
  const [lessonTitle, setLessonTitle] = useState<string>('');
  const [lessonDuration, setLessonDuration] = useState<number>(20);
  const [lessonContent, setLessonContent] = useState<string>('');
  const [lessonVideoUrl, setLessonVideoUrl] = useState<string>('');
  const [lessonResourceUrl, setLessonResourceUrl] = useState<string>('');

  // Calendar Event & Prep Checklist builder state
  const [eventTitle, setEventTitle] = useState<string>('');
  const [eventType, setEventType] = useState<string>('live_class');
  const [eventStartsAt, setEventStartsAt] = useState<string>(() => {
    const dt = new Date(Date.now() + 2 * 24 * 3600 * 1000);
    dt.setMinutes(0, 0, 0);
    return dt.toISOString().slice(0, 16);
  });
  const [eventMeetingUrl, setEventMeetingUrl] = useState<string>('');
  const [eventDescription, setEventDescription] = useState<string>('');
  const [prepInput, setPrepInput] = useState<string>('');
  const [prepItems, setPrepItems] = useState<Array<{ id: string; label: string }>>([
    { id: 'prep-1', label: 'Review cohort handout before joining' },
    { id: 'prep-2', label: 'Test audio & microphone 10 mins early' },
  ]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [pRes, cRes, eRes] = await Promise.all([
        listCohortPosts({ orgId, staffMode: true }),
        getCohortClassroom(true, { orgId, staffMode: true }),
        getCohortCalendar({ orgId, staffMode: true }),
      ]);
      setPosts(pRes.posts || []);
      const loadedCourses = cRes.courses || [];
      setCourses(loadedCourses);
      if (loadedCourses.length > 0 && !lessonCourseId) {
        setLessonCourseId(loadedCourses[0].id);
      }
      setEvents(eRes.events || []);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to load cohort manager data.');
    } finally {
      setLoading(false);
    }
  }, [orgId, lessonCourseId]);

  useEffect(() => {
    loadAll();
  }, [orgId]);

  const handlePublishPost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (readOnly) {
      toast.error('Read-Only Inspection Mode active. Switch to Admin Override to publish.');
      return;
    }
    if (!postTitle.trim() || !postBody.trim()) {
      toast.error('Title and body are required.');
      return;
    }
    setBusy(true);
    try {
      await staffCreateCohortPost({
        title: postTitle.trim(),
        body: postBody.trim(),
        category: postCategory,
        is_pinned: postPinned,
        attachment_name: postAttachmentName.trim() || null,
        attachment_url: postAttachmentUrl.trim() || null,
      });
      toast.success('Published to Cohort Feed.');
      setPostTitle('');
      setPostBody('');
      setPostAttachmentName('');
      setPostAttachmentUrl('');
      await loadAll();
    } catch (err: any) {
      toast.error(err?.message || 'Unable to publish post.');
    } finally {
      setBusy(false);
    }
  };

  const handleTogglePin = async (post: CohortPost) => {
    if (readOnly) {
      toast.error('Read-Only Inspection Mode active.');
      return;
    }
    try {
      await togglePinCohortPost(post.id, !post.isPinned, { orgId });
      toast.success(post.isPinned ? 'Unpinned post.' : 'Pinned post to top of Cohort.');
      await loadAll();
    } catch (err: any) {
      toast.error(err?.message || 'Unable to update pin state.');
    }
  };

  const handleDeletePost = async (postId: string) => {
    if (readOnly) {
      toast.error('Read-Only Inspection Mode active.');
      return;
    }
    try {
      await deleteCohortPost(postId, { orgId, staffMode: true });
      toast.success('Post deleted from cohort.');
      await loadAll();
    } catch (err: any) {
      toast.error(err?.message || 'Unable to delete post.');
    }
  };

  const handleCreateCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (readOnly) {
      toast.error('Read-Only Inspection Mode active.');
      return;
    }
    if (!courseTitle.trim()) return;
    setBusy(true);
    try {
      const res = await staffCreateCohortCourse({
        title: courseTitle.trim(),
        description: courseDesc.trim(),
        category: courseCategory.trim() || 'General',
        sort_order: courses.length + 1,
      });
      toast.success(`Course "${courseTitle.trim()}" created.`);
      setCourseTitle('');
      setCourseDesc('');
      if (res.course?.id) setLessonCourseId(res.course.id);
      await loadAll();
    } catch (err: any) {
      toast.error(err?.message || 'Unable to create course.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteCourse = async (courseId: string) => {
    if (readOnly) return;
    try {
      await staffDeleteCohortCourse(courseId);
      toast.success('Course removed.');
      await loadAll();
    } catch (err: any) {
      toast.error(err?.message || 'Unable to delete course.');
    }
  };

  const handleCreateLesson = async (e: React.FormEvent) => {
    e.preventDefault();
    if (readOnly) {
      toast.error('Read-Only Inspection Mode active.');
      return;
    }
    if (!lessonCourseId || !lessonTitle.trim()) {
      toast.error('Select a course and enter a lesson title.');
      return;
    }
    setBusy(true);
    try {
      await staffCreateCohortLesson(lessonCourseId, {
        title: lessonTitle.trim(),
        content_md: lessonContent.trim(),
        video_url: lessonVideoUrl.trim() || null,
        resource_url: lessonResourceUrl.trim() || null,
        duration_minutes: lessonDuration || 15,
      });
      toast.success(`Lesson "${lessonTitle.trim()}" added to Classroom.`);
      setLessonTitle('');
      setLessonContent('');
      setLessonVideoUrl('');
      setLessonResourceUrl('');
      await loadAll();
    } catch (err: any) {
      toast.error(err?.message || 'Unable to add lesson.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteLesson = async (lessonId: string) => {
    if (readOnly) return;
    try {
      await staffDeleteCohortLesson(lessonId);
      toast.success('Lesson deleted.');
      await loadAll();
    } catch (err: any) {
      toast.error(err?.message || 'Unable to delete lesson.');
    }
  };

  const handleAddPrepItem = () => {
    const clean = prepInput.trim();
    if (!clean) return;
    setPrepItems((prev) => [...prev, { id: `prep-${Date.now()}`, label: clean }]);
    setPrepInput('');
  };

  const handleCreateEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (readOnly) {
      toast.error('Read-Only Inspection Mode active.');
      return;
    }
    if (!eventTitle.trim() || !eventStartsAt) {
      toast.error('Event title and start date/time are required.');
      return;
    }
    setBusy(true);
    try {
      const isoStart = new Date(eventStartsAt).toISOString();
      await staffCreateCohortEvent({
        title: eventTitle.trim(),
        description: eventDescription.trim(),
        event_type: eventType,
        starts_at: isoStart,
        meeting_url: eventMeetingUrl.trim() || null,
        prep_checklist: prepItems,
      });
      toast.success('Scheduled event & Before-Class Prep checklist.');
      setEventTitle('');
      setEventDescription('');
      setEventMeetingUrl('');
      await loadAll();
    } catch (err: any) {
      toast.error(err?.message || 'Unable to schedule event.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteEvent = async (eventId: string) => {
    if (readOnly) return;
    try {
      await staffDeleteCohortEvent(eventId);
      toast.success('Event removed from calendar.');
      await loadAll();
    } catch (err: any) {
      toast.error(err?.message || 'Unable to delete event.');
    }
  };

  const panels: Array<{ id: ManagerPanel; label: string; icon: React.ReactNode; count: number }> = [
    {
      id: 'announcements',
      label: 'Announcements & Directives',
      icon: <Megaphone className="w-3.5 h-3.5" strokeWidth={1.75} />,
      count: posts.length,
    },
    {
      id: 'classroom',
      label: 'Classroom Courses & Lessons',
      icon: <BookOpen className="w-3.5 h-3.5" strokeWidth={1.75} />,
      count: courses.length,
    },
    {
      id: 'calendar',
      label: 'Exam & Live Session Calendar',
      icon: <Calendar className="w-3.5 h-3.5" strokeWidth={1.75} />,
      count: events.length,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header Card */}
      <LiquidGlassCard className="p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h2 className="text-lg font-bold text-white tracking-tight">
              Community Manager — {orgName}
            </h2>
            {readOnly && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/30 text-amber-300 text-[11px] font-semibold">
                <Lock className="w-3 h-3" strokeWidth={1.75} />
                Read-Only Inspection
              </span>
            )}
          </div>
          <p className="text-xs text-zinc-400">
            Publish pinned directives, build Classroom courses &amp; lessons, and schedule live workshops with Before-Class Prep checklists.
          </p>
        </div>

        <button
          type="button"
          onClick={loadAll}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full lg-btn-glass text-xs font-medium disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} strokeWidth={1.75} />
          <span>Refresh Cohort Data</span>
        </button>
      </LiquidGlassCard>

      {/* Sub-Panel Segmented Pill Switcher */}
      <div className="inline-flex items-center gap-1 p-1 rounded-full lg-well overflow-x-auto max-w-full">
        {panels.map((p) => {
          const active = panel === p.id;
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => setPanel(p.id)}
              className={`relative px-4 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap transition-colors cursor-pointer z-10 ${
                active ? 'text-white' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {active && (
                <motion.span
                  layoutId="orgCommunityManagerPanelPill"
                  transition={LIQUID_SPRING}
                  className="absolute inset-0 rounded-full bg-white/[0.1] border border-white/[0.16] shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] -z-10"
                />
              )}
              {p.icon}
              <span>{p.label}</span>
              <span className="px-1.5 py-0.5 rounded-full bg-white/[0.08] text-[10px] font-mono tabular-nums text-zinc-300">
                {p.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Panel 1: Announcements & Directives */}
      {panel === 'announcements' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <LiquidGlassCard className="lg:col-span-5 p-5 space-y-4">
            <div className="flex items-center gap-2.5">
              <SquircleIcon tone="amber" size="xs">
                <Megaphone className="w-3.5 h-3.5" strokeWidth={1.75} />
              </SquircleIcon>
              <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-300">
                Publish Cohort Directive
              </h3>
            </div>

            <form onSubmit={handlePublishPost} className="space-y-3 text-xs">
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Category</label>
                <select
                  value={postCategory}
                  onChange={(e) => setPostCategory(e.target.value)}
                  disabled={readOnly}
                  className="w-full lg-input rounded-xl px-3 py-2 text-xs"
                >
                  <option value="Announcements" className="bg-[#121419]">Announcements</option>
                  <option value="Study Resources" className="bg-[#121419]">Study Resources</option>
                  <option value="Band 8+ Samples" className="bg-[#121419]">Band 8+ Samples</option>
                  <option value="Writing Q&A" className="bg-[#121419]">Writing Q&amp;A</option>
                  <option value="Speaking Practice" className="bg-[#121419]">Speaking Practice</option>
                  <option value="General Discussion" className="bg-[#121419]">General Discussion</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Directive Title</label>
                <input
                  type="text"
                  value={postTitle}
                  onChange={(e) => setPostTitle(e.target.value)}
                  disabled={readOnly}
                  placeholder="e.g., Week 5 Task 2 Essay Calibration & Handout"
                  className="w-full lg-input rounded-xl px-3 py-2 text-xs"
                  required
                />
              </div>

              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Message Body</label>
                <textarea
                  value={postBody}
                  onChange={(e) => setPostBody(e.target.value)}
                  disabled={readOnly}
                  rows={4}
                  placeholder="Write clear academic instructions or feedback notes for your students..."
                  className="w-full lg-input rounded-xl p-3 text-xs leading-relaxed"
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">Handout Name (Optional)</label>
                  <input
                    type="text"
                    value={postAttachmentName}
                    onChange={(e) => setPostAttachmentName(e.target.value)}
                    disabled={readOnly}
                    placeholder="Cam18_Notes.pdf"
                    className="w-full lg-input rounded-xl px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">Attachment URL (Optional)</label>
                  <input
                    type="url"
                    value={postAttachmentUrl}
                    onChange={(e) => setPostAttachmentUrl(e.target.value)}
                    disabled={readOnly}
                    placeholder="https://..."
                    className="w-full lg-input rounded-xl px-3 py-2 text-xs"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={postPinned}
                  onChange={(e) => setPostPinned(e.target.checked)}
                  disabled={readOnly}
                  className="accent-[#F59E0B]"
                />
                <span>Pin directive to top of student Cohort feed</span>
              </label>

              <button
                type="submit"
                disabled={readOnly || busy}
                className="w-full py-2.5 rounded-xl lg-btn-primary text-xs font-bold disabled:opacity-45"
              >
                {busy ? 'Publishing...' : 'Publish to Student Cohort'}
              </button>
            </form>
          </LiquidGlassCard>

          <LiquidGlassCard className="lg:col-span-7 p-5 space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-300">
              Live Cohort Posts ({posts.length})
            </h3>
            {loading ? (
              <div className="p-6 text-center text-xs text-zinc-400">Loading posts...</div>
            ) : posts.length === 0 ? (
              <div className="p-6 text-center text-xs text-zinc-500">
                No cohort posts yet. Publish your first welcome directive on the left.
              </div>
            ) : (
              <div className="space-y-2.5">
                {posts.map((post) => (
                  <div
                    key={post.id}
                    className="p-4 lg-card-inner flex flex-col gap-2 text-xs"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          {post.isPinned && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/30 text-amber-300 text-[10px] font-bold">
                              <Pin className="w-2.5 h-2.5" strokeWidth={2} />
                              Pinned
                            </span>
                          )}
                          <span className="px-2 py-0.5 rounded-full bg-white/[0.06] text-[10px] text-zinc-300">
                            {post.category}
                          </span>
                          <span className="text-[11px] text-zinc-500">
                            {post.authorName} · {post.createdAtLabel}
                          </span>
                        </div>
                        <p className="text-sm font-semibold text-white">{post.title}</p>
                        <p className="text-xs text-zinc-400 line-clamp-2">{post.body}</p>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={readOnly}
                          onClick={() => handleTogglePin(post)}
                          className={`px-2.5 py-1.5 rounded-full text-[11px] font-semibold inline-flex items-center gap-1 disabled:opacity-40 ${
                            post.isPinned
                              ? 'bg-amber-500/15 border border-amber-400/35 text-amber-300'
                              : 'lg-btn-glass'
                          }`}
                        >
                          <Pin className="w-3 h-3" strokeWidth={1.75} />
                          <span>{post.isPinned ? 'Unpin' : 'Pin'}</span>
                        </button>
                        <button
                          type="button"
                          disabled={readOnly}
                          onClick={() => handleDeletePost(post.id)}
                          className="p-1.5 rounded-full lg-btn-crimson disabled:opacity-40"
                          title="Delete post"
                        >
                          <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </LiquidGlassCard>
        </div>
      )}

      {/* Panel 2: Classroom Courses & Lessons */}
      {panel === 'classroom' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-5 space-y-5">
            <LiquidGlassCard className="p-5 space-y-4">
              <div className="flex items-center gap-2.5">
                <SquircleIcon tone="amber" size="xs">
                  <BookOpen className="w-3.5 h-3.5" strokeWidth={1.75} />
                </SquircleIcon>
                <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-300">
                  Create Classroom Course
                </h3>
              </div>

              <form onSubmit={handleCreateCourse} className="space-y-3 text-xs">
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">Course Title</label>
                  <input
                    type="text"
                    value={courseTitle}
                    onChange={(e) => setCourseTitle(e.target.value)}
                    disabled={readOnly}
                    placeholder="e.g., IELTS Writing Band 8+ Bootcamp"
                    className="w-full lg-input rounded-xl px-3 py-2 text-xs"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">Category</label>
                  <input
                    type="text"
                    value={courseCategory}
                    onChange={(e) => setCourseCategory(e.target.value)}
                    disabled={readOnly}
                    placeholder="Academic Writing"
                    className="w-full lg-input rounded-xl px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">Description</label>
                  <textarea
                    value={courseDesc}
                    onChange={(e) => setCourseDesc(e.target.value)}
                    disabled={readOnly}
                    rows={2}
                    placeholder="Module objectives and key outcomes..."
                    className="w-full lg-input rounded-xl p-3 text-xs"
                  />
                </div>
                <button
                  type="submit"
                  disabled={readOnly || busy}
                  className="w-full py-2.5 rounded-xl lg-btn-primary text-xs font-bold disabled:opacity-45"
                >
                  Create Course
                </button>
              </form>
            </LiquidGlassCard>

            <LiquidGlassCard className="p-5 space-y-4">
              <div className="flex items-center gap-2.5">
                <SquircleIcon tone="sky" size="xs">
                  <Plus className="w-3.5 h-3.5" strokeWidth={1.75} />
                </SquircleIcon>
                <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-300">
                  Add Lesson to Course
                </h3>
              </div>

              <form onSubmit={handleCreateLesson} className="space-y-3 text-xs">
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">Target Course</label>
                  <select
                    value={lessonCourseId}
                    onChange={(e) => setLessonCourseId(e.target.value)}
                    disabled={readOnly || courses.length === 0}
                    className="w-full lg-input rounded-xl px-3 py-2 text-xs"
                  >
                    {courses.length === 0 ? (
                      <option value="" className="bg-[#121419]">Create a course first</option>
                    ) : (
                      courses.map((c) => (
                        <option key={c.id} value={c.id} className="bg-[#121419]">
                          {c.title}
                        </option>
                      ))
                    )}
                  </select>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div className="col-span-2">
                    <label className="block text-[11px] text-zinc-400 mb-1">Lesson Title</label>
                    <input
                      type="text"
                      value={lessonTitle}
                      onChange={(e) => setLessonTitle(e.target.value)}
                      disabled={readOnly}
                      placeholder="Lesson 3: Task 1 Overviews"
                      className="w-full lg-input rounded-xl px-3 py-2 text-xs"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-zinc-400 mb-1">Mins</label>
                    <input
                      type="number"
                      min={1}
                      max={300}
                      value={lessonDuration}
                      onChange={(e) => setLessonDuration(Number(e.target.value) || 15)}
                      disabled={readOnly}
                      className="w-full lg-input rounded-xl px-3 py-2 text-xs font-mono tabular-nums"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">Lesson Notes (Markdown)</label>
                  <textarea
                    value={lessonContent}
                    onChange={(e) => setLessonContent(e.target.value)}
                    disabled={readOnly}
                    rows={3}
                    placeholder="Key explanations, rubric rules, and student exercises..."
                    className="w-full lg-input rounded-xl p-3 text-xs"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] text-zinc-400 mb-1">Video URL (Optional)</label>
                    <input
                      type="url"
                      value={lessonVideoUrl}
                      onChange={(e) => setLessonVideoUrl(e.target.value)}
                      disabled={readOnly}
                      placeholder="https://..."
                      className="w-full lg-input rounded-xl px-3 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-zinc-400 mb-1">PDF Resource URL (Optional)</label>
                    <input
                      type="url"
                      value={lessonResourceUrl}
                      onChange={(e) => setLessonResourceUrl(e.target.value)}
                      disabled={readOnly}
                      placeholder="https://..."
                      className="w-full lg-input rounded-xl px-3 py-2 text-xs"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={readOnly || busy || !lessonCourseId}
                  className="w-full py-2.5 rounded-xl lg-btn-primary text-xs font-bold disabled:opacity-45"
                >
                  Add Lesson
                </button>
              </form>
            </LiquidGlassCard>
          </div>

          <LiquidGlassCard className="lg:col-span-7 p-5 space-y-4">
            <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-300">
              Published Classroom Courses ({courses.length})
            </h3>
            {courses.length === 0 ? (
              <div className="p-6 text-center text-xs text-zinc-500">
                No courses published yet. Create your first Classroom module on the left.
              </div>
            ) : (
              <div className="space-y-4">
                {courses.map((course) => {
                  const lessons = course.modules.flatMap((m) => m.lessons);
                  return (
                    <div key={course.id} className="p-4 lg-card-inner space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <span className="text-[10px] font-bold uppercase tracking-wider text-amber-300">
                            {course.instructorName}
                          </span>
                          <h4 className="text-sm font-bold text-white mt-0.5">{course.title}</h4>
                          {course.description && (
                            <p className="text-xs text-zinc-400 mt-1">{course.description}</p>
                          )}
                        </div>
                        <button
                          type="button"
                          disabled={readOnly}
                          onClick={() => handleDeleteCourse(course.id)}
                          className="p-1.5 rounded-full lg-btn-crimson disabled:opacity-40 shrink-0"
                          title="Delete course"
                        >
                          <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                        </button>
                      </div>

                      <div className="space-y-1.5 pt-2 border-t border-white/[0.08]">
                        {lessons.length === 0 ? (
                          <p className="text-[11px] text-zinc-500">No lessons added yet.</p>
                        ) : (
                          lessons.map((les) => (
                            <div
                              key={les.id}
                              className="flex items-center justify-between gap-3 px-3 py-2 rounded-xl bg-white/[0.03] border border-white/[0.06] text-xs"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                {les.video_url ? (
                                  <Video className="w-3.5 h-3.5 text-amber-300 shrink-0" strokeWidth={1.75} />
                                ) : (
                                  <FileText className="w-3.5 h-3.5 text-zinc-400 shrink-0" strokeWidth={1.75} />
                                )}
                                <span className="text-zinc-200 font-medium truncate">{les.title}</span>
                                <span className="text-[11px] text-zinc-500 shrink-0">
                                  · {les.durationLabel}
                                </span>
                              </div>
                              <button
                                type="button"
                                disabled={readOnly}
                                onClick={() => handleDeleteLesson(les.id)}
                                className="text-zinc-500 hover:text-rose-400 disabled:opacity-40 p-1"
                                title="Delete lesson"
                              >
                                <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                              </button>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </LiquidGlassCard>
        </div>
      )}

      {/* Panel 3: Exam & Live Session Calendar */}
      {panel === 'calendar' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <LiquidGlassCard className="lg:col-span-5 p-5 space-y-4">
            <div className="flex items-center gap-2.5">
              <SquircleIcon tone="amber" size="xs">
                <Calendar className="w-3.5 h-3.5" strokeWidth={1.75} />
              </SquircleIcon>
              <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-300">
                Schedule Live Workshop / Mock Exam
              </h3>
            </div>

            <form onSubmit={handleCreateEvent} className="space-y-3 text-xs">
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Session Title</label>
                <input
                  type="text"
                  value={eventTitle}
                  onChange={(e) => setEventTitle(e.target.value)}
                  disabled={readOnly}
                  placeholder="e.g., Live Task 2 Essay Clinic"
                  className="w-full lg-input rounded-xl px-3 py-2 text-xs"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">Event Type</label>
                  <select
                    value={eventType}
                    onChange={(e) => setEventType(e.target.value)}
                    disabled={readOnly}
                    className="w-full lg-input rounded-xl px-3 py-2 text-xs"
                  >
                    <option value="live_class" className="bg-[#121419]">Live Class</option>
                    <option value="speaking_clinic" className="bg-[#121419]">Speaking Clinic</option>
                    <option value="mock_exam" className="bg-[#121419]">Mock Exam</option>
                    <option value="submission_deadline" className="bg-[#121419]">Submission Deadline</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">Starts At</label>
                  <input
                    type="datetime-local"
                    value={eventStartsAt}
                    onChange={(e) => setEventStartsAt(e.target.value)}
                    disabled={readOnly}
                    className="w-full lg-input rounded-xl px-3 py-2 text-xs font-mono"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Meeting / Room URL</label>
                <input
                  type="text"
                  value={eventMeetingUrl}
                  onChange={(e) => setEventMeetingUrl(e.target.value)}
                  disabled={readOnly}
                  placeholder="https://meet.google.com/... or Room A"
                  className="w-full lg-input rounded-xl px-3 py-2 text-xs"
                />
              </div>

              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Description</label>
                <textarea
                  value={eventDescription}
                  onChange={(e) => setEventDescription(e.target.value)}
                  disabled={readOnly}
                  rows={2}
                  placeholder="Agenda and focus criteria..."
                  className="w-full lg-input rounded-xl p-3 text-xs"
                />
              </div>

              {/* Before-Class Prep Checklist Builder */}
              <div className="space-y-2 pt-2 border-t border-white/[0.08]">
                <label className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                  <CheckSquare className="w-3.5 h-3.5 text-[#F59E0B]" strokeWidth={1.75} />
                  <span>Before-Class Prep Checklist ({prepItems.length})</span>
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={prepInput}
                    onChange={(e) => setPrepInput(e.target.value)}
                    disabled={readOnly}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddPrepItem();
                      }
                    }}
                    placeholder="Add prep task (e.g., Read Cam 18 Passage 2)"
                    className="flex-1 lg-input rounded-xl px-3 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    disabled={readOnly || !prepInput.trim()}
                    onClick={handleAddPrepItem}
                    className="px-3 py-1.5 rounded-xl lg-btn-glass text-xs font-semibold disabled:opacity-40"
                  >
                    Add
                  </button>
                </div>

                {prepItems.length > 0 && (
                  <div className="space-y-1.5">
                    {prepItems.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-white/[0.04] border border-white/[0.07] text-xs"
                      >
                        <span className="text-zinc-200 truncate">{item.label}</span>
                        <button
                          type="button"
                          disabled={readOnly}
                          onClick={() =>
                            setPrepItems((prev) => prev.filter((p) => p.id !== item.id))
                          }
                          className="text-zinc-500 hover:text-rose-400 disabled:opacity-40"
                        >
                          <Trash2 className="w-3 h-3" strokeWidth={1.75} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <button
                type="submit"
                disabled={readOnly || busy}
                className="w-full py-2.5 rounded-xl lg-btn-primary text-xs font-bold disabled:opacity-45"
              >
                {busy ? 'Scheduling...' : 'Publish Event to Cohort Calendar'}
              </button>
            </form>
          </LiquidGlassCard>

          <LiquidGlassCard className="lg:col-span-7 p-5 space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-300">
              Scheduled Cohort Events ({events.length})
            </h3>
            {events.length === 0 ? (
              <div className="p-6 text-center text-xs text-zinc-500">
                No live sessions or mock exams scheduled yet.
              </div>
            ) : (
              <div className="space-y-3">
                {events.map((ev) => (
                  <div key={ev.id} className="p-4 lg-card-inner space-y-2 text-xs">
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/30 text-amber-300 text-[10px] font-bold">
                            {ev.category}
                          </span>
                          <span className="text-[11px] font-mono text-zinc-400">
                            {ev.dateIso} · {ev.timeLabel}
                          </span>
                        </div>
                        <p className="text-sm font-bold text-white">{ev.title}</p>
                        {ev.description && (
                          <p className="text-xs text-zinc-400">{ev.description}</p>
                        )}
                        {ev.meetingLink && (
                          <p className="text-[11px] text-sky-300 inline-flex items-center gap-1">
                            <ExternalLink className="w-3 h-3" strokeWidth={1.75} />
                            <span>{ev.meetingLink}</span>
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        disabled={readOnly}
                        onClick={() => handleDeleteEvent(ev.id)}
                        className="p-1.5 rounded-full lg-btn-crimson disabled:opacity-40 shrink-0"
                        title="Delete event"
                      >
                        <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                      </button>
                    </div>

                    {ev.prep_checklist && ev.prep_checklist.length > 0 && (
                      <div className="pt-2 border-t border-white/[0.07] flex flex-wrap gap-1.5">
                        {ev.prep_checklist.map((item) => (
                          <span
                            key={item.id}
                            className="px-2 py-0.5 rounded-md bg-white/[0.04] border border-white/[0.08] text-[11px] text-zinc-300"
                          >
                            ✓ {item.label}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </LiquidGlassCard>
        </div>
      )}
    </div>
  );
};
