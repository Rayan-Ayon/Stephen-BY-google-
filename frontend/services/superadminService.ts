import { API_BASE_URL } from '../src/config/api';
import { supabase } from '../supabaseClient';

export interface SuperAdminMe {
  email: string;
  user_id: string;
  display_name: string;
  role: 'root_admin' | 'sub_admin' | string;
  is_root_admin: boolean;
}

export interface SuperAdminOverview {
  total_organizations: number;
  active_organizations: number;
  suspended_organizations: number;
  pending_requests: number;
  used_student_seats: number;
  total_allocated_seats: number;
  total_students_in_orgs: number;
  total_submissions: number;
  breakdown_submissions: {
    writing: number;
    speaking: number;
    exams: number;
    part_practice: number;
  };
  used_ai_credits: number;
  total_allocated_ai_credits: number;
  recent_audit_logs: PlatformAuditLog[];
}

export interface ProvisioningRequest {
  id: string;
  institute_name: string;
  city_branch?: string | null;
  owner_name: string;
  owner_email: string;
  contact_phone?: string | null;
  requested_seats: number;
  requested_plan: 'starter' | 'growth' | 'enterprise' | string;
  partner_emails: string[];
  request_note: string;
  status: 'pending' | 'approved' | 'declined' | string;
  provisioned_org_id?: string | null;
  reviewed_by_email?: string | null;
  reviewer_note?: string | null;
  reviewed_at?: string | null;
  created_at: string;
}

export interface SuperAdminOrg {
  id: string;
  name: string;
  slug: string;
  join_code?: string | null;
  owner_email?: string | null;
  status: 'active' | 'suspended' | string;
  plan_tier: 'starter' | 'growth' | 'enterprise' | string;
  max_students: number;
  max_staff: number;
  monthly_ai_credits: number;
  used_ai_credits: number;
  city_branch?: string | null;
  contact_phone?: string | null;
  suspended_reason?: string | null;
  provisioned_by_email?: string | null;
  created_at?: string;
  student_count: number;
  staff_count: number;
  batch_count: number;
  submission_count: number;
}

export interface SuperAdminOrgDetails {
  organization: SuperAdminOrg;
  batches: Array<{ id: string; name: string; target_band: number }>;
  staff: Array<{
    id: string;
    email: string;
    display_name?: string | null;
    role: 'owner' | 'teacher' | string;
    status: string;
    joined_at?: string;
  }>;
  students: Array<{
    id: string;
    email: string;
    display_name?: string | null;
    batch_id?: string | null;
    batch_name: string;
    joined_at?: string;
  }>;
  pending_invitations: any[];
  recent_submissions: Array<{
    id: string;
    table: string;
    module: string;
    user_email: string;
    band: number | null;
    created_at: string;
  }>;
}

export interface GlobalStudentRow {
  email: string;
  user_id?: string | null;
  name: string;
  workspaces: Array<{
    member_id: string;
    org_id: string;
    org_name: string;
    batch_id?: string | null;
    batch_name: string;
  }>;
  attempt_count: number;
  average_band: number | null;
  last_active_at?: string | null;
}

export interface PlatformAdminRow {
  id: string;
  user_id?: string | null;
  email: string;
  display_name?: string | null;
  role: 'root_admin' | 'sub_admin' | string;
  status: 'active' | 'revoked' | string;
  added_by_email?: string | null;
  created_at?: string;
  last_login_at?: string | null;
}

export interface PlatformAuditLog {
  id: string;
  actor_email: string;
  actor_role: string;
  action: string;
  target_type: string;
  target_id?: string | null;
  summary: string;
  metadata: Record<string, any>;
  created_at: string;
}

