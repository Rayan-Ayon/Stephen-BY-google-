import { API_BASE_URL } from '../src/config/api';
import { supabase } from '../supabaseClient';
import { getActiveWorkspaceTag } from '../workspaceContext';
import { getActiveStaffOrgId } from './orgService';
import { getSuperAdminInspectSession } from '../utils/superAdminInspect';
import type {
  CohortAttachment,
  CohortCalendarEvent,
  CohortComment,
  CohortCourse,
  CohortDirectMessage,
  CohortDirectThread,
  CohortLevelDefinition,
  CohortMember,
  CohortPost,
  CohortSummaryStats,
  DiscoverCommunity,
} from '../components/cohort/cohortTypes';

export class CohortApiError extends Error {
  status: number;
  code?: string;
  constructor(status: number, message: string, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
    this.name = 'CohortApiError';
  }
}

interface RequestOpts {
  orgId?: string | null;
  staffMode?: boolean;
}

async function getCohortAuthHeaders(opts: RequestOpts = {}): Promise<Record<string, string>> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) {
    throw new CohortApiError(401, 'Authentication required. Please sign in.', 'UNAUTHENTICATED');
  }

  const inspectSession = opts.staffMode ? getSuperAdminInspectSession() : null;
  const orgId = opts.staffMode
    ? opts.orgId || inspectSession?.orgId || getActiveStaffOrgId()
    : opts.orgId || getActiveWorkspaceTag().org_id;

  return {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
    ...(orgId ? { 'X-Org-Id': orgId } : {}),
    ...(inspectSession
      ? {
          'X-Superadmin-Inspect': 'true',
          'X-Inspect-Read-Only': inspectSession.readOnly ? 'true' : 'false',
        }
      : {}),
  };
}

async function cohortRequest<T>(
  path: string,
  init: RequestInit = {},
  opts: RequestOpts = {}
): Promise<T> {
  const method = (init.method || 'GET').toUpperCase();
  const inspectSession = opts.staffMode ? getSuperAdminInspectSession() : null;
  if (inspectSession?.readOnly && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
    throw new CohortApiError(
      403,
      "Read-Only Inspection Mode — toggle Admin Override in the top bar to modify this client's cohort.",
      'INSPECT_READ_ONLY'
    );
  }

  const headers = await getCohortAuthHeaders(opts);
  const res = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers: {
      ...headers,
      ...(init.headers || {}),
    },
  });

  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    let code: string | undefined;
    try {
      const payload = await res.json();
      if (payload?.detail && typeof payload.detail === 'object') {
        code = payload.detail.code;
        detail = payload.detail.detail || payload.detail.reason || detail;
      } else {
        detail = payload?.detail || payload?.message || detail;
      }
    } catch {
      // ignore non-json error body
    }
    throw new CohortApiError(res.status, detail, code);
  }

  return res.json() as Promise<T>;
}

export interface CohortBootstrapResponse {
  organization: {
    id: string;
    name: string;
    slug?: string;
    city_branch?: string;
    owner_email?: string;
  };
  my_role: string;
  is_superadmin_inspection: boolean;
  readonly_mode: boolean;
  my_stats: {
    points_all_time: number;
    points_30d: number;
    points_7d: number;
    level: number;
    level_title: string;
  };
  levels: CohortLevelDefinition[];
  posts: CohortPost[];
  courses: CohortCourse[];
  events: CohortCalendarEvent[];
  members: CohortMember[];
  threads: CohortDirectThread[];
  unread_messages_count: number;
  stats: CohortSummaryStats;
}

export interface CohortLeaderboardsResponse {
  scope: 'batch' | 'institute';
  levels: CohortLevelDefinition[];
  rankings_7d: CohortMember[];
  rankings_30d: CohortMember[];
  rankings_all_time: CohortMember[];
  my_stats: {
    points_all_time: number;
    points_30d: number;
    points_7d: number;
    level: number;
    level_title: string;
  };
}

export async function getCohortBootstrap(orgId?: string | null, staffMode = false): Promise<CohortBootstrapResponse> {
  const qs = orgId ? `?org_id=${encodeURIComponent(orgId)}` : '';
  return cohortRequest<CohortBootstrapResponse>(`/api/cohort/bootstrap${qs}`, {}, { orgId, staffMode });
}

