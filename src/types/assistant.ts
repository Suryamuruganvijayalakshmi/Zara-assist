export type AppView = 'chat' | 'notes' | 'capabilities' | 'privacy' | 'settings';

export type ThemeMode = 'dark' | 'light' | 'system';

export type AssistantState = 'idle' | 'listening' | 'thinking' | 'speaking' | 'error';

export type ActionStatus = 'suggested' | 'pending_confirmation' | 'confirmed' | 'cancelled' | 'unavailable' | 'failed';

export type ActionType =
  | 'read_time'
  | 'daily_briefing'
  | 'weather'
  | 'quick_answer'
  | 'analytics'
  | 'remember_fact'
  | 'recall_memory'
  | 'forget_memory'
  | 'add_schedule'
  | 'list_schedules'
  | 'cancel_schedules'
  | 'calculate'
  | 'set_timer'
  | 'cancel_timers'
  | 'create_note'
  | 'create_reminder'
  | 'open_url'
  | 'web_search'
  | 'media_play'
  | 'media_pause'
  | 'media_next'
  | 'get_location'
  | 'clear_history'
  | 'unsupported_os';

export interface AssistantAction {
  id: string;
  type: ActionType;
  title: string;
  description: string;
  status: ActionStatus;
  requiresConfirmation: boolean;
  payload?: {
    text?: string;
    url?: string;
    query?: string;
    city?: string;
    dueAt?: string;
    durationMs?: number;
    label?: string;
    expression?: string;
    result?: string;
    hour?: number;
    minute?: number;
    factKey?: string;
    factValue?: string;
  };
  resultNote?: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  text: string;
  createdAt: string;
  source?: 'voice' | 'typed' | 'local-tool' | 'server-ai' | 'system';
  provider?: string;
  mode?: 'provider' | 'local-tools-only';
  actions?: AssistantAction[];
}

export interface ZaraNote {
  id: string;
  text: string;
  createdAt: string;
}

export interface ZaraReminder {
  id: string;
  text: string;
  dueAt?: string;
  done: boolean;
  notified?: boolean;
  createdAt: string;
}

export interface ZaraTimer {
  id: string;
  label: string;
  durationMs: number;
  endsAtMs: number;
  completed?: boolean;
}

export interface DailySchedule {
  id: string;
  label: string;
  hour: number;
  minute: number;
  lastTriggeredDate?: string;
}

export interface MemoryFact {
  id: string;
  key: string;
  value: string;
  createdAt: string;
}

export interface WeatherData {
  city: string;
  tempC: number;
  condition: string;
  humidity: number;
  windKmh: number;
  summary: string;
}

export interface TraceMetrics {
  totalCalls: number;
  successRatePct: number;
  avgLatencyMs: number;
  p95LatencyMs: number;
  byCategory: Record<string, number>;
  byEngine: Record<string, number>;
}

export interface UserSettings {
  theme: ThemeMode;
  language: string;
  voiceURI: string;
  speechRate: number;
  autoSpeakReplies: boolean;
  wakePhraseEnabled: boolean;
  microphoneConsentGranted: boolean;
  hudVisible: boolean;
}

export interface HealthInfo {
  status: string;
  provider: string;
  providerConfigured: boolean;
  model: string | null;
  ttsProvider?: 'elevenlabs' | 'browser';
  ttsConfigured?: boolean;
  elevenlabsVoiceId?: string;
  rateLimit?: {
    windowMs: number;
    maxRequests: number;
  };
  connectedServices?: {
    calendar: boolean;
    email: boolean;
    smartHome: boolean;
    companionApp: boolean;
  };
}

export interface PendingConfirmation {
  id: string;
  title: string;
  description: string;
  confirmLabel: string;
  danger?: boolean;
  details?: string;
  onConfirm: () => void | Promise<void>;
  onCancel?: () => void;
}
