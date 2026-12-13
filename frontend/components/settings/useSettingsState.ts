import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ApiKeyProviderId,
  OAuthProviderId,
  SettingsState,
} from './settingsTypes';

const SETTINGS_STORAGE_KEY = 'stephen_ielts_dynasty_settings_v1';

function getDefaultExamDate(): string {
  const target = new Date(Date.now() + 42 * 86_400_000);
  return target.toISOString().slice(0, 10);
}

function getBrowserTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Dhaka';
  } catch {
    return 'Asia/Dhaka';
  }
}

export function createDefaultSettingsState(displayName = 'Candidate'): SettingsState {
  return {
    general: {
      displayName,
      moduleTrack: 'Academic',
      targetBand: 7.5,
      targetExamDate: getDefaultExamDate(),
      timezone: getBrowserTimezone(),
      explanationHint: 'English Only',
    },
    ai: {
      executionMode: 'platform',
      oauthProviders: {
        openrouter_oauth: {
          id: 'openrouter_oauth',
          name: 'OpenRouter (OAuth PKCE)',
          subtitle: '1-click authorize with credit-capped key across 200+ models',
          badge: 'Recommended',
          connected: false,
          scopes: ['models:read', 'chat.completions:create', 'usage:credit_cap'],
        },
        openai_oauth: {
          id: 'openai_oauth',
          name: 'ChatGPT / OpenAI Account',
          subtitle: 'Link your ChatGPT account & subscription/API token via OAuth',
          connected: false,
          scopes: ['model.request', 'realtime.audio', 'offline_access'],
        },
        google_oauth: {
          id: 'google_oauth',
          name: 'Google AI Studio / Gemini',
          subtitle: 'Authorize with Google for Gemini 2.5 Pro / Flash & Live Voice',
          connected: false,
          scopes: ['generativelanguage.models', 'multimodal.live'],
        },
        github_oauth: {
          id: 'github_oauth',
          name: 'GitHub Models / Copilot',
          subtitle: 'Use your GitHub Models / Pro allowance directly',
          connected: false,
          scopes: ['models:inference', 'read:user'],
        },
      },
      apiKeys: {
        gemini: {
          id: 'gemini',
          name: 'Google Gemini API',
          keyPrefixHint: 'AIza...',
          placeholder: 'AIzaSy...',
          keyMask: '',
          hasKey: false,
          verified: false,
        },
        anthropic: {
          id: 'anthropic',
          name: 'Anthropic Claude API',
          keyPrefixHint: 'sk-ant-...',
          placeholder: 'sk-ant-api03-...',
          keyMask: '',
          hasKey: false,
          verified: false,
        },
        openai: {
          id: 'openai',
          name: 'OpenAI API',
          keyPrefixHint: 'sk-proj-...',
          placeholder: 'sk-proj-...',
          keyMask: '',
          hasKey: false,
          verified: false,
        },
        openrouter: {
          id: 'openrouter',
          name: 'OpenRouter API',
          keyPrefixHint: 'sk-or-v1-...',
          placeholder: 'sk-or-v1-...',
          keyMask: '',
          hasKey: false,
          verified: false,
        },
        custom: {
          id: 'custom',
          name: 'DeepSeek / Groq / Custom Endpoint',
          keyPrefixHint: 'OpenAI-compatible',
          placeholder: 'sk-...',
          keyMask: '',
          hasKey: false,
          verified: false,
          baseUrl: 'https://api.deepseek.com/v1',
          customModelId: 'deepseek-chat',
        },
      },
      routing: {
        writingGrader: 'Auto (Platform / Connected Best)',
        speakingPartner: 'Gemini Live Default',
        paperOcrScanner: 'Gemini Vision',
        advisorChatbot: 'Auto',
        studyPlanEngine: 'Auto',
      },
      monthlySpendCap: '$15',
      customSpendCapUsd: 25,
      zeroDataRetention: true,
    },
    workspaces: {
      startupPreference: 'remember_last',
    },
    examStudio: {
      strictTimers: true,
      listeningSinglePlayLock: true,
      showLiveWordCounter: true,
      autoHighlightLexicalErrors: true,
      readingFontSize: 'Default',
      splitPaneRatio: '50/50',
      srsDailyCap: 25,
      autoAddMissedVocabToSrs: true,
    },
    audioSpeaking: {
      selectedMicId: 'default',
      selectedSpeakerId: 'default',
      examinerAccent: 'British',
      transcriptVisibility: 'Show Live',
      turnDetectionSensitivity: 3,
      saveSpeakingRecordings: true,
    },
    notifications: {
      teacherOverrides: true,
      pinnedDirectives: true,
      liveClassReminders: true,
      reminderLeadTime: '15 mins before',
      directMessagesReplies: true,
      dailyStreakReminder: true,
      dailyStreakTime: '20:30',
      srsDueDigest: true,
      weeklyProgressEmail: true,
      quietHoursEnabled: false,
      quietHoursStart: '23:00',
      quietHoursEnd: '07:00',
    },
    appearance: {
      surfaceTheme: 'liquid_glass_dark',
      accentTint: 'warm_amber',
      density: 'Comfortable',
      reduceGlassTransparency: false,
      reduceSpringMotion: false,
      showShortcutHints: true,
    },
  };
}

