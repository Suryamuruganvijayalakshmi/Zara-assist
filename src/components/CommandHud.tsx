import { useEffect, useState } from 'react';
import {
  Bell,
  Calculator,
  Clock,
  CloudSun,
  Cpu,
  MapPin,
  Music,
  Pause,
  Play,
  Search,
  SkipForward,
  Sparkles,
  StickyNote,
  Timer,
  X,
} from 'lucide-react';
import { formatDuration } from '../services/calculator';
import type { FocusTrack } from '../services/media';
import type { HealthInfo, TraceMetrics, WeatherData, ZaraReminder, ZaraTimer } from '../types/assistant';

interface CommandHudProps {
  visible: boolean;
  language: string;
  health: HealthInfo | null;
  weather: WeatherData | null;
  traceMetrics: TraceMetrics | null;
  isOnline: boolean;
  timers: ZaraTimer[];
  reminders: ZaraReminder[];
  mediaPlaying: boolean;
  currentTrack: FocusTrack;
  onQuickCommand: (command: string) => void;
  onStartTimer: (durationMs: number, label: string) => void;
  onCancelTimer: (id: string) => void;
  onMediaToggle: () => void;
  onMediaNext: () => void;
  onOpenPanel: (panel: 'notes' | 'capabilities' | 'privacy' | 'settings') => void;
}

function getGreeting(hour: number): string {
  if (hour < 5) return 'Quiet hours';
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  if (hour < 22) return 'Good evening';
  return 'Good night';
}

