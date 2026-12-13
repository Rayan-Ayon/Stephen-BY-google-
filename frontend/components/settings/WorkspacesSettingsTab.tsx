import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { Building2, Check, KeyRound, Lock, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import {
  INDIVIDUAL_WORKSPACE,
  useWorkspace,
} from '../../workspaceContext';
import { SettingsState, StartupWorkspacePreference } from './settingsTypes';
import {
  GlassSquircleIcon,
  SettingsGroupCard,
  SettingsRow,
} from './SettingsPrimitives';

interface WorkspacesSettingsTabProps {
  workspacesSettings: SettingsState['workspaces'];
  onUpdate: (patch: Partial<SettingsState['workspaces']>) => void;
}

export const WorkspacesSettingsTab: React.FC<WorkspacesSettingsTabProps> = ({
  workspacesSettings,
  onUpdate,
}) => {
  const {
    activeWorkspace,
    workspaces,
    setActiveWorkspace,
    requestJoinWorkspace,
  } = useWorkspace();

  const [joinCode, setJoinCode] = useState('');
  const [joinNote, setJoinNote] = useState('');
  const [submittingJoin, setSubmittingJoin] = useState(false);

  const enterpriseList = workspaces.filter((w) => w.type === 'enterprise');

  const handleQuickJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!joinCode.trim()) {
      toast.error('Enter a coaching workspace join code.');
      return;
    }
    setSubmittingJoin(true);
    const res = await requestJoinWorkspace(joinCode.trim(), joinNote.trim());
    setSubmittingJoin(false);
    if (res.ok) {
      toast.success(
        `Request sent to ${res.orgName || 'the institute'}. You will be notified once approved.`
      );
      setJoinCode('');
      setJoinNote('');
    } else {
      toast.error(res.error || 'Could not submit join request.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Active Workspace Context Card */}
      <SettingsGroupCard
        title="Active Workspace Context"
        description="Switch seamlessly between your private Personal Sandbox and joined coaching institutes."
      >
        <div className="p-4 space-y-2">
          {/* Personal Sandbox */}
          <div
            onClick={() => {
              setActiveWorkspace(INDIVIDUAL_WORKSPACE);
              toast.success('Switched to Personal Sandbox');
            }}
            className={`rounded-[14px] px-4 py-3 flex items-center justify-between gap-3 cursor-pointer border transition-colors ${
              activeWorkspace.type === 'individual'
                ? 'bg-[rgba(245,158,11,0.08)] border-[#F59E0B]/35'
                : 'settings-glass-well hover:border-white/[0.16]'
            }`}
          >
            <div className="flex items-center gap-3 min-w-0">
              <GlassSquircleIcon tone="neutral" size="sm">
                <Lock className="w-4 h-4" strokeWidth={1.75} />
              </GlassSquircleIcon>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-medium text-[#F4F4F5]">Personal Sandbox</span>
                  <span className="px-2 py-0.5 rounded-md bg-white/[0.06] text-[10px] font-medium text-[#A1A1AA]">
                    Private
                  </span>
                </div>
                <p className="text-xs text-[#71717A]">
                  Isolated self-study history, streaks, and SRS cards
                </p>
              </div>
            </div>
            {activeWorkspace.type === 'individual' ? (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#F59E0B]">
                <Check className="w-4 h-4" strokeWidth={2.2} />
                Active
              </span>
            ) : (
              <span className="text-xs text-[#A1A1AA]">Switch</span>
            )}
          </div>

          {/* Enterprise Coaching Centers */}
          {enterpriseList.length === 0 ? (
            <div className="px-4 py-3 text-xs text-[#71717A]">
              No joined coaching workspaces yet. Enter a secret invite code below to request access.
            </div>
          ) : (
            enterpriseList.map((ws) => {
              const active = activeWorkspace.id === ws.id;
              return (
                <div
                  key={ws.id}
                  onClick={() => {
                    setActiveWorkspace(ws);
                    toast.success(`Switched to ${ws.name}`);
                  }}
                  className={`rounded-[14px] px-4 py-3 flex items-center justify-between gap-3 cursor-pointer border transition-colors ${
                    active
                      ? 'bg-[rgba(245,158,11,0.08)] border-[#F59E0B]/35'
                      : 'settings-glass-well hover:border-white/[0.16]'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <GlassSquircleIcon tone="amber" size="sm">
                      <Building2 className="w-4 h-4" strokeWidth={1.75} />
                    </GlassSquircleIcon>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-medium text-[#F4F4F5] truncate">
                          {ws.name}
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-[rgba(245,158,11,0.12)] text-[10px] font-medium text-[#F59E0B] capitalize">
                          {ws.role || 'Student'}
                        </span>
                      </div>
                      <p className="text-xs text-[#71717A] truncate">
                        {ws.batchName || 'Assigned Coaching Batch'}
                      </p>
                    </div>
                  </div>
                  {active ? (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#F59E0B] shrink-0">
                      <Check className="w-4 h-4" strokeWidth={2.2} />
                      Active
                    </span>
                  ) : (
                    <span className="text-xs text-[#A1A1AA] shrink-0">Switch</span>
                  )}
                </div>
              );
            })
          )}
        </div>
      </SettingsGroupCard>

      {/* Privacy & Memory Isolation */}
      <SettingsGroupCard title="Privacy & Memory Isolation">
        <div className="px-5 py-4 flex items-start gap-3">
          <GlassSquircleIcon tone="emerald" size="sm">
            <ShieldCheck className="w-4 h-4" strokeWidth={1.75} />
          </GlassSquircleIcon>
          <p className="text-xs text-[#A1A1AA] leading-relaxed">
            Personal Sandbox attempts, study plans, and chatbot history stay{' '}
            <strong className="text-[#F4F4F5]">100% private</strong> and never appear in any coaching center roster. Only exams and essays completed while switched into an Enterprise Coaching Workspace sync to your instructors.
          </p>
        </div>

        <SettingsRow
          label="Default Startup Workspace"
          description="Choose which workspace loads automatically when you sign in."
          control={
            <select
              value={workspacesSettings.startupPreference}
              onChange={(e) =>
                onUpdate({ startupPreference: e.target.value as StartupWorkspacePreference })
              }
              className="h-9 px-3 rounded-[10px] settings-glass-well text-xs font-medium text-[#F4F4F5] focus:outline-none"
            >
              <option value="remember_last" className="bg-[#121419]">
                Remember last workspace
              </option>
              <option value="personal" className="bg-[#121419]">
                Always open Personal Sandbox
              </option>
              {enterpriseList.map((ws) => (
                <option key={ws.id} value={ws.id} className="bg-[#121419]">
                  {ws.name}
                </option>
              ))}
            </select>
          }
        />

        {/* Quick Join Coaching Center */}
        <form onSubmit={handleQuickJoin} className="px-5 py-4 space-y-3">
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-[#F59E0B]" strokeWidth={1.75} />
            <span className="text-sm font-medium text-[#F4F4F5]">Quick Join Coaching Center</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <input
              type="text"
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value)}
              placeholder="Secret Code (e.g., STPH-XXXX-2026)"
              className="h-9 px-3 rounded-[10px] settings-glass-well text-xs font-mono text-[#F4F4F5] placeholder:text-[#71717A] focus:outline-none"
            />
            <input
              type="text"
              value={joinNote}
              onChange={(e) => setJoinNote(e.target.value)}
              placeholder="Short note (name, batch, roll)"
              className="h-9 px-3 rounded-[10px] settings-glass-well text-xs text-[#F4F4F5] placeholder:text-[#71717A] focus:outline-none"
            />
            <motion.button
              type="submit"
              whileTap={{ scale: 0.96 }}
              disabled={submittingJoin || !joinCode.trim()}
              className="h-9 px-4 rounded-full bg-[#F59E0B] hover:bg-[#D97706] text-[#0B0C0F] text-xs font-semibold disabled:opacity-40 transition-colors"
            >
              {submittingJoin ? 'Sending...' : 'Request to Join'}
            </motion.button>
          </div>
        </form>
      </SettingsGroupCard>
    </div>
  );
};
