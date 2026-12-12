import React, { useEffect, useState } from 'react';
import {
  Copy,
  Check,
  Mail,
  RefreshCw,
  Shield,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  inviteOrgTeamMember,
  listOrgTeam,
  OrgTeamMember,
  PendingOrgInvite,
  revokeOrgTeamMember,
  updateOrgTeamMember,
} from '../../../services/orgService';

interface TeamPartnersViewProps {
  onUpdated?: () => void;
}

export const TeamPartnersView: React.FC<TeamPartnersViewProps> = ({ onUpdated }) => {
  const [staff, setStaff] = useState<OrgTeamMember[]>([]);
  const [pendingInvites, setPendingInvites] = useState<PendingOrgInvite[]>([]);
  const [myRole, setMyRole] = useState<string>('teacher');
  const [staffUsed, setStaffUsed] = useState<number>(0);
  const [maxStaff, setMaxStaff] = useState<number>(5);
  const [loading, setLoading] = useState(true);

  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<'owner' | 'teacher'>('teacher');
  const [submitting, setSubmitting] = useState(false);
  const [lastInviteResult, setLastInviteResult] = useState<{
    email: string;
    inviteUrl: string;
    emailSent: boolean;
    error?: string | null;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  const loadTeam = async () => {
    setLoading(true);
    try {
      const res = await listOrgTeam();
      setStaff(res.staff || []);
      setPendingInvites(res.pending_invites || []);
      setMyRole(res.membership_role || 'teacher');
      setStaffUsed(res.staff_used || 0);
      setMaxStaff(res.max_staff || 5);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to load workspace team.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadTeam();
  }, []);

  const isOwner = myRole === 'owner';

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = inviteEmail.trim();
    if (!clean) return;
    setSubmitting(true);
    setLastInviteResult(null);
    try {
      const res = await inviteOrgTeamMember({ email: clean, role: inviteRole });
      setLastInviteResult({
        email: clean,
        inviteUrl: res.invite_url,
        emailSent: res.email_sent,
        error: res.email_error,
      });
      if (res.email_sent) {
        toast.success(`Partner/Teacher invite sent to ${clean}!`);
      } else {
        toast.warning(res.email_error || 'Staff access granted — copy & share link.');
      }
      setInviteEmail('');
      await loadTeam();
      onUpdated?.();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to add team member.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRoleToggle = async (member: OrgTeamMember) => {
    const nextRole: 'owner' | 'teacher' = member.role === 'owner' ? 'teacher' : 'owner';
    try {
      await updateOrgTeamMember(member.id, { role: nextRole });
      toast.success(`Updated ${member.email} to ${nextRole === 'owner' ? 'Co-Owner Partner' : 'Teacher'}.`);
      await loadTeam();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to update role.');
    }
  };

  const handleRevoke = async (member: OrgTeamMember) => {
    try {
      await revokeOrgTeamMember(member.id);
      toast.success(`Revoked access for ${member.email}.`);
      await loadTeam();
      onUpdated?.();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to revoke access.');
    }
  };

  const copyLink = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      toast.success('Copied link to clipboard.');
      setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error('Copy failed.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 bg-[#111216] border border-white/10 rounded-2xl p-5">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-bold text-white">Team & Business Partners</h2>
            <span className="px-2.5 py-0.5 rounded-full bg-white/5 border border-white/10 text-[11px] font-mono text-zinc-300">
              {staffUsed} / {maxStaff} Staff Seats
            </span>
          </div>
          <p className="text-xs text-zinc-400 mt-1">
            {isOwner
              ? 'Grant co-owner partner or instructor access by Gmail. Provisioned emails get instant /org-space access.'
              : 'View your institute co-owners and instructors. Only Owners can add or revoke team members.'}
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={loadTeam}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs text-zinc-200 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          {isOwner && (
            <button
              type="button"
              onClick={() => {
                setLastInviteResult(null);
                setInviteOpen(true);
              }}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold shadow-lg shadow-rose-600/20"
            >
              <UserPlus className="w-4 h-4" />
              Add Partner / Teacher Gmail
            </button>
          )}
        </div>
      </div>

      {/* Staff Members Table */}
      <div className="bg-[#111216] border border-white/10 rounded-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-white/10 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-rose-400" />
            <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-300">
              Active Staff & Partners ({staff.length})
            </h3>
          </div>
        </div>

        {loading ? (
          <div className="p-8 text-center text-xs text-zinc-400">Loading workspace team...</div>
        ) : (
          <div className="divide-y divide-white/5">
            {staff.map((m) => {
              const memberIsOwner = m.role === 'owner';
              return (
                <div
                  key={m.id}
                  className="px-5 py-4 flex flex-wrap items-center justify-between gap-4 text-xs"
                >
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-white">{m.display_name || m.email}</span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border ${
                          memberIsOwner
                            ? 'bg-amber-500/15 border-amber-500/30 text-amber-300'
                            : 'bg-sky-500/15 border-sky-500/30 text-sky-300'
                        }`}
                      >
                        {memberIsOwner ? 'Business Partner / Owner' : 'Teacher / Instructor'}
                      </span>
                      {!m.user_id && (
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-white/5 text-zinc-400">
                          Pre-provisioned (awaiting first login)
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-zinc-400">{m.email}</p>
                  </div>

                  {isOwner && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleRoleToggle(m)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-zinc-200"
                      >
                        <Shield className="w-3.5 h-3.5 text-amber-400" />
                        {memberIsOwner ? 'Make Teacher' : 'Make Partner / Owner'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRevoke(m)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/20 text-rose-300"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Revoke
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Pending Staff Invites */}
      {pendingInvites.length > 0 && (
        <div className="bg-[#111216] border border-white/10 rounded-2xl overflow-hidden">
          <div className="px-5 py-3 border-b border-white/10">
            <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-400">
              Pending Staff Activation Links ({pendingInvites.length})
            </h3>
          </div>
          <div className="divide-y divide-white/5">
            {pendingInvites.map((inv) => (
              <div key={inv.id} className="px-5 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div>
                  <p className="font-semibold text-white">{inv.invited_email}</p>
                  <p className="text-[11px] text-zinc-400 capitalize">Role: {inv.role}</p>
                </div>
                <button
                  type="button"
                  onClick={() => copyLink(inv.invite_url)}
                  className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-zinc-200 inline-flex items-center gap-1.5"
                >
                  <Copy className="w-3.5 h-3.5" />
                  Copy Link
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Invite Modal */}
      {inviteOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-[#111216] border border-white/10 p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Mail className="w-4 h-4 text-rose-400" />
                <h3 className="text-base font-bold text-white">Add Partner or Teacher Gmail</h3>
              </div>
              <button
                type="button"
                onClick={() => setInviteOpen(false)}
                className="text-zinc-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleInvite} className="space-y-3.5">
              <div>
                <label className="block text-[11px] font-semibold text-zinc-400 mb-1">
                  Gmail Address
                </label>
                <input
                  type="email"
                  required
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="partner@gmail.com"
                  className="w-full bg-[#09090b] border border-white/10 rounded-xl px-3 py-2 text-sm text-white placeholder-zinc-600 focus:outline-none focus:border-rose-500"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-zinc-400 mb-1">
                  Access Role
                </label>
                <select
                  value={inviteRole}
                  onChange={(e) => setInviteRole(e.target.value as 'owner' | 'teacher')}
                  className="w-full bg-[#09090b] border border-white/10 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-rose-500"
                >
                  <option value="teacher">Teacher / Instructor (Grading & Students)</option>
                  <option value="owner">Business Partner / Co-Owner (Full Org Control)</option>
                </select>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-semibold text-xs disabled:opacity-50"
              >
                {submitting ? 'Provisioning...' : 'Grant Access & Send Gmail Invite'}
              </button>
            </form>

            {lastInviteResult && (
              <div className="p-3.5 rounded-xl bg-[#09090b] border border-white/10 space-y-2">
                <p className={`text-xs font-semibold ${lastInviteResult.emailSent ? 'text-emerald-400' : 'text-amber-300'}`}>
                  {lastInviteResult.emailSent
                    ? `Activation email sent to ${lastInviteResult.email}!`
                    : 'Access provisioned! Copy link below or ask them to sign in at /org-space.'}
                </p>
                {!lastInviteResult.emailSent && lastInviteResult.error && (
                  <p className="text-[11px] text-rose-300 font-mono bg-rose-950/30 border border-rose-900/40 rounded-lg p-2 break-words">
                    {lastInviteResult.error}
                  </p>
                )}
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={lastInviteResult.inviteUrl}
                    className="flex-1 bg-[#111216] border border-white/10 rounded-lg px-2.5 py-1.5 text-[11px] font-mono text-zinc-200"
                  />
                  <button
                    type="button"
                    onClick={() => copyLink(lastInviteResult.inviteUrl)}
                    className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-zinc-100 text-xs font-semibold inline-flex items-center gap-1"
                  >
                    {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                    Copy
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default TeamPartnersView;
