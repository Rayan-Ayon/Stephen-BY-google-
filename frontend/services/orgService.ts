import { API_BASE_URL } from '../src/config/api';
import { supabase } from '../supabaseClient';
import {
  getSuperAdminInspectSession,
  ORG_SPACE_SELECTED_ORG_KEY,
} from '../utils/superAdminInspect';

export interface OrgSummary {
  id: string;
  name: string;
  slug: string;
  join_code?: string | null;
  status?: 'active' | 'suspended' | string;
  plan_tier?: string;
  max_students?: number;
  max_staff?: number;
  monthly_ai_credits?: number;
  used_ai_credits?: number;
  suspended_reason?: string | null;
  owner_user_id?: string | null;
  owner_email?: string | null;
  created_at?: string;
}

export interface StaffWorkspaceOption {
  org_id: string;
  org_name: string;
  status: string;
  role: 'owner' | 'teacher' | string;
}

export interface OrgQuotas {
  students_used: number;
  max_students: number;
  staff_used: number;
  max_staff: number;
  used_ai_credits: number;
  monthly_ai_credits: number;
}

export interface OrgTeamMember {
  id: string;
  org_id: string;
  user_id?: string | null;
  email: string;
  display_name?: string | null;
  role: 'owner' | 'teacher' | string;
  status: string;
  joined_at?: string;
}

export interface MyProvisioningRequestStatus {
  id: string;
  institute_name: string;
  city_branch?: string | null;
  owner_email: string;
  requested_seats: number;
  requested_plan: string;
  status: 'pending' | 'approved' | 'declined' | string;
  reviewer_note?: string | null;
  created_at: string;
}

export interface JoinedWorkspace {
  org_id: string;
  org_name: string;
  org_slug: string;
  batch_id?: string | null;
  batch_name?: string | null;
  role: string;
  joined_at?: string;
}

export interface OrgJoinRequest {
  id: string;
  org_id: string;
  batch_id?: string | null;
  batch_name?: string | null;
  user_id: string;
  user_email: string;
  student_name?: string | null;
  code_used: string;
  student_note: string;
  status: 'pending' | 'accepted' | 'declined' | string;
  reviewer_note?: string | null;
  reviewed_by_email?: string | null;
  reviewed_at?: string | null;
  created_at: string;
}

export interface StudentNotificationItem {
  id: string;
  user_id?: string | null;
  user_email: string;
  org_id?: string | null;
  type: 'join_request_accepted' | 'join_request_declined' | 'org_invite' | 'teacher_review' | string;
  title: string;
  message: string;
  is_read: boolean;
  metadata?: Record<string, any>;
  created_at: string;
}

export interface OrgMembership {
  id: string;
  org_id: string;
  batch_id?: string | null;
  user_id?: string | null;
  email: string;
  display_name?: string | null;
  role: 'owner' | 'teacher' | 'student' | string;
  status: string;
  target_band?: number | null;
  joined_at?: string;
}

export interface OrgBatch {
  id: string;
  org_id: string;
  name: string;
  target_band: number;
  student_count?: number;
  created_at?: string;
}

export interface OrgModuleAverages {
  listening: number | null;
  reading: number | null;
  writing: number | null;
  speaking: number | null;
}

export interface AtRiskStudent {
  member_id: string;
  name: string;
  email: string;
  batch_name: string;
  target_band: number;
  average_band: number | null;
  submission_count: number;
  last_active_at?: string | null;
  reasons: string[];
}

export interface UnifiedOrgSubmission {
  submission_table: 'writing_submissions' | 'speaking_submissions' | 'exam_attempts' | string;
  submission_id: string;
  id: string;
  student_member_id?: string | null;
  student_name: string;
  student_email: string;
  batch_id?: string | null;
  batch_name: string;
  module: 'writing' | 'speaking' | 'listening' | 'reading' | string;
  title: string;
  content_preview: string;
  ai_band: number | null;
  teacher_override_band: number | null;
  effective_band: number | null;
  teacher_feedback?: string | null;
  reviewed_by_email?: string | null;
  reviewed_at?: string | null;
  review_status: 'ai_graded' | 'teacher_verified' | string;
  created_at: string;
  details: {
    task1_prompt?: string | null;
    task1_response?: string | null;
    task2_prompt?: string | null;
    task2_response?: string | null;
    evaluation?: any;
    transcript?: any;
    fluency_score?: number | null;
    lexical_score?: number | null;
    grammar_score?: number | null;
    pronunciation_score?: number | null;
    correct_count?: number | null;
    total_questions?: number | null;
    time_spent_seconds?: number | null;
    [key: string]: any;
  };
}

