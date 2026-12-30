# Zara Assist — Personal AI Voice Assistant (PWA)

Zara Assist is a standalone, responsive, privacy-first personal AI assistant Progressive Web App featuring an interactive full-screen **Originkit Clay Robot** centerpiece, command-center HUD, ElevenLabs voice integration, and a secure, provider-independent backend.

---

## Features

- **Interactive Robot Stage & Command Center HUD:**
  - Full-screen **Originkit Clay Robot** (`src/components/originkit/ui/clay-robot.tsx`) with cursor tracking, walking, waving, blinking, tap-to-hop, and reactive eye color/glow for `idle`, `listening`, `thinking`, and `speaking`.
  - Toggleable glass Command Center HUD wings showing live greeting/clock, system status (AI engine, voice engine, link), active countdown timers, Zara focus audio controls, quick commands, and next reminder preview. Click the **HUD toggle** button in the top bar anytime for pure robot-only view.
  - Dark, light, and system themes with reduced-motion and keyboard accessibility (`Esc` stops voice or closes drawer).
- **Voice Input & ElevenLabs Speech Synthesis:**
  - Push-to-talk speech-to-text by default (`SpeechRecognition`) with live **Microphone active** bar, animated waveform visualizer, and instant **Stop / interrupt** button.
  - Server-side **ElevenLabs TTS** (`POST /api/tts`) pre-configured for voice **`EhH5lUuxEtdBUmmUNnQF`** (`eleven_flash_v2_5`). Falls back gracefully to browser `SpeechSynthesis` with selectable voice, speaking speed (`0.6×`–`1.8×`), and language.
  - Optional experimental **“Hey Zara”** wake phrase (off by default; disabled where unsupported, e.g., iOS Safari).
- **Built-in Local Assistant Commands:**
  - **Daily briefing:** Honest summary of time, date, pending reminders, saved notes, active timers, and backend status.
  - **Countdown timers:** *“Set a 5 minute timer”*, *“Cancel timers”*, live progress bar, offline Web Audio chime, and optional notification.
  - **Safe calculator:** *“Calculate 15% of 240”*, *“What is 48 * 12”*, *“20% off 80”* (recursive-descent parser, zero `eval`).
  - **Reminders & notes:** Local-only storage (`localStorage`) with opt-in browser notifications while open.
  - **Open URL & web search:** Confirmation required; `http:` / `https:` validated, `noopener,noreferrer`.
  - **Zara Focus Audio:** Web Audio ambient soundscapes with Media Session API lock-screen controls (scoped strictly to Zara’s own audio).
  - **One-time Location:** Explicit permission and confirmation; never persisted or logged.
  - **Honest platform limits:** Clearly explains that OS settings, app launching, SMS/calls, local file access, and third-party media control require the optional native companion app ([`docs/COMPANION_APP.md`](docs/COMPANION_APP.md)).
