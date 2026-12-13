import React, { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Activity,
  Ban,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Cpu,
  DollarSign,
  KeyRound,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sliders,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  getOrgTelemetryAdmin,
  OrgTelemetryResponse,
  updateOrganizationAdmin,
} from '../../../services/superadminService';
import {
  LIQUID_SPRING,
  LiquidGlassCard,
  SquircleIcon,
} from '../EnterpriseGlassPrimitives';

interface RootTelemetryViewProps {
  orgId: string;
  onOrgMutated?: () => Promise<void> | void;
}

const HEALTH_STYLE: Record<string, { label: string; cls: string }> = {
  healthy: {
    label: 'Healthy',
    cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30',
  },
  low_usage: {
    label: 'Low Usage',
    cls: 'bg-amber-500/15 text-amber-300 border-amber-400/30',
  },
  at_risk: {
    label: 'At Risk',
    cls: 'bg-rose-500/15 text-rose-300 border-rose-400/30',
  },
  suspended: {
    label: 'Suspended',
    cls: 'bg-rose-500/20 text-rose-200 border-rose-400/40',
  },
};

export const RootTelemetryView: React.FC<RootTelemetryViewProps> = ({
  orgId,
  onOrgMutated,
}) => {
  const [data, setData] = useState<OrgTelemetryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Quick Root Enforcement controls
  const [enforcing, setEnforcing] = useState(false);
  const [quotaEditorOpen, setQuotaEditorOpen] = useState(false);
  const [maxStudentsInput, setMaxStudentsInput] = useState<number>(50);
  const [maxStaffInput, setMaxStaffInput] = useState<number>(5);
  const [monthlyCreditsInput, setMonthlyCreditsInput] = useState<number>(1000);
  const [suspendConfirmOpen, setSuspendConfirmOpen] = useState(false);
  const [suspendReason, setSuspendReason] = useState('');

  const loadTelemetry = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await getOrgTelemetryAdmin(orgId);
      setData(res);
      setMaxStudentsInput(res.seat_adoption.max_students);
      setMaxStaffInput(res.seat_adoption.max_staff);
      setMonthlyCreditsInput(res.ai_credits.ai_credits_limit);
      setSuspendReason(res.organization.suspension_reason || '');
    } catch (err: any) {
      setError(err?.message || 'Unable to load Root Telemetry.');
    } finally {
      setLoading(false);
    }
  }, [orgId]);

  useEffect(() => {
    loadTelemetry();
  }, [loadTelemetry]);

  const handleCopy = async (val: string, key: string) => {
    try {
      await navigator.clipboard.writeText(val);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1600);
    } catch {
      toast.error('Copy failed');
    }
  };

  const handleAddBonusCredits = async (bonus: number) => {
    if (!data) return;
    setEnforcing(true);
    try {
      const nextLimit = (data.ai_credits.ai_credits_limit || 0) + bonus;
      await updateOrganizationAdmin(orgId, { monthly_ai_credits: nextLimit });
      toast.success(`Added +${bonus} AI credits (limit now ${nextLimit.toLocaleString()}).`);
      await Promise.all([loadTelemetry(), Promise.resolve(onOrgMutated?.())]);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to update AI credits.');
    } finally {
      setEnforcing(false);
    }
  };

  const handleSaveQuotas = async (e: React.FormEvent) => {
    e.preventDefault();
    setEnforcing(true);
    try {
      await updateOrganizationAdmin(orgId, {
        max_students: maxStudentsInput,
        max_staff: maxStaffInput,
        monthly_ai_credits: monthlyCreditsInput,
      });
      toast.success('Tenant quotas updated cleanly.');
      setQuotaEditorOpen(false);
      await Promise.all([loadTelemetry(), Promise.resolve(onOrgMutated?.())]);
    } catch (err: any) {
      toast.error(err?.message || 'Failed saving quotas.');
    } finally {
      setEnforcing(false);
    }
  };

  const handleRotateJoinCode = async () => {
    setEnforcing(true);
    try {
      const res = await updateOrganizationAdmin(orgId, { regenerate_join_code: true });
      toast.success(`Rotated join code to ${res.organization.join_code}`);
      await Promise.all([loadTelemetry(), Promise.resolve(onOrgMutated?.())]);
    } catch (err: any) {
      toast.error(err?.message || 'Failed rotating join code.');
    } finally {
      setEnforcing(false);
    }
  };

  const handleToggleSuspend = async () => {
    if (!data) return;
    const isSuspended = data.organization.status === 'suspended';
    setEnforcing(true);
    try {
      await updateOrganizationAdmin(orgId, {
        status: isSuspended ? 'active' : 'suspended',
        suspended_reason: isSuspended ? undefined : suspendReason.trim() || 'Policy or billing hold by Super Admin',
      });
      toast.success(isSuspended ? 'Organization reactivated.' : 'Organization suspended.');
      setSuspendConfirmOpen(false);
      await Promise.all([loadTelemetry(), Promise.resolve(onOrgMutated?.())]);
    } catch (err: any) {
      toast.error(err?.message || 'Failed updating organization status.');
    } finally {
      setEnforcing(false);
    }
  };

  if (loading && !data) {
    return (
      <LiquidGlassCard className="p-10 text-center space-y-3">
        <div className="w-7 h-7 border-2 border-[#F59E0B]/30 border-t-[#F59E0B] rounded-full animate-spin mx-auto" />
        <p className="text-xs text-zinc-400">Aggregating Root Tenant Telemetry from Supabase...</p>
      </LiquidGlassCard>
    );
  }

  if (error || !data) {
    return (
      <LiquidGlassCard className="border-rose-500/30 p-8 text-center space-y-3">
        <p className="text-sm font-semibold text-rose-300">{error || 'Telemetry unavailable'}</p>
        <button
          type="button"
          onClick={loadTelemetry}
          className="px-4 py-2 rounded-full lg-btn-glass text-xs font-semibold"
        >
          Retry Telemetry
        </button>
      </LiquidGlassCard>
    );
  }

  const { organization, seat_adoption, ai_credits, grading_sla, recent_audit_logs } = data;
  const health = HEALTH_STYLE[seat_adoption.health_status] || HEALTH_STYLE.healthy;
  const modTotal = Math.max(
    1,
    ai_credits.module_breakdown.writing +
      ai_credits.module_breakdown.speaking +
      ai_credits.module_breakdown.reading +
      ai_credits.module_breakdown.listening
  );

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={LIQUID_SPRING}
      className="space-y-6"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-[#F59E0B] mb-1">
            <ShieldCheck className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>Super Admin Exclusive · Tenant Root Telemetry</span>
          </div>
          <h2 className="text-xl font-bold tracking-tight text-white">
            {organization.name} — Unit Economics &amp; Compliance
          </h2>
          <p className="text-xs text-zinc-400 mt-0.5">
            Live cross-tenant diagnostics invisible to tenant owners &amp; staff.
          </p>
        </div>

        <button
          type="button"
          onClick={loadTelemetry}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full lg-btn-glass text-xs font-medium"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} strokeWidth={1.75} />
          <span>Refresh Telemetry</span>
        </button>
      </div>

      {/* Row 1: 4 Executive Telemetry KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <LiquidGlassCard className="p-5 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] uppercase tracking-wider text-zinc-400 font-semibold">
              Tenant Health &amp; 7d Seats
            </span>
            <span className={`px-2 py-0.5 rounded-full border text-[10px] font-semibold ${health.cls}`}>
              {health.label}
            </span>
          </div>
          <p className="text-2xl font-bold text-white tabular-nums">
            {seat_adoption.active_students_7d} / {seat_adoption.students_enrolled}
          </p>
          <p className="text-[11px] text-zinc-400 tabular-nums">
            {seat_adoption.adoption_rate_pct}% 7d active · {seat_adoption.student_utilization_pct}% seat cap (
            {seat_adoption.students_enrolled}/{seat_adoption.max_students})
          </p>
        </LiquidGlassCard>

        <LiquidGlassCard className="p-5 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] uppercase tracking-wider text-zinc-400 font-semibold">
              AI Credit Burn &amp; Runway
            </span>
            <SquircleIcon tone="amber" size="xs">
              <Cpu className="w-3.5 h-3.5" strokeWidth={1.75} />
            </SquircleIcon>
          </div>
          <p className="text-2xl font-bold text-amber-300 tabular-nums">
            {ai_credits.ai_credits_used.toLocaleString()} / {ai_credits.ai_credits_limit.toLocaleString()}
          </p>
          <p className="text-[11px] text-zinc-400 tabular-nums">
            {ai_credits.avg_daily_burn}/day burn ·{' '}
            {ai_credits.projected_days_remaining != null
              ? `${ai_credits.projected_days_remaining}d runway`
              : `${ai_credits.credits_remaining.toLocaleString()} left`}
          </p>
        </LiquidGlassCard>

        <LiquidGlassCard className="p-5 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] uppercase tracking-wider text-zinc-400 font-semibold">
              Estimated API Cost
            </span>
            <SquircleIcon tone="emerald" size="xs">
              <DollarSign className="w-3.5 h-3.5" strokeWidth={1.75} />
            </SquircleIcon>
          </div>
          <p className="text-2xl font-bold text-white tabular-nums">
            ${ai_credits.estimated_api_cost_usd.toFixed(2)}{' '}
            <span className="text-xs font-normal text-zinc-400">USD</span>
          </p>
          <p className="text-[11px] text-zinc-400 tabular-nums">
            Est. from {ai_credits.module_breakdown.writing}W · {ai_credits.module_breakdown.speaking}S ·{' '}
            {ai_credits.module_breakdown.reading + ai_credits.module_breakdown.listening}L/R
          </p>
        </LiquidGlassCard>

        <LiquidGlassCard className="p-5 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] uppercase tracking-wider text-zinc-400 font-semibold">
              Teacher Grading SLA
            </span>
            <SquircleIcon tone="sky" size="xs">
              <Clock className="w-3.5 h-3.5" strokeWidth={1.75} />
            </SquircleIcon>
          </div>
          <p className="text-2xl font-bold text-white tabular-nums">
            {grading_sla.pending_teacher_reviews}{' '}
            <span className="text-xs font-normal text-zinc-400">pending</span>
          </p>
          <p className="text-[11px] text-zinc-400 tabular-nums">
            {grading_sla.teacher_verified_count} verified ·{' '}
            {grading_sla.avg_review_turnaround_hours != null
              ? `${grading_sla.avg_review_turnaround_hours}h avg SLA`
              : 'No SLA samples yet'}
          </p>
        </LiquidGlassCard>
      </div>

      {/* Row 2: Deep Diagnostics */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Submission & Pipeline Mix + Tenant Identifiers */}
        <LiquidGlassCard className="lg:col-span-5 p-5 space-y-5">
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-400 mb-3 tabular-nums">
              Submission &amp; Pipeline Mix ({grading_sla.total_submissions} total)
            </h3>
            <div className="space-y-3">
              {[
                { label: 'Writing', count: ai_credits.module_breakdown.writing, color: 'bg-[#F59E0B]' },
                { label: 'Speaking', count: ai_credits.module_breakdown.speaking, color: 'bg-sky-400' },
                { label: 'Reading', count: ai_credits.module_breakdown.reading, color: 'bg-emerald-400' },
                { label: 'Listening', count: ai_credits.module_breakdown.listening, color: 'bg-zinc-200' },
              ].map((m) => (
                <div key={m.label}>
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="text-zinc-200 font-medium">{m.label}</span>
                    <span className="font-mono text-zinc-400 tabular-nums">{m.count}</span>
                  </div>
                  <div className="h-2 rounded-full lg-track overflow-hidden">
                    <div
                      className={`h-full rounded-full ${m.color} transition-all duration-300`}
                      style={{ width: `${Math.round((m.count / modTotal) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="pt-4 border-t border-white/[0.07] space-y-2.5 text-xs">
            <h4 className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
              Tenant Identifiers
            </h4>
            <div className="flex items-center justify-between gap-2 lg-well rounded-[14px] px-3 py-2">
              <span className="text-zinc-400">Org UUID</span>
              <button
                type="button"
                onClick={() => handleCopy(organization.id, 'uuid')}
                className="font-mono text-[11px] text-zinc-200 hover:text-white inline-flex items-center gap-1.5 truncate"
              >
                <span className="truncate max-w-[190px]">{organization.id}</span>
                {copiedKey === 'uuid' ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" strokeWidth={1.75} />
                ) : (
                  <Copy className="w-3.5 h-3.5 text-zinc-500" strokeWidth={1.75} />
                )}
              </button>
            </div>

            <div className="flex items-center justify-between gap-2 lg-well rounded-[14px] px-3 py-2">
              <span className="text-zinc-400">Join Code</span>
              <button
                type="button"
                onClick={() => handleCopy(organization.join_code || '', 'code')}
                className="font-mono text-[11px] text-amber-300 hover:text-amber-200 inline-flex items-center gap-1.5"
              >
                <span>{organization.join_code || '—'}</span>
                {copiedKey === 'code' ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" strokeWidth={1.75} />
                ) : (
                  <Copy className="w-3.5 h-3.5 text-zinc-500" strokeWidth={1.75} />
                )}
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1 text-[11px]">
              <div className="lg-card-inner px-3 py-2">
                <span className="text-zinc-500 block">Owner Gmail</span>
                <span className="text-zinc-200 font-medium truncate block">
                  {organization.owner_email || '—'}
                </span>
              </div>
              <div className="lg-card-inner px-3 py-2">
                <span className="text-zinc-500 block">Plan / Staff</span>
                <span className="text-zinc-200 font-medium uppercase tabular-nums">
                  {organization.plan_tier} · {seat_adoption.staff_count}/{seat_adoption.max_staff}
                </span>
              </div>
              <div className="lg-card-inner px-3 py-2">
                <span className="text-zinc-500 block">Status</span>
                <span
                  className={
                    organization.status === 'suspended'
                      ? 'text-rose-400 font-semibold uppercase'
                      : 'text-emerald-400 font-semibold uppercase'
                  }
                >
                  {organization.status}
                </span>
              </div>
              <div className="lg-card-inner px-3 py-2">
                <span className="text-zinc-500 block">Provisioned</span>
                <span className="text-zinc-200 tabular-nums">
                  {organization.created_at ? new Date(organization.created_at).toLocaleDateString() : '—'}
                </span>
              </div>
            </div>
          </div>
        </LiquidGlassCard>

        {/* Right: Org-Scoped Audit Trail */}
        <LiquidGlassCard className="lg:col-span-7 p-5 flex flex-col">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <SquircleIcon tone="amber" size="xs">
                <Activity className="w-3.5 h-3.5" strokeWidth={1.75} />
              </SquircleIcon>
              <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                Org-Scoped Audit Trail (Latest 15)
              </h3>
            </div>
            <span className="text-[11px] font-mono text-zinc-500 tabular-nums">
              {recent_audit_logs.length} event{recent_audit_logs.length === 1 ? '' : 's'}
            </span>
          </div>

          {recent_audit_logs.length === 0 ? (
            <div className="flex-1 flex items-center justify-center py-10 text-xs text-zinc-500">
              No audit log entries recorded for this organization yet.
            </div>
          ) : (
            <div className="divide-y divide-white/[0.06] overflow-y-auto lg-scroll max-h-[380px] pr-1">
              {recent_audit_logs.map((log) => (
                <div key={log.id} className="py-3 flex flex-wrap items-start justify-between gap-2 text-xs">
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="px-2 py-0.5 rounded-full bg-amber-500/12 border border-amber-400/25 text-amber-300 font-mono text-[10px]">
                        {log.action}
                      </span>
                      <span className="text-zinc-300 font-medium truncate">{log.actor_email}</span>
                    </div>
                    <p className="text-zinc-400 leading-relaxed">{log.summary}</p>
                  </div>
                  <span className="text-[10px] font-mono text-zinc-500 tabular-nums shrink-0">
                    {new Date(log.created_at).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </LiquidGlassCard>
      </div>

      {/* Bottom: Quick Root Enforcement Strip */}
      <LiquidGlassCard className="p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-300">
              Quick Root Enforcement Strip
            </h3>
            <p className="text-[11px] text-zinc-500">
              Immediate Super Admin controls (logged to platform_audit_logs).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={enforcing}
              onClick={() => handleAddBonusCredits(500)}
              className="px-3.5 py-1.5 rounded-full bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/30 text-amber-200 text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>+500 AI Credits</span>
            </button>
            <button
              type="button"
              disabled={enforcing}
              onClick={() => setQuotaEditorOpen((v) => !v)}
              className="px-3.5 py-1.5 rounded-full lg-btn-glass text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <Sliders className="w-3.5 h-3.5 text-zinc-400" strokeWidth={1.75} />
              <span>Adjust Quotas</span>
            </button>
            <button
              type="button"
              disabled={enforcing}
              onClick={handleRotateJoinCode}
              className="px-3.5 py-1.5 rounded-full lg-btn-glass text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <KeyRound className="w-3.5 h-3.5 text-zinc-400" strokeWidth={1.75} />
              <span>Rotate Join Code</span>
            </button>
            <button
              type="button"
              disabled={enforcing}
              onClick={() => setSuspendConfirmOpen((v) => !v)}
              className={`px-3.5 py-1.5 rounded-full border text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 ${
                organization.status === 'suspended'
                  ? 'bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-400/35 text-emerald-200'
                  : 'lg-btn-crimson'
              }`}
            >
              {organization.status === 'suspended' ? (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>Reactivate Org</span>
                </>
              ) : (
                <>
                  <Ban className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>Suspend Org</span>
                </>
              )}
            </button>
          </div>
        </div>

        {quotaEditorOpen && (
          <form onSubmit={handleSaveQuotas} className="pt-3 border-t border-white/[0.07] grid grid-cols-1 sm:grid-cols-4 gap-3 items-end text-xs">
            <div>
              <label className="block text-zinc-400 mb-1">Max Students</label>
              <input
                type="number"
                min={5}
                value={maxStudentsInput}
                onChange={(e) => setMaxStudentsInput(Number(e.target.value))}
                className="w-full lg-input rounded-xl px-3 py-2 font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-zinc-400 mb-1">Max Staff</label>
              <input
                type="number"
                min={1}
                value={maxStaffInput}
                onChange={(e) => setMaxStaffInput(Number(e.target.value))}
                className="w-full lg-input rounded-xl px-3 py-2 font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-zinc-400 mb-1">Monthly AI Credits</label>
              <input
                type="number"
                min={50}
                value={monthlyCreditsInput}
                onChange={(e) => setMonthlyCreditsInput(Number(e.target.value))}
                className="w-full lg-input rounded-xl px-3 py-2 font-mono tabular-nums"
              />
            </div>
            <button
              type="submit"
              disabled={enforcing}
              className="py-2 px-4 rounded-xl bg-[#F59E0B] hover:bg-amber-400 text-[#090A0E] font-bold transition-colors"
            >
              Save Quotas
            </button>
          </form>
        )}

        {suspendConfirmOpen && (
          <div className="pt-3 border-t border-white/[0.07] flex flex-wrap items-center gap-3 text-xs">
            {organization.status !== 'suspended' && (
              <input
                type="text"
                value={suspendReason}
                onChange={(e) => setSuspendReason(e.target.value)}
                placeholder="Reason for suspension..."
                className="flex-1 min-w-[220px] lg-input rounded-xl px-3 py-2"
              />
            )}
            <button
              type="button"
              disabled={enforcing}
              onClick={handleToggleSuspend}
              className={`px-4 py-2 rounded-xl font-bold ${
                organization.status === 'suspended'
                  ? 'bg-emerald-500 hover:bg-emerald-400 text-[#090A0E]'
                  : 'lg-btn-crimson'
              }`}
            >
              {organization.status === 'suspended' ? 'Confirm Reactivation' : 'Confirm Suspension'}
            </button>
          </div>
        )}
      </LiquidGlassCard>
    </motion.div>
  );
};