export interface OrgOverviewResponse {
  organization: OrgSummary;
  membership_role?: 'owner' | 'teacher' | string;
  is_superadmin_inspection?: boolean;
  readonly_mode?: boolean;
  staff_workspaces?: StaffWorkspaceOption[];
  quotas?: OrgQuotas;
  batches: OrgBatch[];
  total_joined_students: number;
  pending_invites: number;
  total_submissions: number;
  average_overall_band: number | null;
  module_averages: OrgModuleAverages;
  at_risk_students: AtRiskStudent[];
  recent_submissions: UnifiedOrgSubmission[];
}

export interface OrgStudentMember {
  id: string;
  org_id: string;
  batch_id?: string | null;
  batch_name: string;
  user_id?: string | null;
  email: string;
  display_name?: string | null;
  role: string;
  status: string;
  target_band: number;
  joined_at?: string;
  attempt_count: number;
  latest_band: number | null;
  average_band: number | null;
  last_active_at?: string | null;
}

export interface PendingOrgInvite {
  id: string;
  invited_email: string;
  role: string;
  batch_id?: string | null;
  batch_name: string;
  token: string;
  invite_url: string;
  expires_at: string;
  created_at: string;
}

export interface OrgStudentsResponse {
  organization: OrgSummary;
  students: OrgStudentMember[];
  pending_invitations: PendingOrgInvite[];
}

export interface StudentHistoryResponse {
  student: OrgStudentMember & { batch_name?: string };
  writing_submissions: any[];
  speaking_submissions: any[];
  exam_attempts: any[];
  part_practice_attempts: any[];
  study_plans: any[];
  study_plan_summary: {
    completed_tasks: number;
    total_tasks: number;
    completion_pct: number;
  };
  unified_submissions: UnifiedOrgSubmission[];
}

export interface InviteForMe {
  id: string;
  org_id: string;
  batch_id?: string | null;
  invited_email: string;
  role: string;
  token: string;
  expires_at: string;
  organization_name: string;
  batch_name: string;
}

export interface StudentVerifiedFeedbackItem {
  id: string;
  submission_table: 'writing_submissions' | 'speaking_submissions' | 'exam_attempts' | string;
  submission_id: string;
  module: string;
  test_title: string;
  ai_band: number | null;
  teacher_override_band: number | null;
  teacher_feedback?: string | null;
  reviewed_by_email?: string | null;
  reviewed_at?: string | null;
  created_at?: string | null;
}

export function getActiveStaffOrgId(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const params = new URLSearchParams(window.location.search);
    const inspectOrgId = params.get('inspect_org')?.trim();
    const fromSuperAdmin = params.get('from')?.trim() === 'superadmin';
    if (fromSuperAdmin && inspectOrgId) {
      sessionStorage.setItem(ORG_SPACE_SELECTED_ORG_KEY, inspectOrgId);
      return inspectOrgId;
    }
    const urlOrgId = params.get('org_id')?.trim();
    if (urlOrgId) {
      sessionStorage.setItem(ORG_SPACE_SELECTED_ORG_KEY, urlOrgId);
      return urlOrgId;
    }
  } catch {}
  return sessionStorage.getItem(ORG_SPACE_SELECTED_ORG_KEY);
}

export function setActiveStaffOrgId(orgId: string | null): void {
  if (typeof window === 'undefined') return;
  if (orgId) {
    sessionStorage.setItem(ORG_SPACE_SELECTED_ORG_KEY, orgId);
  } else {
    sessionStorage.removeItem(ORG_SPACE_SELECTED_ORG_KEY);
  }
}

