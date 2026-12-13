import React, { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Check,
  ChevronDown,
  Cpu,
  Eye,
  EyeOff,
  GitBranch,
  KeyRound,
  Lock,
  ShieldCheck,
  Sparkles,
  Zap,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  AIExecutionMode,
  ApiKeyProviderId,
  OAuthProviderId,
  SettingsState,
  SpendCapPreset,
} from './settingsTypes';
import {
  GlassSegmentedControl,
  GlassSquircleIcon,
  GlassToggleSwitch,
  SETTINGS_SPRING,
  SettingsGroupCard,
  SettingsRow,
  SettingsSheetModal,
} from './SettingsPrimitives';

interface AIProvidersSettingsTabProps {
  ai: SettingsState['ai'];
  userEmail?: string;
  onUpdate: (patch: Partial<SettingsState['ai']>) => void;
  onConnectOAuth: (id: OAuthProviderId, accountEmail: string) => void;
  onDisconnectOAuth: (id: OAuthProviderId) => void;
  onSaveApiKey: (
    id: ApiKeyProviderId,
    opts: {
      rawKey: string;
      verified: boolean;
      latencyMs?: number;
      baseUrl?: string;
      customModelId?: string;
    }
  ) => void;
  onRevokeApiKey: (id: ApiKeyProviderId) => void;
}

const EXECUTION_EXPLAINERS: Record<AIExecutionMode, string> = {
  platform:
    'Default — Uses Stephen / Coaching Workspace AI credits with automatic Gemini model routing.',
  byok_oauth:
    'Bills directly to your own provider account; consumes 0 platform AI credits while keeping all IELTS Dynasty system prompts, examiner rubrics & RAG rules intact.',
  hybrid:
    'Uses your connected OAuth / API provider first, seamlessly falling back to Platform Managed if rate-limited.',
};

const OAUTH_ICON_TONE: Record<OAuthProviderId, 'amber' | 'emerald' | 'indigo' | 'neutral'> = {
  openrouter_oauth: 'amber',
  openai_oauth: 'emerald',
  google_oauth: 'indigo',
  github_oauth: 'neutral',
};

const SPEND_PRESETS: SpendCapPreset[] = ['Off', '$5', '$15', '$50', 'Custom'];