export async function listCohortPosts(params?: {
  category?: string;
  sort?: 'default' | 'new' | 'top';
  search?: string;
  orgId?: string | null;
  staffMode?: boolean;
}): Promise<{ posts: CohortPost[] }> {
  const sp = new URLSearchParams();
  if (params?.category) sp.set('category', params.category);
  if (params?.sort) sp.set('sort', params.sort);
  if (params?.search) sp.set('search', params.search);
  const qs = sp.toString() ? `?${sp.toString()}` : '';
  return cohortRequest(`/api/cohort/posts${qs}`, {}, { orgId: params?.orgId, staffMode: params?.staffMode });
}

export async function createCohortPost(
  payload: {
    title: string;
    body: string;
    category: string;
    batch_id?: string | null;
    audio_url?: string | null;
    attachment_url?: string | null;
    attachment_name?: string | null;
    metadata?: Record<string, any>;
  },
  opts?: RequestOpts
): Promise<{ post: CohortPost }> {
  return cohortRequest('/api/cohort/posts', {
    method: 'POST',
    body: JSON.stringify(payload),
  }, opts);
}

export async function toggleCohortPostLike(postId: string, opts?: RequestOpts): Promise<{
  post_id: string;
  liked: boolean;
  likes_count: number;
}> {
  return cohortRequest(`/api/cohort/posts/${encodeURIComponent(postId)}/like`, {
    method: 'POST',
  }, opts);
}

export async function voteCohortPoll(postId: string, optionId: string, opts?: RequestOpts): Promise<{ post: CohortPost }> {
  return cohortRequest(`/api/cohort/posts/${encodeURIComponent(postId)}/vote`, {
    method: 'POST',
    body: JSON.stringify({ option_id: optionId }),
  }, opts);
}

export async function addCohortComment(
  postId: string,
  body: string,
  opts?: RequestOpts
): Promise<{ comment: CohortComment; comments_count: number }> {
  return cohortRequest(`/api/cohort/posts/${encodeURIComponent(postId)}/comments`, {
    method: 'POST',
    body: JSON.stringify({ body }),
  }, opts);
}

export async function togglePinCohortPost(
  postId: string,
  isPinned?: boolean,
  opts?: RequestOpts
): Promise<{ post_id: string; is_pinned: boolean }> {
  return cohortRequest(`/api/cohort/posts/${encodeURIComponent(postId)}/pin`, {
    method: 'PATCH',
    body: JSON.stringify(isPinned === undefined ? {} : { is_pinned: isPinned }),
  }, { ...opts, staffMode: true });
}

export async function deleteCohortPost(postId: string, opts?: RequestOpts): Promise<{ deleted: boolean; post_id: string }> {
  return cohortRequest(`/api/cohort/posts/${encodeURIComponent(postId)}`, {
    method: 'DELETE',
  }, opts);
}

export async function getCohortClassroom(includeUnpublished = false, opts?: RequestOpts): Promise<{ courses: CohortCourse[] }> {
  const qs = includeUnpublished ? '?include_unpublished=true' : '';
  return cohortRequest(`/api/cohort/classroom${qs}`, {}, opts);
}

export async function toggleCohortLessonComplete(lessonId: string, opts?: RequestOpts): Promise<{
  lesson_id: string;
  completed: boolean;
}> {
  return cohortRequest(`/api/cohort/lessons/${encodeURIComponent(lessonId)}/toggle-complete`, {
    method: 'POST',
  }, opts);
}

export async function getCohortCalendar(opts?: RequestOpts): Promise<{ events: CohortCalendarEvent[] }> {
  return cohortRequest('/api/cohort/calendar', {}, opts);
}

export async function rsvpCohortEvent(
  eventId: string,
  payload: {
    rsvp_status?: 'going' | 'interested' | 'not_going';
    toggle_rsvp?: boolean;
    prep_completed_ids?: string[];
    toggle_prep_id?: string;
    reminder_set?: boolean;
    toggle_reminder?: boolean;
  },
  opts?: RequestOpts
): Promise<{
  event_id: string;
  rsvp_status: string;
  rsvped: boolean;
  prep_completed_ids: string[];
  reminder_set: boolean;
}> {
  return cohortRequest(`/api/cohort/events/${encodeURIComponent(eventId)}/rsvp`, {
    method: 'POST',
    body: JSON.stringify(payload),
  }, opts);
}