export class OrgApiError extends Error {
  status: number;
  code?: string;
  reason?: string;
  organizationName?: string;
  constructor(
    status: number,
    message: string,
    opts?: { code?: string; reason?: string; organizationName?: string }
  ) {
    super(message);
    this.status = status;
    this.code = opts?.code;
    this.reason = opts?.reason;
    this.organizationName = opts?.organizationName;
    this.name = 'OrgApiError';
  }
}

async function getAuthHeaders(): Promise<Record<string, string>> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) {
    throw new OrgApiError(401, 'Authentication required. Please sign in.');
  }
  const inspectSession = getSuperAdminInspectSession();
  const activeOrg = inspectSession?.orgId || getActiveStaffOrgId();
  return {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
    ...(activeOrg ? { 'X-Org-Id': activeOrg } : {}),
    ...(inspectSession
      ? {
          'X-Superadmin-Inspect': 'true',
          'X-Inspect-Read-Only': inspectSession.readOnly ? 'true' : 'false',
        }
      : {}),
  };
}

async function orgRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const method = (init.method || 'GET').toUpperCase();
  const inspectSession = getSuperAdminInspectSession();
  if (
    inspectSession?.readOnly &&
    ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method) &&
    path !== '/api/org/bootstrap'
  ) {
    throw new OrgApiError(
      403,
      "Read-Only Inspection Mode — toggle Admin Override in the top bar to edit this client's workspace.",
      { code: 'INSPECT_READ_ONLY' }
    );
  }

  const headers = await getAuthHeaders();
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
    let reason: string | undefined;
    let organizationName: string | undefined;
    try {
      const payload = await res.json();
      if (payload?.detail && typeof payload.detail === 'object') {
        code = payload.detail.code;
        reason = payload.detail.reason;
        organizationName = payload.detail.organization_name;
        detail = payload.detail.detail || payload.detail.reason || detail;
      } else {
        detail = payload?.detail || payload?.message || detail;
      }
    } catch {
      // ignore non-json error body
    }
    throw new OrgApiError(res.status, detail, { code, reason, organizationName });
  }

  return res.json() as Promise<T>;
}

