import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Building2,
  CheckCircle2,
  ClipboardList,
  Copy,
  Cpu,
  Globe,
  KeyRound,
  LogOut,
  Mail,
  Plus,
  RefreshCw,
  Search,
  Shield,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  UserPlus,
  Users,
  UserX,
  X,
  ArrowLeft,
} from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '../supabaseClient';
import { POST_AUTH_REDIRECT_KEY } from '../supabaseClient';
import { useAuth } from '../authContext';
import {
  addSubAdmin,
  assignStudentToOrg,
  createOrganizationManual,
  decideProvisioningRequest,
  getOrganizationDetailsAdmin,
  getSuperAdminMe,
  getSuperAdminOverview,
  GlobalStudentRow,
  listGlobalStudents,
  listPlatformAdmins,
  listPlatformAuditLogs,
  listProvisioningRequests,
  listSuperAdminOrganizations,
  manageOrgStaffAdmin,
  PlatformAdminRow,
  PlatformAuditLog,
  ProvisioningRequest,
  SuperAdminApiError,
  SuperAdminMe,
  SuperAdminOrg,
  SuperAdminOrgDetails,
  SuperAdminOverview,
  updateOrganizationAdmin,
  updateSubAdmin,
} from '../services/superadminService';

type AdminTab =
  | 'overview'
  | 'requests'
  | 'organizations'
  | 'students'
  | 'admins'
  | 'audit_logs';

