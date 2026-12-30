import { Database, Download, Lock, Mic, Server, Trash2 } from 'lucide-react';
import type { HealthInfo } from '../types/assistant';

interface PrivacyViewProps {
  health: HealthInfo | null;
  onExportData: () => void;
  onRequestClearHistory: () => void;
  onRequestClearAllData: () => void;
}

export function PrivacyView({
  health,
  onExportData,
  onRequestClearHistory,
  onRequestClearAllData,
}: PrivacyViewProps) {
  return (
    <div className="page-scroll">
      <div className="page-inner">
        <div className="page-header">
          <h2>Privacy & Security</h2>
          <p>
            Zara is designed to minimize data collection, keep secrets off the client, and give you
            full visibility and control over what is stored or sent.
          </p>
        </div>

        <div className="grid-2">
          <section className="panel">
            <h3>
              <Mic size={18} />
              Microphone & Audio
            </h3>
            <p>
              Zara asks before using your microphone and uses <strong>push-to-talk</strong> by
              default. Audio is <strong>never recorded or stored</strong> by Zara. When speech
              recognition runs, your browser’s built-in speech engine processes the audio (in
              Chrome/Edge/Safari this may use the browser vendor’s cloud speech service).
            </p>
          </section>

          <section className="panel">
            <h3>
              <Database size={18} />
              Local Data Storage
            </h3>
            <p>
              Chat history, notes, reminders, and preferences are stored{' '}
              <strong>locally in this browser</strong> (<code>localStorage</code>) by default. Zara
              does not enable cloud sync automatically. You can export or permanently delete all
              local data at any time below.
            </p>
          </section>

          <section className="panel">
            <h3>
              <Server size={18} />
              AI Processing & Server Logs
            </h3>
            <p>
              Typed or transcribed prompts are sent over HTTPS to Zara’s backend API, which forwards
              them to the configured provider (currently:{' '}
              <strong>{health?.providerConfigured ? health.provider : 'none configured'}</strong>).
              Provider API keys live exclusively on the server. Server logs record only non-personal
              metadata (request ID, status, latency, provider) — never prompt text, replies,
              cookies, API keys, or coordinates.
            </p>
          </section>

          <section className="panel">
            <h3>
              <Lock size={18} />
              Permissions & Safety Controls
            </h3>
            <p>
              Actions that delete data, open external websites, search the web, or request location
              always ask for confirmation first. Optional connected services (Calendar, Email, Smart
              Home, or a native companion app) require explicit user authorization and can be
              revoked anytime.
            </p>
          </section>
        </div>

        <section className="panel">
          <h3>Your Data Controls</h3>
          <p>
            Export a JSON copy of your local Zara data, delete just your conversation history, or
            wipe all locally stored data and reset your server session cookie.
          </p>
          <div className="form-row">
            <button type="button" className="btn" onClick={onExportData}>
              <Download size={16} />
              Export local data (JSON)
            </button>
            <button type="button" className="btn" onClick={onRequestClearHistory}>
              <Trash2 size={16} />
              Delete chat history
            </button>
            <button type="button" className="btn btn-danger" onClick={onRequestClearAllData}>
              <Trash2 size={16} />
              Delete all local data
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
