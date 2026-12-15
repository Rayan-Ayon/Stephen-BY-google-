import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowLeft,
  Ban,
  BookOpen,
  Building2,
  CheckCircle2,
  ChevronRight,
  Clock,
  Cpu,
  FileCheck2,
  GraduationCap,
  KeyRound,
  LayoutDashboard,
  Lock,
  LogIn,
  LogOut,
  Megaphone,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Unlock,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  getActiveStaffOrgId,
  getMyProvisioningRequests,
  getOrgOverview,
  MyProvisioningRequestStatus,
  OrgApiError,
  OrgOverviewResponse,
  setActiveStaffOrgId,
} from '../services/orgService';
import {
  listSuperAdminOrganizations,
  startOrgInspection,
  SuperAdminOrg,
  updateOrganizationAdmin,
} from '../services/superadminService';
import {
  buildSuperAdminInspectUrl,
  clearSuperAdminInspectSession,
  resolveOrgSpaceEntryMode,
  startSuperAdminInspectSession,
  updateSuperAdminInspectSession,
} from '../utils/superAdminInspect';
import {
  AppLink,
  ORG_SPACE_TABS,
  usePathSubTab,
} from '../utils/appRoutes';
import { supabase } from '../supabaseClient';
import { BatchRosterView } from './enterprise/org/BatchRosterView';
import { UnifiedEvaluationStudio } from './enterprise/org/UnifiedEvaluationStudio';
import { OrgCommunityManagerView } from './enterprise/org/OrgCommunityManagerView';
import { InstituteKnowledgeBase } from './enterprise/curriculum/InstituteKnowledgeBase';
import { TeamPartnersView } from './enterprise/org/TeamPartnersView';
import { RootTelemetryView } from './enterprise/org/RootTelemetryView';
import {
  LIQUID_SPRING,
  LiquidAmbientField,
  LiquidGlassCard,
  LiquidTabPanel,
  SquircleIcon,
} from './enterprise/EnterpriseGlassPrimitives';

export type OrgSubView =
  | 'overview_main'
  | 'batch_roster'
  | 'evaluation_studio'
  | 'community_manager'
  | 'team_partners'
  | 'vector_repos'
  | 'root_telemetry'
  // legacy aliases supported safely
  | 'overview'
  | 'evaluations'
  | 'community';

interface OrgSpaceViewProps {
  onExit: () => void;
  initialSubView?: string;
}

type ValidOrgTab =
  | 'overview_main'
  | 'batch_roster'
  | 'evaluation_studio'
  | 'community_manager'
  | 'team_partners'
  | 'vector_repos'
  | 'root_telemetry';

type OrgSpaceSlug = (typeof ORG_SPACE_TABS)[number];

const SLUG_TO_SUBVIEW: Record<OrgSpaceSlug, ValidOrgTab> = {
  overview: 'overview_main',
  roster: 'batch_roster',
  evaluations: 'evaluation_studio',
  community: 'community_manager',
  team: 'team_partners',
  knowledge: 'vector_repos',
  telemetry: 'root_telemetry',
};

const SUBVIEW_TO_SLUG: Record<ValidOrgTab, OrgSpaceSlug> = {
  overview_main: 'overview',
  batch_roster: 'roster',
  evaluation_studio: 'evaluations',
  community_manager: 'community',
  team_partners: 'team',
  vector_repos: 'knowledge',
  root_telemetry: 'telemetry',
};

const normalizeSubView = (raw?: string): ValidOrgTab => {
  if (raw === 'batch_roster' || raw === 'roster') return 'batch_roster';
  if (raw === 'evaluation_studio' || raw === 'evaluations') return 'evaluation_studio';
  if (raw === 'community_manager' || raw === 'community') return 'community_manager';
  if (raw === 'team_partners' || raw === 'team') return 'team_partners';
  if (raw === 'vector_repos' || raw === 'knowledge') return 'vector_repos';
  if (raw === 'root_telemetry' || raw === 'telemetry') return 'root_telemetry';
  return 'overview_main';
};

const INSPECT_SPRING = LIQUID_SPRING;