export const SuperAdminView: React.FC = () => {
  const { isAuthenticated, isLoading: authLoading, userEmail, signOut } = useAuth();

  const [authEmailInput, setAuthEmailInput] = useState('');
  const [authPasswordInput, setAuthPasswordInput] = useState('');
  const [authSubmitting, setAuthSubmitting] = useState(false);

  const [gateState, setGateState] = useState<'loading' | 'unauthenticated' | 'forbidden' | 'ready'>('loading');
  const [forbiddenMessage, setForbiddenMessage] = useState<string>('');
  const [me, setMe] = useState<SuperAdminMe | null>(null);

  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [loadingData, setLoadingData] = useState(false);

  // Live datasets
  const [overview, setOverview] = useState<SuperAdminOverview | null>(null);
  const [requests, setRequests] = useState<ProvisioningRequest[]>([]);
  const [reqFilter, setReqFilter] = useState<'all' | 'pending' | 'approved' | 'declined'>('pending');
  const [orgs, setOrgs] = useState<SuperAdminOrg[]>([]);
  const [orgSearch, setOrgSearch] = useState('');
  const [orgStatusFilter, setOrgStatusFilter] = useState<'all' | 'active' | 'suspended'>('all');
  const [students, setStudents] = useState<GlobalStudentRow[]>([]);
  const [studentQuery, setStudentQuery] = useState('');
  const [admins, setAdmins] = useState<PlatformAdminRow[]>([]);
  const [auditLogs, setAuditLogs] = useState<PlatformAuditLog[]>([]);
  const [auditActionFilter, setAuditActionFilter] = useState('all');
  const [auditQuery, setAuditQuery] = useState('');

  // Approve / Decline Request Modals
  const [approvingReq, setApprovingReq] = useState<ProvisioningRequest | null>(null);
  const [approveForm, setApproveForm] = useState({
    max_students: 50,
    max_staff: 5,
    monthly_ai_credits: 1000,
    plan_tier: 'growth' as 'starter' | 'growth' | 'enterprise',
    initial_batch_name: 'Batch A',
    reviewer_note: '',
  });
  const [decliningReq, setDecliningReq] = useState<ProvisioningRequest | null>(null);
  const [declineNote, setDeclineNote] = useState('');
  const [deciding, setDeciding] = useState(false);

  // Manual Org Provision Modal
  const [createOrgOpen, setCreateOrgOpen] = useState(false);
  const [createOrgForm, setCreateOrgForm] = useState({
    name: '',
    city_branch: '',
    owner_name: '',
    owner_email: '',
    contact_phone: '',
    partner_emails: '',
    plan_tier: 'growth' as 'starter' | 'growth' | 'enterprise',
    max_students: 50,
    max_staff: 5,
    monthly_ai_credits: 1000,
    initial_batch_name: 'Batch A',
  });
  const [creatingOrg, setCreatingOrg] = useState(false);

  // Org Details & Quota Drawer
  const [selectedOrgDetails, setSelectedOrgDetails] = useState<SuperAdminOrgDetails | null>(null);
  const [loadingOrgDetails, setLoadingOrgDetails] = useState(false);
  const [quotaEdit, setQuotaEdit] = useState({
    plan_tier: 'growth' as 'starter' | 'growth' | 'enterprise',
    max_students: 50,
    max_staff: 5,
    monthly_ai_credits: 1000,
  });
  const [suspendReasonInput, setSuspendReasonInput] = useState('');
  const [newOrgStaffEmail, setNewOrgStaffEmail] = useState('');
  const [newOrgStaffRole, setNewOrgStaffRole] = useState<'owner' | 'teacher'>('teacher');
  const [savingOrgChange, setSavingOrgChange] = useState(false);

  // Student Assign Workspace Modal
  const [assigningStudent, setAssigningStudent] = useState<GlobalStudentRow | null>(null);
  const [assignOrgId, setAssignOrgId] = useState('');
  const [assignLoading, setAssignLoading] = useState(false);

  // Add Sub-Admin Modal
  const [addAdminOpen, setAddAdminOpen] = useState(false);
  const [subAdminEmail, setSubAdminEmail] = useState('');
  const [subAdminName, setSubAdminName] = useState('');
  const [addingSubAdmin, setAddingSubAdmin] = useState(false);

  // Inspect Org Picker Modal
  const [inspectPickerOpen, setInspectPickerOpen] = useState(false);
  const [inspectSearch, setInspectSearch] = useState('');
  const [loadingInspectOrgs, setLoadingInspectOrgs] = useState(false);

  const verifyAdminSession = useCallback(async () => {
    if (authLoading) return;
    if (!isAuthenticated) {
      setGateState('unauthenticated');
      return;
    }
    setGateState((prev) => (prev === 'ready' ? 'ready' : 'loading'));
    try {
      const profile = await getSuperAdminMe();
      setMe(profile);
      setGateState('ready');
    } catch (err: any) {
      if (err instanceof SuperAdminApiError && err.status === 401) {
        setGateState('unauthenticated');
      } else {
        setForbiddenMessage(
          err?.message || `Access Denied — ${userEmail || 'This Gmail'} is not an authorized Platform Admin.`
        );
        setGateState('forbidden');
      }
    }
  }, [authLoading, isAuthenticated, userEmail]);

  useEffect(() => {
    verifyAdminSession();
  }, [verifyAdminSession]);

  const loadTabData = useCallback(async (tab: AdminTab) => {
    setLoadingData(true);
    try {
      if (tab === 'overview') {
        const res = await getSuperAdminOverview();
        setOverview(res);
      } else if (tab === 'requests') {
        const res = await listProvisioningRequests('all');
        setRequests(res.requests || []);
      } else if (tab === 'organizations') {
        const res = await listSuperAdminOrganizations();
        setOrgs(res.organizations || []);
      } else if (tab === 'students') {
        const [stRes, orgRes] = await Promise.all([
          listGlobalStudents(studentQuery),
          orgs.length === 0 ? listSuperAdminOrganizations() : Promise.resolve({ organizations: orgs }),
        ]);
        setStudents(stRes.students || []);
        if (orgRes.organizations) setOrgs(orgRes.organizations);
      } else if (tab === 'admins') {
        const res = await listPlatformAdmins();
        setAdmins(res.admins || []);
      } else if (tab === 'audit_logs') {
        const res = await listPlatformAuditLogs({
          action: auditActionFilter,
          q: auditQuery,
          limit: 150,
        });
        setAuditLogs(res.audit_logs || []);
      }
    } catch (err: any) {
      toast.error(err?.message || 'Failed to load Super Admin telemetry.');
    } finally {
      setLoadingData(false);
    }
  }, [auditActionFilter, auditQuery, orgs.length, studentQuery]);

  useEffect(() => {
    if (gateState === 'ready') {
      loadTabData(activeTab);
    }
  }, [gateState, activeTab]);

  // Also keep pending badge updated on initial ready
  useEffect(() => {
    if (gateState === 'ready') {
      getSuperAdminOverview().then(setOverview).catch(() => {});
    }
  }, [gateState]);

  const openInspectPicker = async () => {
    setInspectPickerOpen(true);
    setInspectSearch('');
    setLoadingInspectOrgs(true);
    try {
      const res = await listSuperAdminOrganizations();
      setOrgs(res.organizations || []);
    } catch (err: any) {
      toast.error(err?.message || 'Failed loading organizations.');
    } finally {
      setLoadingInspectOrgs(false);
    }
  };

  const inspectOrganization = (orgId: string) => {
    window.history.pushState({}, '', `/org-space?org_id=${encodeURIComponent(orgId)}`);
    window.location.reload();
  };

  const handleGoogleLogin = async () => {
    setAuthSubmitting(true);
    try {
      sessionStorage.setItem(POST_AUTH_REDIRECT_KEY, '/superadmin');
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: `${window.location.origin}/auth/callback?next=/superadmin`,
        },
      });
      if (error) toast.error(error.message);
    } catch (err: any) {
      toast.error(err?.message || 'Google authentication failed.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handlePasswordLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthSubmitting(true);
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: authEmailInput.trim(),
        password: authPasswordInput,
      });
      if (error) {
        toast.error(error.message);
      } else {
        await verifyAdminSession();
      }
    } finally {
      setAuthSubmitting(false);
    }
  };

  const openApproveModal = (r: ProvisioningRequest) => {
    setApprovingReq(r);
    setApproveForm({
      max_students: r.requested_seats || 50,
      max_staff: r.requested_plan === 'enterprise' ? 20 : r.requested_plan === 'growth' ? 10 : 5,
      monthly_ai_credits: r.requested_plan === 'enterprise' ? 10000 : r.requested_plan === 'growth' ? 3000 : 1000,
      plan_tier: (['starter', 'growth', 'enterprise'].includes(r.requested_plan)
        ? r.requested_plan
        : 'growth') as any,
      initial_batch_name: 'Batch A',
      reviewer_note: '',
    });
  };

  const handleApproveRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!approvingReq) return;
    setDeciding(true);
    try {
      const res = await decideProvisioningRequest(approvingReq.id, {
        decision: 'approve',
        ...approveForm,
      });
      const failedMail = (res.email_results || []).find((m) => !m.email_sent);
      if (failedMail) {
        toast.warning(
          `Provisioned ${approvingReq.institute_name}, but Gmail notice failed: ${failedMail.email_error || 'SMTP error'}`
        );
      } else {
        toast.success(`Approved & provisioned ${approvingReq.institute_name}! Activation email sent.`);
      }
      setApprovingReq(null);
      await Promise.all([loadTabData('requests'), getSuperAdminOverview().then(setOverview)]);
    } catch (err: any) {
      toast.error(err?.message || 'Failed approving request.');
    } finally {
      setDeciding(false);
    }
  };

  const handleDeclineRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!decliningReq) return;
    setDeciding(true);
    try {
      await decideProvisioningRequest(decliningReq.id, {
        decision: 'decline',
        reviewer_note: declineNote.trim(),
      });
      toast.success(`Declined request from ${decliningReq.institute_name}.`);
      setDecliningReq(null);
      setDeclineNote('');
      await Promise.all([loadTabData('requests'), getSuperAdminOverview().then(setOverview)]);
    } catch (err: any) {
      toast.error(err?.message || 'Failed declining request.');
    } finally {
      setDeciding(false);
    }
  };

  const handleManualCreateOrg = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingOrg(true);
    try {
      const partners = createOrgForm.partner_emails
        .split(/[,\n]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await createOrganizationManual({
        name: createOrgForm.name.trim(),
        city_branch: createOrgForm.city_branch.trim() || undefined,
        owner_name: createOrgForm.owner_name.trim() || undefined,
        owner_email: createOrgForm.owner_email.trim(),
        contact_phone: createOrgForm.contact_phone.trim() || undefined,
        partner_emails: partners,
        plan_tier: createOrgForm.plan_tier,
        max_students: Number(createOrgForm.max_students) || 50,
        max_staff: Number(createOrgForm.max_staff) || 5,
        monthly_ai_credits: Number(createOrgForm.monthly_ai_credits) || 1000,
        initial_batch_name: createOrgForm.initial_batch_name.trim() || 'Batch A',
      });
      const failedMail = (res.email_results || []).find((m) => !m.email_sent);
      if (failedMail) {
        toast.warning(`Organization created (${res.organization.join_code}), SMTP notice: ${failedMail.email_error}`);
      } else {
        toast.success(`Organization '${res.organization.name}' provisioned & owner notified!`);
      }
      setCreateOrgOpen(false);
      setCreateOrgForm({
        name: '',
        city_branch: '',
        owner_name: '',
        owner_email: '',
        contact_phone: '',
        partner_emails: '',
        plan_tier: 'growth',
        max_students: 50,
        max_staff: 5,
        monthly_ai_credits: 1000,
        initial_batch_name: 'Batch A',
      });
      await Promise.all([loadTabData('organizations'), getSuperAdminOverview().then(setOverview)]);
    } catch (err: any) {
      toast.error(err?.message || 'Unable to provision organization.');
    } finally {
      setCreatingOrg(false);
    }
  };

  const openOrgDetails = async (orgId: string) => {
    setLoadingOrgDetails(true);
    try {
      const details = await getOrganizationDetailsAdmin(orgId);
      setSelectedOrgDetails(details);
      setQuotaEdit({
        plan_tier: (details.organization.plan_tier || 'growth') as any,
        max_students: details.organization.max_students || 50,
        max_staff: details.organization.max_staff || 5,
        monthly_ai_credits: details.organization.monthly_ai_credits || 1000,
      });
      setSuspendReasonInput(details.organization.suspended_reason || '');
    } catch (err: any) {
      toast.error(err?.message || 'Failed loading organization details.');
    } finally {
      setLoadingOrgDetails(false);
    }
  };

  const handleSaveOrgQuotas = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOrgDetails) return;
    setSavingOrgChange(true);
    try {
      await updateOrganizationAdmin(selectedOrgDetails.organization.id, quotaEdit);
      toast.success('Organization quotas updated.');
      await Promise.all([
        openOrgDetails(selectedOrgDetails.organization.id),
        loadTabData('organizations'),
      ]);
    } catch (err: any) {
      toast.error(err?.message || 'Failed updating quotas.');
    } finally {
      setSavingOrgChange(false);
    }
  };

  const handleToggleSuspendOrg = async () => {
    if (!selectedOrgDetails) return;
    const isCurrentlySuspended = selectedOrgDetails.organization.status === 'suspended';
    setSavingOrgChange(true);
    try {
      await updateOrganizationAdmin(selectedOrgDetails.organization.id, {
        status: isCurrentlySuspended ? 'active' : 'suspended',
        suspended_reason: isCurrentlySuspended
          ? undefined
          : suspendReasonInput.trim() || 'Suspended by Platform Super Admin',
      });
      toast.success(isCurrentlySuspended ? 'Organization reactivated!' : 'Organization suspended!');
      await Promise.all([
        openOrgDetails(selectedOrgDetails.organization.id),
        loadTabData('organizations'),
        getSuperAdminOverview().then(setOverview),
      ]);
    } catch (err: any) {
      toast.error(err?.message || 'Failed updating organization status.');
    } finally {
      setSavingOrgChange(false);
    }
  };

  const handleRegenerateOrgCode = async () => {
    if (!selectedOrgDetails) return;
    setSavingOrgChange(true);
    try {
      const res = await updateOrganizationAdmin(selectedOrgDetails.organization.id, {
        regenerate_join_code: true,
      });
      toast.success(`New join code: ${res.organization.join_code}`);
      await openOrgDetails(selectedOrgDetails.organization.id);
    } catch (err: any) {
      toast.error(err?.message || 'Failed regenerating join code.');
    } finally {
      setSavingOrgChange(false);
    }
  };

  const handleAddOrgStaffFromAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOrgDetails || !newOrgStaffEmail.trim()) return;
    setSavingOrgChange(true);
    try {
      await manageOrgStaffAdmin(selectedOrgDetails.organization.id, {
        action: 'add',
        email: newOrgStaffEmail.trim(),
        role: newOrgStaffRole,
      });
      toast.success(`Added ${newOrgStaffEmail.trim()} as ${newOrgStaffRole}.`);
      setNewOrgStaffEmail('');
      await Promise.all([
        openOrgDetails(selectedOrgDetails.organization.id),
        loadTabData('organizations'),
      ]);
    } catch (err: any) {
      toast.error(err?.message || 'Failed adding staff.');
    } finally {
      setSavingOrgChange(false);
    }
  };

  const handleRevokeOrgStaffFromAdmin = async (memberId: string) => {
    if (!selectedOrgDetails) return;
    setSavingOrgChange(true);
    try {
      await manageOrgStaffAdmin(selectedOrgDetails.organization.id, {
        action: 'revoke',
        member_id: memberId,
      });
      toast.success('Staff access revoked.');
      await Promise.all([
        openOrgDetails(selectedOrgDetails.organization.id),
        loadTabData('organizations'),
      ]);
    } catch (err: any) {
      toast.error(err?.message || 'Unable to revoke staff member.');
    } finally {
      setSavingOrgChange(false);
    }
  };

  const handleAssignStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assigningStudent || !assignOrgId) return;
    setAssignLoading(true);
    try {
      await assignStudentToOrg({
        email: assigningStudent.email,
        org_id: assignOrgId,
        action: 'assign',
      });
      toast.success(`Assigned ${assigningStudent.email} to workspace.`);
      setAssigningStudent(null);
      await loadTabData('students');
    } catch (err: any) {
      toast.error(err?.message || 'Failed assigning student.');
    } finally {
      setAssignLoading(false);
    }
  };

  const handleRemoveStudentFromOrg = async (email: string, orgId: string) => {
    try {
      await assignStudentToOrg({ email, org_id: orgId, action: 'remove' });
      toast.success(`Removed ${email} from workspace.`);
      await loadTabData('students');
      setAssigningStudent((prev) =>
        prev
          ? { ...prev, workspaces: prev.workspaces.filter((w) => w.org_id !== orgId) }
          : null
      );
    } catch (err: any) {
      toast.error(err?.message || 'Failed removing student.');
    }
  };

  const handleAddSubAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subAdminEmail.trim()) return;
    setAddingSubAdmin(true);
    try {
      const res = await addSubAdmin({
        email: subAdminEmail.trim(),
        display_name: subAdminName.trim() || undefined,
      });
      if (res.email_result && !res.email_result.email_sent) {
        toast.warning(`Sub-Admin added, SMTP notice: ${res.email_result.email_error}`);
      } else {
        toast.success(`Granted Sub-Admin access to ${subAdminEmail.trim()}!`);
      }
      setSubAdminEmail('');
      setSubAdminName('');
      setAddAdminOpen(false);
      await loadTabData('admins');
    } catch (err: any) {
      toast.error(err?.message || 'Failed adding sub-admin.');
    } finally {
      setAddingSubAdmin(false);
    }
  };

  const handleToggleSubAdminStatus = async (admin: PlatformAdminRow) => {
    const nextStatus = admin.status === 'active' ? 'revoked' : 'active';
    try {
      await updateSubAdmin(admin.id, { status: nextStatus });
      toast.success(`Set ${admin.email} status to ${nextStatus}.`);
      await loadTabData('admins');
    } catch (err: any) {
      toast.error(err?.message || 'Unable to update admin status.');
    }
  };

  const filteredRequests = useMemo(() => {
    if (reqFilter === 'all') return requests;
    return requests.filter((r) => r.status === reqFilter);
  }, [requests, reqFilter]);

  const filteredOrgs = useMemo(() => {
    const q = orgSearch.trim().toLowerCase();
    return orgs.filter((o) => {
      if (orgStatusFilter !== 'all' && o.status !== orgStatusFilter) return false;
      if (!q) return true;
      return (
        o.name.toLowerCase().includes(q) ||
        (o.owner_email || '').toLowerCase().includes(q) ||
        (o.join_code || '').toLowerCase().includes(q) ||
        (o.city_branch || '').toLowerCase().includes(q)
      );
    });
  }, [orgs, orgSearch, orgStatusFilter]);

  // ─── Gate Screens ──────────────────────────────────────────────────────────

  if (gateState === 'loading') {
    return (
      <div className="w-screen h-screen bg-[#09090b] text-zinc-200 flex flex-col items-center justify-center gap-3">
        <div className="w-8 h-8 border-2 border-rose-500/30 border-t-rose-500 rounded-full animate-spin" />
        <p className="text-xs text-zinc-400">Verifying Platform Super Admin Credentials...</p>
      </div>
    );
  }

  if (gateState === 'unauthenticated') {
    return (
      <div className="w-screen h-screen bg-[#09090b] text-zinc-100 flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl bg-[#111216] border border-white/10 p-8 shadow-2xl space-y-5">
          <div className="text-center space-y-2">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-rose-500/10 border border-rose-500/30 flex items-center justify-center text-rose-400">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <h1 className="text-xl font-bold text-white">Super Admin — Gmail Authentication</h1>
            <p className="text-xs text-zinc-400">
              Sign in with your authorized Root Admin or Platform Sub-Admin Gmail account.
            </p>
          </div>

          <button
            type="button"
            disabled={authSubmitting}
            onClick={handleGoogleLogin}
            className="w-full py-2.5 px-4 rounded-xl bg-white text-black hover:bg-zinc-200 font-bold text-xs flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
          >
            <Globe className="w-4 h-4 text-blue-600" />
            Continue with Google Account
          </button>

          <div className="relative flex items-center justify-center my-2">
            <div className="w-full border-t border-white/10" />
            <span className="bg-[#111216] px-2 text-[10px] uppercase font-bold text-zinc-500">
              or email & password
            </span>
          </div>

          <form onSubmit={handlePasswordLogin} className="space-y-3">
            <input
              type="email"
              required
              value={authEmailInput}
              onChange={(e) => setAuthEmailInput(e.target.value)}
              placeholder="admin@gmail.com"
              className="w-full bg-[#09090b] border border-white/10 rounded-xl px-3.5 py-2.5 text-xs text-white placeholder-zinc-600 focus:outline-none focus:border-rose-500"
            />
            <input
              type="password"
              required
              value={authPasswordInput}
              onChange={(e) => setAuthPasswordInput(e.target.value)}
              placeholder="Password"
              className="w-full bg-[#09090b] border border-white/10 rounded-xl px-3.5 py-2.5 text-xs text-white placeholder-zinc-600 focus:outline-none focus:border-rose-500"
            />
            <button
              type="submit"
              disabled={authSubmitting}
              className="w-full py-2.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-semibold text-xs disabled:opacity-50"
            >
              {authSubmitting ? 'Authenticating...' : 'Sign In'}
            </button>
          </form>

          <button
            type="button"
            onClick={() => {
              window.history.pushState({}, '', '/');
              window.location.reload();
            }}
            className="w-full text-center text-xs text-zinc-500 hover:text-zinc-300"
          >
            Back to Landing Page
          </button>
        </div>
      </div>
    );
  }

  if (gateState === 'forbidden') {
    return (
      <div className="w-screen h-screen bg-[#09090b] text-zinc-100 flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl bg-[#111216] border border-rose-500/30 p-8 shadow-2xl text-center space-y-5">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-rose-500/10 border border-rose-500/30 flex items-center justify-center text-rose-400">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <div className="space-y-2">
            <h1 className="text-xl font-bold text-white">Access Denied</h1>
            <p className="text-xs text-rose-300 leading-relaxed">{forbiddenMessage}</p>
            {userEmail && (
              <p className="text-[11px] text-zinc-400">
                Signed in as <strong className="text-white">{userEmail}</strong>
              </p>
            )}
          </div>
          <div className="flex flex-col gap-2.5">
            <button
              type="button"
              onClick={async () => {
                await signOut();
                setGateState('unauthenticated');
              }}
              className="w-full py-2.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-2"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out & Switch Gmail
            </button>
            <button
              type="button"
              onClick={() => {
                window.history.pushState({}, '', '/');
                window.location.reload();
              }}
              className="w-full py-2 text-xs text-zinc-400 hover:text-white"
            >
              Return Home
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ─── Authenticated Tier-1 Orchestration Console ───────────────────────────

  const navItems: Array<{ id: AdminTab; label: string; icon: React.ReactNode; badge?: number }> = [
    { id: 'overview', label: 'Platform Overview', icon: <Activity className="w-4 h-4" /> },
    {
      id: 'requests',
      label: 'Workspace Requests',
      icon: <ClipboardList className="w-4 h-4" />,
      badge: overview?.pending_requests || 0,
    },
    { id: 'organizations', label: 'Organizations & Quotas', icon: <Building2 className="w-4 h-4" /> },
    { id: 'students', label: 'Global Student Directory', icon: <Users className="w-4 h-4" /> },
    { id: 'admins', label: 'Platform Admins', icon: <Shield className="w-4 h-4" /> },
    { id: 'audit_logs', label: 'Audit Logs', icon: <KeyRound className="w-4 h-4" /> },
  ];

  return (
    <div className="w-screen h-screen bg-[#09090b] text-zinc-100 flex overflow-hidden">
      {/* Left Sidebar */}
      <aside className="w-64 shrink-0 bg-[#111216] border-r border-white/10 flex flex-col justify-between p-4">
        <div className="space-y-6">
          <div className="px-2">
            <div className="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-rose-400">
              <ShieldCheck className="w-4 h-4" />
              Tier-1 Orchestration
            </div>
            <h1 className="text-base font-bold text-white mt-1">Super Admin Console</h1>
            <p className="text-[11px] text-zinc-400 truncate mt-0.5">{me?.email}</p>
            <span
              className={`inline-block mt-1.5 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border ${
                me?.is_root_admin
                  ? 'bg-amber-500/15 border-amber-500/30 text-amber-300'
                  : 'bg-sky-500/15 border-sky-500/30 text-sky-300'
              }`}
            >
              {me?.is_root_admin ? 'Root Admin' : 'Sub-Admin'}
            </span>
          </div>

          <nav className="space-y-1">
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-rose-600/15 text-rose-300 border border-rose-500/30'
                      : 'text-zinc-400 hover:text-white hover:bg-white/5 border border-transparent'
                  }`}
                >
                  <span className="flex items-center gap-2.5 truncate">
                    {item.icon}
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.badge !== undefined && item.badge > 0 && (
                    <span className="px-2 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-bold">
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="space-y-2">
          <button
            type="button"
            onClick={openInspectPicker}
            className="w-full py-2 px-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-zinc-200"
          >
            Inspect Org →
          </button>
          <button
            type="button"
            onClick={async () => {
              await signOut();
              window.history.pushState({}, '', '/');
              window.location.reload();
            }}
            className="w-full py-2 px-3 rounded-xl bg-transparent hover:bg-white/5 text-xs text-zinc-400 inline-flex items-center justify-center gap-1.5"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Sign Out & Exit
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 overflow-y-auto p-6 md:p-8">
        <div className="max-w-7xl mx-auto space-y-6">
          {/* 1. PLATFORM OVERVIEW */}
          {activeTab === 'overview' && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-xl font-bold text-white">Platform Overview</h2>
                  <p className="text-xs text-zinc-400">
                    Real-time multi-tenant coaching center telemetry from Supabase.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => loadTabData('overview')}
                  disabled={loadingData}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs text-zinc-200 disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingData ? 'animate-spin' : ''}`} />
                  Refresh
                </button>
              </div>

              {overview && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    <div className="bg-[#111216] border border-white/10 rounded-2xl p-5">
                      <p className="text-[11px] uppercase tracking-wider text-zinc-500 font-semibold">
                        Organizations
                      </p>
                      <p className="text-3xl font-bold text-white mt-1.5 font-mono">
                        {overview.active_organizations}{' '}
                        <span className="text-sm font-normal text-zinc-400">active</span>
                      </p>
                      <p className="text-[11px] text-zinc-400 mt-1">
                        {overview.suspended_organizations} suspended · {overview.total_organizations} total
                      </p>
                    </div>

                    <div
                      onClick={() => setActiveTab('requests')}
                      className="bg-[#111216] border border-white/10 hover:border-amber-500/40 rounded-2xl p-5 cursor-pointer transition-colors"
                    >
                      <p className="text-[11px] uppercase tracking-wider text-zinc-500 font-semibold">
                        Pending Workspace Requests
                      </p>
                      <p className="text-3xl font-bold text-amber-400 mt-1.5 font-mono">
                        {overview.pending_requests}
                      </p>
                      <p className="text-[11px] text-zinc-400 mt-1">
                        Click to review & provision
                      </p>
                    </div>

                    <div className="bg-[#111216] border border-white/10 rounded-2xl p-5">
                      <p className="text-[11px] uppercase tracking-wider text-zinc-500 font-semibold">
                        Seat Allocation (Used / Total)
                      </p>
                      <p className="text-3xl font-bold text-emerald-400 mt-1.5 font-mono">
                        {overview.used_student_seats} / {overview.total_allocated_seats}
                      </p>
                      <p className="text-[11px] text-zinc-400 mt-1">
                        {overview.total_students_in_orgs} unique students enrolled
                      </p>
                    </div>

                    <div className="bg-[#111216] border border-white/10 rounded-2xl p-5">
                      <p className="text-[11px] uppercase tracking-wider text-zinc-500 font-semibold">
                        Platform Submissions
                      </p>
                      <p className="text-3xl font-bold text-white mt-1.5 font-mono">
                        {overview.total_submissions}
                      </p>
                      <p className="text-[11px] text-zinc-400 mt-1">
                        W: {overview.breakdown_submissions.writing} · S: {overview.breakdown_submissions.speaking} · Mocks: {overview.breakdown_submissions.exams} · Drills: {overview.breakdown_submissions.part_practice}
                      </p>
                    </div>

                    <div className="bg-[#111216] border border-white/10 rounded-2xl p-5">
                      <p className="text-[11px] uppercase tracking-wider text-zinc-500 font-semibold flex items-center gap-1.5">
                        <Cpu className="w-3.5 h-3.5 text-amber-400" />
                        Platform AI Credits
                      </p>
                      <p className="text-3xl font-bold text-amber-300 mt-1.5 font-mono">
                        {overview.used_ai_credits} / {overview.total_allocated_ai_credits}
                      </p>
                      <p className="text-[11px] text-zinc-400 mt-1">
                        Across all provisioned organizations
                      </p>
                    </div>
                  </div>

                  {/* Recent Audit Activity */}
                  <div className="bg-[#111216] border border-white/10 rounded-2xl p-5 space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                        Recent Orchestration Audit Trail
                      </h3>
                      <button
                        type="button"
                        onClick={() => setActiveTab('audit_logs')}
                        className="text-xs font-semibold text-rose-400 hover:text-rose-300"
                      >
                        View Full Log →
                      </button>
                    </div>
                    {overview.recent_audit_logs.length === 0 ? (
                      <p className="text-xs text-zinc-500 py-4">No audit events recorded yet.</p>
                    ) : (
                      <div className="divide-y divide-white/5">
                        {overview.recent_audit_logs.map((log) => (
                          <div key={log.id} className="py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                            <div>
                              <span className="px-2 py-0.5 rounded bg-white/5 border border-white/10 font-mono text-[10px] text-amber-300 mr-2">
                                {log.action}
                              </span>
                              <span className="text-zinc-200">{log.summary}</span>
                            </div>
                            <span className="text-[11px] text-zinc-500 font-mono">
                              {log.actor_email} · {new Date(log.created_at).toLocaleString()}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}
            </>
          )}

          {/* 2. WORKSPACE REQUESTS */}
          {activeTab === 'requests' && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-xl font-bold text-white">Enterprise Workspace Requests</h2>
                  <p className="text-xs text-zinc-400">
                    Review coaching centers applying via the Landing Page & activate their workspace quotas.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <div className="flex bg-[#111216] border border-white/10 rounded-xl p-1 text-xs">
                    {(['pending', 'approved', 'declined', 'all'] as const).map((f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => setReqFilter(f)}
                        className={`px-3 py-1 rounded-lg capitalize font-semibold ${
                          reqFilter === f ? 'bg-rose-600 text-white' : 'text-zinc-400 hover:text-white'
                        }`}
                      >
                        {f}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => loadTabData('requests')}
                    className="p-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10"
                  >
                    <RefreshCw className={`w-4 h-4 ${loadingData ? 'animate-spin' : ''}`} />
                  </button>
                </div>
              </div>

              <div className="bg-[#111216] border border-white/10 rounded-2xl overflow-hidden">
                {loadingData ? (
                  <div className="p-10 text-center text-xs text-zinc-400">Loading workspace requests...</div>
                ) : filteredRequests.length === 0 ? (
                  <div className="p-10 text-center text-xs text-zinc-500">
                    No {reqFilter === 'all' ? '' : reqFilter} provisioning requests found.
                  </div>
                ) : (
                  <div className="divide-y divide-white/5">
                    {filteredRequests.map((req) => (
                      <div key={req.id} className="p-5 flex flex-wrap items-start justify-between gap-4">
                        <div className="space-y-1.5 flex-1 min-w-[260px]">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h3 className="text-base font-bold text-white">{req.institute_name}</h3>
                            {req.city_branch && (
                              <span className="text-xs text-zinc-400">· {req.city_branch}</span>
                            )}
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                                req.status === 'pending'
                                  ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                                  : req.status === 'approved'
                                    ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                                    : 'bg-rose-500/15 text-rose-300 border border-rose-500/30'
                              }`}
                            >
                              {req.status}
                            </span>
                          </div>
                          <p className="text-xs text-zinc-300">
                            Owner: <strong className="text-white">{req.owner_name}</strong> ({req.owner_email})
                            {req.contact_phone ? ` · ${req.contact_phone}` : ''}
                          </p>
                          <p className="text-xs text-zinc-400">
                            Requested: <strong className="text-white">{req.requested_seats} seats</strong> · Plan:{' '}
                            <span className="uppercase">{req.requested_plan}</span>
                            {Array.isArray(req.partner_emails) && req.partner_emails.length > 0 && (
                              <> · Partners: <span className="text-zinc-200">{req.partner_emails.join(', ')}</span></>
                            )}
                          </p>
                          {req.request_note && (
                            <p className="text-xs text-zinc-300 bg-[#09090b] border border-white/10 rounded-lg px-3 py-2 max-w-2xl">
                              "{req.request_note}"
                            </p>
                          )}
                          <p className="text-[11px] text-zinc-500">
                            Submitted {new Date(req.created_at).toLocaleString()}
                            {req.reviewed_by_email ? ` · Reviewed by ${req.reviewed_by_email}` : ''}
                          </p>
                        </div>

                        {req.status === 'pending' && (
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => openApproveModal(req)}
                              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Approve & Provision
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setDecliningReq(req);
                                setDeclineNote('');
                              }}
                              className="px-3.5 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 text-xs font-semibold"
                            >
                              Decline
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}

          {/* 3. ORGANIZATIONS & QUOTAS */}
          {activeTab === 'organizations' && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-xl font-bold text-white">Organizations & Quotas</h2>
                  <p className="text-xs text-zinc-400">
                    Click any coaching workspace to customize seat quotas, suspend/reactivate access, or manage partners.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={orgSearch}
                      onChange={(e) => setOrgSearch(e.target.value)}
                      placeholder="Search orgs, owners, codes..."
                      className="bg-[#111216] border border-white/10 rounded-xl pl-9 pr-3 py-2 text-xs text-white placeholder-zinc-600 focus:outline-none focus:border-rose-500 w-56"
                    />
                  </div>
                  <select
                    value={orgStatusFilter}
                    onChange={(e) => setOrgStatusFilter(e.target.value as any)}
                    className="bg-[#111216] border border-white/10 rounded-xl px-3 py-2 text-xs text-white"
                  >
                    <option value="all">All Status</option>
                    <option value="active">Active</option>
                    <option value="suspended">Suspended</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => setCreateOrgOpen(true)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold"
                  >
                    <Plus className="w-4 h-4" />
                    Provision New Organization
                  </button>
                </div>
              </div>

              <div className="bg-[#111216] border border-white/10 rounded-2xl overflow-hidden">
                {loadingData ? (
                  <div className="p-10 text-center text-xs text-zinc-400">Loading organizations...</div>
                ) : filteredOrgs.length === 0 ? (
                  <div className="p-10 text-center text-xs text-zinc-500">No organizations match your filter.</div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="border-b border-white/10 text-[10px] uppercase tracking-wider text-zinc-500 bg-[#09090b]/50">
                          <th className="px-5 py-3">Organization</th>
                          <th className="px-5 py-3">Plan & Status</th>
                          <th className="px-5 py-3">Students</th>
                          <th className="px-5 py-3">Staff</th>
                          <th className="px-5 py-3">AI Credits</th>
                          <th className="px-5 py-3">Join Code</th>
                          <th className="px-5 py-3">Submissions</th>
                          <th className="px-5 py-3 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/5">
                        {filteredOrgs.map((org) => (
                          <tr
                            key={org.id}
                            onClick={() => openOrgDetails(org.id)}
                            className="hover:bg-white/5 cursor-pointer transition-colors"
                          >
                            <td className="px-5 py-3.5">
                              <p className="font-semibold text-white">{org.name}</p>
                              <p className="text-[11px] text-zinc-400">
                                {org.owner_email || '—'}{org.city_branch ? ` · ${org.city_branch}` : ''}
                              </p>
                            </td>
                            <td className="px-5 py-3.5">
                              <div className="flex items-center gap-1.5">
                                <span className="uppercase text-[10px] px-2 py-0.5 rounded bg-white/5 text-zinc-300">
                                  {org.plan_tier}
                                </span>
                                <span
                                  className={`uppercase text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                    org.status === 'suspended'
                                      ? 'bg-rose-500/15 text-rose-300 border border-rose-500/30'
                                      : 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                                  }`}
                                >
                                  {org.status}
                                </span>
                              </div>
                            </td>
                            <td className="px-5 py-3.5 font-mono text-zinc-200">
                              {org.student_count} / {org.max_students}
                            </td>
                            <td className="px-5 py-3.5 font-mono text-zinc-200">
                              {org.staff_count} / {org.max_staff}
                            </td>
                            <td className="px-5 py-3.5 font-mono text-amber-300">
                              {org.used_ai_credits} / {org.monthly_ai_credits}
                            </td>
                            <td className="px-5 py-3.5 font-mono text-zinc-300">
                              {org.join_code || '—'}
                            </td>
                            <td className="px-5 py-3.5 font-mono text-white">
                              {org.submission_count}
                            </td>
                            <td className="px-5 py-3.5 text-right">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  inspectOrganization(org.id);
                                }}
                                className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/15 border border-white/10 text-[11px] font-semibold text-zinc-200"
                              >
                                Inspect
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          )}

          {/* 4. GLOBAL STUDENT DIRECTORY */}
          {activeTab === 'students' && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-xl font-bold text-white">Global Student Directory</h2>
                  <p className="text-xs text-zinc-400">
                    Search active students across Supabase and assign/remove coaching workspace memberships.
                  </p>
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    loadTabData('students');
                  }}
                  className="flex items-center gap-2"
                >
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={studentQuery}
                      onChange={(e) => setStudentQuery(e.target.value)}
                      placeholder="Search by email or name..."
                      className="bg-[#111216] border border-white/10 rounded-xl pl-9 pr-3 py-2 text-xs text-white placeholder-zinc-600 w-64 focus:outline-none focus:border-rose-500"
                    />
                  </div>
                  <button
                    type="submit"
                    className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold"
                  >
                    Search
                  </button>
                </form>
              </div>

              <div className="bg-[#111216] border border-white/10 rounded-2xl overflow-hidden">
                {loadingData ? (
                  <div className="p-10 text-center text-xs text-zinc-400">Loading students...</div>
                ) : students.length === 0 ? (
                  <div className="p-10 text-center text-xs text-zinc-500">No matching students found.</div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="border-b border-white/10 text-[10px] uppercase tracking-wider text-zinc-500 bg-[#09090b]/50">
                          <th className="px-5 py-3">Student</th>
                          <th className="px-5 py-3">Workspaces</th>
                          <th className="px-5 py-3">Attempts</th>
                          <th className="px-5 py-3">Avg Band</th>
                          <th className="px-5 py-3">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/5">
                        {students.map((st) => (
                          <tr key={st.email} className="hover:bg-white/5">
                            <td className="px-5 py-3.5">
                              <p className="font-semibold text-white">{st.name}</p>
                              <p className="text-[11px] text-zinc-400">{st.email}</p>
                            </td>
                            <td className="px-5 py-3.5">
                              {st.workspaces.length === 0 ? (
                                <span className="text-zinc-500">Personal Only</span>
                              ) : (
                                <div className="flex flex-wrap gap-1">
                                  {st.workspaces.map((w) => (
                                    <span
                                      key={w.member_id}
                                      className="px-2 py-0.5 rounded-full bg-amber-500/10 border border-amber-500/20 text-[10px] text-amber-300"
                                    >
                                      {w.org_name}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </td>
                            <td className="px-5 py-3.5 font-mono text-zinc-200">{st.attempt_count}</td>
                            <td className="px-5 py-3.5 font-mono text-emerald-400">
                              {st.average_band != null ? st.average_band.toFixed(1) : '—'}
                            </td>
                            <td className="px-5 py-3.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setAssigningStudent(st);
                                  setAssignOrgId(orgs[0]?.id || '');
                                }}
                                className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-zinc-200 font-medium"
                              >
                                Assign / Manage Org
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          )}

          {/* 5. PLATFORM ADMINS */}
          {activeTab === 'admins' && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-xl font-bold text-white">Platform Admins</h2>
                  <p className="text-xs text-zinc-400">
                    {me?.is_root_admin
                      ? 'Root Admin can authorize or revoke Sub-Admin Gmails. Root Admin is locked against removal.'
                      : 'Viewing authorized Root and Sub-Admin accounts (only Root Admin can modify admins).'}
                  </p>
                </div>
                {me?.is_root_admin && (
                  <button
                    type="button"
                    onClick={() => setAddAdminOpen(true)}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold"
                  >
                    <UserPlus className="w-4 h-4" />
                    Add Sub-Admin Gmail
                  </button>
                )}
              </div>

              <div className="bg-[#111216] border border-white/10 rounded-2xl divide-y divide-white/5">
                {admins.map((ad) => {
                  const isRoot = ad.role === 'root_admin';
                  return (
                    <div key={ad.id} className="px-5 py-4 flex flex-wrap items-center justify-between gap-4 text-xs">
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-white">{ad.display_name || ad.email}</span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                              isRoot
                                ? 'bg-amber-500/20 border border-amber-500/40 text-amber-300'
                                : 'bg-sky-500/15 border border-sky-500/30 text-sky-300'
                            }`}
                          >
                            {isRoot ? 'ROOT ADMIN' : 'SUB-ADMIN'}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                              ad.status === 'active'
                                ? 'bg-emerald-500/15 text-emerald-300'
                                : 'bg-rose-500/15 text-rose-300'
                            }`}
                          >
                            {ad.status}
                          </span>
                        </div>
                        <p className="text-[11px] text-zinc-400">
                          {ad.email}
                          {ad.last_login_at ? ` · Last login ${new Date(ad.last_login_at).toLocaleString()}` : ''}
                        </p>
                      </div>

                      {me?.is_root_admin && !isRoot && (
                        <button
                          type="button"
                          onClick={() => handleToggleSubAdminStatus(ad)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                            ad.status === 'active'
                              ? 'bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300'
                              : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                          }`}
                        >
                          {ad.status === 'active' ? 'Revoke Access' : 'Reactivate'}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          )}

          {/* 6. AUDIT LOGS */}
          {activeTab === 'audit_logs' && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-xl font-bold text-white">Immutable Platform Audit Logs</h2>
                  <p className="text-xs text-zinc-400">
                    Every provisioning, quota update, suspension, admin grant, and student assignment event.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={auditActionFilter}
                    onChange={(e) => setAuditActionFilter(e.target.value)}
                    className="bg-[#111216] border border-white/10 rounded-xl px-3 py-2 text-xs text-white"
                  >
                    <option value="all">All Actions</option>
                    <option value="org_provisioned">org_provisioned</option>
                    <option value="request_approved">request_approved</option>
                    <option value="request_declined">request_declined</option>
                    <option value="org_quota_updated">org_quota_updated</option>
                    <option value="org_suspended">org_suspended</option>
                    <option value="org_reactivated">org_reactivated</option>
                    <option value="sub_admin_added">sub_admin_added</option>
                    <option value="sub_admin_revoked">sub_admin_revoked</option>
                    <option value="student_reassigned">student_reassigned</option>
                    <option value="partner_invited">partner_invited</option>
                    <option value="partner_revoked">partner_revoked</option>
                  </select>
                  <input
                    type="text"
                    value={auditQuery}
                    onChange={(e) => setAuditQuery(e.target.value)}
                    placeholder="Filter actor or summary..."
                    className="bg-[#111216] border border-white/10 rounded-xl px-3 py-2 text-xs text-white placeholder-zinc-600 w-52"
                  />
                  <button
                    type="button"
                    onClick={() => loadTabData('audit_logs')}
                    className="px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold"
                  >
                    Apply
                  </button>
                </div>
              </div>

              <div className="bg-[#111216] border border-white/10 rounded-2xl divide-y divide-white/5">
                {auditLogs.length === 0 ? (
                  <div className="p-8 text-center text-xs text-zinc-500">No matching audit log events.</div>
                ) : (
                  auditLogs.map((log) => (
                    <div key={log.id} className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="px-2 py-0.5 rounded bg-white/5 border border-white/10 font-mono text-[10px] text-amber-300">
                            {log.action}
                          </span>
                          <span className="text-zinc-200 font-medium">{log.summary}</span>
                        </div>
                        <p className="text-[11px] text-zinc-500 font-mono">
                          Actor: {log.actor_email} ({log.actor_role}) · Target: {log.target_type}:{log.target_id || '—'}
                        </p>
                      </div>
                      <span className="text-[11px] text-zinc-400 font-mono">
                        {new Date(log.created_at).toLocaleString()}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </>
          )}
        </div>
      </main>

      {/* ─── MODALS ─────────────────────────────────────────────────────────── */}

      {/* Approve & Provision Request Modal */}
      {approvingReq && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-[#111216] border border-white/10 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-white">Approve & Provision Workspace</h3>
              <button type="button" onClick={() => setApprovingReq(null)} className="text-zinc-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-zinc-400">
              Institute: <strong className="text-white">{approvingReq.institute_name}</strong> ({approvingReq.owner_email})
            </p>
            <form onSubmit={handleApproveRequest} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-zinc-400 mb-1">Max Students</label>
                  <input
                    type="number"
                    min="5"
                    max="10000"
                    value={approveForm.max_students}
                    onChange={(e) => setApproveForm((f) => ({ ...f, max_students: Number(e.target.value) }))}
                    className="w-full bg-[#09090b] border border-white/10 rounded-xl px-3 py-2 text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-zinc-400 mb-1">Max Staff</label>
                  <input
                    type="number"
                    min="1"
                    max="500"
                    value={approveForm.max_staff}
                    onChange={(e) => setApproveForm((f) => ({ ...f, max_staff: Number(e.target.value) }))}
                    className="w-full bg-[#09090b] border border-white/10 rounded-xl px-3 py-2 text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-zinc-400 mb-1">Monthly AI Credits</label>
                  <input
                    type="number"
                    min="50"
                    value={approveForm.monthly_ai_credits}
                    onChange={(e) => setApproveForm((f) => ({ ...f, monthly_ai_credits: Number(e.target.value) }))}
                    className="w-full bg-[#09090b] border border-white/10 rounded-xl px-3 py-2 text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-zinc-400 mb-1">Plan Tier</label>
                  <select
                    value={approveForm.plan_tier}
                    onChange={(e) => setApproveForm((f) => ({ ...f, plan_tier: e.target.value as any }))}
                    className="w-full bg-[#09090b] border border-white/10 rounded-xl px-3 py-2 text-white"
                  >
                    <option value="starter">Starter</option>
                    <option value="growth">Growth</option>
                    <option value="enterprise">Enterprise</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-zinc-400 mb-1">Initial Batch Name</label>
                <input
                  type="text"
                  value={approveForm.initial_batch_name}
                  onChange={(e) => setApproveForm((f) => ({ ...f, initial_batch_name: e.target.value }))}
                  className="w-full bg-[#09090b] border border-white/10 rounded-xl px-3 py-2 text-white"
                />
              </div>
              <div>
                <label className="block text-zinc-400 mb-1">Reviewer Note (optional)</label>
                <input
                  type="text"
                  value={approveForm.reviewer_note}
                  onChange={(e) => setApproveForm((f) => ({ ...f, reviewer_note: e.target.value }))}
                  className="w-full bg-[#09090b] border border-white/10 rounded-xl px-3 py-2 text-white"
                />
              </div>
              <button
                type="submit"
                disabled={deciding}
                className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold disabled:opacity-50"
              >
                {deciding ? 'Provisioning...' : 'Approve & Send Gmail Activation'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Decline Modal */}
      {decliningReq && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-[#111216] border border-white/10 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-white">Decline Workspace Request</h3>
              <button type="button" onClick={() => setDecliningReq(null)} className="text-zinc-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleDeclineRequest} className="space-y-3 text-xs">
              <p className="text-zinc-400">
                Declining <strong className="text-white">{decliningReq.institute_name}</strong> ({decliningReq.owner_email}).
              </p>
              <textarea
                rows={3}
                value={declineNote}
                onChange={(e) => setDeclineNote(e.target.value)}
                placeholder="Reason for declining (sent to applicant)..."
                className="w-full bg-[#09090b] border border-white/10 rounded-xl p-3 text-white resize-none"
              />
              <button
                type="submit"
                disabled={deciding}
                className="w-full py-2.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold disabled:opacity-50"
              >
                {deciding ? 'Processing...' : 'Confirm Decline'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Manual Provision New Organization Modal */}
      {createOrgOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-2xl bg-[#111216] border border-white/10 p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-white">Provision New Organization</h3>
              <button type="button" onClick={() => setCreateOrgOpen(false)} className="text-zinc-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleManualCreateOrg} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-zinc-400 mb-1">Institute Name *</label>
                  <input
                    required
                    value={createOrgForm.name}
                    onChange={(e) => setCreateOrgForm((f) => ({ ...f, name: e.target.value }))}
                    className="w-full bg-[#09090b] border border-white/10 rounded-xl px-3 py-2 text-white"
                  />
                </div>
                <div>
                  <label className="block text-zinc-400 mb-1">City / Branch</label>
                  <input
                    value={createOrgForm.city_branch}
                    onChange={(e) => setCreateOrgForm((f) => ({ ...f, city_branch: e.target.value }))}
                    className="w-full bg-[#09090b] border border-white/10 rounded-xl px-3 py-2 text-white"
                  />
                </div>
                <div>
                  <label className="block text-zinc-400 mb-1">Owner Gmail *</label>
                  <input
                    type="email"
                    required
                    value={createOrgForm.owner_email}
                    onChange={(e) => setCreateOrgForm((f) => ({ ...f, owner_email: e.target.value }))}
                    className="w-full bg-[#09090b] border border-white/10 rounded-xl px-3 py-2 text-white"
                  />
                </div>
                <div>
                  <label className="block text-zinc-400 mb-1">Owner Name</label>
                  <input
                    value={createOrgForm.owner_name}
                    onChange={(e) => setCreateOrgForm((f) => ({ ...f, owner_name: e.target.value }))}
                    className="w-full bg-[#09090b] border border-white/10 rounded-xl px-3 py-2 text-white"
                  />
                </div>
                <div>
                  <label className="block text-zinc-400 mb-1">Max Students</label>
                  <input
                    type="number"
                    min="5"
                    value={createOrgForm.max_students}
                    onChange={(e) => setCreateOrgForm((f) => ({ ...f, max_students: Number(e.target.value) }))}
                    className="w-full bg-[#09090b] border border-white/10 rounded-xl px-3 py-2 text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-zinc-400 mb-1">Max Staff</label>
                  <input
                    type="number"
                    min="1"
                    value={createOrgForm.max_staff}
                    onChange={(e) => setCreateOrgForm((f) => ({ ...f, max_staff: Number(e.target.value) }))}
                    className="w-full bg-[#09090b] border border-white/10 rounded-xl px-3 py-2 text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-zinc-400 mb-1">Monthly AI Credits</label>
                  <input
                    type="number"
                    min="50"
                    value={createOrgForm.monthly_ai_credits}
                    onChange={(e) => setCreateOrgForm((f) => ({ ...f, monthly_ai_credits: Number(e.target.value) }))}
                    className="w-full bg-[#09090b] border border-white/10 rounded-xl px-3 py-2 text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-zinc-400 mb-1">Plan Tier</label>
                  <select
                    value={createOrgForm.plan_tier}
                    onChange={(e) => setCreateOrgForm((f) => ({ ...f, plan_tier: e.target.value as any }))}
                    className="w-full bg-[#09090b] border border-white/10 rounded-xl px-3 py-2 text-white"
                  >
                    <option value="starter">Starter</option>
                    <option value="growth">Growth</option>
                    <option value="enterprise">Enterprise</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-zinc-400 mb-1">Partner Gmails (optional, comma-separated)</label>
                <input
                  value={createOrgForm.partner_emails}
                  onChange={(e) => setCreateOrgForm((f) => ({ ...f, partner_emails: e.target.value }))}
                  placeholder="partner@gmail.com"
                  className="w-full bg-[#09090b] border border-white/10 rounded-xl px-3 py-2 text-white"
                />
              </div>
              <button
                type="submit"
                disabled={creatingOrg}
                className="w-full py-2.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold disabled:opacity-50"
              >
                {creatingOrg ? 'Provisioning...' : 'Create & Notify Owner'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Org Control Drawer / Modal */}
      {(selectedOrgDetails || loadingOrgDetails) && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-4xl max-h-[90vh] rounded-2xl bg-[#111216] border border-white/10 flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-white/10 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-white">
                  {selectedOrgDetails?.organization.name || 'Loading Organization...'}
                </h3>
                {selectedOrgDetails && (
                  <p className="text-xs text-zinc-400">
                    Join Code: <code className="text-amber-300 font-mono">{selectedOrgDetails.organization.join_code}</code> · Status:{' '}
                    <strong className={selectedOrgDetails.organization.status === 'suspended' ? 'text-rose-400' : 'text-emerald-400'}>
                      {selectedOrgDetails.organization.status}
                    </strong>
                  </p>
                )}
              </div>
              <button type="button" onClick={() => setSelectedOrgDetails(null)} className="text-zinc-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-6 text-xs">
              {loadingOrgDetails || !selectedOrgDetails ? (
                <div className="py-10 text-center text-zinc-400">Loading workspace telemetry...</div>
              ) : (
                <>
                  {/* Quotas + Suspension */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                    <form onSubmit={handleSaveOrgQuotas} className="p-4 rounded-xl bg-[#09090b] border border-white/10 space-y-3">
                      <h4 className="font-bold uppercase tracking-wider text-zinc-400">Entitlements & Quotas</h4>
                      <div className="grid grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-zinc-500 mb-1">Max Students</label>
                          <input
                            type="number"
                            min="5"
                            value={quotaEdit.max_students}
                            onChange={(e) => setQuotaEdit((q) => ({ ...q, max_students: Number(e.target.value) }))}
                            className="w-full bg-[#111216] border border-white/10 rounded-lg px-2.5 py-1.5 text-white font-mono"
                          />
                        </div>
                        <div>
                          <label className="block text-zinc-500 mb-1">Max Staff</label>
                          <input
                            type="number"
                            min="1"
                            value={quotaEdit.max_staff}
                            onChange={(e) => setQuotaEdit((q) => ({ ...q, max_staff: Number(e.target.value) }))}
                            className="w-full bg-[#111216] border border-white/10 rounded-lg px-2.5 py-1.5 text-white font-mono"
                          />
                        </div>
                        <div>
                          <label className="block text-zinc-500 mb-1">Monthly AI Credits</label>
                          <input
                            type="number"
                            min="50"
                            value={quotaEdit.monthly_ai_credits}
                            onChange={(e) => setQuotaEdit((q) => ({ ...q, monthly_ai_credits: Number(e.target.value) }))}
                            className="w-full bg-[#111216] border border-white/10 rounded-lg px-2.5 py-1.5 text-white font-mono"
                          />
                        </div>
                        <div>
                          <label className="block text-zinc-500 mb-1">Plan Tier</label>
                          <select
                            value={quotaEdit.plan_tier}
                            onChange={(e) => setQuotaEdit((q) => ({ ...q, plan_tier: e.target.value as any }))}
                            className="w-full bg-[#111216] border border-white/10 rounded-lg px-2.5 py-1.5 text-white"
                          >
                            <option value="starter">Starter</option>
                            <option value="growth">Growth</option>
                            <option value="enterprise">Enterprise</option>
                          </select>
                        </div>
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="submit"
                          disabled={savingOrgChange}
                          className="flex-1 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-semibold"
                        >
                          Save Quotas
                        </button>
                        <button
                          type="button"
                          disabled={savingOrgChange}
                          onClick={handleRegenerateOrgCode}
                          className="px-3 py-2 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-zinc-200"
                        >
                          Rotate Join Code
                        </button>
                      </div>
                    </form>

                    <div className="p-4 rounded-xl bg-[#09090b] border border-white/10 space-y-3 flex flex-col justify-between">
                      <div className="space-y-2">
                        <h4 className="font-bold uppercase tracking-wider text-zinc-400">Lifecycle Enforcement</h4>
                        <input
                          type="text"
                          value={suspendReasonInput}
                          onChange={(e) => setSuspendReasonInput(e.target.value)}
                          placeholder="Suspension reason (e.g. Unpaid invoice / policy hold)"
                          className="w-full bg-[#111216] border border-white/10 rounded-lg px-3 py-2 text-white"
                        />
                        <p className="text-[11px] text-zinc-500">
                          Suspending locks /org-space and blocks new student invites immediately.
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={savingOrgChange}
                        onClick={handleToggleSuspendOrg}
                        className={`w-full py-2.5 rounded-lg font-bold ${
                          selectedOrgDetails.organization.status === 'suspended'
                            ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                            : 'bg-rose-600/20 hover:bg-rose-600/30 border border-rose-500/40 text-rose-300'
                        }`}
                      >
                        {selectedOrgDetails.organization.status === 'suspended'
                          ? 'Reactivate Organization'
                          : 'Suspend Organization'}
                      </button>
                    </div>
                  </div>

                  {/* Partners & Teachers */}
                  <div className="p-4 rounded-xl bg-[#09090b] border border-white/10 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <h4 className="font-bold uppercase tracking-wider text-zinc-400">
                        Partners & Teachers ({selectedOrgDetails.staff.length})
                      </h4>
                      <form onSubmit={handleAddOrgStaffFromAdmin} className="flex items-center gap-2">
                        <input
                          type="email"
                          required
                          value={newOrgStaffEmail}
                          onChange={(e) => setNewOrgStaffEmail(e.target.value)}
                          placeholder="partner@gmail.com"
                          className="bg-[#111216] border border-white/10 rounded-lg px-2.5 py-1.5 text-white w-48"
                        />
                        <select
                          value={newOrgStaffRole}
                          onChange={(e) => setNewOrgStaffRole(e.target.value as any)}
                          className="bg-[#111216] border border-white/10 rounded-lg px-2 py-1.5 text-white"
                        >
                          <option value="owner">Owner/Partner</option>
                          <option value="teacher">Teacher</option>
                        </select>
                        <button
                          type="submit"
                          disabled={savingOrgChange}
                          className="px-3 py-1.5 rounded-lg bg-white text-black font-semibold"
                        >
                          Add Staff
                        </button>
                      </form>
                    </div>

                    <div className="divide-y divide-white/5">
                      {selectedOrgDetails.staff.map((st) => (
                        <div key={st.id} className="py-2.5 flex items-center justify-between gap-2">
                          <div>
                            <span className="font-semibold text-white mr-2">{st.email}</span>
                            <span className="px-2 py-0.5 rounded bg-white/5 text-[10px] uppercase text-amber-300">
                              {st.role}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleRevokeOrgStaffFromAdmin(st.id)}
                            className="text-rose-400 hover:text-rose-300 text-[11px] font-semibold"
                          >
                            Revoke
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Batches & Joined Students Summary */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="p-4 rounded-xl bg-[#09090b] border border-white/10 space-y-2">
                      <h4 className="font-bold uppercase tracking-wider text-zinc-400">
                        Batches ({selectedOrgDetails.batches.length})
                      </h4>
                      {selectedOrgDetails.batches.map((b) => (
                        <div key={b.id} className="flex justify-between text-zinc-300 py-1">
                          <span>{b.name}</span>
                          <span className="font-mono text-emerald-400">Target {b.target_band}</span>
                        </div>
                      ))}
                    </div>

                    <div className="p-4 rounded-xl bg-[#09090b] border border-white/10 space-y-2">
                      <h4 className="font-bold uppercase tracking-wider text-zinc-400">
                        Enrolled Students ({selectedOrgDetails.students.length})
                      </h4>
                      <div className="max-h-36 overflow-y-auto space-y-1">
                        {selectedOrgDetails.students.length === 0 ? (
                          <p className="text-zinc-500">No active students joined yet.</p>
                        ) : (
                          selectedOrgDetails.students.map((st) => (
                            <div key={st.id} className="flex justify-between text-zinc-300 py-0.5">
                              <span className="truncate">{st.email}</span>
                              <span className="text-zinc-500 shrink-0">{st.batch_name}</span>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Assign Student to Workspace Modal */}
      {assigningStudent && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-[#111216] border border-white/10 p-6 space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-white">Manage Student Workspaces</h3>
              <button type="button" onClick={() => setAssigningStudent(null)} className="text-zinc-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-zinc-400">
              Student: <strong className="text-white">{assigningStudent.email}</strong>
            </p>

            {assigningStudent.workspaces.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-[10px] uppercase tracking-wider text-zinc-500 font-bold">
                  Current Workspaces
                </p>
                {assigningStudent.workspaces.map((w) => (
                  <div key={w.member_id} className="flex items-center justify-between p-2.5 rounded-lg bg-[#09090b] border border-white/10">
                    <span className="text-white font-semibold">{w.org_name}</span>
                    <button
                      type="button"
                      onClick={() => handleRemoveStudentFromOrg(assigningStudent.email, w.org_id)}
                      className="text-rose-400 hover:text-rose-300 font-semibold"
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            )}

            <form onSubmit={handleAssignStudent} className="space-y-3 pt-2 border-t border-white/10">
              <label className="block text-zinc-400">Assign to Coaching Organization</label>
              <select
                value={assignOrgId}
                onChange={(e) => setAssignOrgId(e.target.value)}
                className="w-full bg-[#09090b] border border-white/10 rounded-xl px-3 py-2 text-white"
              >
                {orgs.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name} ({o.student_count}/{o.max_students})
                  </option>
                ))}
              </select>
              <button
                type="submit"
                disabled={assignLoading || !assignOrgId}
                className="w-full py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold disabled:opacity-50"
              >
                {assignLoading ? 'Assigning...' : 'Assign to Organization'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Select Organization to Inspect Modal */}
      {inspectPickerOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-2xl bg-[#111216] border border-white/10 p-6 space-y-4 text-xs max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Building2 className="w-4 h-4 text-rose-400" />
                <h3 className="text-base font-bold text-white">Select Organization to Inspect</h3>
              </div>
              <button
                type="button"
                onClick={() => setInspectPickerOpen(false)}
                className="text-zinc-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                autoFocus
                value={inspectSearch}
                onChange={(e) => setInspectSearch(e.target.value)}
                placeholder="Search organization name, branch, or owner..."
                className="w-full bg-[#09090b] border border-white/10 rounded-xl pl-9 pr-3 py-2 text-white placeholder-zinc-600 focus:outline-none focus:border-rose-500"
              />
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-white/5 border border-white/10 rounded-xl bg-[#09090b]">
              {loadingInspectOrgs ? (
                <div className="p-8 text-center text-zinc-400">Loading organizations...</div>
              ) : (
                orgs
                  .filter((o) => {
                    const q = inspectSearch.trim().toLowerCase();
                    if (!q) return true;
                    return (
                      o.name.toLowerCase().includes(q) ||
                      (o.city_branch || '').toLowerCase().includes(q) ||
                      (o.owner_email || '').toLowerCase().includes(q)
                    );
                  })
                  .map((o) => (
                    <button
                      key={o.id}
                      type="button"
                      onClick={() => inspectOrganization(o.id)}
                      className="w-full text-left px-4 py-3 hover:bg-white/5 flex items-center justify-between gap-3 transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-white truncate">{o.name}</span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                              o.status === 'suspended'
                                ? 'bg-rose-500/15 text-rose-300 border border-rose-500/30'
                                : 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                            }`}
                          >
                            {o.status}
                          </span>
                        </div>
                        <p className="text-[11px] text-zinc-400 truncate mt-0.5">
                          {o.city_branch || o.owner_email || 'Coaching Center'}
                        </p>
                      </div>
                      <span className="shrink-0 font-mono text-[11px] text-zinc-300 bg-white/5 px-2.5 py-1 rounded-lg">
                        {o.student_count} students →
                      </span>
                    </button>
                  ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Add Sub-Admin Modal */}
      {addAdminOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-[#111216] border border-white/10 p-6 space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-white">Authorize Sub-Admin Gmail</h3>
              <button type="button" onClick={() => setAddAdminOpen(false)} className="text-zinc-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleAddSubAdmin} className="space-y-3">
              <div>
                <label className="block text-zinc-400 mb-1">Gmail Address *</label>
                <input
                  type="email"
                  required
                  value={subAdminEmail}
                  onChange={(e) => setSubAdminEmail(e.target.value)}
                  placeholder="ops.admin@gmail.com"
                  className="w-full bg-[#09090b] border border-white/10 rounded-xl px-3 py-2 text-white"
                />
              </div>
              <div>
                <label className="block text-zinc-400 mb-1">Display Name</label>
                <input
                  value={subAdminName}
                  onChange={(e) => setSubAdminName(e.target.value)}
                  placeholder="Operations Lead"
                  className="w-full bg-[#09090b] border border-white/10 rounded-xl px-3 py-2 text-white"
                />
              </div>
              <button
                type="submit"
                disabled={addingSubAdmin}
                className="w-full py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold disabled:opacity-50"
              >
                {addingSubAdmin ? 'Granting Access...' : 'Grant Sub-Admin Access'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default SuperAdminView;
