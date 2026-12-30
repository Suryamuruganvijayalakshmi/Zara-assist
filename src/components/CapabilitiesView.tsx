import {
  CheckCircle2,
  Cpu,
  MapPin,
  Music,
  Pause,
  Play,
  ShieldCheck,
  SkipForward,
  XCircle,
} from 'lucide-react';
import type { BrowserCapabilities } from '../services/capabilities';
import type { FocusTrack } from '../services/media';
import type { HealthInfo } from '../types/assistant';

interface CapabilitiesViewProps {
  capabilities: BrowserCapabilities;
  health: HealthInfo | null;
  mediaPlaying: boolean;
  currentTrack: FocusTrack;
  onMediaToggle: () => void;
  onMediaNext: () => void;
  locationText: string | null;
  locationError: string | null;
  onRequestLocation: () => void;
  onClearLocation: () => void;
}

export function CapabilitiesView({
  capabilities,
  health,
  mediaPlaying,
  currentTrack,
  onMediaToggle,
  onMediaNext,
  locationText,
  locationError,
  onRequestLocation,
  onClearLocation,
}: CapabilitiesViewProps) {
  const statusTag = (ok: boolean, yesLabel = 'Supported', noLabel = 'Unavailable') => (
    <span className={`tag ${ok ? 'yes' : 'no'}`}>
      {ok ? <CheckCircle2 size={13} /> : <XCircle size={13} />}
      {ok ? yesLabel : noLabel}
    </span>
  );

  return (
    <div className="page-scroll">
      <div className="page-inner">
        <div className="page-header">
          <h2>Capabilities & Device Controls</h2>
          <p>
            Honest overview of what <strong>{capabilities.browserLabel}</strong> can actually do
            here, what requires permissions, and what requires an optional native companion app.
          </p>
        </div>

        <section className="panel">
          <h3>
            <Cpu size={18} />
            Detected in this browser
          </h3>
          <div className="table-wrap">
            <table className="cap-table">
              <thead>
                <tr>
                  <th>Feature</th>
                  <th>Status</th>
                  <th>Details</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>Speech-to-text (STT)</td>
                  <td>{statusTag(capabilities.speechRecognition)}</td>
                  <td>Browser Web Speech API. Chrome/Edge/Safari support it; Firefox typically requires typed chat.</td>
                </tr>
                <tr>
                  <td>Spoken replies (TTS)</td>
                  <td>{statusTag(capabilities.speechSynthesis)}</td>
                  <td>Browser Speech Synthesis API. Voice list and offline availability depend on your OS.</td>
                </tr>
                <tr>
                  <td>Experimental wake phrase</td>
                  <td>{statusTag(capabilities.wakePhraseSupported, 'Available', 'Not recommended')}</td>
                  <td>Only works while the tab is open and microphone permission is active. Disabled by default.</td>
                </tr>
                <tr>
                  <td>Geolocation</td>
                  <td>{statusTag(capabilities.geolocation)}</td>
                  <td>Requested strictly on explicit action. Coordinates are never logged or persisted.</td>
                </tr>
                <tr>
                  <td>Notifications</td>
                  <td>{statusTag(capabilities.notifications)}</td>
                  <td>Opt-in alerts for due local reminders while Zara is open.</td>
                </tr>
                <tr>
                  <td>Media Session API</td>
                  <td>{statusTag(capabilities.mediaSession)}</td>
                  <td>Controls Zara’s own focus audio player via lock-screen/hardware keys (not other apps).</td>
                </tr>
                <tr>
                  <td>PWA / Offline UI shell</td>
                  <td>{statusTag(capabilities.serviceWorker && capabilities.secureContext, 'Ready', 'Needs HTTPS')}</td>
                  <td>UI and local notes work offline; AI replies and cloud speech require a connection.</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <div className="grid-2">
          <section className="panel">
            <h3>
              <Music size={18} />
              Zara Focus Audio (Media Session)
            </h3>
            <p>
              Test real browser media controls. This plays gentle Web Audio tones inside Zara and
              cannot hijack Spotify, Apple Music, or other apps.
            </p>
            <div className="list-item">
              <div className="list-item-body">
                <strong>{currentTrack.title}</strong>
                <small>{currentTrack.subtitle}</small>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="btn btn-primary btn-sm" onClick={onMediaToggle}>
                  {mediaPlaying ? <Pause size={15} /> : <Play size={15} />}
                  {mediaPlaying ? 'Pause' : 'Play'}
                </button>
                <button type="button" className="btn btn-sm" onClick={onMediaNext} aria-label="Next soundscape">
                  <SkipForward size={15} />
                </button>
              </div>
            </div>
          </section>

          <section className="panel">
            <h3>
              <MapPin size={18} />
              Explicit Location Access
            </h3>
            <p>
              Zara never checks your location automatically. Click below to request a one-time
              browser lookup for this session only.
            </p>
            {locationText ? (
              <div className="list-item">
                <div className="list-item-body">
                  <strong>{locationText}</strong>
                  <small>In-memory only · cleared on reload or button click</small>
                </div>
                <button type="button" className="btn btn-sm" onClick={onClearLocation}>
                  Clear
                </button>
              </div>
            ) : null}
            {locationError ? <p style={{ color: 'var(--danger)' }}>{locationError}</p> : null}
            <div>
              <button
                type="button"
                className="btn btn-sm"
                disabled={!capabilities.geolocation}
                onClick={onRequestLocation}
              >
                <MapPin size={15} />
                Request one-time location
              </button>
            </div>
          </section>
        </div>

        <section className="panel">
          <h3>
            <ShieldCheck size={18} />
            Connected Services & Platform Limits
          </h3>
          <p>
            Connected account APIs (Calendar, Email, Smart Home) are currently{' '}
            <strong>{health?.connectedServices?.calendar ? 'connected' : 'not connected'}</strong>.
            To integrate external accounts securely, configure OAuth server-side with revocable
            scoped tokens — never store provider tokens in frontend code.
          </p>
          <div className="table-wrap">
            <table className="cap-table">
              <thead>
                <tr>
                  <th>Action</th>
                  <th>Web / PWA</th>
                  <th>Optional Companion App</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>Date/time, local notes & reminders</td>
                  <td><span className="tag yes">Built in</span></td>
                  <td>Can sync across devices (opt-in)</td>
                </tr>
                <tr>
                  <td>Open URL / web search</td>
                  <td><span className="tag partial">With confirmation</span></td>
                  <td>Can route through system handler</td>
                </tr>
                <tr>
                  <td>Change Wi-Fi, Bluetooth, brightness, volume</td>
                  <td><span className="tag no">Blocked by browser</span></td>
                  <td>Requires native OS API + user permission</td>
                </tr>
                <tr>
                  <td>Launch arbitrary desktop/mobile apps</td>
                  <td><span className="tag no">Blocked by browser</span></td>
                  <td>Requires native companion + allowlist</td>
                </tr>
                <tr>
                  <td>Read local files / send SMS / control other apps</td>
                  <td><span className="tag no">Blocked by browser</span></td>
                  <td>Requires OS entitlements, signed device auth, instant revoke</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p>
            See <code>docs/COMPANION_APP.md</code> in the repository for the full companion-app
            security architecture (mutual pairing, short-lived tokens, OS permission prompts, and
            revocation flow).
          </p>
        </section>
      </div>
    </div>
  );
}