function loadStoredSettings(fallbackName: string): SettingsState {
  const base = createDefaultSettingsState(fallbackName);
  if (typeof window === 'undefined') return base;
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw);
    return {
      general: { ...base.general, ...(parsed.general || {}) },
      ai: {
        ...base.ai,
        ...(parsed.ai || {}),
        oauthProviders: {
          ...base.ai.oauthProviders,
          ...(parsed.ai?.oauthProviders || {}),
        },
        apiKeys: {
          ...base.ai.apiKeys,
          ...(parsed.ai?.apiKeys || {}),
        },
        routing: {
          ...base.ai.routing,
          ...(parsed.ai?.routing || {}),
        },
      },
      workspaces: { ...base.workspaces, ...(parsed.workspaces || {}) },
      examStudio: { ...base.examStudio, ...(parsed.examStudio || {}) },
      audioSpeaking: { ...base.audioSpeaking, ...(parsed.audioSpeaking || {}) },
      notifications: { ...base.notifications, ...(parsed.notifications || {}) },
      appearance: { ...base.appearance, ...(parsed.appearance || {}) },
    };
  } catch {
    return base;
  }
}

export function maskSecretPreview(raw: string): string {
  const clean = raw.trim();
  if (!clean) return '';
  if (clean.length <= 10) return `${clean.slice(0, 3)}••••`;
  return `${clean.slice(0, 7)}••••${clean.slice(-4)}`;
}

