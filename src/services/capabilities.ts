export interface BrowserCapabilities {
  speechRecognition: boolean;
  speechSynthesis: boolean;
  mediaDevices: boolean;
  geolocation: boolean;
  notifications: boolean;
  mediaSession: boolean;
  serviceWorker: boolean;
  secureContext: boolean;
  wakePhraseSupported: boolean;
  isIOS: boolean;
  isStandalone: boolean;
  browserLabel: string;
}

function getSpeechRecognitionConstructor(): unknown {
  if (typeof window === 'undefined') return undefined;
  const w = window as unknown as {
    SpeechRecognition?: unknown;
    webkitSpeechRecognition?: unknown;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition;
}

function detectBrowserLabel(): string {
  if (typeof navigator === 'undefined') return 'Unknown browser';
  const ua = navigator.userAgent;
  if (/Edg\//.test(ua)) return 'Microsoft Edge';
  if (/OPR\//.test(ua)) return 'Opera';
  if (/Chrome\//.test(ua) && !/Chromium\//.test(ua)) return 'Google Chrome';
  if (/Firefox\//.test(ua)) return 'Mozilla Firefox';
  if (/Safari\//.test(ua) && !/Chrome\//.test(ua)) return 'Safari';
  return 'Web Browser';
}

export function detectCapabilities(): BrowserCapabilities {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return {
      speechRecognition: false,
      speechSynthesis: false,
      mediaDevices: false,
      geolocation: false,
      notifications: false,
      mediaSession: false,
      serviceWorker: false,
      secureContext: false,
      wakePhraseSupported: false,
      isIOS: false,
      isStandalone: false,
      browserLabel: 'Unknown',
    };
  }

  const speechRecognition = Boolean(getSpeechRecognitionConstructor());
  const speechSynthesis = 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';
  const mediaDevices = Boolean(navigator.mediaDevices?.getUserMedia);
  const geolocation = 'geolocation' in navigator;
  const notifications = 'Notification' in window;
  const mediaSession = 'mediaSession' in navigator;
  const serviceWorker = 'serviceWorker' in navigator;
  const secureContext = window.isSecureContext;
  const isIOS =
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isStandalone =
    window.matchMedia?.('(display-mode: standalone)').matches === true ||
    (navigator as unknown as { standalone?: boolean }).standalone === true;

  // Wake phrase is only viable where SpeechRecognition + secure context exist, and
  // never guaranteed on iOS background tabs.
  const wakePhraseSupported = speechRecognition && secureContext && !isIOS;

  return {
    speechRecognition,
    speechSynthesis,
    mediaDevices,
    geolocation,
    notifications,
    mediaSession,
    serviceWorker,
    secureContext,
    wakePhraseSupported,
    isIOS,
    isStandalone,
    browserLabel: detectBrowserLabel(),
  };
}

export function getSpeechRecognitionCtor(): (new () => BrowserSpeechRecognition) | null {
  return (getSpeechRecognitionConstructor() as (new () => BrowserSpeechRecognition) | null) ?? null;
}

export interface BrowserSpeechRecognitionEvent {
  resultIndex: number;
  results: ArrayLike<{
    isFinal: boolean;
    length: number;
    [index: number]: { transcript: string };
  }>;
}

export interface BrowserSpeechRecognitionErrorEvent {
  error: string;
  message?: string;
}

export interface BrowserSpeechRecognition {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((event: BrowserSpeechRecognitionErrorEvent) => void) | null;
  onresult: ((event: BrowserSpeechRecognitionEvent) => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