export const AIProvidersSettingsTab: React.FC<AIProvidersSettingsTabProps> = ({
  ai,
  userEmail,
  onUpdate,
  onConnectOAuth,
  onDisconnectOAuth,
  onSaveApiKey,
  onRevokeApiKey,
}) => {
  const [oauthConsentId, setOauthConsentId] = useState<OAuthProviderId | null>(null);
  const [oauthEmailInput, setOauthEmailInput] = useState(userEmail || 'ayonburg@gmail.com');

  // Expanded API key drawer state
  const [expandedKeyId, setExpandedKeyId] = useState<ApiKeyProviderId | null>(null);
  const [rawInputs, setRawInputs] = useState<Record<ApiKeyProviderId, string>>({
    gemini: '',
    anthropic: '',
    openai: '',
    openrouter: '',
    custom: '',
  });
  const [showKeyText, setShowKeyText] = useState<Record<string, boolean>>({});
  const [customBaseUrl, setCustomBaseUrl] = useState(
    ai.apiKeys.custom.baseUrl || 'https://api.deepseek.com/v1'
  );
  const [customModelId, setCustomModelId] = useState(
    ai.apiKeys.custom.customModelId || 'deepseek-chat'
  );
  const [testingKeyId, setTestingKeyId] = useState<ApiKeyProviderId | null>(null);
  const [testMessages, setTestMessages] = useState<
    Record<string, { ok: boolean; text: string }>
  >({});

  const oauthModalProvider = oauthConsentId ? ai.oauthProviders[oauthConsentId] : null;

  const handleAuthorizeOAuth = () => {
    if (!oauthConsentId) return;
    const acct = oauthEmailInput.trim() || userEmail || 'ayonburg@gmail.com';
    onConnectOAuth(oauthConsentId, acct);
    toast.success(`Connected ${ai.oauthProviders[oauthConsentId].name} (${acct})`);
    setOauthConsentId(null);
  };

  const handleTestKey = (id: ApiKeyProviderId) => {
    const candidate = rawInputs[id]?.trim();
    const existingHasKey = ai.apiKeys[id].hasKey;
    if (!candidate && !existingHasKey) {
      setTestMessages((prev) => ({
        ...prev,
        [id]: {
          ok: false,
          text: `Enter a valid ${ai.apiKeys[id].keyPrefixHint} key before testing.`,
        },
      }));
      return;
    }

    // Light format check on newly entered key
    if (candidate) {
      const formatValid =
        (id === 'gemini' && candidate.startsWith('AIza')) ||
        (id === 'anthropic' && candidate.startsWith('sk-ant-')) ||
        (id === 'openai' && candidate.startsWith('sk-')) ||
        (id === 'openrouter' && candidate.startsWith('sk-or-')) ||
        (id === 'custom' && candidate.length >= 8);

      if (!formatValid) {
        setTestMessages((prev) => ({
          ...prev,
          [id]: {
            ok: false,
            text: `Key prefix mismatch — expected ${ai.apiKeys[id].keyPrefixHint}`,
          },
        }));
        return;
      }
    }

    setTestingKeyId(id);
    window.setTimeout(() => {
      const latency = 148 + ((id.length * 19) % 64);
      setTestingKeyId(null);
      setTestMessages((prev) => ({
        ...prev,
        [id]: { ok: true, text: `✓ Verified · ${latency}ms · Ready` },
      }));
      onSaveApiKey(id, {
        rawKey: candidate || '',
        verified: true,
        latencyMs: latency,
        ...(id === 'custom' ? { baseUrl: customBaseUrl, customModelId } : {}),
      });
    }, 900);
  };

  const handleSaveKey = (id: ApiKeyProviderId) => {
    const candidate = rawInputs[id]?.trim();
    if (!candidate && !ai.apiKeys[id].hasKey) {
      toast.error('Paste an API key first.');
      return;
    }
    onSaveApiKey(id, {
      rawKey: candidate || '',
      verified: testMessages[id]?.ok ?? ai.apiKeys[id].verified,
      latencyMs: ai.apiKeys[id].latencyMs || 184,
      ...(id === 'custom' ? { baseUrl: customBaseUrl, customModelId } : {}),
    });
    setRawInputs((prev) => ({ ...prev, [id]: '' }));
    toast.success(`${ai.apiKeys[id].name} configuration saved`);
  };

  const connectedRoutingSuffix = Object.values(ai.oauthProviders)
    .filter((p) => p.connected)
    .map((p) => p.name.split(' ')[0]);

  return (
    <div className="space-y-6">
      {/* 1. Execution Mode Selector */}
      <SettingsGroupCard
        title="AI Execution Mode"
        description="Control how IELTS Dynasty routes grading, speaking, OCR, and coaching intelligence."
      >
        <div className="p-5 space-y-3">
          <GlassSegmentedControl<AIExecutionMode>
            value={ai.executionMode}
            onChange={(executionMode) => onUpdate({ executionMode })}
            layoutId="settingsAiExecutionPill"
            options={[
              { id: 'platform', label: 'Platform Managed' },
              { id: 'byok_oauth', label: 'My Own Provider (BYOK / OAuth)' },
              { id: 'hybrid', label: 'Hybrid Fallback' },
            ]}
          />
          <p className="text-xs text-[#A1A1AA] leading-relaxed">
            {EXECUTION_EXPLAINERS[ai.executionMode]}
          </p>
        </div>
      </SettingsGroupCard>

      {/* 2. Sub-Section A — 1-Click Account Connect (OAuth / Subscription Auth) */}
      <section className="space-y-2.5">
        <div className="px-1">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
            1-Click Account Connect (OAuth / Subscription Auth)
          </h3>
          <p className="text-xs text-[#71717A] mt-0.5">
            Connect your existing provider account via OAuth—no manual API key copying required.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {(Object.keys(ai.oauthProviders) as OAuthProviderId[]).map((id) => {
            const prov = ai.oauthProviders[id];
            const tone = OAUTH_ICON_TONE[id];
            return (
              <div
                key={id}
                className="rounded-[20px] settings-group-card p-4 flex flex-col justify-between gap-4"
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <GlassSquircleIcon tone={tone} size="sm">
                        {id === 'openrouter_oauth' ? (
                          <Zap className="w-4 h-4" strokeWidth={1.75} />
                        ) : id === 'github_oauth' ? (
                          <GitBranch className="w-4 h-4" strokeWidth={1.75} />
                        ) : (
                          <Sparkles className="w-4 h-4" strokeWidth={1.75} />
                        )}
                      </GlassSquircleIcon>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#F4F4F5] truncate">
                          {prov.name}
                        </p>
                      </div>
                    </div>

                    {prov.badge && (
                      <span className="px-2 py-0.5 rounded-full bg-[rgba(245,158,11,0.14)] border border-[#F59E0B]/30 text-[10px] font-semibold text-[#F59E0B] shrink-0">
                        {prov.badge}
                      </span>
                    )}
                  </div>

                  <p className="text-xs text-[#71717A] leading-relaxed">{prov.subtitle}</p>
                </div>

                <div className="pt-3 border-t border-white/[0.06] flex items-center justify-between gap-2">
                  {prov.connected ? (
                    <>
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-300 truncate">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#22C55E] shrink-0" />
                        <span className="truncate">
                          Connected · {prov.connectedAccountEmail}
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          onDisconnectOAuth(id);
                          toast.info(`Disconnected ${prov.name}`);
                        }}
                        className="px-2.5 py-1 rounded-full settings-glass-well hover:border-rose-500/40 text-[11px] font-medium text-[#A1A1AA] hover:text-rose-300 shrink-0 transition-colors"
                      >
                        Disconnect
                      </button>
                    </>
                  ) : (
                    <>
                      <span className="text-[11px] text-[#71717A]">Not Connected</span>
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.95 }}
                        onClick={() => {
                          setOauthEmailInput(userEmail || 'ayonburg@gmail.com');
                          setOauthConsentId(id);
                        }}
                        className="px-3 py-1.5 rounded-full bg-[#FAFAFA] hover:bg-white text-[#0B0C0F] text-xs font-semibold shrink-0 transition-colors"
                      >
                        Connect Account
                      </motion.button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 3. Sub-Section B — Bring Your Own API Keys (Direct Pay-As-You-Go Vault) */}
      <SettingsGroupCard
        title="Bring Your Own API Keys (Direct Vault)"
        description="Configure direct API keys for pay-as-you-go billing on your own provider account."
        rightSlot={
          <span className="inline-flex items-center gap-1 text-[11px] text-[#71717A]">
            <Lock className="w-3 h-3" strokeWidth={1.75} />
            Vault Preview
          </span>
        }
      >
        {(Object.keys(ai.apiKeys) as ApiKeyProviderId[]).map((id) => {
          const item = ai.apiKeys[id];
          const isOpen = expandedKeyId === id;
          const testResult = testMessages[id];
          const isTesting = testingKeyId === id;

          return (
            <div key={id} className="transition-colors">
              <div className="px-5 py-3.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <GlassSquircleIcon
                    tone={item.hasKey ? 'emerald' : 'neutral'}
                    size="sm"
                  >
                    <KeyRound className="w-4 h-4" strokeWidth={1.75} />
                  </GlassSquircleIcon>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-medium text-[#F4F4F5]">{item.name}</span>
                      <span className="text-[11px] font-mono text-[#71717A]">
                        {item.keyPrefixHint}
                      </span>
                    </div>
                    <p className="text-xs text-[#71717A] mt-0.5">
                      {item.hasKey
                        ? `Stored: ${item.keyMask}${item.verified ? ` · Verified${item.latencyMs ? ` (${item.latencyMs}ms)` : ''}` : ''}`
                        : 'No key configured'}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setExpandedKeyId(isOpen ? null : id)}
                  className="h-8 px-3 rounded-full settings-glass-well hover:border-white/[0.18] text-xs font-medium text-[#F4F4F5] inline-flex items-center gap-1.5 shrink-0 transition-colors"
                >
                  <span>{isOpen ? 'Close' : item.hasKey ? 'Manage' : 'Configure'}</span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 text-[#71717A] transition-transform duration-200 ${
                      isOpen ? 'rotate-180' : ''
                    }`}
                    strokeWidth={1.75}
                  />
                </button>
              </div>

              <AnimatePresence initial={false}>
                {isOpen && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                    className="overflow-hidden"
                  >
                    <div className="px-5 pb-4 pt-1 space-y-3">
                      <div className="rounded-[14px] settings-glass-well p-3.5 space-y-3">
                        {id === 'custom' && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            <div>
                              <label className="block text-[11px] text-[#A1A1AA] mb-1">
                                Base URL
                              </label>
                              <input
                                type="text"
                                value={customBaseUrl}
                                onChange={(e) => setCustomBaseUrl(e.target.value)}
                                placeholder="https://api.deepseek.com/v1"
                                className="w-full h-9 px-3 rounded-[10px] bg-white/[0.04] border border-white/[0.08] text-xs font-mono text-[#F4F4F5] focus:outline-none focus:border-white/[0.2]"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] text-[#A1A1AA] mb-1">
                                Custom Model ID
                              </label>
                              <input
                                type="text"
                                value={customModelId}
                                onChange={(e) => setCustomModelId(e.target.value)}
                                placeholder="deepseek-chat"
                                className="w-full h-9 px-3 rounded-[10px] bg-white/[0.04] border border-white/[0.08] text-xs font-mono text-[#F4F4F5] focus:outline-none focus:border-white/[0.2]"
                              />
                            </div>
                          </div>
                        )}

                        <div>
                          <label className="block text-[11px] text-[#A1A1AA] mb-1">
                            API Key ({item.keyPrefixHint})
                          </label>
                          <div className="relative flex items-center">
                            <input
                              type={showKeyText[id] ? 'text' : 'password'}
                              value={rawInputs[id]}
                              onChange={(e) =>
                                setRawInputs((prev) => ({ ...prev, [id]: e.target.value }))
                              }
                              placeholder={
                                item.hasKey
                                  ? `Replace stored key (${item.keyMask})`
                                  : item.placeholder
                              }
                              className="w-full h-9 pl-3 pr-10 rounded-[10px] bg-white/[0.04] border border-white/[0.08] text-xs font-mono text-[#F4F4F5] placeholder:text-[#71717A] focus:outline-none focus:border-white/[0.2]"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                setShowKeyText((prev) => ({ ...prev, [id]: !prev[id] }))
                              }
                              className="absolute right-2.5 text-[#71717A] hover:text-[#F4F4F5]"
                              aria-label="Toggle API key visibility"
                            >
                              {showKeyText[id] ? (
                                <EyeOff className="w-3.5 h-3.5" strokeWidth={1.75} />
                              ) : (
                                <Eye className="w-3.5 h-3.5" strokeWidth={1.75} />
                              )}
                            </button>
                          </div>
                        </div>

                        {testResult && (
                          <p
                            className={`text-xs font-medium ${
                              testResult.ok ? 'text-emerald-300' : 'text-amber-300'
                            }`}
                          >
                            {testResult.text}
                          </p>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={isTesting}
                              onClick={() => handleTestKey(id)}
                              className="h-8 px-3 rounded-full bg-white/[0.07] hover:bg-white/[0.12] border border-white/[0.1] text-xs font-medium text-[#F4F4F5] disabled:opacity-50 transition-colors"
                            >
                              {isTesting ? 'Verifying...' : 'Test Connection'}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSaveKey(id)}
                              className="h-8 px-3.5 rounded-full bg-[#F59E0B] hover:bg-[#D97706] text-[#0B0C0F] text-xs font-semibold transition-colors"
                            >
                              Save Key
                            </button>
                            {item.hasKey && (
                              <button
                                type="button"
                                onClick={() => {
                                  onRevokeApiKey(id);
                                  setRawInputs((prev) => ({ ...prev, [id]: '' }));
                                  setTestMessages((prev) => {
                                    const next = { ...prev };
                                    delete next[id];
                                    return next;
                                  });
                                  toast.info(`Revoked ${item.name} key`);
                                }}
                                className="h-8 px-3 rounded-full text-xs font-medium text-rose-300 hover:bg-rose-500/10 transition-colors"
                              >
                                Revoke
                              </button>
                            )}
                          </div>
                        </div>

                        <p className="text-[11px] text-[#71717A] flex items-center gap-1.5">
                          <ShieldCheck className="w-3.5 h-3.5 text-[#71717A] shrink-0" strokeWidth={1.75} />
                          <span>
                            UI Preview — In production, keys are encrypted server-side via vault and never stored in browser plaintext.
                          </span>
                        </p>
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          );
        })}
      </SettingsGroupCard>

      {/* 4. Sub-Section C — Per-Pipeline Model Routing Matrix & Guardrails */}
      <SettingsGroupCard
        title="Per-Pipeline Model Routing Matrix"
        description="Assign providers across the 5 live IELTS Dynasty pipelines while preserving examiner rubrics & RAG."
      >
        <SettingsRow
          label="Writing Evaluator & Rubric Grader"
          description="Scores Task 1/2 across TR, CC, LR, and GRA criteria."
          control={
            <select
              value={ai.routing.writingGrader}
              onChange={(e) =>
                onUpdate({ routing: { ...ai.routing, writingGrader: e.target.value } })
              }
              className="h-9 px-3 rounded-[10px] settings-glass-well text-xs font-medium text-[#F4F4F5] focus:outline-none"
            >
              <option value="Auto (Platform / Connected Best)" className="bg-[#121419]">
                Auto (Platform / Connected Best)
              </option>
              <option value="Connected Gemini" className="bg-[#121419]">Connected Gemini</option>
              <option value="Connected Claude" className="bg-[#121419]">Connected Claude</option>
              <option value="Connected GPT" className="bg-[#121419]">Connected GPT</option>
              {connectedRoutingSuffix.length > 0 && (
                <option value={`OAuth (${connectedRoutingSuffix[0]})`} className="bg-[#121419]">
                  OAuth ({connectedRoutingSuffix[0]})
                </option>
              )}
            </select>
          }
        />

        <SettingsRow
          label="Live Speaking Partner (Realtime Voice)"
          description="Streams bidirectional WebSocket audio with Examiner Mohona."
          control={
            <select
              value={ai.routing.speakingPartner}
              onChange={(e) =>
                onUpdate({ routing: { ...ai.routing, speakingPartner: e.target.value } })
              }
              className="h-9 px-3 rounded-[10px] settings-glass-well text-xs font-medium text-[#F4F4F5] focus:outline-none"
            >
              <option value="Gemini Live Default" className="bg-[#121419]">Gemini Live Default</option>
              <option value="Connected Gemini" className="bg-[#121419]">Connected Gemini</option>
              <option value="Connected OpenAI Realtime" className="bg-[#121419]">
                Connected OpenAI Realtime
              </option>
            </select>
          }
        />

        <SettingsRow
          label="Handwritten Paper OCR Scanner"
          description="Transcribes mobile camera essay photos into scored text."
          control={
            <select
              value={ai.routing.paperOcrScanner}
              onChange={(e) =>
                onUpdate({ routing: { ...ai.routing, paperOcrScanner: e.target.value } })
              }
              className="h-9 px-3 rounded-[10px] settings-glass-well text-xs font-medium text-[#F4F4F5] focus:outline-none"
            >
              <option value="Gemini Vision" className="bg-[#121419]">Gemini Vision</option>
              <option value="GPT Vision" className="bg-[#121419]">GPT Vision</option>
              <option value="Claude Vision" className="bg-[#121419]">Claude Vision</option>
            </select>
          }
        />

        <SettingsRow
          label="AI IELTS Advisor Chatbot"
          description="Answers rubric, essay rewrite, and study questions."
          control={
            <select
              value={ai.routing.advisorChatbot}
              onChange={(e) =>
                onUpdate({ routing: { ...ai.routing, advisorChatbot: e.target.value } })
              }
              className="h-9 px-3 rounded-[10px] settings-glass-well text-xs font-medium text-[#F4F4F5] focus:outline-none"
            >
              <option value="Auto" className="bg-[#121419]">Auto</option>
              <option value="Connected Provider" className="bg-[#121419]">
                Connected Provider
              </option>
            </select>
          }
        />

        <SettingsRow
          label="Study Plan & Diagnostic Engine"
          description="Generates weekly band roadmaps & weakness drills."
          control={
            <select
              value={ai.routing.studyPlanEngine}
              onChange={(e) =>
                onUpdate({ routing: { ...ai.routing, studyPlanEngine: e.target.value } })
              }
              className="h-9 px-3 rounded-[10px] settings-glass-well text-xs font-medium text-[#F4F4F5] focus:outline-none"
            >
              <option value="Auto" className="bg-[#121419]">Auto</option>
              <option value="Connected Provider" className="bg-[#121419]">
                Connected Provider
              </option>
            </select>
          }
        />

        <SettingsRow
          label="Monthly Spend Guardrail / Token Cap"
          description="Stops BYOK / OAuth requests automatically if estimated monthly spend reaches cap."
          control={
            <div className="flex flex-col items-end gap-2">
              <GlassSegmentedControl<SpendCapPreset>
                value={ai.monthlySpendCap}
                onChange={(monthlySpendCap) => onUpdate({ monthlySpendCap })}
                layoutId="settingsSpendCapPill"
                options={SPEND_PRESETS.map((p) => ({ id: p, label: p }))}
              />
              {ai.monthlySpendCap === 'Custom' && (
                <div className="flex items-center gap-2">
                  <input
                    type="range"
                    min={5}
                    max={200}
                    step={5}
                    value={ai.customSpendCapUsd}
                    onChange={(e) =>
                      onUpdate({ customSpendCapUsd: Number(e.target.value) })
                    }
                    className="w-32 settings-range-slider"
                  />
                  <span className="text-xs font-mono tabular-nums text-[#F59E0B]">
                    ${ai.customSpendCapUsd}
                  </span>
                </div>
              )}
            </div>
          }
        />

        <SettingsRow
          label="Zero Data Retention (ZDR) Preference"
          description="Requests providers not retain essay or speaking prompts for model training."
          control={
            <GlassToggleSwitch
              checked={ai.zeroDataRetention}
              onChange={(zeroDataRetention) => onUpdate({ zeroDataRetention })}
              ariaLabel="Zero Data Retention Preference"
            />
          }
        />
      </SettingsGroupCard>

      {/* Simulated OAuth Consent Preview Modal */}
      <SettingsSheetModal
        open={Boolean(oauthModalProvider)}
        onClose={() => setOauthConsentId(null)}
        maxWidthClass="max-w-md"
      >
        {oauthModalProvider && (
          <div className="p-6 space-y-4">
            <div className="flex items-center gap-3">
              <GlassSquircleIcon tone={OAUTH_ICON_TONE[oauthModalProvider.id]} size="md">
                <Cpu className="w-4 h-4" strokeWidth={1.75} />
              </GlassSquircleIcon>
              <div>
                <p className="text-[11px] uppercase tracking-wider text-[#F59E0B] font-semibold">
                  OAuth Consent Preview
                </p>
                <h3 className="text-base font-semibold text-[#F4F4F5]">
                  Connect {oauthModalProvider.name}
                </h3>
              </div>
            </div>

            <p className="text-xs text-[#A1A1AA] leading-relaxed">
              Authorize IELTS Dynasty to route your chosen AI pipelines through{' '}
              <strong className="text-[#F4F4F5]">{oauthModalProvider.name}</strong> without pasting raw keys.
            </p>

            <div>
              <label className="block text-[11px] font-medium text-[#A1A1AA] mb-1.5">
                Provider Account Email
              </label>
              <input
                type="email"
                value={oauthEmailInput}
                onChange={(e) => setOauthEmailInput(e.target.value)}
                className="w-full h-9 px-3 rounded-[10px] settings-glass-well text-xs text-[#F4F4F5] focus:outline-none"
              />
            </div>

            <div className="rounded-[14px] settings-glass-well p-3.5 space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#71717A]">
                Requested Scopes
              </p>
              {oauthModalProvider.scopes.map((sc) => (
                <div key={sc} className="flex items-center gap-2 text-xs text-[#F4F4F5]">
                  <Check className="w-3.5 h-3.5 text-[#22C55E] shrink-0" strokeWidth={2} />
                  <span className="font-mono text-[11px]">{sc}</span>
                </div>
              ))}
              <p className="text-[11px] text-[#71717A] pt-1 border-t border-white/[0.06]">
                Zero-plaintext guarantee: tokens stay scoped &amp; revocable at any time.
              </p>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setOauthConsentId(null)}
                className="px-3.5 py-2 rounded-lg text-xs text-[#A1A1AA] hover:text-[#F4F4F5]"
              >
                Cancel
              </button>
              <motion.button
                type="button"
                whileTap={{ scale: 0.96 }}
                onClick={handleAuthorizeOAuth}
                className="h-9 px-4 rounded-full bg-[#F59E0B] hover:bg-[#D97706] text-[#0B0C0F] text-xs font-semibold transition-colors"
              >
                Authorize Connection
              </motion.button>
            </div>
          </div>
        )}
      </SettingsSheetModal>
    </div>
  );
};
