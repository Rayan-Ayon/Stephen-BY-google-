export type SettingsSegmentId =
  | 'general'
  | 'ai_providers'
  | 'workspaces'
  | 'exam_studio'
  | 'audio_speaking'
  | 'notifications'
  | 'appearance'
  | 'billing_security';

export type IeltsModuleTrack = 'Academic' | 'General Training';
export type ExplanationHintMode = 'English Only' | 'English + Bengali hints' | 'English + Hindi hints';

export type AIExecutionMode = 'platform' | 'byok_oauth' | 'hybrid';

export type OAuthProviderId = 'openrouter_oauth' | 'openai_oauth' | 'google_oauth' | 'github_oauth';

export type ApiKeyProviderId = 'gemini' | 'anthropic' | 'openai' | 'openrouter' | 'custom';

export interface OAuthConnectionState {
  id: OAuthProviderId;
  name: string;
  subtitle: string;
  badge?: string;
  connected: boolean;
  connectedAccountEmail?: string;
  scopes: string[];
  lastAuthorizedAt?: string;
}

export interface ApiKeyProviderState {
  id: ApiKeyProviderId;
  name: string;
  keyPrefixHint: string;
  placeholder: string;
  keyMask: string;
  hasKey: boolean;
  verified: boolean;
  latencyMs?: number;
  baseUrl?: string;
  customModelId?: string;
}

export interface PipelineRoutingMap {
  writingGrader: string;
  speakingPartner: string;
  paperOcrScanner: string;
  advisorChatbot: string;
  studyPlanEngine: string;
}

export type StartupWorkspacePreference = 'personal' | 'remember_last' | string;
export type ReadingFontSize = 'Small' | 'Default' | 'Large' | 'Extra Large';
export type SplitPaneRatio = '50/50' | '60/40 Passage Focus';
export type ExaminerAccent = 'British' | 'Australian' | 'North American' | 'Mixed';
export type TranscriptVisibility = 'Show Live' | 'Hide Until Finished';
export type SurfaceThemeChoice = 'liquid_glass_dark' | 'high_contrast_dark' | 'light_mode';
export type AccentTintChoice = 'warm_amber' | 'pure_monochrome' | 'slate_indigo' | 'emerald';
export type InterfaceDensity = 'Comfortable' | 'Compact';
export type SpendCapPreset = 'Off' | '$5' | '$15' | '$50' | 'Custom';

export interface SettingsState {
  general: {
    displayName: string;
    moduleTrack: IeltsModuleTrack;
    targetBand: number;
    targetExamDate: string;
    timezone: string;
    explanationHint: ExplanationHintMode;
  };
  ai: {
    executionMode: AIExecutionMode;
    oauthProviders: Record<OAuthProviderId, OAuthConnectionState>;
    apiKeys: Record<ApiKeyProviderId, ApiKeyProviderState>;
    routing: PipelineRoutingMap;
    monthlySpendCap: SpendCapPreset;
    customSpendCapUsd: number;
    zeroDataRetention: boolean;
  };
  workspaces: {
    startupPreference: StartupWorkspacePreference;
  };
  examStudio: {
    strictTimers: boolean;
    listeningSinglePlayLock: boolean;
    showLiveWordCounter: boolean;
    autoHighlightLexicalErrors: boolean;
    readingFontSize: ReadingFontSize;
    splitPaneRatio: SplitPaneRatio;
    srsDailyCap: number;
    autoAddMissedVocabToSrs: boolean;
  };
  audioSpeaking: {
    selectedMicId: string;
    selectedSpeakerId: string;
    examinerAccent: ExaminerAccent;
    transcriptVisibility: TranscriptVisibility;
    turnDetectionSensitivity: number; // 1 (Fast) to 5 (Patient)
    saveSpeakingRecordings: boolean;
  };
  notifications: {
    teacherOverrides: boolean;
    pinnedDirectives: boolean;
    liveClassReminders: boolean;
    reminderLeadTime: '15 mins before' | '1 hour before';
    directMessagesReplies: boolean;
    dailyStreakReminder: boolean;
    dailyStreakTime: string;
    srsDueDigest: boolean;
    weeklyProgressEmail: boolean;
    quietHoursEnabled: boolean;
    quietHoursStart: string;
    quietHoursEnd: string;
  };
  appearance: {
    surfaceTheme: SurfaceThemeChoice;
    accentTint: AccentTintChoice;
    density: InterfaceDensity;
    reduceGlassTransparency: boolean;
    reduceSpringMotion: boolean;
    showShortcutHints: boolean;
  };
}

