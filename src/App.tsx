import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Bell,
  Cpu,
  Download,
  LayoutPanelLeft,
  Lock,
  MessageCircle,
  Mic,
  MicOff,
  Moon,
  RefreshCw,
  Send,
  Settings,
  Square,
  Sun,
  Trash2,
  WifiOff,
  X,
} from 'lucide-react';
import ClayRobot from './components/originkit/ui/clay-robot';
import { CapabilitiesView } from './components/CapabilitiesView';
import { ChatView } from './components/ChatView';
import { CommandHud } from './components/CommandHud';
import { ConfirmDialog } from './components/ConfirmDialog';
import { InstallBanner } from './components/InstallBanner';
import { NotesRemindersView } from './components/NotesRemindersView';
import { PrivacyView } from './components/PrivacyView';
import { SettingsView } from './components/SettingsView';
import { VoiceWaveform } from './components/VoiceWaveform';
import { isSafeHttpUrl, matchLocalCommand } from './services/actions';
import { formatDuration } from './services/calculator';
import {
  fetchHealth,
  fetchQuickAnswerApi,
  fetchTraceMetrics,
  fetchWeatherApi,
  resetServerSession,
  sendChatMessage,
} from './services/api';
import { detectCapabilities } from './services/capabilities';
import { FocusMediaPlayer, type FocusTrack } from './services/media';
import { splitCompoundCommand } from './services/orchestrator';
import {
  activateWaitingServiceWorker,
  registerServiceWorker,
  type BeforeInstallPromptEvent,
} from './services/pwa';
import {
  extractWakeCommand,
  listVoices,
  speakText,
  SpeechInputController,
  stopSpeaking,
  type VoiceOption,
} from './services/speech';
import {
  clearAllLocalData,
  clearMessagesStorage,
  DEFAULT_SETTINGS,
  exportLocalDataJson,
  loadMemories,
  loadMessages,
  loadNotes,
  loadReminders,
  loadSchedules,
  loadSettings,
  saveMemories,
  saveMessages,
  saveNotes,
  saveReminders,
  saveSchedules,
  saveSettings,
} from './services/storage';
import type {
  AppView,
  AssistantAction,
  AssistantState,
  ChatMessage,
  DailySchedule,
  HealthInfo,
  MemoryFact,
  PendingConfirmation,
  TraceMetrics,
  UserSettings,
  WeatherData,
  ZaraNote,
  ZaraReminder,
  ZaraTimer,
} from './types/assistant';

function playCompletionChime(): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const notes = [587.33, 880];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const start = ctx.currentTime + i * 0.18;
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(0.16, start + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.45);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.48);
    });
  } catch {
    // ignore audio block
  }
}