export interface OrgTelemetryResponse {
  organization: {
    id: string;
    name: string;
    slug: string;
    plan_tier: 'starter' | 'growth' | 'enterprise' | string;
    status: 'active' | 'suspended' | string;
    join_code?: string | null;
    created_at?: string;
    owner_email?: string | null;
    suspension_reason?: string | null;
    city_branch?: string | null;
  };
  seat_adoption: {
    students_enrolled: number;
    max_students: number;
    student_utilization_pct: number;
    staff_count: number;
    max_staff: number;
    active_students_7d: number;
    adoption_rate_pct: number;
    health_status: 'healthy' | 'low_usage' | 'at_risk' | 'suspended' | string;
  };
  ai_credits: {
    ai_credits_used: number;
    ai_credits_limit: number;
    credits_remaining: number;
    credits_used_7d: number;
    avg_daily_burn: number;
    projected_days_remaining: number | null;
    estimated_api_cost_usd: number;
    cost_is_estimate: boolean;
    module_breakdown: {
      writing: number;
      speaking: number;
      reading: number;
      listening: number;
    };
  };
  grading_sla: {
    total_submissions: number;
    pending_teacher_reviews: number;
    teacher_verified_count: number;
    avg_review_turnaround_hours: number | null;
  };
  recent_audit_logs: PlatformAuditLog[];
}

export class SuperAdminApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
    this.name = 'SuperAdminApiError';
  }
}

async function adminRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) {
    throw new SuperAdminApiError(401, 'Authentication required.');
  }

  const res = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...(init.headers || {}),
    },
  });

  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    try {
      const payload = await res.json();
      detail = payload?.detail?.detail || payload?.detail || payload?.message || detail;
    } catch {}
    throw new SuperAdminApiError(res.status, detail);
  }
  return res.json() as Promise<T>;
}

export async function submitPublicWorkspaceRequest(payload: {
  institute_name: string;
  city_branch?: string;
  owner_name: string;
  owner_email: string;
  contact_phone?: string;
  requested_seats: number;
  requested_plan: 'starter' | 'growth' | 'enterprise';
  partner_emails: string[];
  request_note: string;
}): Promise<{
  status: string;
  reference_id: string;
  request: ProvisioningRequest;
  message: string;
}> {
  const res = await fetch(`${API_BASE_URL}/api/public/workspace-requests`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    try {
      const body = await res.json();
      detail = body?.detail || body?.message || detail;
    } catch {}
    throw new SuperAdminApiError(res.status, detail);
  }
  return res.json();
}

export async function getSuperAdminMe(): Promise<SuperAdminMe> {
  return adminRequest('/api/superadmin/me');
}

export async function getSuperAdminOverview(): Promise<SuperAdminOverview> {
  return adminRequest('/api/superadmin/overview');
}

export async function listProvisioningRequests(statusFilter?: string): Promise<{
  requests: ProvisioningRequest[];
}> {
  const qs = statusFilter && statusFilter !== 'all' ? `?status=${encodeURIComponent(statusFilter)}` : '';
  return adminRequest(`/api/superadmin/requests${qs}`);
}