export interface SettingsSegmentMeta {
  id: SettingsSegmentId;
  group: 'Candidate' | 'Intelligence & Studio' | 'System';
  label: string;
  title: string;
  description: string;
  keywords: string[];
}

export const SETTINGS_SEGMENTS: SettingsSegmentMeta[] = [
  {
    id: 'general',
    group: 'Candidate',
    label: 'General & Profile',
    title: 'General & Profile',
    description: 'Manage your candidate profile, IELTS track, band targets, and exam countdown.',
    keywords: ['profile', 'name', 'email', 'band', 'academic', 'general training', 'date', 'timezone', 'bengali', 'hindi'],
  },
  {
    id: 'ai_providers',
    group: 'Intelligence & Studio',
    label: 'AI Engine & Providers',
    title: 'AI Engine & Providers',
    description: 'Choose Platform Managed routing or connect your own OAuth accounts and API keys.',
    keywords: ['ai', 'byok', 'oauth', 'openrouter', 'openai', 'chatgpt', 'gemini', 'claude', 'anthropic', 'deepseek', 'groq', 'api key', 'routing', 'model', 'zdr', 'spend'],
  },
  {
    id: 'workspaces',
    group: 'Candidate',
    label: 'Workspaces & Coaching',
    title: 'Workspaces & Coaching',
    description: 'Control Personal Sandbox privacy isolation, coaching sync, and invite codes.',
    keywords: ['workspace', 'coaching', 'sandbox', 'enterprise', 'privacy', 'join code', 'startup'],
  },
  {
    id: 'exam_studio',
    group: 'Intelligence & Studio',
    label: 'Exam & Practice Studio',
    title: 'Exam & Practice Studio',
    description: 'Configure Cambridge timer realism, Reading layout, and SM-2 spaced repetition caps.',
    keywords: ['timer', 'listening', 'writing', 'word counter', 'lexical', 'reading', 'font', 'split', 'srs', 'spaced repetition'],
  },
  {
    id: 'audio_speaking',
    group: 'Intelligence & Studio',
    label: 'Audio, Mic & Speaking',
    title: 'Audio, Mic & Speaking',
    description: 'Test microphone levels, speaker output, examiner accent, and pause sensitivity.',
    keywords: ['mic', 'microphone', 'speaker', 'audio', 'accent', 'transcript', 'speaking', 'pause', 'recording'],
  },
  {
    id: 'notifications',
    group: 'System',
    label: 'Notifications & Alerts',
    title: 'Notifications & Alerts',
    description: 'Choose teacher review alerts, class reminders, streak nudges, and quiet hours.',
    keywords: ['notifications', 'alerts', 'teacher', 'reminder', 'streak', 'quiet hours', 'digest', 'dm'],
  },
  {
    id: 'appearance',
    group: 'System',
    label: 'Appearance & Motion',
    title: 'Appearance & Motion',
    description: 'Customize Liquid Glass contrast, accent tint, interface density, and motion.',
    keywords: ['theme', 'dark', 'light', 'contrast', 'accent', 'density', 'transparency', 'motion', 'shortcuts'],
  },
  {
    id: 'billing_security',
    group: 'System',
    label: 'Plan, Credits & Security',
    title: 'Plan, Credits & Security',
    description: 'Inspect AI quota consumption, active sessions, data export, and account controls.',
    keywords: ['plan', 'credits', 'quota', 'billing', 'security', 'sessions', 'export', 'cache', 'reset', 'delete'],
  },
];
