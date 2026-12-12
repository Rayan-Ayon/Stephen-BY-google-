import React, { useEffect, useState } from 'react';
import {
  LayoutDashboard,
  Users,
  FileCheck2,
  BookOpen,
  ArrowLeft,
  AlertTriangle,
  Building2,
  RefreshCw,
  LogIn,
  ChevronRight,
  GraduationCap,
  ShieldAlert,
  UserCog,
  LogOut,
  Clock,
  Cpu,
} from 'lucide-react';
import {
  getActiveStaffOrgId,
  getMyProvisioningRequests,
  getOrgOverview,
  MyProvisioningRequestStatus,
  OrgApiError,
  OrgOverviewResponse,
  setActiveStaffOrgId,
} from '../services/orgService';
import { supabase } from '../supabaseClient';
import { BatchRosterView } from './enterprise/org/BatchRosterView';
import { UnifiedEvaluationStudio } from './enterprise/org/UnifiedEvaluationStudio';
import { InstituteKnowledgeBase } from './enterprise/curriculum/InstituteKnowledgeBase';
import { TeamPartnersView } from './enterprise/org/TeamPartnersView';

export type OrgSubView =
  | 'overview_main'
  | 'batch_roster'
  | 'evaluation_studio'
  | 'team_partners'
  | 'vector_repos'
  // legacy aliases supported safely
  | 'overview'
  | 'evaluations';

interface OrgSpaceViewProps {
  onExit: () => void;
  initialSubView?: string;
}

type ValidOrgTab =
  | 'overview_main'
  | 'batch_roster'
  | 'evaluation_studio'
  | 'team_partners'
  | 'vector_repos';

const normalizeSubView = (raw?: string): ValidOrgTab => {
  if (raw === 'batch_roster') return 'batch_roster';
  if (raw === 'evaluation_studio' || raw === 'evaluations') return 'evaluation_studio';
  if (raw === 'team_partners') return 'team_partners';
  if (raw === 'vector_repos') return 'vector_repos';
  return 'overview_main';
};

