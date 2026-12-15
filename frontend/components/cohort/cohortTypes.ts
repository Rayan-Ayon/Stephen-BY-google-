export type CohortTabId =
  | 'community'
  | 'classroom'
  | 'calendar'
  | 'members'
  | 'leaderboards'
  | 'about'
  | 'discover';

export type CohortFilterCategory =
  | 'All'
  | 'Announcements'
  | 'Writing Q&A'
  | 'Speaking'
  | 'Resources'
  | 'Band 8+ Samples';

export type CohortPostCategory =
  | 'General Discussion'
  | 'Writing Q&A'
  | 'Speaking Practice'
  | 'Reading & Listening'
  | 'Study Resources'
  | 'Announcements'
  | 'Band 8+ Samples';

export type CohortSortMode = 'default' | 'new' | 'top';

export type CohortAttachmentType = 'none' | 'pdf' | 'audio' | 'image' | 'poll';

export interface CohortPollOption {
  id: string;
  label: string;
  votes: number;
}

export interface CohortAttachment {
  type: CohortAttachmentType;
  title?: string;
  meta?: string;
  durationLabel?: string;
  durationSeconds?: number;
  transcriptSnippet?: string;
  imageCaption?: string;
  pollQuestion?: string;
  pollOptions?: CohortPollOption[];
  votedOptionId?: string | null;
}

export interface CohortComment {
  id: string;
  authorId: string;
  authorEmail?: string;
  authorName: string;
  authorInitials: string;
  role: 'instructor' | 'mentor' | 'student';
  levelLabel: string;
  bandLabel?: string;
  body: string;
  createdAtLabel: string;
  upvotes: number;
  likedByMe?: boolean;
}

export interface CohortPost {
  id: string;
  org_id?: string;
  batch_id?: string | null;
  authorId: string;
  authorEmail?: string;
  authorName: string;
  authorInitials: string;
  role: 'instructor' | 'mentor' | 'student';
  levelLabel: string;
  bandLabel?: string;
  category: CohortPostCategory;
  title: string;
  body: string;
  createdAtLabel: string;
  timestampMs: number;
  isPinned?: boolean;
  likes: number;
  likedByMe?: boolean;
  attachment?: CohortAttachment;
  instructorReplyPreview?: {
    instructorName: string;
    excerpt: string;
  };
  comments: CohortComment[];
}

export interface CohortBeforeClassTask {
  id: string;
  label: string;
  completed: boolean;
}

export interface CohortLiveSession {
  id: string;
  title: string;
  dateTimeLabel: string;
  instructorName: string;
  secondsUntilStart: number;
  meetingUrl: string;
  reminderSet: boolean;
  prepTasks: CohortBeforeClassTask[];
}

export interface CohortResourceItem {
  id: string;
  title: string;
  fileName: string;
  category: string;
  sizeLabel: string;
  summary: string;
}

export interface CohortCourseLesson {
  id: string;
  course_id?: string;
  title: string;
  contentType: 'video' | 'pdf' | 'text' | 'audio';
  durationLabel: string;
  duration_minutes?: number;
  completed: boolean;
  summary: string;
  content_md?: string;
  video_url?: string | null;
  resource_url?: string | null;
  bodyParagraphs: string[];
  chapters?: Array<{ time: string; label: string }>;
  attachments?: Array<{ name: string; size: string; url?: string }>;
}

export interface CohortCourseModule {
  id: string;
  title: string;
  lessons: CohortCourseLesson[];
}

export interface CohortCourse {
  id: string;
  title: string;
  description: string;
  instructorName: string;
  coverVariant: 'grid' | 'lines' | 'waves' | 'steps';
  lessonCount: number;
  pdfCount: number;
  modules: CohortCourseModule[];
}

export type CalendarEventCategory =
  | 'Mock Exam'
  | 'Live Class'
  | 'Speaking Clinic'
  | 'Submission Deadline';

export interface CohortCalendarEvent {
  id: string;
  title: string;
  dateIso: string; // YYYY-MM-DD
  timeLabel: string;
  dateTimeLabel?: string;
  secondsUntilStart?: number;
  starts_at?: string;
  ends_at?: string | null;
  category: CalendarEventCategory;
  event_type?: string;
  instructor: string;
  description: string;
  prepTask: string;
  prep_checklist?: CohortBeforeClassTask[];
  meetingLink?: string;
  rsvped: boolean;
  reminderSet: boolean;
}

export interface CohortMember {
  id: string;
  user_id?: string | null;
  email?: string;
  name: string;
  initials: string;
  role: 'instructor' | 'admin' | 'student';
  level: number;
  bandLabel: string;
  targetBand: number;
  isOnline: boolean;
  bio: string;
  joinedLabel: string;
  joinedOrder: number;
  pointsAllTime: number;
  points30d: number;
  points7d: number;
  location: string;
  batchScope?: 'batch' | 'institute';
  batch_id?: string | null;
  batch_name?: string;
  isMe?: boolean;
}

export interface CohortLevelDefinition {
  level: number;
  title: string;
  minPoints: number;
  unlockHint: string;
}

export interface CohortDirectMessage {
  id: string;
  senderId: string;
  senderName: string;
  senderInitials: string;
  isMe: boolean;
  body: string;
  timestampLabel: string;
}

export interface CohortDirectThread {
  id: string;
  participantId: string;
  participantUserId?: string | null;
  participantEmail?: string;
  participantName: string;
  participantInitials: string;
  participantRole: 'instructor' | 'admin' | 'student';
  participantSubtitle: string;
  isOnline: boolean;
  unreadCount: number;
  messages: CohortDirectMessage[];
}

export type DiscoverCategory =
  | 'All'
  | 'Dhaka Coaching Centers'
  | 'Academic Writing'
  | 'Speaking Clubs'
  | 'Band 8+ Bootcamps'
  | 'Free Open Cohorts';

export interface DiscoverCommunity {
  id: string;
  slug?: string;
  name: string;
  monogram: string;
  category: Exclude<DiscoverCategory, 'All'> | string;
  pitch: string;
  memberCount: number;
  instructorCount: number;
  courseCount?: number;
  accessType: 'Invite Only' | 'Free Open' | 'Verified Institute';
  branch: string;
  scheduleSummary: string;
  highlights: string[];
  coverVariant: 'grid' | 'lines' | 'waves' | 'steps';
  alreadyJoined?: boolean;
  pendingRequest?: boolean;
}

export interface CohortAboutInfo {
  instituteName: string;
  monogram: string;
  branch: string;
  accessType: string;
  scheduleSummary: string;
  overview: string;
  introVideoTitle: string;
  introVideoDuration: string;
  leadInstructor: {
    name: string;
    initials: string;
    title: string;
    credentials: string;
    bio: string;
  };
  includedItems: string[];
  guidelines: string[];
}

export interface CohortSummaryStats {
  memberCount: number;
  onlineCount: number;
  mentorCount: number;
  cohortHoursThisWeek: string;
  batchStreakDays: number;
  tasksDone: number;
  tasksTotal: number;
  avgCohortBand: string;
  weeklyGoalPercent: number;
}
