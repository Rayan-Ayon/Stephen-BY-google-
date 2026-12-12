import React, { useEffect, useState } from 'react';
import { CheckCircle2, AlertCircle, Loader2, ArrowRight, Building2 } from 'lucide-react';
import { supabase } from '../supabaseClient';
import { acceptOrgInvite } from '../services/orgService';

export const PENDING_ORG_INVITE_TOKEN_KEY = 'pending_org_invite_token';

interface JoinOrgViewProps {
  onRequireLogin: () => void;
  onJoined: () => void;
}

export const JoinOrgView: React.FC<JoinOrgViewProps> = ({ onRequireLogin, onJoined }) => {
  const [status, setStatus] = useState<'checking' | 'accepting' | 'success' | 'error'>('checking');
  const [message, setMessage] = useState<string>('Checking your coaching invitation...');
  const [orgName, setOrgName] = useState<string>('');
  const [batchName, setBatchName] = useState<string>('');

  useEffect(() => {
    let active = true;

    const run = async () => {
      const params = new URLSearchParams(window.location.search);
      const urlToken = params.get('token')?.trim();
      const storedToken = sessionStorage.getItem(PENDING_ORG_INVITE_TOKEN_KEY)?.trim();
      const token = urlToken || storedToken;

      if (!token) {
        if (!active) return;
        setStatus('error');
        setMessage('Missing invitation token. Please open the full link from your invitation email.');
        return;
      }

      sessionStorage.setItem(PENDING_ORG_INVITE_TOKEN_KEY, token);

      const { data } = await supabase.auth.getSession();
      if (!data.session) {
        onRequireLogin();
        return;
      }

      if (!active) return;
      setStatus('accepting');
      setMessage('Joining coaching workspace and syncing your Student Panel history...');

      try {
        const res = await acceptOrgInvite(token);
        if (!active) return;
        sessionStorage.removeItem(PENDING_ORG_INVITE_TOKEN_KEY);
        const resolvedOrg = res.organization?.name || 'Coaching Workspace';
        const resolvedBatch = res.batch?.name || 'Assigned Batch';
        setOrgName(resolvedOrg);
        setBatchName(resolvedBatch);
        setStatus('success');
        setMessage(
          `Joined ${resolvedOrg} — ${resolvedBatch}! Your past & future exam history is now synced.`
        );
        window.dispatchEvent(new Event('stephen_org_membership_changed'));
        setTimeout(() => {
          if (active) onJoined();
        }, 1800);
      } catch (err: any) {
        if (!active) return;
        sessionStorage.removeItem(PENDING_ORG_INVITE_TOKEN_KEY);
        setStatus('error');
        setMessage(err?.message || 'Unable to accept this invitation.');
      }
    };

    run();
    return () => {
      active = false;
    };
  }, [onRequireLogin, onJoined]);

  return (
    <div className="min-h-screen w-full bg-[#09090b] text-zinc-100 flex items-center justify-center p-6">
      <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#111216] p-8 shadow-2xl space-y-6 text-center">
        <div className="mx-auto w-14 h-14 rounded-2xl bg-red-500/10 border border-red-500/20 flex items-center justify-center text-red-400">
          {status === 'checking' || status === 'accepting' ? (
            <Loader2 className="w-7 h-7 animate-spin" />
          ) : status === 'success' ? (
            <CheckCircle2 className="w-7 h-7 text-emerald-400" />
          ) : (
            <AlertCircle className="w-7 h-7 text-red-400" />
          )}
        </div>

        <div className="space-y-2">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/5 border border-white/10 text-[11px] font-medium text-zinc-400">
            <Building2 className="w-3.5 h-3.5 text-red-400" />
            Coaching Center Invitation
          </div>
          <h1 className="text-xl font-bold text-white">
            {status === 'success'
              ? `Welcome to ${orgName}`
              : status === 'error'
                ? 'Invitation Error'
                : 'Accepting Workspace Invite'}
          </h1>
          {status === 'success' && batchName && (
            <p className="text-xs font-semibold uppercase tracking-wider text-emerald-400">
              {batchName}
            </p>
          )}
          <p className="text-sm text-zinc-400 leading-relaxed">{message}</p>
        </div>

        <button
          type="button"
          onClick={onJoined}
          className="w-full py-2.5 px-4 rounded-xl bg-white text-black hover:bg-zinc-200 font-semibold text-sm inline-flex items-center justify-center gap-2 transition-colors"
        >
          <span>Go to Student Dashboard</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