export async function decideProvisioningRequest(
  requestId: string,
  payload: {
    decision: 'approve' | 'decline';
    max_students?: number;
    max_staff?: number;
    monthly_ai_credits?: number;
    plan_tier?: 'starter' | 'growth' | 'enterprise';
    initial_batch_name?: string;
    reviewer_note?: string;
  }
) {
  return adminRequest<{
    status: string;
    request: ProvisioningRequest;
    organization?: SuperAdminOrg;
    email_results?: Array<{ email: string; email_sent: boolean; email_error?: string; workspace_url?: string }>;
    email_result?: { email_sent: boolean; email_error?: string };
  }>(`/api/superadmin/requests/${encodeURIComponent(requestId)}/decision`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function listSuperAdminOrganizations(): Promise<{
  organizations: SuperAdminOrg[];
}> {
  return adminRequest('/api/superadmin/organizations');
}

export async function createOrganizationManual(payload: {
  name: string;
  city_branch?: string;
  owner_email: string;
  owner_name?: string;
  contact_phone?: string;
  partner_emails?: string[];
  plan_tier: 'starter' | 'growth' | 'enterprise';
  max_students: number;
  max_staff: number;
  monthly_ai_credits: number;
  initial_batch_name?: string;
}) {
  return adminRequest<{
    status: string;
    organization: SuperAdminOrg;
    batches: any[];
    email_results: Array<{ email: string; email_sent: boolean; email_error?: string; workspace_url?: string }>;
  }>('/api/superadmin/organizations', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function updateOrganizationAdmin(
  orgId: string,
  payload: {
    name?: string;
    city_branch?: string;
    plan_tier?: 'starter' | 'growth' | 'enterprise';
    max_students?: number;
    max_staff?: number;
    monthly_ai_credits?: number;
    reset_ai_credits?: boolean;
    status?: 'active' | 'suspended';
    suspended_reason?: string;
    regenerate_join_code?: boolean;
  }
): Promise<{ organization: SuperAdminOrg }> {
  return adminRequest(`/api/superadmin/organizations/${encodeURIComponent(orgId)}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export async function getOrganizationDetailsAdmin(orgId: string): Promise<SuperAdminOrgDetails> {
  return adminRequest(`/api/superadmin/organizations/${encodeURIComponent(orgId)}/details`);
}

export async function manageOrgStaffAdmin(
  orgId: string,
  payload: {
    action: 'add' | 'revoke';
    email?: string;
    role?: 'owner' | 'teacher';
    member_id?: string;
  }
) {
  return adminRequest(`/api/superadmin/organizations/${encodeURIComponent(orgId)}/staff`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function listGlobalStudents(query?: string): Promise<{
  students: GlobalStudentRow[];
}> {
  const qs = query && query.trim() ? `?q=${encodeURIComponent(query.trim())}` : '';
  return adminRequest(`/api/superadmin/students${qs}`);
}

export async function assignStudentToOrg(payload: {
  email: string;
  org_id: string;
  batch_id?: string | null;
  action: 'assign' | 'remove';
}) {
  return adminRequest('/api/superadmin/students/assign-org', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function listPlatformAdmins(): Promise<{ admins: PlatformAdminRow[] }> {
  return adminRequest('/api/superadmin/admins');
}

export async function addSubAdmin(payload: { email: string; display_name?: string }) {
  return adminRequest<{
    status: string;
    admin: PlatformAdminRow;
    email_result?: { email_sent: boolean; email_error?: string; console_url?: string };
  }>('/api/superadmin/admins', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function updateSubAdmin(
  adminId: string,
  payload: { status: 'active' | 'revoked' }
): Promise<{ admin: PlatformAdminRow }> {
  return adminRequest(`/api/superadmin/admins/${encodeURIComponent(adminId)}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export async function listPlatformAuditLogs(params?: {
  action?: string;
  q?: string;
  limit?: number;
}): Promise<{ audit_logs: PlatformAuditLog[] }> {
  const qs = new URLSearchParams();
  if (params?.action && params.action !== 'all') qs.set('action', params.action);
  if (params?.q) qs.set('q', params.q);
  if (params?.limit) qs.set('limit', String(params.limit));
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return adminRequest(`/api/superadmin/audit-logs${suffix}`);
}

export async function startOrgInspection(
  orgId: string,
  mode: 'read_only' | 'admin_override' = 'read_only'
): Promise<{ status: string; org_id: string; org_name?: string; mode: string }> {
  return adminRequest(`/api/superadmin/organizations/${encodeURIComponent(orgId)}/inspect-start`, {
    method: 'POST',
    body: JSON.stringify({ mode }),
  });
}

export async function getOrgTelemetryAdmin(orgId: string): Promise<OrgTelemetryResponse> {
  return adminRequest(`/api/superadmin/organizations/${encodeURIComponent(orgId)}/telemetry`);
}