export function useSettingsState(userEmail?: string) {
  const inferredName = useMemo(() => {
    if (!userEmail) return 'AyonLogy';
    const local = userEmail.split('@')[0] || 'Candidate';
    return local.replace(/[._-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  }, [userEmail]);

  const [savedSnapshot, setSavedSnapshot] = useState<SettingsState>(() =>
    loadStoredSettings(inferredName)
  );
  const [settings, setSettings] = useState<SettingsState>(() =>
    loadStoredSettings(inferredName)
  );

  useEffect(() => {
    if (!userEmail) return;
    setSettings((prev) => {
      if (prev.general.displayName && prev.general.displayName !== 'Candidate') return prev;
      return {
        ...prev,
        general: { ...prev.general, displayName: inferredName },
      };
    });
  }, [userEmail, inferredName]);

  const isDirty = useMemo(
    () => JSON.stringify(settings) !== JSON.stringify(savedSnapshot),
    [settings, savedSnapshot]
  );

  const persistSnapshot = useCallback((next: SettingsState) => {
    setSavedSnapshot(next);
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors in UI preview
    }
  }, []);

  const commitChanges = useCallback(() => {
    persistSnapshot(settings);
  }, [settings, persistSnapshot]);

  const discardChanges = useCallback(() => {
    setSettings(savedSnapshot);
  }, [savedSnapshot]);

  const updateSection = useCallback(
    <K extends keyof SettingsState>(section: K, patch: Partial<SettingsState[K]>) => {
      setSettings((prev) => ({
        ...prev,
        [section]: {
          ...prev[section],
          ...patch,
        },
      }));
    },
    []
  );

  const connectOAuthProvider = useCallback(
    (id: OAuthProviderId, accountEmail: string) => {
      setSettings((prev) => {
        const current = prev.ai.oauthProviders[id];
        return {
          ...prev,
          ai: {
            ...prev.ai,
            oauthProviders: {
              ...prev.ai.oauthProviders,
              [id]: {
                ...current,
                connected: true,
                connectedAccountEmail: accountEmail,
                lastAuthorizedAt: new Date().toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                }),
              },
            },
          },
        };
      });
    },
    []
  );

  const disconnectOAuthProvider = useCallback((id: OAuthProviderId) => {
    setSettings((prev) => {
      const current = prev.ai.oauthProviders[id];
      return {
        ...prev,
        ai: {
          ...prev.ai,
          oauthProviders: {
            ...prev.ai.oauthProviders,
            [id]: {
              ...current,
              connected: false,
              connectedAccountEmail: undefined,
              lastAuthorizedAt: undefined,
            },
          },
        },
      };
    });
  }, []);

  const saveApiKeyConfig = useCallback(
    (
      id: ApiKeyProviderId,
      opts: {
        rawKey: string;
        verified: boolean;
        latencyMs?: number;
        baseUrl?: string;
        customModelId?: string;
      }
    ) => {
      setSettings((prev) => {
        const current = prev.ai.apiKeys[id];
        const masked = opts.rawKey.trim()
          ? maskSecretPreview(opts.rawKey)
          : current.keyMask;
        return {
          ...prev,
          ai: {
            ...prev.ai,
            apiKeys: {
              ...prev.ai.apiKeys,
              [id]: {
                ...current,
                keyMask: masked,
                hasKey: Boolean(masked),
                verified: opts.verified,
                latencyMs: opts.latencyMs,
                ...(opts.baseUrl !== undefined ? { baseUrl: opts.baseUrl } : {}),
                ...(opts.customModelId !== undefined
                  ? { customModelId: opts.customModelId }
                  : {}),
              },
            },
          },
        };
      });
    },
    []
  );

  const revokeApiKey = useCallback((id: ApiKeyProviderId) => {
    setSettings((prev) => {
      const current = prev.ai.apiKeys[id];
      return {
        ...prev,
        ai: {
          ...prev.ai,
          apiKeys: {
            ...prev.ai.apiKeys,
            [id]: {
              ...current,
              keyMask: '',
              hasKey: false,
              verified: false,
              latencyMs: undefined,
            },
          },
        },
      };
    });
  }, []);

  const clearSettingsCache = useCallback(() => {
    try {
      localStorage.removeItem(SETTINGS_STORAGE_KEY);
    } catch {}
    const fresh = createDefaultSettingsState(inferredName);
    setSettings(fresh);
    setSavedSnapshot(fresh);
  }, [inferredName]);

  const hasAnyCustomProviderConnected = useMemo(() => {
    const anyOAuth = Object.values(settings.ai.oauthProviders).some((p) => p.connected);
    const anyKey = Object.values(settings.ai.apiKeys).some((k) => k.hasKey);
    return anyOAuth || anyKey;
  }, [settings.ai.oauthProviders, settings.ai.apiKeys]);

  const isByokActive =
    settings.ai.executionMode !== 'platform' && hasAnyCustomProviderConnected;

  return {
    settings,
    isDirty,
    isByokActive,
    hasAnyCustomProviderConnected,
    updateSection,
    commitChanges,
    discardChanges,
    connectOAuthProvider,
    disconnectOAuthProvider,
    saveApiKeyConfig,
    revokeApiKey,
    clearSettingsCache,
  };
}
