import type {
  ChatMessage,
  DailySchedule,
  MemoryFact,
  UserSettings,
  ZaraNote,
  ZaraReminder,
} from '../types/assistant';

const KEYS = {
  messages: 'zara:v1:messages',
  notes: 'zara:v1:notes',
  reminders: 'zara:v1:reminders',
  schedules: 'zara:v1:schedules',
  memories: 'zara:v1:memories',
  settings: 'zara:v1:settings',
} as const;

export const DEFAULT_SETTINGS: UserSettings = {
  theme: 'dark',
  language: typeof navigator !== 'undefined' ? navigator.language || 'en-US' : 'en-US',
  voiceURI: '',
  speechRate: 1.0,
  autoSpeakReplies: true,
  wakePhraseEnabled: false,
  microphoneConsentGranted: false,
  hudVisible: true,
};

function safeRead<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWrite<T>(key: string, value: T): boolean {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function loadMessages(): ChatMessage[] {
  const data = safeRead<unknown>(KEYS.messages, []);
  return Array.isArray(data) ? (data as ChatMessage[]) : [];
}

export function saveMessages(messages: ChatMessage[]): void {
  // Keep local history bounded so storage stays snappy.
  safeWrite(KEYS.messages, messages.slice(-200));
}

export function clearMessagesStorage(): void {
  try {
    window.localStorage.removeItem(KEYS.messages);
  } catch {
    // ignore storage errors
  }
}

export function loadNotes(): ZaraNote[] {
  const data = safeRead<unknown>(KEYS.notes, []);
  return Array.isArray(data) ? (data as ZaraNote[]) : [];
}

export function saveNotes(notes: ZaraNote[]): void {
  safeWrite(KEYS.notes, notes);
}

export function loadReminders(): ZaraReminder[] {
  const data = safeRead<unknown>(KEYS.reminders, []);
  return Array.isArray(data) ? (data as ZaraReminder[]) : [];
}

export function saveReminders(reminders: ZaraReminder[]): void {
  safeWrite(KEYS.reminders, reminders);
}

export function loadSchedules(): DailySchedule[] {
  const data = safeRead<unknown>(KEYS.schedules, []);
  return Array.isArray(data) ? (data as DailySchedule[]) : [];
}

export function saveSchedules(schedules: DailySchedule[]): void {
  safeWrite(KEYS.schedules, schedules);
}

export function loadMemories(): MemoryFact[] {
  const data = safeRead<unknown>(KEYS.memories, []);
  return Array.isArray(data) ? (data as MemoryFact[]) : [];
}

export function saveMemories(memories: MemoryFact[]): void {
  safeWrite(KEYS.memories, memories);
}

export function loadSettings(): UserSettings {
  const stored = safeRead<Partial<UserSettings>>(KEYS.settings, {});
  return {
    ...DEFAULT_SETTINGS,
    ...stored,
    speechRate:
      typeof stored.speechRate === 'number' && stored.speechRate >= 0.6 && stored.speechRate <= 1.8
        ? stored.speechRate
        : DEFAULT_SETTINGS.speechRate,
  };
}

export function saveSettings(settings: UserSettings): void {
  safeWrite(KEYS.settings, settings);
}

export function clearAllLocalData(): void {
  try {
    Object.values(KEYS).forEach((k) => window.localStorage.removeItem(k));
  } catch {
    // ignore
  }
}

export function exportLocalDataJson(): string {
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      storageLocation: 'browser-local-only',
      messages: loadMessages(),
      notes: loadNotes(),
      reminders: loadReminders(),
      schedules: loadSchedules(),
      memories: loadMemories(),
      settings: {
        ...loadSettings(),
        microphoneConsentGranted: false,
      },
    },
    null,
    2,
  );
}