export const OrgSpaceView: React.FC<OrgSpaceViewProps> = ({
  onExit,
  initialSubView,
}) => {
  const defaultSlug = SUBVIEW_TO_SLUG[normalizeSubView(initialSubView)];
  const [activeSlug, setActiveSlug, getTabHref] = usePathSubTab<OrgSpaceSlug>(
    '/org-space',
    ORG_SPACE_TABS,
    defaultSlug,
    { preserveSearch: true, aliases: ['/orgspace'] }
  );
  const currentSubView = SLUG_TO_SUBVIEW[activeSlug] || 'overview_main';
  const setCurrentSubView = (tab: ValidOrgTab, replace: boolean = false) => {
    setActiveSlug(SUBVIEW_TO_SLUG[tab] || 'overview', replace);
  };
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

  // Explicit Super Admin Inspection State (ONLY true when launched from /superadmin?inspect_org=...)
  const [isExplicitInspectEntry, setIsExplicitInspectEntry] = useState<boolean>(false);
  const [inspectReadOnly, setInspectReadOnly] = useState<boolean>(true);
  const [overrideConfirmOpen, setOverrideConfirmOpen] = useState<boolean>(false);
  const [inspectOrgsList, setInspectOrgsList] = useState<SuperAdminOrg[]>([]);
  const [quickActionsOpen, setQuickActionsOpen] = useState<boolean>(false);
  const [quickCreditsInput, setQuickCreditsInput] = useState<number>(1000);
  const [quickSeatsInput, setQuickSeatsInput] = useState<number>(50);
  const [quickActionBusy, setQuickActionBusy] = useState<boolean>(false);

  const loadOverview = async (explicitOverride?: boolean) => {
    setGateState((prev) => (prev === 'ready' ? 'ready' : 'loading'));
    try {
      const { data: sessData } = await supabase.auth.getSession();
      setCurrentEmail(sessData.session?.user?.email || '');

      const data = await getOrgOverview();
      setOverview(data);
      if (data.organization?.id) {
        setActiveStaffOrgId(data.organization.id);
        setQuickCreditsInput(Number(data.organization.monthly_ai_credits || 1000));
        setQuickSeatsInput(Number(data.organization.max_students || 50));
      }

      const activeInspect =
        (explicitOverride ?? isExplicitInspectEntry) && Boolean(data.is_superadmin_inspection);
      if (activeInspect && data.organization?.id) {
        updateSuperAdminInspectSession({ orgName: data.organization.name });
        listSuperAdminOrganizations()
          .then((res) => setInspectOrgsList(res.organizations || []))
          .catch(() => {});
      } else {
        clearSuperAdminInspectSession();
        setIsExplicitInspectEntry(false);
        if (currentSubView === 'root_telemetry') {
          setCurrentSubView('overview_main', true);
        }
      }

      setGateState('ready');
    } catch (err: any) {
      if (err instanceof OrgApiError) {
        if (err.status === 401) {
          setGateState('unauthenticated');
          return;
        }
        if (err.status === 403 && err.code === 'SUPERADMIN_REQUIRED') {
          clearSuperAdminInspectSession();
          setIsExplicitInspectEntry(false);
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
    const entry = resolveOrgSpaceEntryMode();
    setIsExplicitInspectEntry(entry.isExplicitInspect);
    if (entry.inspectSession) {
      setInspectReadOnly(entry.inspectSession.readOnly);
    } else {
      setInspectReadOnly(true);
      try {
        const urlOrgId = new URLSearchParams(window.location.search).get('org_id')?.trim();
        if (urlOrgId) {
          setActiveStaffOrgId(urlOrgId);
        }
      } catch {}
    }
    loadOverview(entry.isExplicitInspect);
  }, []);

  const handleSwitchGmailAccount = async () => {
    clearSuperAdminInspectSession();
    setActiveStaffOrgId(null);
    await supabase.auth.signOut();
    window.history.pushState({}, '', '/institution/login');
    window.location.reload();
  };

  const handleOrgSwitch = async (nextOrgId: string) => {
    if (isExplicitInspectEntry) {
      await handleInspectOrgSwitch(nextOrgId);
      return;
    }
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

  const handleInspectOrgSwitch = async (nextOrgId: string) => {
    const targetOrg = inspectOrgsList.find((o) => o.id === nextOrgId);
    startSuperAdminInspectSession(nextOrgId, targetOrg?.name, inspectReadOnly);
    const currentPath =
      typeof window !== 'undefined' && window.location.pathname.startsWith('/org-space')
        ? window.location.pathname
        : '/org-space/overview';
    const nextUrl = `${currentPath}?inspect_org=${encodeURIComponent(nextOrgId)}&from=superadmin`;
    window.history.replaceState({}, '', nextUrl);
    startOrgInspection(nextOrgId, inspectReadOnly ? 'read_only' : 'admin_override').catch(() => {});
    setQuickActionsOpen(false);
    await loadOverview(true);
  };

  const handleSetInspectMode = (nextReadOnly: boolean) => {
    if (!overview?.organization?.id) return;
    if (!nextReadOnly) {
      setOverrideConfirmOpen(true);
      return;
    }
    setOverrideConfirmOpen(false);
    setInspectReadOnly(true);
    updateSuperAdminInspectSession({ readOnly: true });
    toast.info('Switched to Read-Only Inspection Mode.');
  };

  const confirmEnableAdminOverride = () => {
    if (!overview?.organization?.id) return;
    setOverrideConfirmOpen(false);
    setInspectReadOnly(false);
    updateSuperAdminInspectSession({ readOnly: false });
    startOrgInspection(overview.organization.id, 'admin_override').catch(() => {});
    toast.warning(`Admin Override active for ${overview.organization.name}. Changes affect live tenant data.`);
  };

  const handleExitInspectionToSuperAdmin = () => {
    clearSuperAdminInspectSession();
    setActiveStaffOrgId(null);
    window.history.pushState({}, '', '/superadmin');
    window.location.reload();
  };

  const handleQuickAddCredits = async () => {
    if (!overview?.organization?.id) return;
    setQuickActionBusy(true);
    try {
      const nextLimit = Number(overview.organization.monthly_ai_credits || 1000) + 500;
      await updateOrganizationAdmin(overview.organization.id, { monthly_ai_credits: nextLimit });
      toast.success(`Added +500 AI Credits (monthly limit now ${nextLimit.toLocaleString()}).`);
      await loadOverview(true);
    } catch (err: any) {
      toast.error(err?.message || 'Unable to add credits.');
    } finally {
      setQuickActionBusy(false);
    }
  };

  const handleQuickSaveQuotas = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!overview?.organization?.id) return;
    setQuickActionBusy(true);
    try {
      await updateOrganizationAdmin(overview.organization.id, {
        max_students: quickSeatsInput,
        monthly_ai_credits: quickCreditsInput,
      });
      toast.success('Organization quotas updated.');
      setQuickActionsOpen(false);
      await loadOverview(true);
    } catch (err: any) {
      toast.error(err?.message || 'Unable to save quotas.');
    } finally {
      setQuickActionBusy(false);
    }
  };

  const handleQuickRotateCode = async () => {
    if (!overview?.organization?.id) return;
    setQuickActionBusy(true);
    try {
      const res = await updateOrganizationAdmin(overview.organization.id, { regenerate_join_code: true });
      toast.success(`New join code: ${res.organization.join_code}`);
      await loadOverview(true);
    } catch (err: any) {
      toast.error(err?.message || 'Unable to rotate join code.');
    } finally {
      setQuickActionBusy(false);
    }
  };

  const handleQuickToggleSuspend = async () => {
    if (!overview?.organization?.id) return;
    const isSusp = overview.organization.status === 'suspended';
    setQuickActionBusy(true);
    try {
      await updateOrganizationAdmin(overview.organization.id, {
        status: isSusp ? 'active' : 'suspended',
        suspended_reason: isSusp ? undefined : 'Suspended during Super Admin inspection',
      });
      toast.success(isSusp ? 'Organization reactivated.' : 'Organization suspended.');
      setQuickActionsOpen(false);
      await loadOverview(true);
    } catch (err: any) {
      toast.error(err?.message || 'Unable to change org status.');
    } finally {
      setQuickActionBusy(false);
    }
  };

  if (gateState === 'loading') {
    return (
      <div className="w-full h-full lg-canvas flex flex-col items-center justify-center gap-3 overflow-hidden">
        <LiquidAmbientField />
        <div className="relative z-10 flex flex-col items-center gap-3">
          <div className="w-9 h-9 border-2 border-[#F59E0B]/25 border-t-[#F59E0B] rounded-full animate-spin" />
          <p className="text-xs text-zinc-400 tracking-wide">
            Verifying Enterprise Workspace Entitlements...
          </p>
        </div>
      </div>
    );
  }

  if (gateState === 'unauthenticated') {
    return (
      <div className="w-full h-full lg-canvas flex items-center justify-center p-6 overflow-hidden">
        <LiquidAmbientField />
        <motion.div
          initial={{ opacity: 0, y: 12, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={LIQUID_SPRING}
          className="relative z-10 max-w-md w-full lg-sheet p-7 text-center space-y-4"
        >
          <SquircleIcon tone="amber" size="lg" className="mx-auto">
            <LogIn className="w-6 h-6" strokeWidth={1.75} />
          </SquircleIcon>
          <h2 className="text-lg font-bold text-white tracking-tight">Faculty Sign-In Required</h2>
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
              className="px-4 py-2 rounded-full lg-btn-primary text-xs"
            >
              Go to Faculty Login
            </button>
            <button
              type="button"
              onClick={onExit}
              className="px-4 py-2 rounded-full lg-btn-glass text-xs font-medium"
            >
              Back to Student App
            </button>
          </div>
        </motion.div>
      </div>
    );
  }

  if (gateState === 'suspended') {
    return (
      <div className="w-full h-full lg-canvas flex items-center justify-center p-6 overflow-hidden">
        <LiquidAmbientField />
        <motion.div
          initial={{ opacity: 0, y: 12, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={LIQUID_SPRING}
          className="relative z-10 max-w-md w-full lg-sheet border-rose-500/30 p-8 space-y-5 text-center"
        >
          <SquircleIcon tone="crimson" size="lg" className="mx-auto">
            <ShieldAlert className="w-6 h-6" strokeWidth={1.75} />
          </SquircleIcon>
          <div className="space-y-2">
            <span className="inline-block px-2.5 py-0.5 rounded-full bg-rose-500/15 border border-rose-500/30 text-rose-300 text-[10px] font-bold uppercase tracking-wider">
              Workspace Suspended
            </span>
            <h1 className="text-xl font-bold text-white tracking-tight">{suspendedOrgName}</h1>
            <p className="text-xs text-zinc-300 lg-well rounded-[14px] p-3">
              <strong className="text-rose-400 mr-1">Reason:</strong>
              {suspendedReason}
            </p>
          </div>
          <div className="flex flex-col gap-2.5">
            <button
              type="button"
              onClick={handleSwitchGmailAccount}
              className="w-full py-2.5 px-4 rounded-xl lg-btn-glass text-xs font-semibold inline-flex items-center justify-center gap-2"
            >
              <LogOut className="w-3.5 h-3.5" strokeWidth={1.75} />
              Switch Gmail Account
            </button>
            <button
              type="button"
              onClick={onExit}
              className="w-full text-center text-xs text-zinc-500 hover:text-zinc-300 py-1 transition-colors"
            >
              Return to Student App
            </button>
          </div>
        </motion.div>
      </div>
    );
  }

  if (gateState === 'no_org_access') {
    return (
      <div className="w-full h-full lg-canvas flex items-center justify-center p-6 overflow-y-auto lg-scroll">
        <LiquidAmbientField />
        <motion.div
          initial={{ opacity: 0, y: 12, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={LIQUID_SPRING}
          className="relative z-10 max-w-lg w-full lg-sheet p-8 space-y-6"
        >
          <div className="space-y-2 text-center">
            <SquircleIcon tone="amber" size="lg" className="mx-auto">
              <Building2 className="w-6 h-6" strokeWidth={1.75} />
            </SquircleIcon>
            <h1 className="text-xl font-bold text-white tracking-tight">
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
                  className="p-3.5 rounded-[14px] lg-well flex items-start justify-between gap-3 text-xs"
                >
                  <div>
                    <p className="font-semibold text-white">{req.institute_name}</p>
                    <p className="text-[11px] text-zinc-400 tabular-nums">
                      {req.requested_seats} seats · {req.requested_plan}
                    </p>
                    {req.reviewer_note && (
                      <p className="text-[11px] text-zinc-300 mt-1">Note: {req.reviewer_note}</p>
                    )}
                  </div>
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                      req.status === 'pending'
                        ? 'bg-amber-500/15 text-amber-300 border border-amber-400/30'
                        : req.status === 'approved'
                          ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-400/30'
                          : 'bg-rose-500/15 text-rose-300 border border-rose-500/30'
                    }`}
                  >
                    <Clock className="w-3 h-3" strokeWidth={1.75} />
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
              className="flex-1 py-2.5 px-4 rounded-xl lg-btn-primary text-xs text-center"
            >
              Request Enterprise Workspace
            </button>
            <button
              type="button"
              onClick={handleSwitchGmailAccount}
              className="flex-1 py-2.5 px-4 rounded-xl lg-btn-glass font-semibold text-xs text-center"
            >
              Switch Gmail Account
            </button>
          </div>

          <button
            type="button"
            onClick={onExit}
            className="w-full text-center text-xs text-zinc-500 hover:text-zinc-300 transition-colors"
          >
            Return to Student Dashboard
          </button>
        </motion.div>
      </div>
    );
  }

  if (gateState === 'error' || !overview) {
    return (
      <div className="w-full h-full lg-canvas flex items-center justify-center p-6 overflow-hidden">
        <LiquidAmbientField />
        <motion.div
          initial={{ opacity: 0, y: 12, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={LIQUID_SPRING}
          className="relative z-10 max-w-md w-full lg-sheet p-7 text-center space-y-4"
        >
          <SquircleIcon tone="amber" size="lg" className="mx-auto">
            <AlertTriangle className="w-6 h-6" strokeWidth={1.75} />
          </SquircleIcon>
          <h2 className="text-base font-bold text-white tracking-tight">Unable to Load Workspace</h2>
          <p className="text-xs text-zinc-400">{gateError}</p>
          <div className="flex justify-center gap-3">
            <button
              type="button"
              onClick={() => loadOverview()}
              className="px-4 py-2 rounded-full lg-btn-primary text-xs"
            >
              Retry
            </button>
            <button
              type="button"
              onClick={onExit}
              className="px-4 py-2 rounded-full lg-btn-glass text-xs"
            >
              Back
            </button>
          </div>
        </motion.div>
      </div>
    );
  }

  const isSuperAdminInspecting = Boolean(
    isExplicitInspectEntry && overview.is_superadmin_inspection
  );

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
    slug: OrgSpaceSlug;
    label: string;
    icon: React.ReactNode;
  }> = [
    {
      id: 'overview_main',
      slug: 'overview',
      label: 'Cohort Overview',
      icon: <LayoutDashboard className="w-3.5 h-3.5" strokeWidth={1.75} />,
    },
    {
      id: 'batch_roster',
      slug: 'roster',
      label: 'Batch Roster & Invites',
      icon: <Users className="w-3.5 h-3.5" strokeWidth={1.75} />,
    },
    {
      id: 'evaluation_studio',
      slug: 'evaluations',
      label: 'Evaluation Studio',
      icon: <FileCheck2 className="w-3.5 h-3.5" strokeWidth={1.75} />,
    },
    {
      id: 'community_manager',
      slug: 'community',
      label: 'Community Manager',
      icon: <Megaphone className="w-3.5 h-3.5" strokeWidth={1.75} />,
    },
    {
      id: 'team_partners',
      slug: 'team',
      label: 'Team & Partners',
      icon: <UserCog className="w-3.5 h-3.5" strokeWidth={1.75} />,
    },
    {
      id: 'vector_repos',
      slug: 'knowledge',
      label: 'Knowledge Base',
      icon: <BookOpen className="w-3.5 h-3.5" strokeWidth={1.75} />,
    },
  ];

  const seatRatioPct = Math.min(
    100,
    Math.round((quotas.students_used / Math.max(1, quotas.max_students)) * 100)
  );
  const creditRatioPct = Math.min(
    100,
    Math.round((quotas.used_ai_credits / Math.max(1, quotas.monthly_ai_credits)) * 100)
  );

  return (
    <div className="w-full h-full lg-canvas flex overflow-hidden">
      <LiquidAmbientField />

      {/* Tier 1 Frosted Left Sidebar */}
      <aside className="relative z-20 w-64 shrink-0 lg-sidebar flex flex-col justify-between p-4">
        <div className="space-y-5 overflow-y-auto lg-scroll pr-0.5">
          <div className="px-1.5 pt-1 space-y-2.5">
            <div className="flex items-center gap-2.5">
              <SquircleIcon tone="amber" size="md">
                <GraduationCap className="w-4 h-4" strokeWidth={1.75} />
              </SquircleIcon>
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-widest text-[#F59E0B]">
                  Org Command Center
                </p>
                {!isSuperAdminInspecting && staffWorkspaces.length > 1 ? null : (
                  <h1 className="text-sm font-bold text-white tracking-tight truncate">
                    {overview.organization.name}
                  </h1>
                )}
              </div>
            </div>

            {!isSuperAdminInspecting && staffWorkspaces.length > 1 && (
              <select
                value={activeOrgId}
                onChange={(e) => handleOrgSwitch(e.target.value)}
                className="w-full lg-input rounded-[14px] px-3 py-2 text-xs font-semibold cursor-pointer"
              >
                {staffWorkspaces.map((ws) => (
                  <option key={ws.org_id} value={ws.org_id} className="bg-[#121419] text-white">
                    {ws.org_name} ({ws.role})
                  </option>
                ))}
              </select>
            )}

            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="px-2.5 py-0.5 rounded-full bg-white/[0.06] border border-white/[0.09] text-[10px] font-semibold uppercase text-zinc-300">
                {overview.membership_role === 'owner' ? 'Partner / Owner' : 'Teacher'}
              </span>
              {overview.organization.plan_tier && (
                <span className="px-2.5 py-0.5 rounded-full bg-amber-500/12 border border-amber-400/25 text-[10px] font-semibold uppercase text-amber-300">
                  {overview.organization.plan_tier}
                </span>
              )}
            </div>
          </div>

          <nav className="space-y-1">
            {navItems.map((item) => {
              const active = currentSubView === item.id;
              return (
                <AppLink
                  key={item.id}
                  href={getTabHref(item.slug)}
                  onClick={() => {
                    if (item.id === 'overview_main') loadOverview();
                  }}
                  className={`relative w-full flex items-center gap-2.5 px-2.5 py-2 rounded-[14px] text-xs font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'text-white'
                      : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.04]'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="orgSpaceActiveTabPill"
                      transition={LIQUID_SPRING}
                      className="absolute inset-0 rounded-[14px] bg-white/[0.09] border border-white/[0.14] shadow-[inset_0_1px_0_rgba(255,255,255,0.16),0_8px_18px_-10px_rgba(0,0,0,0.8)]"
                    />
                  )}
                  <SquircleIcon tone={active ? 'amber' : 'neutral'} size="xs" className="relative z-10">
                    {item.icon}
                  </SquircleIcon>
                  <span className="relative z-10 truncate">{item.label}</span>
                </AppLink>
              );
            })}
          </nav>

          {/* Exclusive SUPER ADMIN Section — rendered ONLY in active Super Admin Inspection Mode */}
          {isSuperAdminInspecting && (
            <div className="pt-3 border-t border-white/[0.08] space-y-1.5">
              <p className="px-2 text-[10px] font-bold uppercase tracking-widest text-[#F59E0B]/90">
                SUPER ADMIN
              </p>
              <AppLink
                href={getTabHref('telemetry')}
                className={`relative w-full flex items-center gap-2.5 px-2.5 py-2 rounded-[14px] text-xs font-semibold transition-colors cursor-pointer ${
                  currentSubView === 'root_telemetry'
                    ? 'text-amber-100'
                    : 'text-amber-300/80 hover:text-amber-200 hover:bg-amber-500/10'
                }`}
              >
                {currentSubView === 'root_telemetry' && (
                  <motion.span
                    layoutId="orgSpaceActiveTabPill"
                    transition={LIQUID_SPRING}
                    className="absolute inset-0 rounded-[14px] bg-amber-500/18 border border-amber-400/35 shadow-[inset_0_1px_0_rgba(255,255,255,0.16)]"
                  />
                )}
                <SquircleIcon tone="amber" size="xs" className="relative z-10">
                  <ShieldCheck className="w-3.5 h-3.5" strokeWidth={1.75} />
                </SquircleIcon>
                <span className="relative z-10">Root Telemetry</span>
              </AppLink>
            </div>
          )}

          {/* Tier 3 Recessed Seat & Credit Meters in Sidebar */}
          <div className="p-3.5 rounded-[16px] lg-well space-y-2.5 text-[11px]">
            <div className="flex items-center justify-between text-zinc-400">
              <span>Student Seats</span>
              <span className="font-mono tabular-nums text-white font-semibold">
                {quotas.students_used}/{quotas.max_students}
              </span>
            </div>
            <div className="h-1.5 lg-track rounded-full overflow-hidden">
              <div
                className="h-full bg-emerald-400 rounded-full transition-all duration-300"
                style={{ width: `${seatRatioPct}%` }}
              />
            </div>

            <div className="flex items-center justify-between text-zinc-400 pt-1">
              <span>Staff Seats</span>
              <span className="font-mono tabular-nums text-white font-semibold">
                {quotas.staff_used}/{quotas.max_staff}
              </span>
            </div>

            <div className="flex items-center justify-between text-zinc-400">
              <span>AI Credits</span>
              <span className="font-mono tabular-nums text-amber-300 font-semibold">
                {quotas.used_ai_credits}/{quotas.monthly_ai_credits}
              </span>
            </div>
            <div className="h-1.5 lg-track rounded-full overflow-hidden">
              <div
                className="h-full bg-[#F59E0B] rounded-full transition-all duration-300"
                style={{ width: `${creditRatioPct}%` }}
              />
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            clearSuperAdminInspectSession();
            onExit();
          }}
          className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-[14px] lg-btn-glass text-xs font-semibold"
        >
          <ArrowLeft className="w-3.5 h-3.5" strokeWidth={1.75} />
          Exit to Student App
        </button>
      </aside>

      {/* Main Content */}
      <main className="relative z-10 flex-1 overflow-y-auto lg-scroll p-6 md:p-8">
        <div className="max-w-7xl mx-auto">
          {/* CRITICAL: Super Admin Inspection Control Bar — strictly gated by isSuperAdminInspecting */}
          {isSuperAdminInspecting && (
            <motion.div
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={INSPECT_SPRING}
              className="mb-6 relative z-30"
            >
              <div className="rounded-[20px] lg-tier-1 border-amber-400/30 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                {/* Left: Shield + Pill + Quick Org Switcher */}
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-500/15 border border-amber-400/30 text-amber-200 font-semibold">
                    <ShieldAlert className="w-3.5 h-3.5 text-[#F59E0B] shrink-0" strokeWidth={1.75} />
                    <span>Super Admin Inspection</span>
                  </span>

                  <select
                    aria-label="Quick Switch Inspected Organization"
                    value={overview.organization.id}
                    onChange={(e) => handleInspectOrgSwitch(e.target.value)}
                    className="lg-input rounded-full px-3 py-1 text-xs font-semibold text-white cursor-pointer"
                  >
                    {(inspectOrgsList.length > 0
                      ? inspectOrgsList
                      : [
                          {
                            id: overview.organization.id,
                            name: overview.organization.name,
                            status: overview.organization.status || 'active',
                          } as SuperAdminOrg,
                        ]
                    ).map((orgOpt) => (
                      <option key={orgOpt.id} value={orgOpt.id} className="bg-[#121419] text-white">
                        {orgOpt.name} ({orgOpt.status})
                      </option>
                    ))}
                  </select>
                </div>

                {/* Center: Glass Segmented Toggle (Read-Only / Admin Override) */}
                <div className="inline-flex items-center p-1 rounded-full lg-well">
                  <button
                    type="button"
                    onClick={() => handleSetInspectMode(true)}
                    className={`relative px-3 py-1 rounded-full text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                      inspectReadOnly ? 'text-amber-200' : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {inspectReadOnly && (
                      <motion.span
                        layoutId="orgInspectModePill"
                        transition={INSPECT_SPRING}
                        className="absolute inset-0 rounded-full bg-amber-500/20 border border-amber-400/35 shadow-[inset_0_1px_0_rgba(255,255,255,0.16)]"
                      />
                    )}
                    <Lock className="w-3 h-3 relative z-10" strokeWidth={1.75} />
                    <span className="relative z-10">Read-Only</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSetInspectMode(false)}
                    className={`relative px-3 py-1 rounded-full text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                      !inspectReadOnly ? 'text-rose-200' : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {!inspectReadOnly && (
                      <motion.span
                        layoutId="orgInspectModePill"
                        transition={INSPECT_SPRING}
                        className="absolute inset-0 rounded-full bg-rose-500/20 border border-rose-400/40 shadow-[inset_0_1px_0_rgba(255,255,255,0.16)]"
                      />
                    )}
                    <Unlock className="w-3 h-3 relative z-10" strokeWidth={1.75} />
                    <span className="relative z-10">Admin Override</span>
                  </button>
                </div>

                {/* Right: Quick Root Actions + Back to Super Admin */}
                <div className="flex items-center gap-2 relative">
                  <button
                    type="button"
                    onClick={() => setQuickActionsOpen((v) => !v)}
                    className="px-3 py-1.5 rounded-full lg-btn-glass text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <Sliders className="w-3.5 h-3.5 text-[#F59E0B]" strokeWidth={1.75} />
                    <span>Quick Root Actions</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleExitInspectionToSuperAdmin}
                    className="px-3.5 py-1.5 rounded-full bg-[#F59E0B] hover:bg-amber-400 text-[#090A0E] font-bold text-xs shadow-[inset_0_1px_0_rgba(255,255,255,0.35)] transition-colors cursor-pointer"
                  >
                    ← Back to Super Admin
                  </button>

                  <AnimatePresence>
                    {quickActionsOpen && (
                      <motion.div
                        initial={{ opacity: 0, y: 6, scale: 0.97 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 4, scale: 0.97 }}
                        transition={INSPECT_SPRING}
                        className="absolute right-0 top-full mt-2 w-80 lg-popover p-4 space-y-3 z-50"
                      >
                        <div className="flex items-center justify-between border-b border-white/[0.08] pb-2">
                          <span className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                            Quick Root Controls
                          </span>
                          <button
                            type="button"
                            onClick={() => setQuickActionsOpen(false)}
                            className="text-zinc-400 hover:text-white p-1"
                          >
                            <X className="w-3.5 h-3.5" strokeWidth={1.75} />
                          </button>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            disabled={quickActionBusy}
                            onClick={handleQuickAddCredits}
                            className="px-2.5 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/30 text-amber-200 font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                          >
                            <Plus className="w-3.5 h-3.5" strokeWidth={1.75} />
                            <span>+500 Credits</span>
                          </button>
                          <button
                            type="button"
                            disabled={quickActionBusy}
                            onClick={handleQuickRotateCode}
                            className="px-2.5 py-2 rounded-xl lg-btn-glass font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                          >
                            <KeyRound className="w-3.5 h-3.5 text-zinc-400" strokeWidth={1.75} />
                            <span>Rotate Code</span>
                          </button>
                        </div>

                        <form onSubmit={handleQuickSaveQuotas} className="space-y-2 pt-2 border-t border-white/[0.08]">
                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label className="block text-[10px] text-zinc-400 mb-1">Max Seats</label>
                              <input
                                type="number"
                                min={5}
                                value={quickSeatsInput}
                                onChange={(e) => setQuickSeatsInput(Number(e.target.value))}
                                className="w-full lg-input rounded-xl px-2.5 py-1.5 font-mono tabular-nums"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] text-zinc-400 mb-1">Monthly Credits</label>
                              <input
                                type="number"
                                min={50}
                                value={quickCreditsInput}
                                onChange={(e) => setQuickCreditsInput(Number(e.target.value))}
                                className="w-full lg-input rounded-xl px-2.5 py-1.5 font-mono tabular-nums"
                              />
                            </div>
                          </div>
                          <button
                            type="submit"
                            disabled={quickActionBusy}
                            className="w-full py-1.5 rounded-xl lg-btn-primary disabled:opacity-50"
                          >
                            Update Quotas
                          </button>
                        </form>

                        <button
                          type="button"
                          disabled={quickActionBusy}
                          onClick={handleQuickToggleSuspend}
                          className={`w-full py-2 rounded-xl border font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50 ${
                            overview.organization.status === 'suspended'
                              ? 'bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-400/35 text-emerald-200'
                              : 'lg-btn-crimson'
                          }`}
                        >
                          {overview.organization.status === 'suspended' ? (
                            <>
                              <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                              <span>Reactivate Organization</span>
                            </>
                          ) : (
                            <>
                              <Ban className="w-3.5 h-3.5" strokeWidth={1.75} />
                              <span>Suspend Organization</span>
                            </>
                          )}
                        </button>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              </div>

              <AnimatePresence>
                {overrideConfirmOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: -4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={INSPECT_SPRING}
                    className="mt-2 rounded-[14px] bg-rose-500/15 backdrop-blur-xl border border-rose-400/35 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs"
                  >
                    <span className="text-rose-100 font-medium">
                      Confirm <strong>Admin Override</strong> for <strong>{overview.organization.name}</strong>? Edits will mutate this client&apos;s live workspace data.
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setOverrideConfirmOpen(false)}
                        className="px-3 py-1 rounded-full bg-white/10 hover:bg-white/15 text-zinc-200 font-medium"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={confirmEnableAdminOverride}
                        className="px-3.5 py-1 rounded-full bg-rose-500 hover:bg-rose-400 text-white font-bold"
                      >
                        Enable Override
                      </button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.div>
          )}

          <AnimatePresence mode="wait">
            {currentSubView === 'overview_main' && (
              <LiquidTabPanel tabKey="overview_main" className="space-y-6">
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
                    onClick={() => loadOverview()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full lg-btn-glass text-xs font-medium"
                  >
                    <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.75} />
                    Refresh Metrics
                  </button>
                </div>

                {/* Quota & KPI Bento Cards */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
                  <LiquidGlassCard className="p-5 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <p className="text-[11px] uppercase tracking-wider text-zinc-400 font-semibold">
                        Student Seats
                      </p>
                      <SquircleIcon tone="neutral" size="xs">
                        <Users className="w-3.5 h-3.5" strokeWidth={1.75} />
                      </SquircleIcon>
                    </div>
                    <p className="text-2xl font-bold text-white tabular-nums">
                      {quotas.students_used} / {quotas.max_students}
                    </p>
                    <p className="text-[11px] text-zinc-400 tabular-nums">
                      {overview.pending_invites} pending invites
                    </p>
                  </LiquidGlassCard>

                  <LiquidGlassCard className="p-5 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <p className="text-[11px] uppercase tracking-wider text-zinc-400 font-semibold">
                        Staff &amp; Partners
                      </p>
                      <SquircleIcon tone="sky" size="xs">
                        <UserCog className="w-3.5 h-3.5" strokeWidth={1.75} />
                      </SquircleIcon>
                    </div>
                    <p className="text-2xl font-bold text-white tabular-nums">
                      {quotas.staff_used} / {quotas.max_staff}
                    </p>
                    <p className="text-[11px] text-zinc-400">Active owners &amp; teachers</p>
                  </LiquidGlassCard>

                  <LiquidGlassCard className="p-5 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <p className="text-[11px] uppercase tracking-wider text-zinc-400 font-semibold">
                        AI Credits
                      </p>
                      <SquircleIcon tone="amber" size="xs">
                        <Cpu className="w-3.5 h-3.5" strokeWidth={1.75} />
                      </SquircleIcon>
                    </div>
                    <p className="text-2xl font-bold text-amber-300 tabular-nums">
                      {quotas.used_ai_credits} / {quotas.monthly_ai_credits}
                    </p>
                    <p className="text-[11px] text-zinc-400">Monthly allocation</p>
                  </LiquidGlassCard>

                  <LiquidGlassCard className="p-5 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <p className="text-[11px] uppercase tracking-wider text-zinc-400 font-semibold">
                        Cohort Avg Band
                      </p>
                      <SquircleIcon tone="emerald" size="xs">
                        <GraduationCap className="w-3.5 h-3.5" strokeWidth={1.75} />
                      </SquircleIcon>
                    </div>
                    <p className="text-2xl font-bold text-emerald-400 tabular-nums">
                      {overview.average_overall_band != null
                        ? overview.average_overall_band.toFixed(1)
                        : '—'}
                    </p>
                    <p className="text-[11px] text-zinc-400 tabular-nums">
                      {overview.total_submissions} enterprise submissions
                    </p>
                  </LiquidGlassCard>

                  <LiquidGlassCard className="p-5 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <p className="text-[11px] uppercase tracking-wider text-zinc-400 font-semibold">
                        At-Risk Students
                      </p>
                      <SquircleIcon tone="amber" size="xs">
                        <AlertTriangle className="w-3.5 h-3.5" strokeWidth={1.75} />
                      </SquircleIcon>
                    </div>
                    <p className="text-2xl font-bold text-[#F59E0B] tabular-nums">
                      {overview.at_risk_students.length}
                    </p>
                    <p className="text-[11px] text-zinc-400">Band &lt; 6.0 or 7d inactive</p>
                  </LiquidGlassCard>
                </div>

                {/* 4-Module Band Averages */}
                <LiquidGlassCard className="p-5">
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
                      <LiquidGlassCard
                        key={m.label}
                        inner
                        className="p-4 flex items-center justify-between"
                      >
                        <span className="text-xs font-semibold text-zinc-300">{m.label}</span>
                        <span className="text-lg font-bold font-mono tabular-nums text-white">
                          {m.value != null ? m.value.toFixed(1) : '—'}
                        </span>
                      </LiquidGlassCard>
                    ))}
                  </div>
                </LiquidGlassCard>

                {/* At-Risk + Recent Submissions */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                  <LiquidGlassCard className="lg:col-span-5 p-5 space-y-3">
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
                            className="p-3.5 lg-card-inner border-amber-500/25 space-y-1.5"
                          >
                            <div className="flex items-center justify-between">
                              <p className="text-xs font-bold text-white">{st.name}</p>
                              <span className="text-[11px] font-mono tabular-nums text-amber-300">
                                Avg {st.average_band != null ? st.average_band.toFixed(1) : '—'}
                              </span>
                            </div>
                            <p className="text-[11px] text-zinc-400 tabular-nums">
                              {st.batch_name} · {st.submission_count} submissions
                            </p>
                            <div className="flex flex-wrap gap-1">
                              {st.reasons.map((r, i) => (
                                <span
                                  key={i}
                                  className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/12 border border-amber-400/25 text-amber-300"
                                >
                                  {r}
                                </span>
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </LiquidGlassCard>

                  <LiquidGlassCard className="lg:col-span-7 p-5 space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                        Recent Student Submissions
                      </h3>
                      <button
                        type="button"
                        onClick={() => setCurrentSubView('evaluation_studio')}
                        className="text-xs text-[#F59E0B] hover:text-amber-300 font-semibold inline-flex items-center gap-1 transition-colors"
                      >
                        Open Evaluation Studio
                        <ChevronRight className="w-3.5 h-3.5" strokeWidth={1.75} />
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
                            className="p-3.5 lg-card-inner flex flex-wrap items-center justify-between gap-3 text-xs"
                          >
                            <div className="min-w-0">
                              <p className="font-semibold text-white truncate">
                                {sub.student_name}{' '}
                                <span className="text-[10px] uppercase text-[#F59E0B] ml-1.5">
                                  {sub.module}
                                </span>
                              </p>
                              <p className="text-[11px] text-zinc-400 truncate">
                                {sub.batch_name} · {sub.title}
                              </p>
                            </div>
                            <div className="flex items-center gap-3">
                              <span className="font-mono font-bold tabular-nums text-white">
                                Band {sub.effective_band != null ? sub.effective_band.toFixed(1) : '—'}
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedSubmissionId(sub.id);
                                  setCurrentSubView('evaluation_studio');
                                }}
                                className="px-3 py-1.5 rounded-full lg-btn-glass font-medium"
                              >
                                Review
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </LiquidGlassCard>
                </div>
              </LiquidTabPanel>
            )}

            {currentSubView === 'batch_roster' && (
              <LiquidTabPanel tabKey="batch_roster">
                <BatchRosterView key={overview.organization.id} />
              </LiquidTabPanel>
            )}

            {currentSubView === 'evaluation_studio' && (
              <LiquidTabPanel tabKey="evaluation_studio">
                <UnifiedEvaluationStudio
                  key={overview.organization.id}
                  initialSubmissionId={selectedSubmissionId}
                />
              </LiquidTabPanel>
            )}

            {currentSubView === 'community_manager' && (
              <LiquidTabPanel tabKey="community_manager">
                <OrgCommunityManagerView
                  key={overview.organization.id}
                  orgId={overview.organization.id}
                  orgName={overview.organization.name}
                  readOnly={isSuperAdminInspecting && inspectReadOnly}
                />
              </LiquidTabPanel>
            )}

            {currentSubView === 'team_partners' && (
              <LiquidTabPanel tabKey="team_partners">
                <TeamPartnersView key={overview.organization.id} onUpdated={() => loadOverview()} />
              </LiquidTabPanel>
            )}

            {currentSubView === 'vector_repos' && (
              <LiquidTabPanel tabKey="vector_repos">
                <InstituteKnowledgeBase key={overview.organization.id} />
              </LiquidTabPanel>
            )}

            {isSuperAdminInspecting && currentSubView === 'root_telemetry' && (
              <LiquidTabPanel tabKey="root_telemetry">
                <RootTelemetryView
                  orgId={overview.organization.id}
                  onOrgMutated={() => loadOverview(true)}
                />
              </LiquidTabPanel>
            )}
          </AnimatePresence>
        </div>
      </main>
    </div>
  );
};

export default OrgSpaceView;