export const OrgSpaceView: React.FC<OrgSpaceViewProps> = ({
  onExit,
  initialSubView,
}) => {
  const [currentSubView, setCurrentSubView] = useState<ValidOrgTab>(() =>
    normalizeSubView(initialSubView)
  );
  const [selectedSubmissionId, setSelectedSubmissionId] = useState<string | null>(null);

  const [gateState, setGateState] = useState<
    'loading' | 'unauthenticated' | 'no_org_access' | 'suspended' | 'ready' | 'error'
  >('loading');
  const [gateError, setGateError] = useState<string>('');
  const [suspendedReason, setSuspendedReason] = useState<string>('');
  const [suspendedOrgName, setSuspendedOrgName] = useState<string>('');
  const [currentEmail, setCurrentEmail] = useState<string>('');
  const [myRequests, setMyRequests] = useState<MyProvisioningRequestStatus[]>([]);
  const [overview, setOverview] = useState<OrgOverviewResponse | null>(null);

  const loadOverview = async () => {
    setGateState((prev) => (prev === 'ready' ? 'ready' : 'loading'));
    try {
      const { data: sessData } = await supabase.auth.getSession();
      setCurrentEmail(sessData.session?.user?.email || '');

      const data = await getOrgOverview();
      setOverview(data);
      if (data.organization?.id) {
        setActiveStaffOrgId(data.organization.id);
      }
      setGateState('ready');
    } catch (err: any) {
      if (err instanceof OrgApiError) {
        if (err.status === 401) {
          setGateState('unauthenticated');
          return;
        }
        if (err.status === 403 && err.code === 'ORG_SUSPENDED') {
          setSuspendedReason(err.reason || err.message || 'Suspended by Platform Super Admin.');
          setSuspendedOrgName(err.organizationName || 'Coaching Workspace');
          setGateState('suspended');
          return;
        }
        if (err.status === 403 || err.code === 'NO_ORG_ACCESS') {
          try {
            const reqRes = await getMyProvisioningRequests();
            setMyRequests(reqRes.requests || []);
          } catch {
            setMyRequests([]);
          }
          setGateState('no_org_access');
          return;
        }
      }
      setGateError(err?.message || 'Failed to load Coaching Command Center.');
      setGateState('error');
    }
  };

  useEffect(() => {
    try {
      const urlOrgId = new URLSearchParams(window.location.search).get('org_id')?.trim();
      if (urlOrgId) {
        setActiveStaffOrgId(urlOrgId);
      }
    } catch {}
    loadOverview();
  }, []);

  const handleSwitchGmailAccount = async () => {
    setActiveStaffOrgId(null);
    await supabase.auth.signOut();
    window.history.pushState({}, '', '/institution/login');
    window.location.reload();
  };

  const handleOrgSwitch = async (nextOrgId: string) => {
    setActiveStaffOrgId(nextOrgId);
    try {
      const url = new URL(window.location.href);
      if (url.searchParams.has('org_id')) {
        url.searchParams.set('org_id', nextOrgId);
        window.history.replaceState({}, '', url.pathname + url.search);
      }
    } catch {}
    await loadOverview();
  };

  if (gateState === 'loading') {
    return (
      <div className="w-full h-full bg-[#09090b] text-zinc-200 flex flex-col items-center justify-center gap-3">
        <div className="w-8 h-8 border-2 border-rose-500/30 border-t-rose-500 rounded-full animate-spin" />
        <p className="text-xs text-zinc-400">Verifying Enterprise Workspace Entitlements...</p>
      </div>
    );
  }

  if (gateState === 'unauthenticated') {
    return (
      <div className="w-full h-full bg-[#09090b] text-zinc-100 flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl bg-[#111216] border border-white/10 p-7 text-center space-y-4">
          <LogIn className="w-8 h-8 text-rose-400 mx-auto" />
          <h2 className="text-lg font-bold text-white">Faculty Sign-In Required</h2>
          <p className="text-xs text-zinc-400">
            Please sign in with your verified Gmail account to access your provisioned coaching workspace.
          </p>
          <div className="flex items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => {
                window.history.pushState({}, '', '/institution/login');
                window.location.reload();
              }}
              className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold"
            >
              Go to Faculty Login
            </button>
            <button
              type="button"
              onClick={onExit}
              className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-zinc-300 text-xs font-medium"
            >
              Back to Student App
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (gateState === 'suspended') {
    return (
      <div className="w-full h-full bg-[#09090b] text-zinc-100 flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl bg-[#111216] border border-rose-500/30 p-8 shadow-2xl space-y-5 text-center">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-rose-500/10 border border-rose-500/30 flex items-center justify-center text-rose-400">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <div className="space-y-2">
            <span className="inline-block px-2.5 py-0.5 rounded-full bg-rose-500/15 text-rose-300 text-[10px] font-bold uppercase tracking-wider">
              Workspace Suspended
            </span>
            <h1 className="text-xl font-bold text-white">{suspendedOrgName}</h1>
            <p className="text-xs text-zinc-300 bg-[#09090b] border border-white/10 rounded-xl p-3">
              <strong className="text-rose-400 mr-1">Reason:</strong>
              {suspendedReason}
            </p>
          </div>
          <div className="flex flex-col gap-2.5">
            <button
              type="button"
              onClick={handleSwitchGmailAccount}
              className="w-full py-2.5 px-4 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-semibold inline-flex items-center justify-center gap-2"
            >
              <LogOut className="w-3.5 h-3.5" />
              Switch Gmail Account
            </button>
            <button
              type="button"
              onClick={onExit}
              className="w-full text-center text-xs text-zinc-500 hover:text-zinc-300 py-1"
            >
              Return to Student App
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (gateState === 'no_org_access') {
    return (
      <div className="w-full h-full bg-[#09090b] text-zinc-100 flex items-center justify-center p-6 overflow-y-auto">
        <div className="max-w-lg w-full rounded-2xl bg-[#111216] border border-white/10 p-8 shadow-2xl space-y-6">
          <div className="space-y-2 text-center">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400">
              <Building2 className="w-6 h-6" />
            </div>
            <h1 className="text-xl font-bold text-white">
              No Enterprise Workspace Linked{currentEmail ? ` to ${currentEmail}` : ''}
            </h1>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Coaching center workspaces require approval from Platform Super Admin or an active Partner/Teacher invite from your institute owner.
            </p>
          </div>

          {myRequests.length > 0 && (
            <div className="space-y-2">
              <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                Your Provisioning Requests
              </p>
              {myRequests.map((req) => (
                <div
                  key={req.id}
                  className="p-3.5 rounded-xl bg-[#09090b] border border-white/10 flex items-start justify-between gap-3 text-xs"
                >
                  <div>
                    <p className="font-semibold text-white">{req.institute_name}</p>
                    <p className="text-[11px] text-zinc-400">
                      {req.requested_seats} seats · {req.requested_plan}
                    </p>
                    {req.reviewer_note && (
                      <p className="text-[11px] text-zinc-300 mt-1">Note: {req.reviewer_note}</p>
                    )}
                  </div>
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                      req.status === 'pending'
                        ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                        : req.status === 'approved'
                          ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                          : 'bg-rose-500/15 text-rose-300 border border-rose-500/30'
                    }`}
                  >
                    <Clock className="w-3 h-3" />
                    {req.status === 'pending' ? 'Pending Review' : req.status}
                  </span>
                </div>
              ))}
            </div>
          )}

          <div className="flex flex-col sm:flex-row gap-3">
            <button
              type="button"
              onClick={() => {
                window.history.pushState({}, '', '/request-workspace');
                window.location.reload();
              }}
              className="flex-1 py-2.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-semibold text-xs text-center"
            >
              Request Enterprise Workspace
            </button>
            <button
              type="button"
              onClick={handleSwitchGmailAccount}
              className="flex-1 py-2.5 px-4 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-zinc-200 font-semibold text-xs text-center"
            >
              Switch Gmail Account
            </button>
          </div>

          <button
            type="button"
            onClick={onExit}
            className="w-full text-center text-xs text-zinc-500 hover:text-zinc-300"
          >
            Return to Student Dashboard
          </button>
        </div>
      </div>
    );
  }

  if (gateState === 'error' || !overview) {
    return (
      <div className="w-full h-full bg-[#09090b] text-zinc-100 flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl bg-[#111216] border border-white/10 p-7 text-center space-y-4">
          <AlertTriangle className="w-8 h-8 text-amber-400 mx-auto" />
          <h2 className="text-base font-bold text-white">Unable to Load Workspace</h2>
          <p className="text-xs text-zinc-400">{gateError}</p>
          <div className="flex justify-center gap-3">
            <button
              type="button"
              onClick={loadOverview}
              className="px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-semibold"
            >
              Retry
            </button>
            <button
              type="button"
              onClick={onExit}
              className="px-4 py-2 rounded-xl bg-white/5 text-zinc-300 text-xs"
            >
              Back
            </button>
          </div>
        </div>
      </div>
    );
  }

  const quotas = overview.quotas || {
    students_used: overview.total_joined_students,
    max_students: overview.organization.max_students || 50,
    staff_used: 1,
    max_staff: overview.organization.max_staff || 5,
    used_ai_credits: overview.organization.used_ai_credits || 0,
    monthly_ai_credits: overview.organization.monthly_ai_credits || 1000,
  };
  const staffWorkspaces = overview.staff_workspaces || [];
  const activeOrgId = getActiveStaffOrgId() || overview.organization.id;

  const navItems: Array<{
    id: ValidOrgTab;
    label: string;
    icon: React.ReactNode;
  }> = [
    {
      id: 'overview_main',
      label: 'Cohort Overview',
      icon: <LayoutDashboard className="w-4 h-4" />,
    },
    {
      id: 'batch_roster',
      label: 'Batch Roster & Invites',
      icon: <Users className="w-4 h-4" />,
    },
    {
      id: 'evaluation_studio',
      label: 'Evaluation Studio',
      icon: <FileCheck2 className="w-4 h-4" />,
    },
    {
      id: 'team_partners',
      label: 'Team & Partners',
      icon: <UserCog className="w-4 h-4" />,
    },
    {
      id: 'vector_repos',
      label: 'Knowledge Base',
      icon: <BookOpen className="w-4 h-4" />,
    },
  ];

  return (
    <div className="w-full h-full bg-[#09090b] text-zinc-100 flex overflow-hidden">
      {/* 5-Tab Sidebar */}
      <aside className="w-64 shrink-0 bg-[#111216] border-r border-white/10 flex flex-col justify-between p-4">
        <div className="space-y-5 overflow-y-auto">
          <div className="px-2 pt-1 space-y-2">
            <div className="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-rose-400">
              <GraduationCap className="w-4 h-4" />
              Org Command Center
            </div>

            {staffWorkspaces.length > 1 ? (
              <select
                value={activeOrgId}
                onChange={(e) => handleOrgSwitch(e.target.value)}
                className="w-full bg-[#09090b] border border-white/10 rounded-xl px-2.5 py-2 text-xs font-bold text-white focus:outline-none focus:border-rose-500"
              >
                {staffWorkspaces.map((ws) => (
                  <option key={ws.org_id} value={ws.org_id}>
                    {ws.org_name} ({ws.role})
                  </option>
                ))}
              </select>
            ) : (
              <h1 className="text-base font-bold text-white truncate">
                {overview.organization.name}
              </h1>
            )}

            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="px-2 py-0.5 rounded-full bg-white/5 border border-white/10 text-[10px] font-semibold uppercase text-zinc-300">
                {overview.membership_role === 'owner' ? 'Partner / Owner' : 'Teacher'}
              </span>
              {overview.organization.plan_tier && (
                <span className="px-2 py-0.5 rounded-full bg-amber-500/10 border border-amber-500/20 text-[10px] font-semibold uppercase text-amber-300">
                  {overview.organization.plan_tier}
                </span>
              )}
            </div>
          </div>

          <nav className="space-y-1">
            {navItems.map((item) => {
              const active = currentSubView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    if (item.id === 'overview_main') loadOverview();
                    setCurrentSubView(item.id);
                  }}
                  className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-rose-600/15 text-rose-300 border border-rose-500/30'
                      : 'text-zinc-400 hover:text-white hover:bg-white/5 border border-transparent'
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Compact Quota Meters in Sidebar */}
          <div className="p-3 rounded-xl bg-[#09090b] border border-white/10 space-y-2.5 text-[11px]">
            <div className="flex items-center justify-between text-zinc-400">
              <span>Student Seats</span>
              <span className="font-mono text-white">
                {quotas.students_used}/{quotas.max_students}
              </span>
            </div>
            <div className="h-1.5 bg-zinc-800 rounded-full overflow-hidden">
              <div
                className="h-full bg-emerald-500 rounded-full"
                style={{
                  width: `${Math.min(100, Math.round((quotas.students_used / Math.max(1, quotas.max_students)) * 100))}%`,
                }}
              />
            </div>

            <div className="flex items-center justify-between text-zinc-400 pt-1">
              <span>Staff Seats</span>
              <span className="font-mono text-white">
                {quotas.staff_used}/{quotas.max_staff}
              </span>
            </div>

            <div className="flex items-center justify-between text-zinc-400">
              <span>AI Credits</span>
              <span className="font-mono text-amber-300">
                {quotas.used_ai_credits}/{quotas.monthly_ai_credits}
              </span>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onExit}
          className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-zinc-300 transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Exit to Student App
        </button>
      </aside>

      {/* Main Content */}
      <main className="flex-1 overflow-y-auto p-6 md:p-8">
        <div className="max-w-7xl mx-auto">
          {overview.is_superadmin_inspection && (
            <div className="mb-5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2 text-amber-200 font-semibold">
                <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0" />
                <span>
                  Super Admin Inspection Mode · Viewing{' '}
                  <strong className="text-white">{overview.organization.name}</strong>
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setActiveStaffOrgId(null);
                  window.history.pushState({}, '', '/superadmin');
                  window.location.reload();
                }}
                className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-black font-bold text-xs transition-colors"
              >
                ← Back to Super Admin
              </button>
            </div>
          )}
          {currentSubView === 'overview_main' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-xl font-bold text-white tracking-tight">
                    Cohort Overview — {overview.organization.name}
                  </h2>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    Enterprise-scoped student telemetry, quotas, and evaluations.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={loadOverview}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-medium text-zinc-200"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Refresh Metrics
                </button>
              </div>

              {/* Quota & KPI Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
                <div className="bg-[#111216] border border-white/10 rounded-2xl p-5">
                  <p className="text-[11px] uppercase tracking-wider text-zinc-500 font-semibold">
                    Student Seats
                  </p>
                  <p className="text-2xl font-bold text-white mt-1.5 font-mono">
                    {quotas.students_used} / {quotas.max_students}
                  </p>
                  <p className="text-[11px] text-zinc-400 mt-1">
                    {overview.pending_invites} pending invites
                  </p>
                </div>

                <div className="bg-[#111216] border border-white/10 rounded-2xl p-5">
                  <p className="text-[11px] uppercase tracking-wider text-zinc-500 font-semibold">
                    Staff & Partners
                  </p>
                  <p className="text-2xl font-bold text-white mt-1.5 font-mono">
                    {quotas.staff_used} / {quotas.max_staff}
                  </p>
                  <p className="text-[11px] text-zinc-400 mt-1">
                    Active owners & teachers
                  </p>
                </div>

                <div className="bg-[#111216] border border-white/10 rounded-2xl p-5">
                  <p className="text-[11px] uppercase tracking-wider text-zinc-500 font-semibold flex items-center gap-1">
                    <Cpu className="w-3.5 h-3.5 text-amber-400" />
                    AI Credits
                  </p>
                  <p className="text-2xl font-bold text-amber-300 mt-1.5 font-mono">
                    {quotas.used_ai_credits} / {quotas.monthly_ai_credits}
                  </p>
                  <p className="text-[11px] text-zinc-400 mt-1">Monthly allocation</p>
                </div>

                <div className="bg-[#111216] border border-white/10 rounded-2xl p-5">
                  <p className="text-[11px] uppercase tracking-wider text-zinc-500 font-semibold">
                    Cohort Avg Band
                  </p>
                  <p className="text-2xl font-bold text-emerald-400 mt-1.5 font-mono">
                    {overview.average_overall_band != null
                      ? overview.average_overall_band.toFixed(1)
                      : '—'}
                  </p>
                  <p className="text-[11px] text-zinc-400 mt-1">
                    {overview.total_submissions} enterprise submissions
                  </p>
                </div>

                <div className="bg-[#111216] border border-white/10 rounded-2xl p-5">
                  <p className="text-[11px] uppercase tracking-wider text-zinc-500 font-semibold">
                    At-Risk Students
                  </p>
                  <p className="text-2xl font-bold text-amber-400 mt-1.5 font-mono">
                    {overview.at_risk_students.length}
                  </p>
                  <p className="text-[11px] text-zinc-400 mt-1">Band &lt; 6.0 or 7d inactive</p>
                </div>
              </div>

              {/* 4-Module Band Averages */}
              <div className="bg-[#111216] border border-white/10 rounded-2xl p-5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-400 mb-4">
                  Module Band Averages
                </h3>
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  {[
                    { label: 'Listening', value: overview.module_averages.listening },
                    { label: 'Reading', value: overview.module_averages.reading },
                    { label: 'Writing', value: overview.module_averages.writing },
                    { label: 'Speaking', value: overview.module_averages.speaking },
                  ].map((m) => (
                    <div
                      key={m.label}
                      className="p-4 rounded-xl bg-[#09090b] border border-white/10 flex items-center justify-between"
                    >
                      <span className="text-xs font-semibold text-zinc-300">{m.label}</span>
                      <span className="text-lg font-bold font-mono text-white">
                        {m.value != null ? m.value.toFixed(1) : '—'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* At-Risk + Recent Submissions */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-5 bg-[#111216] border border-white/10 rounded-2xl p-5 space-y-3">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                    Students Needing Attention
                  </h3>
                  {overview.at_risk_students.length === 0 ? (
                    <p className="text-xs text-zinc-500 py-4">
                      No at-risk flags right now across active joined students.
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {overview.at_risk_students.map((st) => (
                        <div
                          key={st.member_id}
                          className="p-3.5 rounded-xl bg-[#09090b] border border-amber-500/20 space-y-1.5"
                        >
                          <div className="flex items-center justify-between">
                            <p className="text-xs font-bold text-white">{st.name}</p>
                            <span className="text-[11px] font-mono text-amber-300">
                              Avg {st.average_band != null ? st.average_band.toFixed(1) : '—'}
                            </span>
                          </div>
                          <p className="text-[11px] text-zinc-400">
                            {st.batch_name} · {st.submission_count} submissions
                          </p>
                          <div className="flex flex-wrap gap-1">
                            {st.reasons.map((r, i) => (
                              <span
                                key={i}
                                className="text-[10px] px-2 py-0.5 rounded bg-amber-500/10 text-amber-300"
                              >
                                {r}
                              </span>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="lg:col-span-7 bg-[#111216] border border-white/10 rounded-2xl p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                      Recent Student Submissions
                    </h3>
                    <button
                      type="button"
                      onClick={() => setCurrentSubView('evaluation_studio')}
                      className="text-xs text-rose-400 hover:text-rose-300 font-semibold inline-flex items-center gap-1"
                    >
                      Open Evaluation Studio
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {overview.recent_submissions.length === 0 ? (
                    <p className="text-xs text-zinc-500 py-4">
                      No enterprise submissions synced yet. Students must switch to this workspace before practicing.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {overview.recent_submissions.map((sub) => (
                        <div
                          key={sub.id}
                          className="p-3.5 rounded-xl bg-[#09090b] border border-white/10 flex flex-wrap items-center justify-between gap-3 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="font-semibold text-white truncate">
                              {sub.student_name}{' '}
                              <span className="text-[10px] uppercase text-rose-400 ml-1">
                                {sub.module}
                              </span>
                            </p>
                            <p className="text-[11px] text-zinc-400 truncate">
                              {sub.batch_name} · {sub.title}
                            </p>
                          </div>
                          <div className="flex items-center gap-3">
                            <span className="font-mono font-bold text-white">
                              Band {sub.effective_band != null ? sub.effective_band.toFixed(1) : '—'}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedSubmissionId(sub.id);
                                setCurrentSubView('evaluation_studio');
                              }}
                              className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-zinc-200 font-medium"
                            >
                              Review
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {currentSubView === 'batch_roster' && <BatchRosterView />}

          {currentSubView === 'evaluation_studio' && (
            <UnifiedEvaluationStudio initialSubmissionId={selectedSubmissionId} />
          )}

          {currentSubView === 'team_partners' && <TeamPartnersView onUpdated={loadOverview} />}

          {currentSubView === 'vector_repos' && <InstituteKnowledgeBase />}
        </div>
      </main>
    </div>
  );
};

export default OrgSpaceView;