function uid(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

const VIEW_TITLES: Record<AppView, string> = {
  chat: 'Conversation',
  notes: 'Reminders & Notes',
  capabilities: 'Capabilities',
  privacy: 'Privacy & Security',
  settings: 'Settings',
};

export function App() {
  const capabilities = useMemo(() => detectCapabilities(), []);
  const speechRef = useRef<SpeechInputController | null>(null);
  const mediaRef = useRef<FocusMediaPlayer | null>(null);
  const chatAbortRef = useRef<AbortController | null>(null);
  const wakeRestartTimerRef = useRef<number | null>(null);

  // Drawer stays closed on launch so the Clay Robot owns the center stage as Zara Assist.
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [activeView, setActiveView] = useState<AppView>(() => {
    const param = new URLSearchParams(window.location.search).get('view');
    if (param === 'notes' || param === 'capabilities' || param === 'privacy' || param === 'settings') {
      return param;
    }
    return 'chat';
  });

  const [settings, setSettings] = useState<UserSettings>(() => loadSettings());
  const [messages, setMessages] = useState<ChatMessage[]>(() => loadMessages());
  const [notes, setNotes] = useState<ZaraNote[]>(() => loadNotes());
  const [reminders, setReminders] = useState<ZaraReminder[]>(() => loadReminders());
  const [schedules, setSchedules] = useState<DailySchedule[]>(() => loadSchedules());
  const [memories, setMemories] = useState<MemoryFact[]>(() => loadMemories());
  const [timers, setTimers] = useState<ZaraTimer[]>([]);
  const [weather, setWeather] = useState<WeatherData | null>(null);
  const [traceMetrics, setTraceMetrics] = useState<TraceMetrics | null>(null);

  const [draft, setDraft] = useState('');
  const [assistantState, setAssistantState] = useState<AssistantState>('idle');
  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [notice, setNotice] = useState<{ tone: 'info' | 'warning' | 'danger'; text: string } | null>(null);
  const [captionDismissedId, setCaptionDismissedId] = useState<string | null>(null);

  const [voices, setVoices] = useState<VoiceOption[]>([]);
  const [health, setHealth] = useState<HealthInfo | null>(null);
  const [isOnline, setIsOnline] = useState(() => navigator.onLine);
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [installDismissed, setInstallDismissed] = useState(false);

  const [confirmation, setConfirmation] = useState<PendingConfirmation | null>(null);

  const [mediaPlaying, setMediaPlaying] = useState(false);
  const [currentTrack, setCurrentTrack] = useState<FocusTrack>(() => {
    const player = new FocusMediaPlayer();
    mediaRef.current = player;
    return player.currentTrack;
  });

  const [locationText, setLocationText] = useState<string | null>(null);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [notificationPermission, setNotificationPermission] = useState<NotificationPermission | 'unsupported'>(() =>
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported',
  );

  // Open drawer automatically if launched via PWA shortcut (?view=notes/privacy)
  useEffect(() => {
    const param = new URLSearchParams(window.location.search).get('view');
    if (param === 'notes' || param === 'capabilities' || param === 'privacy' || param === 'settings') {
      setDrawerOpen(true);
    }
  }, []);

  // Persist local data
  useEffect(() => saveMessages(messages), [messages]);
  useEffect(() => saveNotes(notes), [notes]);
  useEffect(() => saveReminders(reminders), [reminders]);
  useEffect(() => saveSchedules(schedules), [schedules]);
  useEffect(() => saveMemories(memories), [memories]);
  useEffect(() => saveSettings(settings), [settings]);

  // Apply theme
  const [systemPrefersLight, setSystemPrefersLight] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(prefers-color-scheme: light)').matches : false,
  );
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: light)');
    const onChange = (e: MediaQueryListEvent) => setSystemPrefersLight(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const isLightTheme =
    settings.theme === 'light' || (settings.theme === 'system' && systemPrefersLight);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', isLightTheme ? 'light' : 'dark');
  }, [isLightTheme]);

  // Load voices for SpeechSynthesis fallback
  useEffect(() => {
    if (!capabilities.speechSynthesis) return;
    const refresh = () => setVoices(listVoices());
    refresh();
    window.speechSynthesis.addEventListener?.('voiceschanged', refresh);
    return () => window.speechSynthesis.removeEventListener?.('voiceschanged', refresh);
  }, [capabilities.speechSynthesis]);

  // Service worker & install prompt
  useEffect(() => {
    registerServiceWorker(() => setUpdateAvailable(true));

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallEvent(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setInstallEvent(null);
      setNotice({ tone: 'info', text: 'Zara has been installed on this device.' });
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const refreshHealth = useCallback(() => {
    fetchHealth()
      .then((info) => setHealth(info))
      .catch(() => setHealth(null));
    fetchTraceMetrics()
      .then((m) => setTraceMetrics(m))
      .catch(() => setTraceMetrics(null));
  }, []);

  useEffect(() => {
    refreshHealth();
    const handleOnline = () => {
      setIsOnline(true);
      refreshHealth();
    };
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [refreshHealth]);

  useEffect(() => {
    speechRef.current = new SpeechInputController();
    const player = mediaRef.current ?? new FocusMediaPlayer();
    mediaRef.current = player;
    player.bindMediaSession({
      onPlay: () => {
        if (player.play()) setMediaPlaying(true);
      },
      onPause: () => {
        player.pause();
        setMediaPlaying(false);
      },
      onNext: () => setCurrentTrack(player.next()),
    });
    return () => {
      speechRef.current?.abort();
      stopSpeaking();
      player.pause();
      if (wakeRestartTimerRef.current) window.clearTimeout(wakeRestartTimerRef.current);
    };
  }, []);

  // Local reminder due check
  useEffect(() => {
    const id = window.setInterval(() => {
      const now = Date.now();
      setReminders((prev) => {
        let changed = false;
        const next = prev.map((r) => {
          if (r.done || r.notified || !r.dueAt) return r;
          const dueMs = new Date(r.dueAt).getTime();
          if (Number.isFinite(dueMs) && dueMs <= now) {
            changed = true;
            if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
              try {
                new Notification('Zara Reminder', { body: r.text, icon: '/icons/icon-192.png' });
              } catch {
                // ignore
              }
            }
            return { ...r, notified: true };
          }
          return r;
        });
        return changed ? next : prev;
      });
    }, 30_000);
    return () => window.clearInterval(id);
  }, []);

  // Active timer completion check
  useEffect(() => {
    if (timers.length === 0) return;
    const id = window.setInterval(() => {
      const now = Date.now();
      const finished: ZaraTimer[] = [];
      setTimers((prev) => {
        const remaining: ZaraTimer[] = [];
        for (const t of prev) {
          if (!t.completed && t.endsAtMs <= now) {
            finished.push(t);
          } else if (!t.completed) {
            remaining.push(t);
          }
        }
        return finished.length > 0 ? remaining : prev;
      });
      if (finished.length > 0) {
        playCompletionChime();
        for (const doneTimer of finished) {
          const msg = `Your ${doneTimer.label} is complete.`;
          setNotice({ tone: 'info', text: msg });
          setMessages((prev) => [
            ...prev,
            {
              id: uid('msg'),
              role: 'assistant',
              text: msg,
              createdAt: new Date().toISOString(),
              source: 'local-tool',
            },
          ]);
          if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
            try {
              new Notification('Zara Timer Complete', { body: doneTimer.label, icon: '/icons/icon-192.png' });
            } catch {
              // ignore
            }
          }
        }
      }
    }, 1_000);
    return () => window.clearInterval(id);
  }, [timers.length]);

  // Recurring daily schedules check (while Zara is open)
  useEffect(() => {
    if (schedules.length === 0) return;
    const id = window.setInterval(() => {
      const now = new Date();
      const todayKey = now.toISOString().slice(0, 10);
      const fired: DailySchedule[] = [];
      setSchedules((prev) => {
        let changed = false;
        const next = prev.map((s) => {
          if (s.lastTriggeredDate === todayKey) return s;
          if (now.getHours() === s.hour && now.getMinutes() === s.minute) {
            changed = true;
            fired.push(s);
            return { ...s, lastTriggeredDate: todayKey };
          }
          return s;
        });
        return changed ? next : prev;
      });
      if (fired.length > 0) {
        playCompletionChime();
        for (const sched of fired) {
          const msg = `Daily schedule: ${sched.label}`;
          setNotice({ tone: 'info', text: msg });
          setMessages((prev) => [
            ...prev,
            { id: uid('msg'), role: 'assistant', text: msg, createdAt: new Date().toISOString(), source: 'local-tool' },
          ]);
          if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
            try {
              new Notification('Zara Daily Schedule', { body: sched.label, icon: '/icons/icon-192.png' });
            } catch {
              // ignore
            }
          }
        }
      }
    }, 20_000);
    return () => window.clearInterval(id);
  }, [schedules.length]);

  const updateSettings = useCallback((patch: Partial<UserSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const appendMessage = useCallback((msg: Omit<ChatMessage, 'id' | 'createdAt'>): string => {
    const id = uid('msg');
    const createdAt = new Date().toISOString();
    setMessages((prev) => [...prev, { ...msg, id, createdAt }]);
    setCaptionDismissedId(null);
    return id;
  }, []);

  const patchActionStatus = useCallback(
    (messageId: string, actionId: string, status: AssistantAction['status'], resultNote?: string) => {
      setMessages((prev) =>
        prev.map((m) => {
          if (m.id !== messageId || !m.actions) return m;
          return {
            ...m,
            actions: m.actions.map((a) =>
              a.id === actionId ? { ...a, status, resultNote: resultNote ?? a.resultNote } : a,
            ),
          };
        }),
      );
    },
    [],
  );

  const speakIfAllowed = useCallback(
    (text: string, force = false) => {
      const canUseServerTts = Boolean(health?.ttsConfigured);
      if (!canUseServerTts && !capabilities.speechSynthesis) return;
      if (!force && !settings.autoSpeakReplies) return;
      speakText({
        text,
        lang: settings.language,
        voiceURI: settings.voiceURI || undefined,
        rate: settings.speechRate,
        preferElevenLabs: canUseServerTts,
        onStart: () => {
          setIsSpeaking(true);
          setAssistantState('speaking');
        },
        onEnd: () => {
          setIsSpeaking(false);
          setAssistantState((prev) => (prev === 'speaking' ? 'idle' : prev));
        },
        onError: (reason) => {
          setIsSpeaking(false);
          setAssistantState('idle');
          setNotice({ tone: 'warning', text: reason });
        },
      });
    },
    [capabilities.speechSynthesis, health?.ttsConfigured, settings.autoSpeakReplies, settings.language, settings.speechRate, settings.voiceURI],
  );

  const stopAll = useCallback(() => {
    if (wakeRestartTimerRef.current) {
      window.clearTimeout(wakeRestartTimerRef.current);
      wakeRestartTimerRef.current = null;
    }
    speechRef.current?.abort();
    stopSpeaking();
    chatAbortRef.current?.abort();
    setIsListening(false);
    setIsSpeaking(false);
    setInterimTranscript('');
    setAssistantState('idle');
    if (settings.wakePhraseEnabled) {
      updateSettings({ wakePhraseEnabled: false });
    }
  }, [settings.wakePhraseEnabled, updateSettings]);

  // Escape stops listening/speaking or closes drawer
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !confirmation) {
        if (isListening || isSpeaking || assistantState === 'thinking') {
          stopAll();
        } else if (drawerOpen) {
          setDrawerOpen(false);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [assistantState, confirmation, drawerOpen, isListening, isSpeaking, stopAll]);

  const requestLocationOneShot = useCallback(
    (onResult?: (ok: boolean, detail: string) => void) => {
      setLocationError(null);
      if (!capabilities.geolocation) {
        const msg = 'Geolocation is not supported in this browser.';
        setLocationError(msg);
        onResult?.(false, msg);
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const lat = pos.coords.latitude.toFixed(3);
          const lon = pos.coords.longitude.toFixed(3);
          const acc = Math.round(pos.coords.accuracy);
          const detail = `Approx. ${lat}°, ${lon}° (±${acc} m)`;
          setLocationText(detail);
          onResult?.(true, detail);
        },
        (err) => {
          const msg =
            err.code === err.PERMISSION_DENIED
              ? 'Location permission was denied. Enable it in browser settings if needed.'
              : 'Could not determine your location right now.';
          setLocationError(msg);
          onResult?.(false, msg);
        },
        { enableHighAccuracy: false, timeout: 10_000, maximumAge: 60_000 },
      );
    },
    [capabilities.geolocation],
  );

  const executeConfirmedAction = useCallback(
    (messageId: string, action: AssistantAction) => {
      switch (action.type) {
        case 'create_note': {
          const text = action.payload?.text?.trim();
          if (!text) {
            patchActionStatus(messageId, action.id, 'failed', 'Note text was empty.');
            return;
          }
          setNotes((prev) => [{ id: uid('note'), text, createdAt: new Date().toISOString() }, ...prev]);
          patchActionStatus(messageId, action.id, 'confirmed', `Saved to Notes: “${text}”`);
          return;
        }
        case 'create_reminder': {
          const text = action.payload?.text?.trim();
          if (!text) {
            patchActionStatus(messageId, action.id, 'failed', 'Reminder text was empty.');
            return;
          }
          setReminders((prev) => [
            { id: uid('rem'), text, done: false, createdAt: new Date().toISOString() },
            ...prev,
          ]);
          patchActionStatus(messageId, action.id, 'confirmed', `Saved to Reminders: “${text}”`);
          return;
        }
        case 'open_url':
        case 'web_search': {
          const url = action.payload?.url;
          if (!url || !isSafeHttpUrl(url)) {
            patchActionStatus(messageId, action.id, 'failed', 'Blocked unsafe or invalid URL.');
            return;
          }
          const opened = window.open(url, '_blank', 'noopener,noreferrer');
          if (opened) {
            patchActionStatus(messageId, action.id, 'confirmed', `Opened in a new tab: ${url}`);
          } else {
            patchActionStatus(messageId, action.id, 'failed', 'Popup was blocked by the browser.');
          }
          return;
        }
        case 'get_location': {
          patchActionStatus(messageId, action.id, 'pending_confirmation', 'Requesting browser location…');
          requestLocationOneShot((ok, detail) => {
            patchActionStatus(messageId, action.id, ok ? 'confirmed' : 'failed', detail);
            if (ok) {
              appendMessage({
                role: 'assistant',
                text: `Your browser reports: ${detail}. This stays only in the current session.`,
                source: 'local-tool',
              });
            }
          });
          return;
        }
        case 'clear_history': {
          clearMessagesStorage();
          setMessages([]);
          setNotice({ tone: 'info', text: 'Conversation history deleted from this device.' });
          return;
        }
        case 'forget_memory': {
          setMemories([]);
          patchActionStatus(messageId, action.id, 'confirmed', 'All saved local memory facts cleared.');
          setNotice({ tone: 'info', text: 'Local memory facts deleted.' });
          return;
        }
        default:
          return;
      }
    },
    [appendMessage, patchActionStatus, requestLocationOneShot],
  );

  const handleConfirmAction = useCallback(
    (messageId: string, action: AssistantAction) => {
      if (action.type === 'clear_history' || action.type === 'forget_memory') {
        const isMemory = action.type === 'forget_memory';
        setConfirmation({
          id: action.id,
          title: isMemory ? 'Clear saved memory facts?' : 'Delete conversation history?',
          description: isMemory
            ? 'This permanently removes all facts Zara remembered locally in this browser.'
            : 'This permanently deletes all saved messages from this browser.',
          confirmLabel: isMemory ? 'Clear memory' : 'Delete history',
          danger: true,
          onConfirm: () => {
            executeConfirmedAction(messageId, action);
            setConfirmation(null);
          },
          onCancel: () => {
            patchActionStatus(messageId, action.id, 'cancelled', 'Cancelled by user.');
            setConfirmation(null);
          },
        });
        return;
      }
      executeConfirmedAction(messageId, action);
    },
    [executeConfirmedAction, patchActionStatus],
  );

  const handleCancelAction = useCallback(
    (messageId: string, action: AssistantAction) => {
      patchActionStatus(messageId, action.id, 'cancelled', 'Cancelled — nothing was changed.');
    },
    [patchActionStatus],
  );

  const sendUserMessage = useCallback(
    async (rawText: string, source: 'typed' | 'voice' = 'typed') => {
      const text = rawText.trim();
      if (!text) return;

      stopSpeaking();
      setIsSpeaking(false);
      setDraft('');
      setNotice(null);

      const userMsg: ChatMessage = {
        id: uid('msg'),
        role: 'user',
        text,
        createdAt: new Date().toISOString(),
        source,
      };
      setMessages((prev) => [...prev, userMsg]);

      // Compound multi-step orchestrator (adapted from Harsh-1600/jarvis `core/agents.py`)
      const compoundSteps = splitCompoundCommand(text, settings.language);
      if (compoundSteps && compoundSteps.length >= 2) {
        const summaryLines: string[] = [];
        for (const step of compoundSteps) {
          const stepMatch = matchLocalCommand(step, settings.language);
          if (!stepMatch) continue;
          if (stepMatch.action?.type === 'set_timer' && stepMatch.action.payload?.durationMs) {
            const dur = stepMatch.action.payload.durationMs;
            const label = stepMatch.action.payload.label ?? `${formatDuration(dur)} timer`;
            setTimers((prev) => [...prev, { id: uid('tmr'), label, durationMs: dur, endsAtMs: Date.now() + dur }]);
          } else if (stepMatch.action?.type === 'cancel_timers') {
            setTimers([]);
          } else if (stepMatch.action?.type === 'media_play') {
            setMediaPlaying(mediaRef.current?.play() ?? false);
          } else if (stepMatch.action?.type === 'media_pause') {
            mediaRef.current?.pause();
            setMediaPlaying(false);
          }
          summaryLines.push(stepMatch.reply);
        }
        const combined = `Done (${compoundSteps.length}/${compoundSteps.length} steps). ${summaryLines.join(' ')}`;
        appendMessage({ role: 'assistant', text: combined, source: 'local-tool' });
        setAssistantState('idle');
        speakIfAllowed(combined);
        return;
      }

      const localMatch = matchLocalCommand(text, settings.language);
      if (localMatch) {
        let finalAction = localMatch.action;
        let finalReply = localMatch.reply;

        if (finalAction?.type === 'weather') {
          const city = finalAction.payload?.city;
          setAssistantState('thinking');
          try {
            if (city) {
              const snap = await fetchWeatherApi({ city });
              setWeather(snap);
              finalReply = snap.summary;
              finalAction = { ...finalAction, status: 'confirmed', description: `${snap.city} · ${Math.round(snap.tempC)}°C · ${snap.condition}` };
            } else if (capabilities.geolocation) {
              const coords = await new Promise<{ lat: number; lon: number }>((resolve, reject) => {
                navigator.geolocation.getCurrentPosition(
                  (p) => resolve({ lat: p.coords.latitude, lon: p.coords.longitude }),
                  (e) => reject(e),
                  { enableHighAccuracy: false, timeout: 8_000, maximumAge: 300_000 },
                );
              });
              const snap = await fetchWeatherApi(coords);
              setWeather(snap);
              finalReply = snap.summary;
              finalAction = { ...finalAction, status: 'confirmed', description: `${Math.round(snap.tempC)}°C · ${snap.condition}` };
            } else {
              finalReply = 'Tell me a city name — for example, “weather in Chennai” or “weather in London”.';
              finalAction = { ...finalAction, status: 'unavailable' };
            }
          } catch {
            finalReply = city
              ? `Could not fetch weather for “${city}” right now. Check your connection or try another city name.`
              : 'Allow browser location permission or specify a city, like “weather in Chennai”.';
            finalAction = { ...finalAction, status: 'failed' };
          }
          void fetchTraceMetrics().then(setTraceMetrics).catch(() => undefined);
          appendMessage({ role: 'assistant', text: finalReply, source: 'local-tool', actions: [finalAction] });
          setAssistantState('idle');
          speakIfAllowed(finalReply);
          return;
        }

        if (finalAction?.type === 'quick_answer' && finalAction.payload?.query) {
          setAssistantState('thinking');
          try {
            const ans = await fetchQuickAnswerApi(finalAction.payload.query);
            finalReply = ans.message;
            finalAction = {
              ...finalAction,
              status: ans.found ? 'confirmed' : 'unavailable',
              description: ans.sourceTitle ? `Source: ${ans.sourceTitle}` : ans.query,
            };
          } catch {
            finalReply = 'Quick web answer is unavailable right now.';
            finalAction = { ...finalAction, status: 'failed' };
          }
          void fetchTraceMetrics().then(setTraceMetrics).catch(() => undefined);
          appendMessage({ role: 'assistant', text: finalReply, source: 'local-tool', actions: [finalAction] });
          setAssistantState('idle');
          speakIfAllowed(finalReply);
          return;
        }

        if (finalAction?.type === 'analytics') {
          try {
            const m = await fetchTraceMetrics();
            setTraceMetrics(m);
            finalReply =
              m.totalCalls === 0
                ? 'No server execution traces recorded yet. Try weather, quick search, or AI chat to populate metrics.'
                : `Recorded ${m.totalCalls} server traces with ${m.successRatePct}% success rate, average latency ${Math.round(m.avgLatencyMs)} ms, and P95 latency ${Math.round(m.p95LatencyMs)} ms.`;
            finalAction = {
              ...finalAction,
              description: `${m.totalCalls} calls · ${m.successRatePct}% ok · avg ${Math.round(m.avgLatencyMs)} ms · p95 ${Math.round(m.p95LatencyMs)} ms`,
            };
          } catch {
            finalReply = 'Could not load server trace metrics right now.';
            finalAction = { ...finalAction, status: 'failed' };
          }
          appendMessage({ role: 'assistant', text: finalReply, source: 'local-tool', actions: [finalAction] });
          setAssistantState('idle');
          speakIfAllowed(finalReply);
          return;
        }

        if (finalAction?.type === 'remember_fact' && finalAction.payload?.factValue) {
          const key = finalAction.payload.factKey ?? 'fact';
          const value = finalAction.payload.factValue;
          setMemories((prev) => {
            const filtered = key === 'name' ? prev.filter((f) => f.key !== 'name') : prev;
            return [{ id: uid('mem'), key, value, createdAt: new Date().toISOString() }, ...filtered].slice(0, 50);
          });
        } else if (finalAction?.type === 'recall_memory') {
          if (finalAction.payload?.factKey === 'name') {
            const nameFact = memories.find((f) => f.key === 'name');
            finalReply = nameFact
              ? `You told me your name is ${nameFact.value}.`
              : 'I don’t have your name saved yet. Say “My name is …” to store it locally.';
          } else {
            finalReply =
              memories.length === 0
                ? 'No local memory facts saved yet. Say “Remember …” to save one.'
                : `Saved locally (${memories.length}): ${memories.slice(0, 6).map((m) => m.value).join('; ')}.`;
          }
        } else if (finalAction?.type === 'add_schedule' && finalAction.payload?.hour !== undefined) {
          const { hour, minute = 0, label = 'Daily reminder' } = finalAction.payload;
          setSchedules((prev) => [...prev, { id: uid('sch'), label, hour, minute }]);
        } else if (finalAction?.type === 'list_schedules') {
          finalReply =
            schedules.length === 0
              ? 'No recurring daily schedules set yet. Try “daily 9 am standup reminder”.'
              : `Active daily schedules: ${schedules
                  .map((s) => `${s.label} at ${String(s.hour).padStart(2, '0')}:${String(s.minute).padStart(2, '0')}`)
                  .join(', ')}.`;
        } else if (finalAction?.type === 'cancel_schedules') {
          setSchedules([]);
        } else if (finalAction?.type === 'daily_briefing') {
          const now = new Date();
          const hour = now.getHours();
          const greeting =
            hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
          const userName = memories.find((m) => m.key === 'name')?.value;
          const clock = new Intl.DateTimeFormat(settings.language, {
            weekday: 'long',
            month: 'long',
            day: 'numeric',
            hour: 'numeric',
            minute: '2-digit',
          }).format(now);
          const activeRems = reminders.filter((r) => !r.done);
          const remLine =
            activeRems.length === 0
              ? 'You have no pending reminders.'
              : `You have ${activeRems.length} pending reminder${activeRems.length === 1 ? '' : 's'}, starting with “${activeRems[0]?.text}”.`;
          const schedLine =
            schedules.length > 0 ? `${schedules.length} daily schedule${schedules.length === 1 ? '' : 's'} active.` : '';
          const timerLine =
            timers.length > 0
              ? `${timers.length} timer${timers.length === 1 ? ' is' : 's are'} currently running.`
              : '';
          const noteLine =
            notes.length > 0
              ? `${notes.length} saved note${notes.length === 1 ? '' : 's'} stored locally.`
              : 'No saved notes yet.';
          const weatherLine = weather ? weather.summary : '';
          const statusLine = !isOnline
            ? 'You are currently offline; local tools remain active.'
            : health?.providerConfigured
              ? `AI backend (${health.provider}) is online.`
              : 'Running in local-tools mode (no AI provider key set yet).';
          finalReply = [
            `${greeting}${userName ? `, ${userName}` : ''}! It’s ${clock}.`,
            weatherLine,
            remLine,
            schedLine,
            noteLine,
            timerLine,
            statusLine,
          ]
            .filter(Boolean)
            .join(' ');
          finalAction = {
            ...finalAction,
            description: `${activeRems.length} reminders · ${schedules.length} schedules · ${notes.length} notes · ${timers.length} timers`,
          };
        } else if (finalAction?.type === 'set_timer' && finalAction.payload?.durationMs) {
          const dur = finalAction.payload.durationMs;
          const label = finalAction.payload.label ?? `${formatDuration(dur)} timer`;
          setTimers((prev) => [
            ...prev,
            { id: uid('tmr'), label, durationMs: dur, endsAtMs: Date.now() + dur },
          ]);
        } else if (finalAction?.type === 'cancel_timers') {
          setTimers([]);
        } else if (finalAction?.type === 'media_play') {
          const ok = mediaRef.current?.play() ?? false;
          setMediaPlaying(ok);
          finalAction = {
            ...finalAction,
            status: ok ? 'confirmed' : 'failed',
            resultNote: ok
              ? `Playing “${mediaRef.current?.currentTrack.title}” inside Zara.`
              : 'Browser blocked audio playback. Click Play inside Controls.',
          };
        } else if (finalAction?.type === 'media_pause') {
          mediaRef.current?.pause();
          setMediaPlaying(false);
          finalAction = { ...finalAction, status: 'confirmed', resultNote: 'Zara focus audio paused.' };
        } else if (finalAction?.type === 'media_next') {
          const nextTrack = mediaRef.current?.next();
          if (nextTrack) setCurrentTrack(nextTrack);
          finalAction = {
            ...finalAction,
            status: 'confirmed',
            resultNote: nextTrack ? `Selected “${nextTrack.title}”.` : 'Track switched.',
          };
        }

        appendMessage({
          role: 'assistant',
          text: finalReply,
          source: 'local-tool',
          actions: finalAction ? [finalAction] : undefined,
        });
        setAssistantState('idle');
        speakIfAllowed(finalReply);
        return;
      }

      if (!isOnline) {
        appendMessage({
          role: 'system',
          text: 'You’re offline, so I can’t reach Zara’s AI server. Local commands (time, date, notes, reminders, focus audio) still work.',
          source: 'system',
        });
        setAssistantState('idle');
        return;
      }

      chatAbortRef.current?.abort();
      const abortController = new AbortController();
      chatAbortRef.current = abortController;
      setAssistantState('thinking');

      try {
        const response = await sendChatMessage({
          message: text,
          history: messages,
          language: settings.language,
          signal: abortController.signal,
        });
        appendMessage({
          role: 'assistant',
          text: response.reply,
          source: 'server-ai',
          provider: response.provider,
          mode: response.mode,
        });
        setAssistantState('idle');
        speakIfAllowed(response.reply);
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') {
          setAssistantState('idle');
          return;
        }
        setAssistantState('error');
        appendMessage({
          role: 'system',
          text: err instanceof Error ? err.message : 'Could not reach Zara’s AI backend.',
          source: 'system',
        });
        setTimeout(() => setAssistantState((s) => (s === 'error' ? 'idle' : s)), 2500);
      }
    },
    [appendMessage, capabilities.geolocation, health?.provider, health?.providerConfigured, isOnline, memories, messages, notes.length, reminders, schedules, settings.language, speakIfAllowed, timers.length, weather],
  );

  const startListening = useCallback(
    (wakeMode: boolean) => {
      if (!capabilities.speechRecognition) {
        setNotice({
          tone: 'warning',
          text: 'Speech recognition is not supported in this browser. Typed chat remains available.',
        });
        return;
      }
      stopSpeaking();
      setIsSpeaking(false);
      setInterimTranscript('');

      const started = speechRef.current?.start({
        lang: settings.language,
        continuous: wakeMode,
        onStart: () => {
          setIsListening(true);
          setAssistantState('listening');
        },
        onInterim: (transcript) => setInterimTranscript(transcript),
        onFinal: (transcript) => {
          setInterimTranscript('');
          if (wakeMode) {
            const command = extractWakeCommand(transcript);
            if (!command) return;
            void sendUserMessage(command, 'voice');
          } else {
            speechRef.current?.stop();
            void sendUserMessage(transcript, 'voice');
          }
        },
        onError: (friendlyMessage, code) => {
          if (code === 'not-allowed' || code === 'service-not-allowed') {
            updateSettings({ wakePhraseEnabled: false, microphoneConsentGranted: false });
          }
          setNotice({ tone: 'warning', text: friendlyMessage });
          setIsListening(false);
          setAssistantState('idle');
        },
        onEnd: () => {
          setIsListening(false);
          setInterimTranscript('');
          setAssistantState((prev) => (prev === 'listening' ? 'idle' : prev));
        },
      });

      if (started && !settings.microphoneConsentGranted) {
        updateSettings({ microphoneConsentGranted: true });
      }
    },
    [capabilities.speechRecognition, sendUserMessage, settings.language, settings.microphoneConsentGranted, updateSettings],
  );

  const handleToggleMic = useCallback(() => {
    if (isListening) {
      speechRef.current?.stop();
      setIsListening(false);
      setInterimTranscript('');
      setAssistantState('idle');
      return;
    }

    if (!settings.microphoneConsentGranted) {
      setConfirmation({
        id: 'mic-consent',
        title: 'Allow microphone access?',
        description:
          'Zara uses your browser’s speech recognition to turn spoken words into text. Audio is not recorded or stored by Zara.',
        confirmLabel: 'Enable microphone',
        onConfirm: () => {
          setConfirmation(null);
          updateSettings({ microphoneConsentGranted: true });
          startListening(false);
        },
      });
      return;
    }

    startListening(false);
  }, [isListening, settings.microphoneConsentGranted, startListening, updateSettings]);

  // Experimental wake phrase loop
  useEffect(() => {
    if (!settings.wakePhraseEnabled || !capabilities.wakePhraseSupported) return;
    if (document.hidden) return;
    if (!isListening && !isSpeaking && assistantState === 'idle') {
      wakeRestartTimerRef.current = window.setTimeout(() => startListening(true), 600);
    }
    return () => {
      if (wakeRestartTimerRef.current) {
        window.clearTimeout(wakeRestartTimerRef.current);
        wakeRestartTimerRef.current = null;
      }
    };
  }, [assistantState, capabilities.wakePhraseSupported, isListening, isSpeaking, settings.wakePhraseEnabled, startListening]);

  const handleInstall = useCallback(async () => {
    if (!installEvent) return;
    await installEvent.prompt();
    const choice = await installEvent.userChoice;
    if (choice.outcome === 'accepted') setInstallEvent(null);
  }, [installEvent]);

  const requestClearHistory = useCallback(() => {
    setConfirmation({
      id: 'clear-history',
      title: 'Delete conversation history?',
      description: 'This permanently removes all saved chat messages from this browser.',
      confirmLabel: 'Delete chat history',
      danger: true,
      onConfirm: () => {
        clearMessagesStorage();
        setMessages([]);
        setConfirmation(null);
        setNotice({ tone: 'info', text: 'Conversation history deleted.' });
      },
    });
  }, []);

  const requestClearAllData = useCallback(() => {
    setConfirmation({
      id: 'clear-all',
      title: 'Delete all local Zara data?',
      description: 'This clears chat history, notes, reminders, settings, and resets your session cookie.',
      confirmLabel: 'Delete everything',
      danger: true,
      onConfirm: async () => {
        stopAll();
        clearAllLocalData();
        await resetServerSession();
        setMessages([]);
        setNotes([]);
        setReminders([]);
        setSchedules([]);
        setMemories([]);
        setTimers([]);
        setWeather(null);
        setSettings(DEFAULT_SETTINGS);
        setLocationText(null);
        setConfirmation(null);
        setNotice({ tone: 'info', text: 'All local data has been cleared.' });
      },
    });
  }, [stopAll]);

  const handleExportData = useCallback(() => {
    const blob = new Blob([exportLocalDataJson()], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `zara-local-data-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }, []);

  const openPanel = (view: AppView) => {
    setActiveView(view);
    setDrawerOpen(true);
  };

  const handleDockSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed) return;
    void sendUserMessage(trimmed, 'typed');
  };

  const lastReply = [...messages].reverse().find((m) => m.role === 'assistant' || m.role === 'system');
  const showFloatingCaption =
    !drawerOpen && lastReply && lastReply.id !== captionDismissedId;

  const activeReminderCount = reminders.filter((r) => !r.done).length;
  const canStop = isListening || isSpeaking || assistantState === 'thinking';
  const showIosHint = capabilities.isIOS && !capabilities.isStandalone && !installEvent && !installDismissed;

  const stateLabel =
    assistantState === 'listening'
      ? 'Listening…'
      : assistantState === 'thinking'
        ? 'Thinking…'
        : assistantState === 'speaking'
          ? 'Speaking…'
          : assistantState === 'error'
            ? 'Attention'
            : !isOnline
              ? 'Offline'
              : health?.providerConfigured
                ? 'Ready'
                : 'Local Mode';

  const statusDotClass =
    assistantState === 'listening'
      ? 'danger'
      : assistantState === 'speaking' || assistantState === 'thinking'
        ? 'info'
        : !isOnline || !health?.providerConfigured
          ? 'warn'
          : 'ok';

  // Reactive visual styling for the Originkit ClayRobot matching Zara Assist mood & theme
  const robotBackground = isLightTheme
    ? { top: '#cfd9e8', bottom: '#eff4fa', shadow: '#64748b', shadowDepth: 72 }
    : { top: '#05080f', bottom: '#11192a', shadow: '#020409', shadowDepth: 100 };

  const robotEyeColor =
    assistantState === 'listening'
      ? '#fda4af'
      : assistantState === 'thinking'
        ? '#c4b5fd'
        : assistantState === 'speaking'
          ? '#67e8f9'
          : '#7dd3fc';

  const robotColors = isLightTheme
    ? { clay: '#eef2f7', visor: '#0f172a', eyes: robotEyeColor }
    : { clay: '#d9e3f0', visor: '#0c1322', eyes: robotEyeColor };

  const robotEyeGlow =
    assistantState === 'speaking'
      ? 1.4
      : assistantState === 'listening'
        ? 1.35
        : assistantState === 'thinking'
          ? 1.1
          : 0.95;

  return (
    <div className="zara-stage">
      {/* FULL-SCREEN CLAY ROBOT STAGE */}
      <div className="robot-canvas-layer">
        <div className={`robot-aura state-${assistantState}`} aria-hidden="true" />
        <div className="robot-host">
          <ClayRobot
            background={robotBackground}
            colors={robotColors}
            scale={96}
            walk={true}
            wave={true}
            blink={true}
            animate={true}
            delay={0.1}
            response={{
              track: 'page',
              headTurn: 8,
              eyeTravel: 7,
              followSpeed: 7,
              hop: 6,
            }}
            advanced={{
              eyeGlow: robotEyeGlow,
              shadowSoftness: 7,
              sunStrength: isLightTheme ? 1.05 : 0.9,
              skyStrength: isLightTheme ? 1.05 : 0.72,
              gradientCurve: 1.4,
            }}
            style={{
              width: '100%',
              height: '100%',
              maxWidth: '100vw',
              maxHeight: '100dvh',
              aspectRatio: 'auto',
            }}
          />
        </div>
      </div>

      {/* COMMAND CENTER HUD WINGS (flanks robot cleanly on desktop) */}
      <CommandHud
        visible={settings.hudVisible && !drawerOpen}
        language={settings.language}
        health={health}
        weather={weather}
        traceMetrics={traceMetrics}
        isOnline={isOnline}
        timers={timers}
        reminders={reminders}
        mediaPlaying={mediaPlaying}
        currentTrack={currentTrack}
        onQuickCommand={(cmd) => void sendUserMessage(cmd, 'typed')}
        onStartTimer={(durationMs, label) => {
          setTimers((prev) => [
            ...prev,
            { id: uid('tmr'), label, durationMs, endsAtMs: Date.now() + durationMs },
          ]);
          setNotice({ tone: 'info', text: `Started ${label}.` });
        }}
        onCancelTimer={(id) => setTimers((prev) => prev.filter((t) => t.id !== id))}
        onMediaToggle={() => {
          const player = mediaRef.current;
          if (!player) return;
          if (mediaPlaying) {
            player.pause();
            setMediaPlaying(false);
          } else {
            setMediaPlaying(player.play());
          }
        }}
        onMediaNext={() => {
          if (!mediaRef.current) return;
          setCurrentTrack(mediaRef.current.next());
        }}
        onOpenPanel={(panel) => openPanel(panel)}
      />

      {/* MINIMAL FLOATING TOP HUD */}
      <header className="hud-topbar">
        <div className="hud-group">
          <div className="glass-pill" aria-live="polite">
            <span className={`status-dot ${statusDotClass}`} aria-hidden="true" />
            <span className="brand-wordmark">ZARA</span>
            <span className="hud-divider hide-xs" aria-hidden="true" />
            <span className="hud-state-text hide-xs">{stateLabel}</span>
          </div>
        </div>

        <nav className="hud-group" aria-label="Zara tools">
          {!capabilities.isStandalone && installEvent ? (
            <button
              type="button"
              className="hud-icon-btn"
              onClick={() => void handleInstall()}
              aria-label="Install Zara"
              title="Install Zara"
            >
              <Download size={17} />
            </button>
          ) : null}

          <button
            type="button"
            className={`hud-icon-btn ${drawerOpen && activeView === 'chat' ? 'active' : ''}`}
            onClick={() => openPanel('chat')}
            aria-label="Open conversation history"
            title="Conversation"
          >
            <MessageCircle size={17} />
            {messages.length > 0 ? <span className="hud-badge">{Math.min(messages.length, 99)}</span> : null}
          </button>

          <button
            type="button"
            className={`hud-icon-btn ${drawerOpen && activeView === 'notes' ? 'active' : ''}`}
            onClick={() => openPanel('notes')}
            aria-label="Open reminders and notes"
            title="Reminders & Notes"
          >
            <Bell size={17} />
            {activeReminderCount > 0 ? <span className="hud-badge">{activeReminderCount}</span> : null}
          </button>

          <button
            type="button"
            className={`hud-icon-btn hide-xs ${drawerOpen && activeView === 'capabilities' ? 'active' : ''}`}
            onClick={() => openPanel('capabilities')}
            aria-label="Open device capabilities"
            title="Capabilities"
          >
            <Cpu size={17} />
          </button>

          <button
            type="button"
            className={`hud-icon-btn hide-xs ${drawerOpen && activeView === 'privacy' ? 'active' : ''}`}
            onClick={() => openPanel('privacy')}
            aria-label="Open privacy controls"
            title="Privacy"
          >
            <Lock size={17} />
          </button>

          <button
            type="button"
            className={`hud-icon-btn hide-xs ${settings.hudVisible ? 'active' : ''}`}
            onClick={() => updateSettings({ hudVisible: !settings.hudVisible })}
            aria-label={settings.hudVisible ? 'Hide command center HUD' : 'Show command center HUD'}
            title={settings.hudVisible ? 'Pure robot view' : 'Show command HUD'}
          >
            <LayoutPanelLeft size={17} />
          </button>

          <button
            type="button"
            className={`hud-icon-btn ${drawerOpen && activeView === 'settings' ? 'active' : ''}`}
            onClick={() => openPanel('settings')}
            aria-label="Open settings"
            title="Settings"
          >
            <Settings size={17} />
          </button>

          <button
            type="button"
            className="hud-icon-btn"
            onClick={() => updateSettings({ theme: isLightTheme ? 'dark' : 'light' })}
            aria-label={isLightTheme ? 'Switch to dark theme' : 'Switch to light theme'}
            title={isLightTheme ? 'Dark theme' : 'Light theme'}
          >
            {isLightTheme ? <Moon size={17} /> : <Sun size={17} />}
          </button>
        </nav>
      </header>

      {/* FLOATING STATUS / INSTALL / ERROR NOTICES */}
      <div className="hud-notices">
        {!isOnline ? (
          <div className="banner warning" role="status">
            <WifiOff size={15} />
            <span>Offline mode — interface & local commands work; AI and cloud speech need internet.</span>
          </div>
        ) : null}

        {updateAvailable ? (
          <div className="banner info" role="status">
            <RefreshCw size={15} />
            <span>Update available for Zara.</span>
            <div className="banner-actions">
              <button type="button" className="btn btn-primary btn-sm" onClick={activateWaitingServiceWorker}>
                Update
              </button>
            </div>
          </div>
        ) : null}

        {!installDismissed && !capabilities.isStandalone && showIosHint ? (
          <InstallBanner
            canPromptInstall={false}
            showIosHint={true}
            onInstall={() => void handleInstall()}
            onDismiss={() => setInstallDismissed(true)}
          />
        ) : null}

        {notice ? (
          <div className={`banner ${notice.tone}`} role="status">
            <AlertTriangle size={15} />
            <span>{notice.text}</span>
            <div className="banner-actions">
              <button type="button" className="btn btn-sm" onClick={() => setNotice(null)}>
                Dismiss
              </button>
            </div>
          </div>
        ) : null}
      </div>

      {/* FLOATING BOTTOM ZARA VOICE DOCK */}
      <div className="hud-bottom">
        {isListening ? (
          <div className="mic-active-bar" role="status" aria-live="polite">
            <span className="status-dot danger" aria-hidden="true" />
            <strong>Mic active</strong>
            <span className="interim-text">
              {interimTranscript || 'Listening… tap Stop anytime'}
            </span>
          </div>
        ) : null}

        {showFloatingCaption ? (
          <div
            className="caption-bubble"
            role="button"
            tabIndex={0}
            onClick={() => openPanel('chat')}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') openPanel('chat');
            }}
            aria-label="Open full conversation"
          >
            <p className="caption-text">{lastReply.text}</p>
            {lastReply.actions?.some((a) => a.status === 'pending_confirmation') ? (
              <div className="action-card-buttons" onClick={(e) => e.stopPropagation()}>
                {lastReply.actions
                  .filter((a) => a.status === 'pending_confirmation')
                  .map((action) => (
                    <div key={action.id} style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className={`btn btn-sm ${action.type === 'clear_history' ? 'btn-danger' : 'btn-primary'}`}
                        onClick={() => handleConfirmAction(lastReply.id, action)}
                      >
                        Confirm: {action.title}
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => handleCancelAction(lastReply.id, action)}
                      >
                        Cancel
                      </button>
                    </div>
                  ))}
              </div>
            ) : null}
            <div className="caption-footer">
              <span>
                Zara{lastReply.mode === 'local-tools-only' ? ' · local mode' : ''} · Tap to view history
              </span>
              <button
                type="button"
                className="speak-inline-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  setCaptionDismissedId(lastReply.id);
                }}
                aria-label="Dismiss reply caption"
              >
                <X size={13} />
              </button>
            </div>
          </div>
        ) : null}

        <form className="voice-dock" onSubmit={handleDockSubmit}>
          <button
            type="button"
            className={`mic-btn ${isListening ? 'active' : ''}`}
            onClick={handleToggleMic}
            disabled={!capabilities.speechRecognition}
            aria-pressed={isListening}
            aria-label={isListening ? 'Stop listening' : 'Push to talk'}
            title={
              capabilities.speechRecognition
                ? isListening
                  ? 'Stop listening'
                  : 'Speak to Zara'
                : 'Speech recognition unavailable — type below'
            }
          >
            {capabilities.speechRecognition ? <Mic size={21} /> : <MicOff size={19} />}
          </button>

          {canStop ? (
            <button type="button" className="stop-btn" onClick={stopAll} aria-label="Stop listening or speaking">
              <Square size={12} fill="currentColor" />
              <span>Stop</span>
            </button>
          ) : null}

          {isListening ? (
            <VoiceWaveform mode="listening" />
          ) : isSpeaking ? (
            <VoiceWaveform mode="speaking" />
          ) : null}

          <label htmlFor="zara-dock-input" className="sr-only">
            Message Zara
          </label>
          <input
            id="zara-dock-input"
            className="dock-input"
            placeholder={
              isOnline
                ? 'Talk or type to Zara…'
                : 'Offline — local commands still work'
            }
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            maxLength={4000}
          />

          <button
            type="submit"
            className="send-btn"
            disabled={!draft.trim()}
            aria-label="Send message"
          >
            <Send size={17} />
          </button>
        </form>
      </div>

      {/* SLIDE-OVER GLASS DRAWER (History, Notes, Capabilities, Privacy, Settings) */}
      {drawerOpen ? (
        <>
          <div className="drawer-backdrop" onClick={() => setDrawerOpen(false)} aria-hidden="true" />
          <aside className="drawer-panel" role="dialog" aria-modal="false" aria-label={VIEW_TITLES[activeView]}>
            <div className="drawer-header">
              <h2>{VIEW_TITLES[activeView]}</h2>
              <div style={{ display: 'flex', gap: 6 }}>
                {activeView === 'chat' && messages.length > 0 ? (
                  <button
                    type="button"
                    className="icon-btn danger"
                    onClick={requestClearHistory}
                    aria-label="Delete chat history"
                    title="Delete chat history"
                  >
                    <Trash2 size={15} />
                  </button>
                ) : null}
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => setDrawerOpen(false)}
                  aria-label="Close panel"
                >
                  <X size={17} />
                </button>
              </div>
            </div>

            <div className="drawer-tabs" role="tablist">
              {(
                [
                  { id: 'chat', label: 'Chat', icon: MessageCircle },
                  { id: 'notes', label: 'Notes', icon: Bell },
                  { id: 'capabilities', label: 'Controls', icon: Cpu },
                  { id: 'privacy', label: 'Privacy', icon: Lock },
                  { id: 'settings', label: 'Settings', icon: Settings },
                ] as Array<{ id: AppView; label: string; icon: typeof MessageCircle }>
              ).map((tab) => {
                const Icon = tab.icon;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={activeView === tab.id}
                    className={`drawer-tab ${activeView === tab.id ? 'active' : ''}`}
                    onClick={() => setActiveView(tab.id)}
                  >
                    <Icon size={14} />
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <div className="drawer-body">
              {activeView === 'chat' ? (
                <ChatView
                  messages={messages}
                  assistantState={assistantState}
                  stateLabel={stateLabel}
                  speechSynthesisSupported={capabilities.speechSynthesis || Boolean(health?.ttsConfigured)}
                  onQuickPrompt={(p) => {
                    setDrawerOpen(false);
                    void sendUserMessage(p, 'typed');
                  }}
                  onSpeakMessage={(text) => speakIfAllowed(text, true)}
                  onConfirmAction={handleConfirmAction}
                  onCancelAction={handleCancelAction}
                />
              ) : activeView === 'notes' ? (
                <NotesRemindersView
                  notes={notes}
                  reminders={reminders}
                  notificationPermission={notificationPermission}
                  onRequestNotificationPermission={() => {
                    if (!('Notification' in window)) return;
                    Notification.requestPermission().then((perm) => setNotificationPermission(perm));
                  }}
                  onAddNote={(text) =>
                    setNotes((prev) => [{ id: uid('note'), text, createdAt: new Date().toISOString() }, ...prev])
                  }
                  onDeleteNote={(id) =>
                    setConfirmation({
                      id: `del-note-${id}`,
                      title: 'Delete note?',
                      description: 'This removes the note from local storage.',
                      confirmLabel: 'Delete',
                      danger: true,
                      onConfirm: () => {
                        setNotes((prev) => prev.filter((n) => n.id !== id));
                        setConfirmation(null);
                      },
                    })
                  }
                  onAddReminder={(text, dueAt) =>
                    setReminders((prev) => [
                      {
                        id: uid('rem'),
                        text,
                        dueAt: dueAt ? new Date(dueAt).toISOString() : undefined,
                        done: false,
                        createdAt: new Date().toISOString(),
                      },
                      ...prev,
                    ])
                  }
                  onToggleReminder={(id) =>
                    setReminders((prev) => prev.map((r) => (r.id === id ? { ...r, done: !r.done } : r)))
                  }
                  onDeleteReminder={(id) =>
                    setConfirmation({
                      id: `del-rem-${id}`,
                      title: 'Delete reminder?',
                      description: 'This removes the reminder from local storage.',
                      confirmLabel: 'Delete',
                      danger: true,
                      onConfirm: () => {
                        setReminders((prev) => prev.filter((r) => r.id !== id));
                        setConfirmation(null);
                      },
                    })
                  }
                />
              ) : activeView === 'capabilities' ? (
                <CapabilitiesView
                  capabilities={capabilities}
                  health={health}
                  mediaPlaying={mediaPlaying}
                  currentTrack={currentTrack}
                  onMediaToggle={() => {
                    const player = mediaRef.current;
                    if (!player) return;
                    if (mediaPlaying) {
                      player.pause();
                      setMediaPlaying(false);
                    } else {
                      setMediaPlaying(player.play());
                    }
                  }}
                  onMediaNext={() => {
                    if (!mediaRef.current) return;
                    setCurrentTrack(mediaRef.current.next());
                  }}
                  locationText={locationText}
                  locationError={locationError}
                  onRequestLocation={() => requestLocationOneShot()}
                  onClearLocation={() => {
                    setLocationText(null);
                    setLocationError(null);
                  }}
                />
              ) : activeView === 'privacy' ? (
                <PrivacyView
                  health={health}
                  onExportData={handleExportData}
                  onRequestClearHistory={requestClearHistory}
                  onRequestClearAllData={requestClearAllData}
                />
              ) : (
                <SettingsView
                  settings={settings}
                  voices={voices}
                  capabilities={capabilities}
                  ttsConfigured={Boolean(health?.ttsConfigured)}
                  elevenlabsVoiceId={health?.elevenlabsVoiceId}
                  onUpdateSettings={(patch) => {
                    if (patch.wakePhraseEnabled === true && !settings.microphoneConsentGranted) {
                      setConfirmation({
                        id: 'wake-consent',
                        title: 'Enable experimental wake phrase?',
                        description:
                          'Keeping “Hey Zara” active keeps the microphone listening while this tab is open. Stop anytime with Stop or Escape.',
                        confirmLabel: 'Enable wake phrase',
                        onConfirm: () => {
                          setConfirmation(null);
                          updateSettings({ wakePhraseEnabled: true, microphoneConsentGranted: true });
                        },
                      });
                      return;
                    }
                    if (patch.wakePhraseEnabled === false) {
                      speechRef.current?.abort();
                      setIsListening(false);
                    }
                    updateSettings(patch);
                  }}
                  onTestVoice={() =>
                    speakIfAllowed(
                      'Hi, I am Zara. This is a preview of my voice and speaking speed.',
                      true,
                    )
                  }
                  onRequestClearHistory={requestClearHistory}
                />
              )}
            </div>
          </aside>
        </>
      ) : null}

      <ConfirmDialog
        confirmation={confirmation}
        onConfirm={() => {
          void confirmation?.onConfirm();
        }}
        onCancel={() => {
          confirmation?.onCancel?.();
          setConfirmation(null);
        }}
      />
    </div>
  );
}
