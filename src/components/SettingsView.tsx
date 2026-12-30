import { Palette, Radio, Sliders, Volume2 } from 'lucide-react';
import type { BrowserCapabilities } from '../services/capabilities';
import type { VoiceOption } from '../services/speech';
import type { ThemeMode, UserSettings } from '../types/assistant';

interface SettingsViewProps {
  settings: UserSettings;
  voices: VoiceOption[];
  capabilities: BrowserCapabilities;
  ttsConfigured?: boolean;
  elevenlabsVoiceId?: string;
  onUpdateSettings: (patch: Partial<UserSettings>) => void;
  onTestVoice: () => void;
  onRequestClearHistory: () => void;
}

const LANGUAGES = [
  { code: 'en-US', label: 'English (US)' },
  { code: 'en-GB', label: 'English (UK)' },
  { code: 'en-IN', label: 'English (India)' },
  { code: 'es-ES', label: 'Español (España)' },
  { code: 'fr-FR', label: 'Français' },
  { code: 'de-DE', label: 'Deutsch' },
  { code: 'hi-IN', label: 'हिन्दी (Hindi)' },
  { code: 'ta-IN', label: 'தமிழ் (Tamil)' },
  { code: 'ja-JP', label: '日本語 (Japanese)' },
];

export function SettingsView({
  settings,
  voices,
  capabilities,
  ttsConfigured = false,
  elevenlabsVoiceId = 'EhH5lUuxEtdBUmmUNnQF',
  onUpdateSettings,
  onTestVoice,
  onRequestClearHistory,
}: SettingsViewProps) {
  return (
    <div className="page-scroll">
      <div className="page-inner">
        <div className="page-header">
          <h2>Settings</h2>
          <p>Customize Zara’s appearance, voice, speaking speed, language, and listening mode.</p>
        </div>

        <section className="panel">
          <h3>
            <Palette size={18} />
            Appearance & Language
          </h3>
          <div className="grid-2">
            <div className="field">
              <label htmlFor="setting-theme">Theme</label>
              <select
                id="setting-theme"
                className="select-input"
                value={settings.theme}
                onChange={(e) => onUpdateSettings({ theme: e.target.value as ThemeMode })}
              >
                <option value="dark">Dark</option>
                <option value="light">Light</option>
                <option value="system">Match system</option>
              </select>
            </div>

            <div className="field">
              <label htmlFor="setting-language">Language</label>
              <select
                id="setting-language"
                className="select-input"
                value={settings.language}
                onChange={(e) => onUpdateSettings({ language: e.target.value })}
              >
                {LANGUAGES.map((lang) => (
                  <option key={lang.code} value={lang.code}>
                    {lang.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </section>

        <section className="panel">
          <h3>
            <Volume2 size={18} />
            Voice & Speaking Speed
          </h3>
          <div className="list-item" style={{ alignItems: 'center' }}>
            <div className="list-item-body">
              <strong>ElevenLabs Voice ({elevenlabsVoiceId})</strong>
              <small>
                {ttsConfigured
                  ? 'Active via Zara server (/api/tts). API key stays server-side.'
                  : 'Configured and ready. Add ELEVENLABS_API_KEY to your server .env to activate — using browser speech synthesis as fallback.'}
              </small>
            </div>
            <span className={`tag ${ttsConfigured ? 'yes' : 'partial'}`}>
              {ttsConfigured ? 'Active' : 'Fallback'}
            </span>
          </div>
          {!capabilities.speechSynthesis && !ttsConfigured ? (
            <p style={{ color: 'var(--warning)' }}>
              Speech synthesis is not supported in this browser. Zara will respond in text only.
            </p>
          ) : (
            <>
              <div className="grid-2">
                <div className="field">
                  <label htmlFor="setting-voice">Voice</label>
                  <select
                    id="setting-voice"
                    className="select-input"
                    value={settings.voiceURI}
                    onChange={(e) => onUpdateSettings({ voiceURI: e.target.value })}
                  >
                    <option value="">Automatic (match language)</option>
                    {voices.map((voice) => (
                      <option key={voice.voiceURI} value={voice.voiceURI}>
                        {voice.name} ({voice.lang}){voice.localService ? ' · on-device' : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="field">
                  <label htmlFor="setting-rate">
                    Speaking speed: <strong>{settings.speechRate.toFixed(1)}×</strong>
                  </label>
                  <input
                    id="setting-rate"
                    type="range"
                    min="0.6"
                    max="1.8"
                    step="0.1"
                    value={settings.speechRate}
                    onChange={(e) =>
                      onUpdateSettings({ speechRate: Number.parseFloat(e.target.value) })
                    }
                    style={{ width: '100%', accentColor: 'var(--accent)', marginTop: 10 }}
                  />
                  <span className="field-hint">Slower (0.6×) to faster (1.8×)</span>
                </div>
              </div>

              <div className="toggle-row">
                <div>
                  <strong>Speak replies automatically</strong>
                  <span>Read assistant responses aloud when speech synthesis is available.</span>
                </div>
                <label className="switch">
                  <input
                    type="checkbox"
                    checked={settings.autoSpeakReplies}
                    onChange={(e) => onUpdateSettings({ autoSpeakReplies: e.target.checked })}
                  />
                  <span className="switch-slider" />
                </label>
              </div>

              <div>
                <button type="button" className="btn btn-sm" onClick={onTestVoice}>
                  <Volume2 size={15} />
                  Preview voice
                </button>
              </div>
            </>
          )}
        </section>

        <section className="panel">
          <h3>
            <Radio size={18} />
            Listening Mode
          </h3>
          <div className="toggle-row">
            <div>
              <strong>Experimental wake phrase (“Hey Zara”)</strong>
              <span>
                {capabilities.wakePhraseSupported
                  ? 'Off by default. Keeps microphone listening only while this tab is open; stop anytime with the Stop button or Esc.'
                  : 'Unavailable on this browser or platform (iOS Safari and browsers without SpeechRecognition do not support continuous wake-phrase listening). Use push-to-talk instead.'}
              </span>
            </div>
            <label className="switch">
              <input
                type="checkbox"
                disabled={!capabilities.wakePhraseSupported}
                checked={capabilities.wakePhraseSupported && settings.wakePhraseEnabled}
                onChange={(e) => onUpdateSettings({ wakePhraseEnabled: e.target.checked })}
              />
              <span className="switch-slider" />
            </label>
          </div>
        </section>

        <section className="panel">
          <h3>
            <Sliders size={18} />
            Conversation Storage
          </h3>
          <p>Delete saved messages from this browser. Notes and reminders are managed separately.</p>
          <div>
            <button type="button" className="btn btn-sm" onClick={onRequestClearHistory}>
              Delete chat history
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
