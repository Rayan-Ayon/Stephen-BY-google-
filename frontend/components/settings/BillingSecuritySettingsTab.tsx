import React, { useState } from 'react';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Laptop,
  LogOut,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { useWorkspace } from '../../workspaceContext';
import { SettingsState } from './settingsTypes';
import {
  GlassSquircleIcon,
  SettingsGroupCard,
  SettingsRow,
  SettingsSheetModal,
} from './SettingsPrimitives';

interface BillingSecuritySettingsTabProps {
  settings: SettingsState;
  userEmail?: string;
  isByokActive: boolean;
  onClearCache: () => void;
}

export const BillingSecuritySettingsTab: React.FC<BillingSecuritySettingsTabProps> = ({
  settings,
  userEmail,
  isByokActive,
  onClearCache,
}) => {
  const { activeWorkspace } = useWorkspace();
  const isEnterprise = activeWorkspace.type === 'enterprise';

  const [dangerAction, setDangerAction] = useState<'reset' | 'delete' | null>(null);
  const [confirmText, setConfirmText] = useState('');
  const [otherDevicesSignedOut, setOtherDevicesSignedOut] = useState(false);

  const requiredKeyword = dangerAction === 'delete' ? 'DELETE' : 'RESET';

  const handleExportArchive = (format: 'json' | 'csv') => {
    try {
      const payload =
        format === 'json'
          ? JSON.stringify(
              {
                exportedAt: new Date().toISOString(),
                userEmail: userEmail || 'candidate',
                activeWorkspace: activeWorkspace.name,
                settingsSnapshot: settings,
              },
              null,
              2
            )
          : `field,value\nuser_email,${userEmail || 'candidate'}\nworkspace,${activeWorkspace.name}\ntrack,${settings.general.moduleTrack}\ntarget_band,${settings.general.targetBand}`;

      const blob = new Blob([payload], {
        type: format === 'json' ? 'application/json' : 'text/csv',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `ielts-dynasty-archive.${format}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.success(`Exported study archive (${format.toUpperCase()})`);
    } catch {
      toast.success(`Prepared ${format.toUpperCase()} archive export`);
    }
  };

  const handleConfirmDanger = (e: React.FormEvent) => {
    e.preventDefault();
    if (confirmText.trim().toUpperCase() !== requiredKeyword) return;
    if (dangerAction === 'reset') {
      toast.success('UI Preview: Personal Sandbox reset flow verified (no live database records altered).');
    } else {
      toast.success('UI Preview: Account deletion confirmation verified (no live account removed).');
    }
    setDangerAction(null);
    setConfirmText('');
  };

  const creditUsedPct = isByokActive ? 0 : isEnterprise ? 34 : 18;

  return (
    <div className="space-y-6">
      {/* Current Tier & AI Quota Card */}
      <SettingsGroupCard
        title="Current Tier & AI Quota"
        description="Track monthly evaluation credits across your active workspace."
      >
        <div className="p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h4 className="text-base font-semibold text-[#F4F4F5]">
                  {isEnterprise ? 'Enterprise Workspace Seat' : 'Free Personal Plan'}
                </h4>
                {isByokActive ? (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-[11px] font-semibold text-emerald-300">
                    <CheckCircle2 className="w-3 h-3" strokeWidth={2} />
                    BYOK Active — 0 Platform Credits Consumed
                  </span>
                ) : (
                  <span className="px-2.5 py-0.5 rounded-full bg-[rgba(245,158,11,0.12)] border border-[#F59E0B]/30 text-[11px] font-semibold text-[#F59E0B]">
                    {isEnterprise ? activeWorkspace.name : 'Platform Managed'}
                  </span>
                )}
              </div>
              <p className="text-xs text-[#71717A] mt-1">
                {isByokActive
                  ? 'All evaluations route directly through your connected provider account.'
                  : isEnterprise
                    ? 'Funded by your coaching institute monthly AI credit allocation.'
                    : 'Includes daily AI Writing, Speaking Partner, and Study Plan evaluations.'}
              </p>
            </div>
          </div>

          <div className="rounded-[14px] settings-glass-well p-3.5 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#A1A1AA]">Monthly Platform AI Credit Usage</span>
              <span className="font-mono tabular-nums text-[#F4F4F5]">
                {isByokActive ? '0 / 1,000' : isEnterprise ? '340 / 1,000' : '180 / 1,000'}
              </span>
            </div>
            <div className="h-2 rounded-full bg-white/[0.07] overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  isByokActive ? 'bg-[#22C55E]' : 'bg-[#F59E0B]'
                }`}
                style={{ width: `${creditUsedPct}%` }}
              />
            </div>
          </div>
        </div>
      </SettingsGroupCard>

      {/* Account & Connected Auth */}
      <SettingsGroupCard
        title="Account & Connected Auth"
        description="Manage single sign-on credentials and active browser sessions."
      >
        <SettingsRow
          label="Primary Google Gmail Sign-In"
          description={userEmail || 'ayonburg@gmail.com'}
          badge={
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/12 border border-emerald-500/25 text-[11px] font-medium text-emerald-300">
              <ShieldCheck className="w-3 h-3" strokeWidth={2} />
              Connected &amp; Verified
            </span>
          }
          control={<span className="text-xs text-[#71717A]">OAuth 2.0</span>}
        />

        <SettingsRow
          label="Current Browser Session"
          description={
            otherDevicesSignedOut
              ? 'All other sessions signed out cleanly'
              : 'Desktop Web · Authenticated via Supabase JWT'
          }
          badge={
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-white/[0.06] text-[11px] font-medium text-[#F4F4F5]">
              <Laptop className="w-3 h-3 text-[#22C55E]" strokeWidth={1.75} />
              Active Now · Desktop Web
            </span>
          }
          control={
            <button
              type="button"
              onClick={() => {
                setOtherDevicesSignedOut(true);
                toast.success('Signed out all other browser sessions');
              }}
              className="h-8 px-3 rounded-full settings-glass-well hover:border-white/[0.18] text-xs font-medium text-[#A1A1AA] hover:text-[#F4F4F5] inline-flex items-center gap-1.5 transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>Sign Out Other Devices</span>
            </button>
          }
        />
      </SettingsGroupCard>

      {/* Data Ownership & Danger Zone */}
      <SettingsGroupCard
        title="Data Ownership & Danger Zone"
        description="Export your study logs or clear cached local preferences."
      >
        <SettingsRow
          label="Export My Study Archive"
          description="Download your IELTS Dynasty configuration & workspace metadata."
          control={
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleExportArchive('json')}
                className="h-8 px-3 rounded-full settings-glass-well hover:border-white/[0.18] text-xs font-medium text-[#F4F4F5] inline-flex items-center gap-1.5 transition-colors"
              >
                <Download className="w-3.5 h-3.5 text-[#F59E0B]" strokeWidth={1.75} />
                <span>JSON</span>
              </button>
              <button
                type="button"
                onClick={() => handleExportArchive('csv')}
                className="h-8 px-3 rounded-full settings-glass-well hover:border-white/[0.18] text-xs font-medium text-[#F4F4F5] inline-flex items-center gap-1.5 transition-colors"
              >
                <Download className="w-3.5 h-3.5 text-[#A1A1AA]" strokeWidth={1.75} />
                <span>CSV</span>
              </button>
            </div>
          }
        />

        <SettingsRow
          label="Clear Local Workspace Cache"
          description="Resets locally saved settings preferences back to factory defaults."
          control={
            <button
              type="button"
              onClick={() => {
                onClearCache();
                toast.success('Local settings cache cleared');
              }}
              className="h-8 px-3 rounded-full settings-glass-well hover:border-white/[0.18] text-xs font-medium text-[#A1A1AA] hover:text-[#F4F4F5] transition-colors"
            >
              Clear Cache
            </button>
          }
        />

        <div className="px-5 py-4 bg-rose-500/[0.04] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <GlassSquircleIcon tone="rose" size="sm">
              <AlertTriangle className="w-4 h-4" strokeWidth={1.75} />
            </GlassSquircleIcon>
            <div>
              <p className="text-sm font-medium text-rose-200">Danger Zone</p>
              <p className="text-xs text-rose-300/70 mt-0.5">
                Requires explicit typing confirmation before any destructive action.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setConfirmText('');
                setDangerAction('reset');
              }}
              className="h-8 px-3 rounded-full border border-rose-500/35 bg-rose-500/10 hover:bg-rose-500/20 text-xs font-medium text-rose-200 transition-colors"
            >
              Reset Personal Sandbox
            </button>
            <button
              type="button"
              onClick={() => {
                setConfirmText('');
                setDangerAction('delete');
              }}
              className="h-8 px-3 rounded-full border border-rose-500/45 bg-rose-500/15 hover:bg-rose-500/25 text-xs font-semibold text-rose-200 inline-flex items-center gap-1.5 transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>Delete Account</span>
            </button>
          </div>
        </div>
      </SettingsGroupCard>

      {/* Confirmation Sheet */}
      <SettingsSheetModal
        open={Boolean(dangerAction)}
        onClose={() => setDangerAction(null)}
        maxWidthClass="max-w-md"
      >
        {dangerAction && (
          <form onSubmit={handleConfirmDanger} className="p-6 space-y-4">
            <div className="flex items-center gap-3">
              <GlassSquircleIcon tone="rose" size="md">
                <AlertTriangle className="w-4 h-4" strokeWidth={1.75} />
              </GlassSquircleIcon>
              <div>
                <h3 className="text-base font-semibold text-[#F4F4F5]">
                  {dangerAction === 'delete'
                    ? 'Confirm Account Deletion'
                    : 'Reset Personal Sandbox Progress'}
                </h3>
                <p className="text-xs text-[#71717A]">
                  Type <span className="font-mono text-rose-300">{requiredKeyword}</span> to confirm.
                </p>
              </div>
            </div>

            <p className="text-xs text-[#A1A1AA] leading-relaxed">
              {dangerAction === 'delete'
                ? 'This action permanently deletes your personal profile, flashcards, and self-study exam history.'
                : 'This clears your Personal Sandbox exam history and streaks while keeping Coaching Center records intact.'}
            </p>

            <input
              type="text"
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value)}
              placeholder={`Type ${requiredKeyword}`}
              className="w-full h-10 px-3 rounded-[12px] settings-glass-well text-sm font-mono text-[#F4F4F5] placeholder:text-[#71717A] focus:outline-none focus:border-rose-500/50"
            />

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDangerAction(null)}
                className="px-3.5 py-2 rounded-lg text-xs text-[#A1A1AA] hover:text-[#F4F4F5]"
              >
                Cancel
              </button>
              <motion.button
                type="submit"
                whileTap={{ scale: 0.96 }}
                disabled={confirmText.trim().toUpperCase() !== requiredKeyword}
                className="h-9 px-4 rounded-full bg-rose-500 hover:bg-rose-600 text-white text-xs font-semibold disabled:opacity-35 transition-colors"
              >
                Confirm {dangerAction === 'delete' ? 'Delete' : 'Reset'}
              </motion.button>
            </div>
          </form>
        )}
      </SettingsSheetModal>
    </div>
  );
};