export async function bootstrapOrg(payload: {
  name: string;
  default_batch_name?: string;
  target_band?: number;
}) {
  return orgRequest<{
    status: string;
    already_existed: boolean;
    organization: OrgSummary;
    membership: OrgMembership;
    batches: OrgBatch[];
  }>('/api/org/bootstrap', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function getOrgOverview(): Promise<OrgOverviewResponse> {
  return orgRequest<OrgOverviewResponse>('/api/org/overview');
}

export async function listOrgBatches(): Promise<{
  organization: OrgSummary;
  batches: OrgBatch[];
}> {
  return orgRequest('/api/org/batches');
}

export async function createOrgBatch(payload: {
  name: string;
  target_band?: number;
}): Promise<{ batch: OrgBatch }> {
  return orgRequest('/api/org/batches', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function listOrgStudents(): Promise<OrgStudentsResponse> {
  return orgRequest<OrgStudentsResponse>('/api/org/students');
}

export async function getStudentHistory(memberId: string): Promise<StudentHistoryResponse> {
  return orgRequest<StudentHistoryResponse>(`/api/org/students/${encodeURIComponent(memberId)}/history`);
}

export async function createOrgInvite(payload: {
  email: string;
  batch_id?: string | null;
  role?: 'student' | 'teacher';
}): Promise<{
  status: string;
  invitation: PendingOrgInvite;
  invite_url: string;
  email_sent: boolean;
  email_reason?: string | null;
  email_error?: string | null;
}> {
  return orgRequest('/api/org/invites', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function revokeOrgInvite(inviteId: string) {
  return orgRequest<{ status: string; invitation: PendingOrgInvite }>(
    `/api/org/invites/${encodeURIComponent(inviteId)}`,
    { method: 'DELETE' }
  );
}

export async function getPendingInvitesForMe(): Promise<{ invitations: InviteForMe[] }> {
  return orgRequest<{ invitations: InviteForMe[] }>('/api/org/invites/pending-for-me');
}

export async function acceptOrgInvite(token: string): Promise<{
  status: string;
  organization: OrgSummary;
  batch?: OrgBatch | null;
  membership: OrgMembership;
}> {
  return orgRequest('/api/org/invites/accept', {
    method: 'POST',
    body: JSON.stringify({ token }),
  });
}

export async function listOrgSubmissions(params?: {
  module?: string;
  review_status?: string;
  limit?: number;
}): Promise<{ submissions: UnifiedOrgSubmission[]; total: number }> {
  const qs = new URLSearchParams();
  if (params?.module && params.module !== 'all') qs.set('module', params.module);
  if (params?.review_status && params.review_status !== 'all') {
    qs.set('review_status', params.review_status);
  }
  if (params?.limit) qs.set('limit', String(params.limit));
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return orgRequest(`/api/org/submissions${suffix}`);
}

export async function submitOrgReview(payload: {
  submission_table: string;
  submission_id: string;
  teacher_override_band: number;
  teacher_feedback: string;
}): Promise<{ status: string; submission: any }> {
  return orgRequest('/api/org/reviews', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function getStudentVerifiedFeedback(): Promise<{
  feedback: StudentVerifiedFeedbackItem[];
}> {
  return orgRequest<{ feedback: StudentVerifiedFeedbackItem[] }>('/api/org/student-feedback');
}

export async function getMyWorkspaces(): Promise<{
  workspaces: JoinedWorkspace[];
}> {
  return orgRequest<{ workspaces: JoinedWorkspace[] }>('/api/org/my-workspaces');
}

export async function regenerateJoinCode(): Promise<{
  join_code: string;
  organization: OrgSummary;
}> {
  return orgRequest('/api/org/join-code/regenerate', {
    method: 'POST',
  });
}

export async function submitJoinRequest(payload: {
  code: string;
  note: string;
}): Promise<{
  status: string;
  organization: { id: string; name: string };
  request: OrgJoinRequest;
}> {
  return orgRequest('/api/org/join-requests', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function listOrgJoinRequests(): Promise<{
  requests: OrgJoinRequest[];
}> {
  return orgRequest('/api/org/join-requests');
}

export async function decideOrgJoinRequest(
  requestId: string,
  payload: {
    decision: 'accept' | 'decline';
    batch_id?: string | null;
    reviewer_note?: string;
  }
): Promise<{ status: string; request: OrgJoinRequest }> {
  return orgRequest(`/api/org/join-requests/${encodeURIComponent(requestId)}/decision`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function getStudentNotifications(): Promise<{
  notifications: StudentNotificationItem[];
  unread_count: number;
}> {
  return orgRequest('/api/org/notifications');
}

export async function markNotificationsRead(payload: {
  notification_id?: string;
  mark_all?: boolean;
}): Promise<{ status: string }> {
  return orgRequest('/api/org/notifications/mark-read', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function getMyProvisioningRequests(): Promise<{
  requests: MyProvisioningRequestStatus[];
}> {
  return orgRequest('/api/org/my-provisioning-requests');
}

export async function listOrgTeam(): Promise<{
  organization: OrgSummary;
  membership_role: 'owner' | 'teacher' | string;
  staff: OrgTeamMember[];
  pending_invites: PendingOrgInvite[];
  staff_used: number;
  max_staff: number;
}> {
  return orgRequest('/api/org/team');
}

export async function inviteOrgTeamMember(payload: {
  email: string;
  role: 'owner' | 'teacher';
}): Promise<{
  status: string;
  member: OrgTeamMember;
  invite_url: string;
  email_sent: boolean;
  email_error?: string | null;
}> {
  return orgRequest('/api/org/team/invite', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function updateOrgTeamMember(
  memberId: string,
  payload: { role: 'owner' | 'teacher' }
): Promise<{ member: OrgTeamMember }> {
  return orgRequest(`/api/org/team/${encodeURIComponent(memberId)}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export async function revokeOrgTeamMember(memberId: string): Promise<{ status: string }> {
  return orgRequest(`/api/org/team/${encodeURIComponent(memberId)}`, {
    method: 'DELETE',
  });
}
