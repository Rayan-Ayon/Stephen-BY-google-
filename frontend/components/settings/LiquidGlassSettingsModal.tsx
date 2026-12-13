import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Bell,
  BookOpenCheck,
  Building2,
  Cpu,
  CreditCard,
  Menu,
  Mic,
  Palette,
  Search,
  User,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { Theme } from '../../App';
import { useAuth } from '../../authContext';
import './settingsMotion.css';
import {
  SETTINGS_SEGMENTS,
  SettingsSegmentId,
  SettingsSegmentMeta,
} from './settingsTypes';
import { useSettingsState } from './useSettingsState';
import {
  GlassSquircleIcon,
  SETTINGS_SPRING,
  SquircleTone,
} from './SettingsPrimitives';
import { GeneralSettingsTab } from './GeneralSettingsTab';
import { AIProvidersSettingsTab } from './AIProvidersSettingsTab';
import { WorkspacesSettingsTab } from './WorkspacesSettingsTab';
import { ExamStudioSettingsTab } from './ExamStudioSettingsTab';
import { AudioSpeakingSettingsTab } from './AudioSpeakingSettingsTab';
import { NotificationsSettingsTab } from './NotificationsSettingsTab';
import { AppearanceSettingsTab } from './AppearanceSettingsTab';
import { BillingSecuritySettingsTab } from './BillingSecuritySettingsTab';

export interface LiquidGlassSettingsModalProps {
  onClose: () => void;
  userEmail?: string;
  theme?: Theme;
  toggleTheme?: () => void;
  onNavigate?: (view: string) => void;
}

const SEGMENT_ICON: Record<
  SettingsSegmentId,
  { Icon: React.FC<{ className?: string; strokeWidth?: number }>; tone: SquircleTone }
> = {
  general: { Icon: User, tone: 'amber' },
  workspaces: { Icon: Building2, tone: 'indigo' },
  ai_providers: { Icon: Cpu, tone: 'amber' },
  exam_studio: { Icon: BookOpenCheck, tone: 'emerald' },
  audio_speaking: { Icon: Mic, tone: 'sky' },
  notifications: { Icon: Bell, tone: 'rose' },
  appearance: { Icon: Palette, tone: 'indigo' },
  billing_security: { Icon: CreditCard, tone: 'neutral' },
};

const GROUPS: Array<SettingsSegmentMeta['group']> = [
  'Candidate',
  'Intelligence & Studio',
  'System',
];