- **Integrated Runtime & Features from [Harsh-1600/jarvis](https://github.com/Harsh-1600/jarvis):**
  - Ported cleanly to TypeScript (zero Python dependency required in production): `EventBus` (`server/src/runtime/events.ts`), `ToolRegistry` (`server/src/runtime/toolRegistry.ts`), redacted `TraceLogger` with `avg`/`p95` analytics (`server/src/runtime/traces.ts`), `OrchestratorAgent` compound multi-step commands (`src/services/orchestrator.ts`), free Open-Meteo live weather (`GET /api/weather`), free DuckDuckGo Instant Answer lookup (`GET /api/quick-answer`), recurring daily schedules, local memory facts, and Tamil (`ta-IN`) language support.
  - Read-only endpoints: `GET /api/tools` and `GET /api/traces/metrics`.
- **Secure, Provider-Independent Backend:**
  - Switch between `openai`, `anthropic`, `gemini`, `ollama`, or `none` (local-tools mode) strictly via server env vars.
  - Signed `HttpOnly`, `SameSite=Lax` (`Secure` in production) session cookie + CSRF header check.
  - Strict origin checks, CSP / `Permissions-Policy` / security headers, sliding-window per-IP rate limiting (`429` + `Retry-After`), input validation, and redacted structured logs.
- **Installable PWA & Privacy Page:**
  - Web manifest, crisp PNG/SVG icons (including maskable + Apple Touch Icon), service worker caching only the UI shell (never `/api/*`), offline fallback page (`public/offline.html`), and **Install Zara** prompt.
  - Privacy page with JSON data export, chat history deletion, and full local data + session reset.

---

## Quick Start (Local Development)

**Requirements:** Node.js `>= 20` and npm.

```bash
npm install
copy .env.example .env   # (or cp .env.example .env on macOS/Linux)
```

Add optional server-side keys in `.env`:

```env
# Optional: Live conversational AI (openai | anthropic | gemini | ollama | none)
AI_PROVIDER=openai
AI_MODEL=gpt-4o-mini
OPENAI_API_KEY=sk-...

# Optional: Activate ElevenLabs voice EhH5lUuxEtdBUmmUNnQF
ELEVENLABS_API_KEY=your_elevenlabs_api_key
ELEVENLABS_VOICE_ID=EhH5lUuxEtdBUmmUNnQF
ELEVENLABS_MODEL_ID=eleven_flash_v2_5
```

Start development mode (Vite frontend + Express API):

```bash
npm run dev
```

- Web UI: `http://localhost:5173`
- API Health: `http://localhost:3001/api/health`

Or run the production build directly:

```bash
npm test          # Unit tests
npm run build     # Type-check + Vite build (dist/) + server build (server/dist/)
npm start         # Serves both API and PWA on http://localhost:3001
```

---

## Server Environment Variables

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `3001` | HTTP server port |
| `NODE_ENV` | `development` | Set `production` on deployment (`Secure` cookies + HSTS) |
| `ALLOWED_ORIGINS` | localhost in dev | Comma-separated allowed origins (e.g. `https://zara.example.com`) |
| `ZARA_SESSION_SECRET` | ephemeral random | **Required in production:** 32+ char random secret for session cookies |
| `TRUST_PROXY` | `false` | Set `true` behind Render, Railway, Fly.io, or Nginx |
| `RATE_LIMIT_WINDOW_MS` | `60000` | Rate-limit window (ms) |
| `RATE_LIMIT_MAX_REQUESTS` | `30` | Max `/api/chat` / `/api/tts` requests per IP per window |
| `AI_PROVIDER` | `none` | `openai`, `anthropic`, `gemini`, `ollama`, or `none` |
| `AI_MODEL` | provider default | Model name (e.g. `gemini-3.5-flash-lite`, `gpt-4o-mini`) |
| `OPENAI_API_KEY` | empty | OpenAI secret key |
| `ANTHROPIC_API_KEY` | empty | Anthropic secret key |
| `GEMINI_API_KEY` | empty | Google Gemini API key |
| `OLLAMA_BASE_URL` | `http://127.0.0.1:11434` | Local Ollama server URL |
| `ELEVENLABS_API_KEY` | empty | Enables server-side ElevenLabs TTS (falls back to browser speech if empty) |
| `ELEVENLABS_VOICE_ID` | `EhH5lUuxEtdBUmmUNnQF` | ElevenLabs voice ID |
| `ELEVENLABS_MODEL_ID` | `eleven_flash_v2_5` | ElevenLabs TTS model |
| `AI_TIMEOUT_MS` | `25000` | Upstream timeout (ms) |

---

## Deployment

### Render (`render.yaml`)
1. Push this folder to a Git repository.
2. In Render: **New → Blueprint** and select the repo.
3. Set `OPENAI_API_KEY` (or your chosen AI provider key), `ELEVENLABS_API_KEY`, and `ALLOWED_ORIGINS` (`https://your-app.onrender.com`).
4. Render serves HTTPS automatically, enabling Service Worker, PWA install, mic, and geolocation.

### Docker
```bash
docker build -t zara-assistant .
docker run -p 3001:3001 \
  -e NODE_ENV=production \
  -e TRUST_PROXY=true \
  -e ZARA_SESSION_SECRET="$(node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")" \
  -e ALLOWED_ORIGINS="https://zara.example.com" \
  -e AI_PROVIDER=openai \
  -e OPENAI_API_KEY="sk-..." \
  -e ELEVENLABS_API_KEY="..." \
  zara-assistant
```

---

## Browser & Platform Capability Matrix

| Feature | Chrome / Edge (Desktop & Android) | Safari (macOS / iOS) | Firefox |
| --- | --- | --- | --- |
| Typed chat, briefing, timers, math, notes | Full | Full | Full |
| Push-to-talk STT (`SpeechRecognition`) | Full (HTTPS) | Partial / prefix-based | Limited / unavailable |
| ElevenLabs TTS (when key set on server) | Full | Full | Full |
| Browser TTS fallback (`SpeechSynthesis`) | Full | Full | Full |
| Wake phrase (“Hey Zara”, experimental) | Open tab only | Unavailable on iOS | Unavailable |
| PWA Install prompt | Automatic (`Install Zara`) | Manual: Share → Add to Home Screen | Limited on desktop |
| Offline UI, timers, math, notes, audio | Full | Full | Full |
| OS settings, app launch, SMS, files | Blocked by browser | Blocked by browser | Blocked by browser |

See [`docs/COMPANION_APP.md`](docs/COMPANION_APP.md) for the optional native **Zara Bridge** companion app architecture.

---

## Known Limitations

- **AI & cloud speech require internet** (unless using `AI_PROVIDER=ollama` locally).
- **No background wake-word listening** when browser tabs are closed or mobile devices sleep.
- **No silent OS/external actions** without a paired native companion app or authorized server-side API.
- **Local storage by default** — use **Privacy → Export local data (JSON)** to back up notes, reminders, and history.
