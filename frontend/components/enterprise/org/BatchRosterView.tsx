import React, { useEffect, useState } from 'react';
import {
  Award,
  BookOpen,
  Check,
  Clock,
  Copy,
  KeyRound,
  Mail,
  Plus,
  RefreshCw,
  Trash2,
  UserCheck,
  UserPlus,
  UserX,
  Users,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  createOrgBatch,
  createOrgInvite,
  decideOrgJoinRequest,
  getStudentHistory,
  listOrgBatches,
  listOrgJoinRequests,
  listOrgStudents,
  OrgBatch,
  OrgJoinRequest,
  OrgStudentMember,
  OrgSummary,
  PendingOrgInvite,
  regenerateJoinCode,
  revokeOrgInvite,
  StudentHistoryResponse,
} from '../../../services/orgService';
import {
  LiquidGlassCard,
  LiquidGlassModal,
  SquircleIcon,
} from '../EnterpriseGlassPrimitives';

export const BatchRosterView: React.FC = () => {
  const [organization, setOrganization] = useState<OrgSummary | null>(null);
  const [batches, setBatches] = useState<OrgBatch[]>([]);
  const [students, setStudents] = useState<OrgStudentMember[]>([]);
  const [pendingInvites, setPendingInvites] = useState<PendingOrgInvite[]>([]);
  const [joinRequests, setJoinRequests] = useState<OrgJoinRequest[]>([]);
  const [requestBatchById, setRequestBatchById] = useState<Record<string, string>>({});
  const [decidingRequestId, setDecidingRequestId] = useState<string | null>(null);
  const [regeneratingCode, setRegeneratingCode] = useState(false);
  const [loading, setLoading] = useState(true);

  const [newBatchName, setNewBatchName] = useState('');
  const [newBatchTarget, setNewBatchTarget] = useState('7.0');
  const [creatingBatch, setCreatingBatch] = useState(false);

  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteBatchId, setInviteBatchId] = useState<string>('');
  const [sendingInvite, setSendingInvite] = useState(false);
  const [lastInviteResult, setLastInviteResult] = useState<{
    email: string;
    inviteUrl: string;
    emailSent: boolean;
    reason?: string | null;
  } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [selectedHistory, setSelectedHistory] = useState<StudentHistoryResponse | null>(null);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [batchRes, studentRes, jrRes] = await Promise.all([
        listOrgBatches(),
        listOrgStudents(),
        listOrgJoinRequests(),
      ]);
      const loadedBatches = batchRes.batches || [];
      setOrganization(studentRes.organization || batchRes.organization || null);
      setBatches(loadedBatches);
      setStudents(studentRes.students || []);
      setPendingInvites(studentRes.pending_invitations || []);
      setJoinRequests(jrRes.requests || []);
      if (loadedBatches.length > 0 && !inviteBatchId) {
        setInviteBatchId(loadedBatches[0].id);
      }
    } catch (err: any) {
      toast.error(err?.message || 'Failed to load batch roster.');
    } finally {
      setLoading(false);
    }
  };

  const handleRegenerateCode = async () => {
    setRegeneratingCode(true);
    try {
      const res = await regenerateJoinCode();
      setOrganization((prev) =>
        prev ? { ...prev, join_code: res.join_code } : res.organization
      );
      toast.success(`New secret join code generated: ${res.join_code}`);
    } catch (err: any) {
      toast.error(err?.message || 'Unable to regenerate join code.');
    } finally {
      setRegeneratingCode(false);
    }
  };

  const handleJoinRequestDecision = async (
    reqItem: OrgJoinRequest,
    decision: 'accept' | 'decline'
  ) => {
    setDecidingRequestId(reqItem.id);
    try {
      const chosenBatch =
        decision === 'accept'
          ? requestBatchById[reqItem.id] || batches[0]?.id || null
          : null;
      await decideOrgJoinRequest(reqItem.id, {
        decision,
        batch_id: chosenBatch,
      });
      toast.success(
        decision === 'accept'
          ? `Approved ${reqItem.user_email} into workspace!`
          : `Declined join request from ${reqItem.user_email}.`
      );
      await loadAll();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to process join request.');
    } finally {
      setDecidingRequestId(null);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleCreateBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBatchName.trim()) return;
    setCreatingBatch(true);
    try {
      const res = await createOrgBatch({
        name: newBatchName.trim(),
        target_band: parseFloat(newBatchTarget) || 7.0,
      });
      toast.success(`Batch "${res.batch.name}" created.`);
      setNewBatchName('');
      await loadAll();
    } catch (err: any) {
      toast.error(err?.message || 'Unable to create batch.');
    } finally {
      setCreatingBatch(false);
    }
  };

  const handleSendInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = inviteEmail.trim();
    if (!clean) return;

    setSendingInvite(true);
    setLastInviteResult(null);
    try {
      const res = await createOrgInvite({
        email: clean,
        batch_id: inviteBatchId || null,
        role: 'student',
      });
      setLastInviteResult({
        email: clean,
        inviteUrl: res.invite_url,
        emailSent: res.email_sent,
        reason: res.email_error || res.email_reason,
      });
      if (res.email_sent) {
        toast.success(`Invite email sent to ${clean}!`);
      } else {
        toast.warning(
          res.email_error || res.email_reason || 'Invite link created (SMTP failed).'
        );
      }
      setInviteEmail('');
      await loadAll();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to create invitation.');
    } finally {
      setSendingInvite(false);
    }
  };

  const handleRevokeInvite = async (inviteId: string) => {
    try {
      await revokeOrgInvite(inviteId);
      toast.success('Invitation revoked.');
      setPendingInvites((prev) => prev.filter((inv) => inv.id !== inviteId));
    } catch (err: any) {
      toast.error(err?.message || 'Failed to revoke invitation.');
    }
  };

  const handleCopy = async (text: string, id: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      toast.success('Join link copied to clipboard.');
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      toast.error('Copy failed. Please select and copy manually.');
    }
  };

  const openStudentHistory = async (memberId: string) => {
    setHistoryOpen(true);
    setHistoryLoading(true);
    setSelectedHistory(null);
    try {
      const data = await getStudentHistory(memberId);
      setSelectedHistory(data);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to load student history.');
      setHistoryOpen(false);
    } finally {
      setHistoryLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header + Primary Actions */}
      <LiquidGlassCard className="p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-white tracking-tight">
            Batch Roster &amp; Gmail Invites
          </h2>
          <p className="text-xs text-zinc-400 mt-0.5">
            Create batches, invite students by Gmail, and click any joined student to view their live Student Panel history.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={loadAll}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full lg-btn-glass text-xs disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} strokeWidth={1.75} />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => {
              setLastInviteResult(null);
              setInviteOpen(true);
            }}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-full lg-btn-primary text-xs"
          >
            <UserPlus className="w-4 h-4" strokeWidth={1.75} />
            Invite Student via Gmail
          </button>
        </div>
      </LiquidGlassCard>

      {/* Secret Join Code Card */}
      <LiquidGlassCard className="p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#F59E0B]">
            <KeyRound className="w-3.5 h-3.5" strokeWidth={1.75} />
            Secret Student Join Code
          </div>
          <p className="text-xs text-zinc-400">
            Share this code with your students so they can submit a join request with their name/roll note from the sidebar switcher.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <code className="px-4 py-2 rounded-[14px] lg-well border-amber-400/30 text-sm font-mono font-bold text-amber-300 tracking-wider tabular-nums">
            {organization?.join_code || 'LOADING...'}
          </code>
          <button
            type="button"
            disabled={!organization?.join_code}
            onClick={() => organization?.join_code && handleCopy(organization.join_code, 'org-join-code')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full lg-btn-primary text-xs disabled:opacity-50"
          >
            {copiedId === 'org-join-code' ? (
              <Check className="w-3.5 h-3.5 text-emerald-600" strokeWidth={1.75} />
            ) : (
              <Copy className="w-3.5 h-3.5" strokeWidth={1.75} />
            )}
            Copy Code
          </button>
          <button
            type="button"
            disabled={regeneratingCode}
            onClick={handleRegenerateCode}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full lg-btn-glass text-xs font-medium disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${regeneratingCode ? 'animate-spin' : ''}`} strokeWidth={1.75} />
            {regeneratingCode ? 'Regenerating...' : 'Regenerate'}
          </button>
        </div>
      </LiquidGlassCard>

      {/* Pending Join Requests (Secret Code Submissions) */}
      <LiquidGlassCard className="overflow-hidden">
        <div className="px-5 py-3.5 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <SquircleIcon tone="amber" size="xs">
              <UserCheck className="w-3.5 h-3.5" strokeWidth={1.75} />
            </SquircleIcon>
            <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-300 tabular-nums">
              Pending Join Requests ({joinRequests.filter((r) => r.status === 'pending').length})
            </h3>
          </div>
          <span className="text-[11px] text-zinc-500">
            Approve or decline students requesting access with your join code
          </span>
        </div>

        {joinRequests.length === 0 ? (
          <div className="p-6 text-center text-xs text-zinc-500">
            No join code requests submitted yet.
          </div>
        ) : (
          <div className="divide-y divide-white/[0.06]">
            {joinRequests.map((jr) => {
              const isPending = jr.status === 'pending';
              const selectedBatchId = requestBatchById[jr.id] ?? (batches[0]?.id || '');
              return (
                <div
                  key={jr.id}
                  className="px-5 py-4 flex flex-wrap items-center justify-between gap-4 text-xs"
                >
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-semibold text-white">
                        {jr.student_name || jr.user_email}
                      </span>
                      <span className="text-zinc-400">{jr.user_email}</span>
                      <span
                        className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full border ${
                          isPending
                            ? 'bg-amber-500/15 text-amber-300 border-amber-400/30'
                            : jr.status === 'accepted'
                              ? 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30'
                              : 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                        }`}
                      >
                        {jr.status}
                      </span>
                    </div>
                    {jr.student_note && (
                      <p className="text-xs text-zinc-300 lg-well rounded-[14px] px-3 py-1.5 w-fit max-w-2xl">
                        Note: {jr.student_note}
                      </p>
                    )}
                    <p className="text-[11px] text-zinc-500 tabular-nums">
                      Submitted {new Date(jr.created_at).toLocaleString()} · Code {jr.code_used}
                    </p>
                  </div>

                  {isPending && (
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {batches.length > 0 && (
                        <select
                          value={selectedBatchId}
                          onChange={(e) =>
                            setRequestBatchById((prev) => ({ ...prev, [jr.id]: e.target.value }))
                          }
                          className="lg-input rounded-full px-3 py-1.5 text-xs cursor-pointer"
                        >
                          {batches.map((b) => (
                            <option key={b.id} value={b.id} className="bg-[#121419]">
                              {b.name}
                            </option>
                          ))}
                        </select>
                      )}
                      <button
                        type="button"
                        disabled={decidingRequestId === jr.id}
                        onClick={() => handleJoinRequestDecision(jr, 'accept')}
                        className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full lg-btn-primary font-semibold disabled:opacity-50"
                      >
                        <UserCheck className="w-3.5 h-3.5 text-emerald-600" strokeWidth={1.75} />
                        Accept
                      </button>
                      <button
                        type="button"
                        disabled={decidingRequestId === jr.id}
                        onClick={() => handleJoinRequestDecision(jr, 'decline')}
                        className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full lg-btn-crimson font-semibold disabled:opacity-50"
                      >
                        <UserX className="w-3.5 h-3.5" strokeWidth={1.75} />
                        Decline
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </LiquidGlassCard>

      {/* Batches Row + Create Batch */}
      <LiquidGlassCard className="p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-400 tabular-nums">
            Active Batches ({batches.length})
          </h3>
          <form onSubmit={handleCreateBatch} className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              required
              value={newBatchName}
              onChange={(e) => setNewBatchName(e.target.value)}
              placeholder="New batch name (e.g. Morning 8.0)"
              className="lg-input rounded-full px-3.5 py-1.5 text-xs w-56"
            />
            <input
              type="number"
              step="0.5"
              min="5"
              max="9"
              value={newBatchTarget}
              onChange={(e) => setNewBatchTarget(e.target.value)}
              className="lg-input rounded-full px-3 py-1.5 text-xs font-mono tabular-nums w-20"
              title="Target Band"
            />
            <button
              type="submit"
              disabled={creatingBatch}
              className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full lg-btn-primary text-xs disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5" strokeWidth={1.75} />
              {creatingBatch ? 'Adding...' : 'Create Batch'}
            </button>
          </form>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {batches.map((b) => (
            <LiquidGlassCard
              key={b.id}
              inner
              className="p-3.5 flex items-center justify-between"
            >
              <div>
                <p className="text-sm font-semibold text-white">{b.name}</p>
                <p className="text-[11px] text-zinc-400">
                  Target Band{' '}
                  <span className="font-mono tabular-nums text-emerald-400">
                    {Number(b.target_band || 7).toFixed(1)}
                  </span>
                </p>
              </div>
              <span className="text-xs font-mono tabular-nums px-2.5 py-1 rounded-full bg-white/[0.06] border border-white/[0.08] text-zinc-200">
                {b.student_count ?? 0} students
              </span>
            </LiquidGlassCard>
          ))}
        </div>
      </LiquidGlassCard>

      {/* Joined Students Table */}
      <LiquidGlassCard className="overflow-hidden">
        <div className="px-5 py-3.5 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <SquircleIcon tone="emerald" size="xs">
              <Users className="w-3.5 h-3.5" strokeWidth={1.75} />
            </SquircleIcon>
            <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-300 tabular-nums">
              Joined Students ({students.length})
            </h3>
          </div>
          <span className="text-[11px] text-zinc-500">
            Click any student row to inspect full Student Panel history
          </span>
        </div>

        {loading ? (
          <div className="p-8 text-center text-xs text-zinc-400">Loading joined students...</div>
        ) : students.length === 0 ? (
          <div className="p-10 text-center text-xs text-zinc-500">
            No students have joined this coaching workspace yet. Click <strong>Invite Student via Gmail</strong> to onboard your cohort.
          </div>
        ) : (
          <div className="overflow-x-auto lg-scroll">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-white/[0.08] text-[10px] uppercase tracking-wider text-zinc-400 bg-black/25">
                  <th className="px-5 py-3.5">Student</th>
                  <th className="px-5 py-3.5">Batch</th>
                  <th className="px-5 py-3.5">Attempts</th>
                  <th className="px-5 py-3.5">Latest Band</th>
                  <th className="px-5 py-3.5">Avg Band</th>
                  <th className="px-5 py-3.5">Last Active</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {students.map((st) => (
                  <tr
                    key={st.id}
                    onClick={() => openStudentHistory(st.id)}
                    className="hover:bg-white/[0.04] cursor-pointer transition-colors"
                  >
                    <td className="px-5 py-3.5">
                      <p className="font-semibold text-white">{st.display_name || st.email}</p>
                      <p className="text-[11px] text-zinc-400">{st.email}</p>
                    </td>
                    <td className="px-5 py-3.5">
                      <span className="px-2.5 py-0.5 rounded-full bg-white/[0.06] border border-white/[0.09] text-[11px] text-zinc-300">
                        {st.batch_name}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 font-mono tabular-nums text-zinc-200">{st.attempt_count}</td>
                    <td className="px-5 py-3.5 font-mono tabular-nums font-bold text-white">
                      {st.latest_band != null ? st.latest_band.toFixed(1) : '—'}
                    </td>
                    <td className="px-5 py-3.5 font-mono tabular-nums text-emerald-400 font-semibold">
                      {st.average_band != null ? st.average_band.toFixed(1) : '—'}
                    </td>
                    <td className="px-5 py-3.5 text-zinc-400 tabular-nums">
                      {st.last_active_at
                        ? new Date(st.last_active_at).toLocaleDateString()
                        : 'Not started'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </LiquidGlassCard>

      {/* Pending Invitations */}
      <LiquidGlassCard className="overflow-hidden">
        <div className="px-5 py-3.5 border-b border-white/[0.08] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <SquircleIcon tone="amber" size="xs">
              <Clock className="w-3.5 h-3.5" strokeWidth={1.75} />
            </SquircleIcon>
            <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-300 tabular-nums">
              Pending Invitations ({pendingInvites.length})
            </h3>
          </div>
        </div>

        {pendingInvites.length === 0 ? (
          <div className="p-6 text-center text-xs text-zinc-500">No pending invitations.</div>
        ) : (
          <div className="divide-y divide-white/[0.06]">
            {pendingInvites.map((inv) => (
              <div
                key={inv.id}
                className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs"
              >
                <div>
                  <p className="font-semibold text-white">{inv.invited_email}</p>
                  <p className="text-[11px] text-zinc-400 tabular-nums">
                    Batch: {inv.batch_name} · Expires {new Date(inv.expires_at).toLocaleDateString()}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleCopy(inv.invite_url, inv.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full lg-btn-glass"
                  >
                    {copiedId === inv.id ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" strokeWidth={1.75} />
                    ) : (
                      <Copy className="w-3.5 h-3.5" strokeWidth={1.75} />
                    )}
                    Copy Join Link
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRevokeInvite(inv.id)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full lg-btn-crimson font-semibold"
                  >
                    <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                    Revoke
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </LiquidGlassCard>

      {/* Invite Modal */}
      <LiquidGlassModal
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
        maxWidthClass="max-w-md"
        className="p-6 space-y-4"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <SquircleIcon tone="amber" size="sm">
              <Mail className="w-4 h-4" strokeWidth={1.75} />
            </SquircleIcon>
            <h3 className="text-base font-bold text-white tracking-tight">
              Invite Student via Gmail
            </h3>
          </div>
          <button
            type="button"
            onClick={() => setInviteOpen(false)}
            className="text-zinc-400 hover:text-white p-1 rounded-lg hover:bg-white/5"
          >
            <X className="w-4 h-4" strokeWidth={1.75} />
          </button>
        </div>

        <form onSubmit={handleSendInvite} className="space-y-3.5">
          <div>
            <label className="block text-[11px] font-semibold text-zinc-400 mb-1">
              Student Gmail / Email
            </label>
            <input
              type="email"
              required
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              placeholder="student@gmail.com"
              className="w-full lg-input rounded-xl px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-zinc-400 mb-1">
              Assign Batch
            </label>
            <select
              value={inviteBatchId}
              onChange={(e) => setInviteBatchId(e.target.value)}
              className="w-full lg-input rounded-xl px-3 py-2 text-sm cursor-pointer"
            >
              {batches.map((b) => (
                <option key={b.id} value={b.id} className="bg-[#121419]">
                  {b.name} (Target {Number(b.target_band || 7).toFixed(1)})
                </option>
              ))}
            </select>
          </div>

          <button
            type="submit"
            disabled={sendingInvite}
            className="w-full py-2.5 px-4 rounded-xl lg-btn-primary text-xs disabled:opacity-50"
          >
            {sendingInvite ? 'Sending Invitation...' : 'Send Invite & Generate Join Link'}
          </button>
        </form>

        {lastInviteResult && (
          <div
            className={`p-3.5 rounded-[14px] lg-well space-y-2 ${
              lastInviteResult.emailSent ? 'border-emerald-500/30' : 'border-amber-500/30'
            }`}
          >
            <p
              className={`text-xs font-semibold ${
                lastInviteResult.emailSent ? 'text-emerald-400' : 'text-amber-300'
              }`}
            >
              {lastInviteResult.emailSent
                ? `Invite email sent to ${lastInviteResult.email}!`
                : 'Gmail SMTP failed — invite saved with shareable link'}
            </p>
            {!lastInviteResult.emailSent && lastInviteResult.reason && (
              <p className="text-[11px] text-rose-300 break-words font-mono bg-rose-950/30 border border-rose-900/40 rounded-lg p-2">
                {lastInviteResult.reason}
              </p>
            )}
            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={lastInviteResult.inviteUrl}
                className="flex-1 lg-input rounded-lg px-2.5 py-1.5 text-[11px] font-mono"
              />
              <button
                type="button"
                onClick={() => handleCopy(lastInviteResult.inviteUrl, 'modal-link')}
                className="px-3 py-1.5 rounded-lg lg-btn-glass text-xs font-semibold inline-flex items-center gap-1"
              >
                <Copy className="w-3 h-3" strokeWidth={1.75} />
                Copy Invite Link
              </button>
            </div>
          </div>
        )}
      </LiquidGlassModal>

      {/* Student 360 History Modal */}
      <LiquidGlassModal
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        maxWidthClass="max-w-4xl"
        className="max-h-[88vh] flex flex-col overflow-hidden"
      >
        <div className="px-6 py-4 border-b border-white/[0.08] flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold text-white tracking-tight">
              {selectedHistory?.student?.display_name ||
                selectedHistory?.student?.email ||
                'Student 360 History'}
            </h3>
            {selectedHistory && (
              <p className="text-xs text-zinc-400 mt-0.5">
                {selectedHistory.student.email} · {selectedHistory.student.batch_name || 'Batch'}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => setHistoryOpen(false)}
            className="text-zinc-400 hover:text-white p-1.5 rounded-lg hover:bg-white/5"
          >
            <X className="w-5 h-5" strokeWidth={1.75} />
          </button>
        </div>

        <div className="p-6 overflow-y-auto lg-scroll space-y-6">
          {historyLoading || !selectedHistory ? (
            <div className="py-12 text-center text-xs text-zinc-400">
              Syncing Student Panel history across Writing, Speaking, Exam Attempts, Part Practice, and Study Plans...
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                <div className="p-3.5 lg-card-inner">
                  <p className="text-[10px] uppercase text-zinc-500 font-semibold">Writing Essays</p>
                  <p className="text-lg font-bold text-white tabular-nums mt-0.5">
                    {selectedHistory.writing_submissions.length}
                  </p>
                </div>
                <div className="p-3.5 lg-card-inner">
                  <p className="text-[10px] uppercase text-zinc-500 font-semibold">Speaking Calls</p>
                  <p className="text-lg font-bold text-white tabular-nums mt-0.5">
                    {selectedHistory.speaking_submissions.length}
                  </p>
                </div>
                <div className="p-3.5 lg-card-inner">
                  <p className="text-[10px] uppercase text-zinc-500 font-semibold">Mock Exams</p>
                  <p className="text-lg font-bold text-white tabular-nums mt-0.5">
                    {selectedHistory.exam_attempts.length}
                  </p>
                </div>
                <div className="p-3.5 lg-card-inner">
                  <p className="text-[10px] uppercase text-zinc-500 font-semibold">Part Practice</p>
                  <p className="text-lg font-bold text-white tabular-nums mt-0.5">
                    {selectedHistory.part_practice_attempts.length}
                  </p>
                </div>
                <div className="p-3.5 lg-card-inner">
                  <p className="text-[10px] uppercase text-zinc-500 font-semibold">Study Plan</p>
                  <p className="text-lg font-bold text-emerald-400 tabular-nums mt-0.5">
                    {selectedHistory.study_plan_summary.completion_pct}%
                  </p>
                  <p className="text-[10px] text-zinc-500 tabular-nums">
                    {selectedHistory.study_plan_summary.completed_tasks}/
                    {selectedHistory.study_plan_summary.total_tasks} tasks
                  </p>
                </div>
              </div>

              {/* Unified Exam & Practice Submissions */}
              <div className="space-y-2.5">
                <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-400 flex items-center gap-1.5 tabular-nums">
                  <Award className="w-3.5 h-3.5 text-[#F59E0B]" strokeWidth={1.75} />
                  Synced Submissions ({selectedHistory.unified_submissions.length})
                </h4>
                {selectedHistory.unified_submissions.length === 0 ? (
                  <p className="text-xs text-zinc-500 p-4 lg-well rounded-[14px]">
                    No completed Writing, Speaking, or Mock attempts yet.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {selectedHistory.unified_submissions.map((sub) => (
                      <div
                        key={sub.id}
                        className="p-3.5 lg-card-inner flex flex-wrap items-center justify-between gap-3 text-xs"
                      >
                        <div>
                          <p className="font-semibold text-white">
                            <span className="uppercase text-[10px] text-[#F59E0B] mr-2">
                              {sub.module}
                            </span>
                            {sub.title}
                          </p>
                          <p className="text-[11px] text-zinc-400 mt-0.5 line-clamp-1">
                            {sub.content_preview || new Date(sub.created_at).toLocaleString()}
                          </p>
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="font-mono font-bold tabular-nums text-white">
                            Band {sub.effective_band != null ? sub.effective_band.toFixed(1) : '—'}
                          </span>
                          <span
                            className={`text-[10px] px-2 py-0.5 rounded-full ${
                              sub.review_status === 'teacher_verified'
                                ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-400/25'
                                : 'bg-white/[0.06] text-zinc-400'
                            }`}
                          >
                            {sub.review_status === 'teacher_verified' ? 'Teacher Verified' : 'AI Graded'}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Part Practice Drills */}
              {selectedHistory.part_practice_attempts.length > 0 && (
                <div className="space-y-2.5">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-400 flex items-center gap-1.5 tabular-nums">
                    <BookOpen className="w-3.5 h-3.5 text-sky-400" strokeWidth={1.75} />
                    Part Practice Drills ({selectedHistory.part_practice_attempts.length})
                  </h4>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    {selectedHistory.part_practice_attempts.slice(0, 10).map((pp: any, idx: number) => (
                      <div
                        key={pp.id || idx}
                        className="p-3 lg-card-inner flex items-center justify-between text-xs"
                      >
                        <div className="min-w-0 pr-2">
                          <p className="font-semibold text-white truncate">
                            {pp.drill_name || pp.exam_title || `${pp.module} Part ${pp.part_number || ''}`}
                          </p>
                          <p className="text-[10px] text-zinc-500 tabular-nums">
                            {pp.module} · {pp.accuracy_percentage != null ? `${Math.round(pp.accuracy_percentage)}% accuracy` : ''}
                          </p>
                        </div>
                        <span className="font-mono font-bold tabular-nums text-emerald-400">
                          {pp.band_score != null ? Number(pp.band_score).toFixed(1) : '—'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </LiquidGlassModal>
    </div>
  );
};

export default BatchRosterView;