export const LiquidGlassSettingsModal: React.FC<LiquidGlassSettingsModalProps> = ({
  onClose,
  userEmail,
  theme,
  toggleTheme,
  onNavigate,
}) => {
  const { user } = useAuth();
  const resolvedEmail = userEmail || user?.email || 'ayonburg@gmail.com';

  const {
    settings,
    isDirty,
    isByokActive,
    updateSection,
    commitChanges,
    discardChanges,
    connectOAuthProvider,
    disconnectOAuthProvider,
    saveApiKeyConfig,
    revokeApiKey,
    clearSettingsCache,
  } = useSettingsState(resolvedEmail);

  const [activeSegment, setActiveSegment] = useState<SettingsSegmentId>('general');
  const [searchQuery, setSearchQuery] = useState('');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  // Mobile grabber drag-down dismissal
  const [dragY, setDragY] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const startYRef = useRef<number | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const filteredSegments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return SETTINGS_SEGMENTS;
    return SETTINGS_SEGMENTS.filter(
      (s) =>
        s.label.toLowerCase().includes(q) ||
        s.description.toLowerCase().includes(q) ||
        s.keywords.some((k) => k.includes(q))
    );
  }, [searchQuery]);

  // Auto-select first matching segment if search hides current segment
  useEffect(() => {
    if (
      searchQuery.trim() &&
      filteredSegments.length > 0 &&
      !filteredSegments.some((s) => s.id === activeSegment)
    ) {
      setActiveSegment(filteredSegments[0].id);
    }
  }, [searchQuery, filteredSegments, activeSegment]);

  const activeMeta = useMemo(
    () => SETTINGS_SEGMENTS.find((s) => s.id === activeSegment) || SETTINGS_SEGMENTS[0],
    [activeSegment]
  );

  const handleGrabberPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    startYRef.current = e.clientY;
    setIsDragging(true);
  };

  const handleGrabberPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging || startYRef.current === null) return;
    setDragY(Math.max(0, e.clientY - startYRef.current));
  };

  const handleGrabberPointerUp = () => {
    if (!isDragging) return;
    setIsDragging(false);
    startYRef.current = null;
    if (dragY > 100) {
      onClose();
    } else {
      setDragY(0);
    }
  };

  const handleSave = () => {
    commitChanges();
    toast.success('Settings saved to IELTS Dynasty preferences');
  };

  const handleReset = () => {
    discardChanges();
    toast.info('Reverted unsaved changes');
  };

  const renderRailContent = () => (
    <div className="flex flex-col h-full">
      {/* Rail Header + Search */}
      <div className="p-4 space-y-3 border-b border-white/[0.06]">
        <div className="flex items-center justify-between px-1">
          <span className="text-xs font-semibold tracking-wider uppercase text-[#A1A1AA]">
            IELTS Dynasty
          </span>
          <span className="text-[11px] text-[#71717A]">Settings</span>
        </div>

        <div className="relative flex items-center rounded-full settings-glass-well">
          <Search
            className="w-3.5 h-3.5 text-[#71717A] absolute left-3 pointer-events-none"
            strokeWidth={1.75}
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search settings..."
            className="w-full h-8 pl-8 pr-7 rounded-full bg-transparent text-xs text-[#F4F4F5] placeholder:text-[#71717A] focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-2.5 text-[#71717A] hover:text-[#F4F4F5]"
              aria-label="Clear settings search"
            >
              <X className="w-3 h-3" strokeWidth={1.75} />
            </button>
          )}
        </div>
      </div>

      {/* Grouped Navigation */}
      <nav className="flex-1 overflow-y-auto settings-scroll p-3 space-y-4">
        {filteredSegments.length === 0 ? (
          <p className="px-2 py-4 text-xs text-[#71717A] text-center">
            No settings match &ldquo;{searchQuery}&rdquo;
          </p>
        ) : (
          GROUPS.map((groupName) => {
            const items = filteredSegments.filter((s) => s.group === groupName);
            if (items.length === 0) return null;
            return (
              <div key={groupName} className="space-y-1">
                <p className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-[#71717A]">
                  {groupName}
                </p>
                {items.map((item) => {
                  const active = activeSegment === item.id;
                  const { Icon, tone } = SEGMENT_ICON[item.id];
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setActiveSegment(item.id);
                        setMobileNavOpen(false);
                      }}
                      className={`relative w-full flex items-center gap-2.5 px-2.5 py-2 rounded-[12px] text-xs font-medium text-left transition-colors z-10 ${
                        active
                          ? 'text-[#F4F4F5]'
                          : 'text-[#A1A1AA] hover:text-[#F4F4F5] hover:bg-white/[0.04]'
                      }`}
                    >
                      {active && (
                        <motion.div
                          layoutId="settingsActiveRailPill"
                          transition={SETTINGS_SPRING}
                          className="absolute inset-0 rounded-[12px] bg-white/[0.1] border border-white/[0.14] shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] -z-10"
                        />
                      )}
                      <GlassSquircleIcon tone={tone} size="xs">
                        <Icon className="w-3.5 h-3.5" strokeWidth={1.75} />
                      </GlassSquircleIcon>
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            );
          })
        )}
      </nav>
    </div>
  );

  const shellClasses = [
    'relative z-10 w-[980px] max-w-[calc(100vw-32px)] h-[min(740px,86vh)] rounded-[28px] overflow-hidden flex flex-col md:flex-row settings-glass-shell',
    settings.appearance.reduceGlassTransparency ? 'settings-reduce-transparency' : '',
    settings.appearance.reduceSpringMotion ? 'settings-reduce-motion' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[14px] flex items-center justify-center p-4"
    >
      <motion.div
        onClick={(e) => e.stopPropagation()}
        initial={{ opacity: 0, scale: 0.96, y: 12 }}
        animate={{
          opacity: Math.max(0.5, 1 - dragY / 380),
          scale: 1,
          y: dragY,
        }}
        exit={{ opacity: 0, scale: 0.96, y: 10 }}
        transition={isDragging ? { duration: 0 } : SETTINGS_SPRING}
        className={shellClasses}
      >
        {/* Mobile Top Grabber Bar */}
        <div
          onPointerDown={handleGrabberPointerDown}
          onPointerMove={handleGrabberPointerMove}
          onPointerUp={handleGrabberPointerUp}
          onPointerCancel={handleGrabberPointerUp}
          className="md:hidden pt-2.5 pb-1 flex justify-center cursor-grab active:cursor-grabbing touch-none select-none shrink-0"
        >
          <span className="w-10 h-1 rounded-full bg-white/25" />
        </div>

        {/* Left Frosted Sidebar Rail (Desktop) */}
        <aside className="hidden md:flex md:w-[248px] shrink-0 settings-sidebar-rail flex-col">
          {renderRailContent()}
        </aside>

        {/* Mobile Drawer Overlay */}
        <AnimatePresence>
          {mobileNavOpen && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileNavOpen(false)}
              className="md:hidden absolute inset-0 z-30 bg-black/60 flex"
            >
              <motion.div
                initial={{ x: '-100%' }}
                animate={{ x: 0 }}
                exit={{ x: '-100%' }}
                transition={SETTINGS_SPRING}
                onClick={(e) => e.stopPropagation()}
                className="w-64 h-full settings-sidebar-rail bg-[#0E1016]"
              >
                {renderRailContent()}
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Right Content Stage */}
        <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
          {/* Clean Sticky Translucent Header */}
          <header className="px-5 sm:px-7 py-4 border-b border-white/[0.07] bg-white/[0.02] flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileNavOpen((v) => !v)}
                className="md:hidden w-8 h-8 rounded-full settings-glass-icon-btn text-[#A1A1AA] hover:text-[#F4F4F5] flex items-center justify-center shrink-0"
                aria-label="Open settings menu"
              >
                <Menu className="w-4 h-4" strokeWidth={1.75} />
              </button>
              <div className="min-w-0">
                <h2 className="text-base font-semibold text-[#F4F4F5] truncate">
                  {activeMeta.title}
                </h2>
                <p className="text-xs text-[#71717A] truncate mt-0.5">
                  {activeMeta.description}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <AnimatePresence>
                {isDirty && (
                  <motion.div
                    initial={{ opacity: 0, scale: 0.92 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.92 }}
                    className="flex items-center gap-1.5 mr-1"
                  >
                    <button
                      type="button"
                      onClick={handleReset}
                      className="h-8 px-2.5 rounded-full settings-glass-well hover:border-white/[0.18] text-[11px] font-medium text-[#A1A1AA] hover:text-[#F4F4F5]"
                    >
                      Reset
                    </button>
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.95 }}
                      onClick={handleSave}
                      className="h-8 px-3 rounded-full bg-[#F59E0B] hover:bg-[#D97706] text-[#0B0C0F] text-[11px] font-semibold transition-colors"
                    >
                      Save Changes
                    </motion.button>
                  </motion.div>
                )}
              </AnimatePresence>

              <motion.button
                type="button"
                whileTap={{ scale: 0.91 }}
                onClick={onClose}
                className="w-8 h-8 rounded-full settings-glass-icon-btn text-[#A1A1AA] hover:text-[#F4F4F5] flex items-center justify-center"
                aria-label="Close settings"
              >
                <X className="w-4 h-4" strokeWidth={1.75} />
              </motion.button>
            </div>
          </header>

          {/* Scrollable Active Segment Stage */}
          <div className="flex-1 overflow-y-auto settings-scroll px-5 sm:px-7 py-6">
            <AnimatePresence mode="wait">
              <motion.div
                key={activeSegment}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              >
                {activeSegment === 'general' && (
                  <GeneralSettingsTab
                    general={settings.general}
                    userEmail={resolvedEmail}
                    onUpdate={(patch) => updateSection('general', patch)}
                    onOpenProfileWorkspace={
                      onNavigate
                        ? () => {
                            onClose();
                            onNavigate('profile_workspace');
                          }
                        : undefined
                    }
                  />
                )}

                {activeSegment === 'ai_providers' && (
                  <AIProvidersSettingsTab
                    ai={settings.ai}
                    userEmail={resolvedEmail}
                    onUpdate={(patch) => updateSection('ai', patch)}
                    onConnectOAuth={connectOAuthProvider}
                    onDisconnectOAuth={disconnectOAuthProvider}
                    onSaveApiKey={saveApiKeyConfig}
                    onRevokeApiKey={revokeApiKey}
                  />
                )}

                {activeSegment === 'workspaces' && (
                  <WorkspacesSettingsTab
                    workspacesSettings={settings.workspaces}
                    onUpdate={(patch) => updateSection('workspaces', patch)}
                  />
                )}

                {activeSegment === 'exam_studio' && (
                  <ExamStudioSettingsTab
                    examStudio={settings.examStudio}
                    onUpdate={(patch) => updateSection('examStudio', patch)}
                  />
                )}

                {activeSegment === 'audio_speaking' && (
                  <AudioSpeakingSettingsTab
                    audioSpeaking={settings.audioSpeaking}
                    onUpdate={(patch) => updateSection('audioSpeaking', patch)}
                  />
                )}

                {activeSegment === 'notifications' && (
                  <NotificationsSettingsTab
                    notifications={settings.notifications}
                    onUpdate={(patch) => updateSection('notifications', patch)}
                  />
                )}

                {activeSegment === 'appearance' && (
                  <AppearanceSettingsTab
                    appearance={settings.appearance}
                    appTheme={theme}
                    onToggleAppTheme={toggleTheme}
                    onUpdate={(patch) => updateSection('appearance', patch)}
                  />
                )}

                {activeSegment === 'billing_security' && (
                  <BillingSecuritySettingsTab
                    settings={settings}
                    userEmail={resolvedEmail}
                    isByokActive={isByokActive}
                    onClearCache={clearSettingsCache}
                  />
                )}
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
};

export default LiquidGlassSettingsModal;
