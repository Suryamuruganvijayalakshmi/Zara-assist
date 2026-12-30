import { synthesizeServerSpeech } from './api';
import { getSpeechRecognitionCtor, type BrowserSpeechRecognition } from './capabilities';

export interface VoiceOption {
  voiceURI: string;
  name: string;
  lang: string;
  localService: boolean;
}

let activeAudio: HTMLAudioElement | null = null;
let activeAudioUrl: string | null = null;
let activeTtsAbort: AbortController | null = null;

export function listVoices(): VoiceOption[] {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return [];
  return window.speechSynthesis.getVoices().map((v) => ({
    voiceURI: v.voiceURI,
    name: v.name,
    lang: v.lang,
    localService: v.localService,
  }));
}

export function stopSpeaking(): void {
  if (activeTtsAbort) {
    activeTtsAbort.abort();
    activeTtsAbort = null;
  }
  if (activeAudio) {
    try {
      activeAudio.pause();
      activeAudio.src = '';
    } catch {
      // ignore
    }
    activeAudio = null;
  }
  if (activeAudioUrl) {
    try {
      URL.revokeObjectURL(activeAudioUrl);
    } catch {
      // ignore
    }
    activeAudioUrl = null;
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
}

export interface SpeakOptions {
  text: string;
  lang: string;
  voiceURI?: string;
  rate: number;
  preferElevenLabs?: boolean;
  onStart?: () => void;
  onEnd?: () => void;
  onError?: (reason: string) => void;
}

function cleanTextForSpeech(raw: string): string {
  return raw
    .replace(/```[\s\S]*?```/g, 'code block omitted.')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[*_#>]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function speakWithBrowser(options: SpeakOptions, text: string): boolean {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    options.onError?.('Speech synthesis is not supported in this browser.');
    return false;
  }

  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = options.lang;
  utterance.rate = Math.min(1.8, Math.max(0.6, options.rate));

  const voices = window.speechSynthesis.getVoices();
  if (options.voiceURI) {
    const match = voices.find((v) => v.voiceURI === options.voiceURI);
    if (match) utterance.voice = match;
  } else {
    const langPrefix = options.lang.toLowerCase().split('-')[0] ?? 'en';
    const match = voices.find((v) => v.lang.toLowerCase().startsWith(langPrefix));
    if (match) utterance.voice = match;
  }

  utterance.onstart = () => options.onStart?.();
  utterance.onend = () => options.onEnd?.();
  utterance.onerror = (event) => {
    if (event.error === 'interrupted' || event.error === 'canceled') {
      options.onEnd?.();
      return;
    }
    options.onError?.(`Spoken reply failed (${event.error}).`);
  };

  window.speechSynthesis.speak(utterance);
  return true;
}

export function speakText(options: SpeakOptions): boolean {
  const text = cleanTextForSpeech(options.text);
  if (!text) {
    options.onEnd?.();
    return false;
  }

  stopSpeaking();

  // Prefer server-side ElevenLabs voice when configured on the backend.
  if (options.preferElevenLabs) {
    const abort = new AbortController();
    activeTtsAbort = abort;
    options.onStart?.();

    synthesizeServerSpeech({
      text: text.slice(0, 1450),
      speed: options.rate,
      signal: abort.signal,
    })
      .then((blob) => {
        if (abort.signal.aborted) return;
        const url = URL.createObjectURL(blob);
        const audio = new Audio(url);
        activeAudio = audio;
        activeAudioUrl = url;
        audio.onended = () => {
          if (activeAudio === audio) stopSpeaking();
          options.onEnd?.();
        };
        audio.onerror = () => {
          if (activeAudio === audio) stopSpeaking();
          speakWithBrowser(options, text);
        };
        void audio.play().catch(() => {
          if (activeAudio === audio) stopSpeaking();
          speakWithBrowser(options, text);
        });
      })
      .catch((err) => {
        if (err instanceof Error && err.name === 'AbortError') {
          options.onEnd?.();
          return;
        }
        // Gracefully fall back to browser speech synthesis.
        speakWithBrowser(options, text);
      });
    return true;
  }

  return speakWithBrowser(options, text);
}

export interface RecognitionCallbacks {
  lang: string;
  continuous: boolean;
  onStart?: () => void;
  onInterim?: (transcript: string) => void;
  onFinal?: (transcript: string) => void;
  onError?: (friendlyMessage: string, errorCode: string) => void;
  onEnd?: () => void;
}

function mapRecognitionError(code: string): string {
  switch (code) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'Microphone permission was denied. Enable it in your browser site settings to use voice input.';
    case 'no-speech':
      return 'No speech was detected. Try again when you are ready.';
    case 'audio-capture':
      return 'No working microphone was found on this device.';
    case 'network':
      return 'Speech recognition requires an internet connection in this browser and could not reach the speech service.';
    case 'aborted':
      return '';
    default:
      return `Voice recognition stopped (${code}). You can continue with typed chat.`;
  }
}

export class SpeechInputController {
  private recognition: BrowserSpeechRecognition | null = null;
  private active = false;

  get isActive(): boolean {
    return this.active;
  }

  start(callbacks: RecognitionCallbacks): boolean {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      callbacks.onError?.(
        'Speech recognition is not supported in this browser. Typed chat remains fully available.',
        'unsupported',
      );
      return false;
    }

    this.stop();

    const recognition = new Ctor();
    recognition.lang = callbacks.lang;
    recognition.continuous = callbacks.continuous;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => {
      this.active = true;
      callbacks.onStart?.();
    };

    recognition.onresult = (event) => {
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i];
        const phrase = result?.[0]?.transcript ?? '';
        if (result?.isFinal) {
          const cleaned = phrase.trim();
          if (cleaned) callbacks.onFinal?.(cleaned);
        } else {
          interim += phrase;
        }
      }
      if (interim.trim()) {
        callbacks.onInterim?.(interim.trim());
      }
    };

    recognition.onerror = (event) => {
      const message = mapRecognitionError(event.error);
      if (message) callbacks.onError?.(message, event.error);
    };

    recognition.onend = () => {
      this.active = false;
      this.recognition = null;
      callbacks.onEnd?.();
    };

    this.recognition = recognition;
    try {
      recognition.start();
      return true;
    } catch {
      this.active = false;
      this.recognition = null;
      callbacks.onError?.('Could not start microphone listening. Please try again.', 'start-failed');
      return false;
    }
  }

  stop(): void {
    if (this.recognition) {
      const instance = this.recognition;
      this.recognition = null;
      this.active = false;
      try {
        instance.stop();
      } catch {
        // ignore if already ended
      }
    }
  }

  abort(): void {
    if (this.recognition) {
      const instance = this.recognition;
      this.recognition = null;
      this.active = false;
      try {
        instance.abort();
      } catch {
        // ignore
      }
    }
  }
}

export function extractWakeCommand(transcript: string): string | null {
  const match = transcript.match(/^\s*(?:hey|hi|ok|okay)?\s*zara[,.\s]*(.*)$/i);
  if (!match) return null;
  return (match[1] ?? '').trim();
}