export function CommandHud({
  visible,
  language,
  health,
  weather,
  traceMetrics,
  isOnline,
  timers,
  reminders,
  mediaPlaying,
  currentTrack,
  onQuickCommand,
  onStartTimer,
  onCancelTimer,
  onMediaToggle,
  onMediaNext,
  onOpenPanel,
}: CommandHudProps) {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1_000);
    return () => window.clearInterval(id);
  }, []);

  if (!visible) return null;

  const timeStr = new Intl.DateTimeFormat(language, {
    hour: '2-digit',
    minute: '2-digit',
  }).format(now);
  const secStr = String(now.getSeconds()).padStart(2, '0');
  const dateStr = new Intl.DateTimeFormat(language, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  }).format(now);
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const activeReminders = reminders.filter((r) => !r.done);
  const nextReminder = activeReminders[0];
  const runningTimers = timers.filter((t) => !t.completed);

  return (
    <div className="hud-wings" aria-label="Zara command center panels">
      {/* LEFT WING: Clock, System Telemetry, Timers & Focus Audio */}
      <section className="hud-wing hud-left">
        <div className="hud-card">
          <div className="hud-card-label">
            <Clock size={12} />
            <span>{getGreeting(now.getHours())}</span>
          </div>
          <div className="hud-clock">
            {timeStr}
            <span className="hud-seconds">:{secStr}</span>
          </div>
          <div className="hud-sub">{dateStr} · {timezone}</div>

          <div className="hud-metrics">
            <div className="hud-metric-row">
              <span>AI Engine</span>
              <strong className={health?.providerConfigured ? 'text-ok' : 'text-warn'}>
                {health?.providerConfigured ? health.provider : 'Local'}
              </strong>
            </div>
            <div className="hud-metric-row">
              <span>Voice</span>
              <strong className={health?.ttsConfigured ? 'text-ok' : 'text-info'}>
                {health?.ttsConfigured ? 'ElevenLabs' : 'Browser'}
              </strong>
            </div>
            <div className="hud-metric-row">
              <span>Link</span>
              <strong className={isOnline ? 'text-ok' : 'text-warn'}>
                {isOnline ? 'Online' : 'Offline'}
              </strong>
            </div>
            {traceMetrics && traceMetrics.totalCalls > 0 ? (
              <div className="hud-metric-row">
                <span>Avg Latency</span>
                <strong className="text-info">{Math.round(traceMetrics.avgLatencyMs)} ms</strong>
              </div>
            ) : null}
          </div>
        </div>

        {weather ? (
          <div className="hud-card">
            <div className="hud-card-label">
              <CloudSun size={12} />
              <span>Weather</span>
            </div>
            <div className="hud-weather-row">
              <strong>{Math.round(weather.tempC)}°C</strong>
              <span>{weather.city}</span>
            </div>
            <div className="hud-sub">{weather.condition} · Humidity {weather.humidity}% · {weather.windKmh} km/h</div>
          </div>
        ) : null}

        <div className="hud-card">
          <div className="hud-card-label">
            <Timer size={12} />
            <span>Timers & Focus Audio</span>
          </div>

          {runningTimers.length > 0 ? (
            <div className="hud-timer-list">
              {runningTimers.map((t) => {
                const remaining = Math.max(0, t.endsAtMs - now.getTime());
                const pct = Math.min(100, Math.max(0, ((t.durationMs - remaining) / t.durationMs) * 100));
                return (
                  <div key={t.id} className="hud-timer-item">
                    <div className="hud-timer-top">
                      <span>{t.label}</span>
                      <strong>{formatDuration(remaining)}</strong>
                      <button
                        type="button"
                        className="hud-mini-x"
                        onClick={() => onCancelTimer(t.id)}
                        aria-label={`Cancel ${t.label}`}
                      >
                        <X size={12} />
                      </button>
                    </div>
                    <div className="hud-progress">
                      <div className="hud-progress-fill" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="hud-chip-row">
              <button type="button" className="hud-chip" onClick={() => onStartTimer(60_000, '1 min timer')}>
                1m
              </button>
              <button type="button" className="hud-chip" onClick={() => onStartTimer(300_000, '5 min timer')}>
                5m
              </button>
              <button type="button" className="hud-chip" onClick={() => onStartTimer(600_000, '10 min timer')}>
                10m
              </button>
            </div>
          )}

          <div className="hud-audio-row">
            <Music size={14} className="hud-audio-icon" />
            <div className="hud-audio-meta">
              <strong>{currentTrack.title}</strong>
              <span>{mediaPlaying ? 'Playing focus audio' : 'Zara audio ready'}</span>
            </div>
            <button type="button" className="hud-audio-btn" onClick={onMediaToggle} aria-label={mediaPlaying ? 'Pause focus audio' : 'Play focus audio'}>
              {mediaPlaying ? <Pause size={13} /> : <Play size={13} />}
            </button>
            <button type="button" className="hud-audio-btn" onClick={onMediaNext} aria-label="Next focus soundscape">
              <SkipForward size={13} />
            </button>
          </div>
        </div>
      </section>

      {/* RIGHT WING: Quick Commands & Reminder Preview */}
      <section className="hud-wing hud-right">
        <div className="hud-card">
          <div className="hud-card-label">
            <Sparkles size={12} />
            <span>Quick Commands</span>
          </div>
          <div className="hud-cmd-grid">
            <button type="button" className="hud-cmd-btn" onClick={() => onQuickCommand('Daily briefing')}>
              <Sparkles size={14} />
              <span>Briefing</span>
            </button>
            <button type="button" className="hud-cmd-btn" onClick={() => onQuickCommand('Check weather')}>
              <CloudSun size={14} />
              <span>Weather</span>
            </button>
            <button type="button" className="hud-cmd-btn" onClick={() => onQuickCommand('Set a 5 minute timer')}>
              <Timer size={14} />
              <span>5m Timer</span>
            </button>
            <button type="button" className="hud-cmd-btn" onClick={() => onQuickCommand('Calculate 15% of 240')}>
              <Calculator size={14} />
              <span>Math</span>
            </button>
            <button type="button" className="hud-cmd-btn" onClick={() => onQuickCommand('Quick search Open-Meteo')}>
              <Search size={14} />
              <span>Quick Info</span>
            </button>
            <button type="button" className="hud-cmd-btn" onClick={() => onOpenPanel('notes')}>
              <StickyNote size={14} />
              <span>Add Note</span>
            </button>
            <button type="button" className="hud-cmd-btn" onClick={() => onQuickCommand('Where am I?')}>
              <MapPin size={14} />
              <span>Location</span>
            </button>
            <button type="button" className="hud-cmd-btn" onClick={() => onQuickCommand('Zara analytics')}>
              <Cpu size={14} />
              <span>Analytics</span>
            </button>
          </div>
        </div>

        <button type="button" className="hud-card hud-card-clickable" onClick={() => onOpenPanel('notes')}>
          <div className="hud-card-label">
            <Bell size={12} />
            <span>Reminders ({activeReminders.length})</span>
          </div>
          {nextReminder ? (
            <div className="hud-reminder-preview">
              <strong>{nextReminder.text}</strong>
              <span>Tap to view all reminders & notes</span>
            </div>
          ) : (
            <div className="hud-reminder-preview">
              <strong>All clear</strong>
              <span>Say “Remind me to…” anytime</span>
            </div>
          )}
        </button>

        <button type="button" className="hud-card hud-card-clickable" onClick={() => onOpenPanel('capabilities')}>
          <div className="hud-card-label">
            <Cpu size={12} />
            <span>Device Controls</span>
          </div>
          <div className="hud-sub">Honest browser capabilities & companion app guide →</div>
        </button>
      </section>
    </div>
  );
}