export async function getCohortMembers(opts?: RequestOpts): Promise<{ members: CohortMember[] }> {
  return cohortRequest('/api/cohort/members', {}, opts);
}

export async function getCohortLeaderboards(
  scope: 'batch' | 'institute' = 'batch',
  opts?: RequestOpts
): Promise<CohortLeaderboardsResponse> {
  return cohortRequest(`/api/cohort/leaderboards?scope=${encodeURIComponent(scope)}`, {}, opts);
}

export async function getCohortMessages(
  markReadEmail?: string,
  opts?: RequestOpts
): Promise<{ threads: CohortDirectThread[]; unread_messages_count: number }> {
  const qs = markReadEmail ? `?mark_read_email=${encodeURIComponent(markReadEmail)}` : '';
  return cohortRequest(`/api/cohort/messages${qs}`, {}, opts);
}

export async function sendCohortMessage(
  payload: { recipient_email: string; recipient_id?: string | null; body: string },
  opts?: RequestOpts
): Promise<{ message: CohortDirectMessage }> {
  return cohortRequest('/api/cohort/messages', {
    method: 'POST',
    body: JSON.stringify(payload),
  }, opts);
}

export async function getDiscoverCommunities(): Promise<{ communities: DiscoverCommunity[] }> {
  return cohortRequest('/api/cohort/discover');
}

// ─── Staff Management APIs (OrgSpace Community Manager) ────────────────────

export async function staffCreateCohortPost(payload: {
  title: string;
  body: string;
  category?: string;
  is_pinned?: boolean;
  batch_id?: string | null;
  attachment_name?: string | null;
  attachment_url?: string | null;
  audio_url?: string | null;
  metadata?: Record<string, any>;
}): Promise<{ post: CohortPost }> {
  return cohortRequest('/api/cohort/manage/posts', {
    method: 'POST',
    body: JSON.stringify(payload),
  }, { staffMode: true });
}

export async function staffCreateCohortCourse(payload: {
  title: string;
  description?: string;
  category?: string;
  cover_gradient?: string;
  batch_id?: string | null;
  sort_order?: number;
  is_published?: boolean;
}): Promise<{ course: any }> {
  return cohortRequest('/api/cohort/manage/courses', {
    method: 'POST',
    body: JSON.stringify(payload),
  }, { staffMode: true });
}

export async function staffDeleteCohortCourse(courseId: string): Promise<{ deleted: boolean }> {
  return cohortRequest(`/api/cohort/manage/courses/${encodeURIComponent(courseId)}`, {
    method: 'DELETE',
  }, { staffMode: true });
}

export async function staffCreateCohortLesson(
  courseId: string,
  payload: {
    title: string;
    content_md?: string;
    video_url?: string | null;
    resource_url?: string | null;
    duration_minutes?: number;
    sort_order?: number;
  }
): Promise<{ lesson: any }> {
  return cohortRequest(`/api/cohort/manage/courses/${encodeURIComponent(courseId)}/lessons`, {
    method: 'POST',
    body: JSON.stringify(payload),
  }, { staffMode: true });
}

export async function staffDeleteCohortLesson(lessonId: string): Promise<{ deleted: boolean }> {
  return cohortRequest(`/api/cohort/manage/lessons/${encodeURIComponent(lessonId)}`, {
    method: 'DELETE',
  }, { staffMode: true });
}

export async function staffCreateCohortEvent(payload: {
  title: string;
  description?: string;
  event_type?: string;
  starts_at: string;
  ends_at?: string | null;
  meeting_url?: string | null;
  batch_id?: string | null;
  prep_checklist?: Array<{ id: string; label: string }>;
}): Promise<{ event: any }> {
  return cohortRequest('/api/cohort/manage/events', {
    method: 'POST',
    body: JSON.stringify(payload),
  }, { staffMode: true });
}

export async function staffDeleteCohortEvent(eventId: string): Promise<{ deleted: boolean }> {
  return cohortRequest(`/api/cohort/manage/events/${encodeURIComponent(eventId)}`, {
    method: 'DELETE',
  }, { staffMode: true });
}

export function buildAttachmentMetadata(attachment?: CohortAttachment): {
  audio_url?: string | null;
  attachment_url?: string | null;
  attachment_name?: string | null;
  metadata?: Record<string, any>;
} {
  if (!attachment || attachment.type === 'none') return {};
  return {
    attachment_name: attachment.title || null,
    metadata: { attachment },
  };
}
