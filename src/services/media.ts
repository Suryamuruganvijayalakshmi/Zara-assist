/**
 * Built-in Focus Audio Player using Web Audio API + Media Session API.
 * Demonstrates real, browser-supported playback controls without pretending
 * to control third-party apps like Spotify or Apple Music.
 */
export interface FocusTrack {
  id: string;
  title: string;
  subtitle: string;
  frequency: number;
  filterFreq: number;
  noiseLevel: number;
}

export const FOCUS_TRACKS: FocusTrack[] = [
  {
    id: 'calm-horizon',
    title: 'Calm Horizon',
    subtitle: 'Soft warm drone + gentle breeze',
    frequency: 174,
    filterFreq: 380,
    noiseLevel: 0.08,
  },
  {
    id: 'rain-study',
    title: 'Rain Study',
    subtitle: 'Filtered pink-like noise texture',
    frequency: 136,
    filterFreq: 620,
    noiseLevel: 0.14,
  },
  {
    id: 'clear-focus',
    title: 'Clear Focus',
    subtitle: 'Balanced low harmonic pad',
    frequency: 220,
    filterFreq: 420,
    noiseLevel: 0.04,
  },
];

export class FocusMediaPlayer {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private nodes: AudioNode[] = [];
  private playing = false;
  private trackIndex = 0;

  get isPlaying(): boolean {
    return this.playing;
  }

  get currentTrack(): FocusTrack {
    return FOCUS_TRACKS[this.trackIndex] ?? FOCUS_TRACKS[0]!;
  }

  play(): boolean {
    if (typeof window === 'undefined') return false;
    try {
      this.stopNodes();
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return false;
      if (!this.ctx) {
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }

      const track = this.currentTrack;
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.001, this.ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.18, this.ctx.currentTime + 0.6);
      gain.connect(this.ctx.destination);
      this.masterGain = gain;

      const osc1 = this.ctx.createOscillator();
      osc1.type = 'sine';
      osc1.frequency.value = track.frequency;
      const oscGain = this.ctx.createGain();
      oscGain.gain.value = 0.22;
      osc1.connect(oscGain);
      oscGain.connect(gain);
      osc1.start();

      // Gentle noise buffer
      const bufferSize = this.ctx.sampleRate * 2;
      const noiseBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      let lastOut = 0;
      for (let i = 0; i < bufferSize; i += 1) {
        const white = Math.random() * 2 - 1;
        data[i] = (lastOut + 0.02 * white) / 1.02;
        lastOut = data[i] ?? 0;
        data[i] = lastOut * 2.8;
      }

      const noise = this.ctx.createBufferSource();
      noise.buffer = noiseBuffer;
      noise.loop = true;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = track.filterFreq;

      const noiseGain = this.ctx.createGain();
      noiseGain.gain.value = track.noiseLevel;

      noise.connect(filter);
      filter.connect(noiseGain);
      noiseGain.connect(gain);
      noise.start();

      this.nodes = [osc1, oscGain, noise, filter, noiseGain];
      this.playing = true;
      this.updateMediaSession();
      return true;
    } catch {
      this.playing = false;
      return false;
    }
  }

  pause(): void {
    this.stopNodes();
    this.playing = false;
    this.updateMediaSession();
  }

  next(): FocusTrack {
    this.trackIndex = (this.trackIndex + 1) % FOCUS_TRACKS.length;
    if (this.playing) {
      this.play();
    } else {
      this.updateMediaSession();
    }
    return this.currentTrack;
  }

  bindMediaSession(handlers: { onPlay: () => void; onPause: () => void; onNext: () => void }): void {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    try {
      navigator.mediaSession.setActionHandler('play', handlers.onPlay);
      navigator.mediaSession.setActionHandler('pause', handlers.onPause);
      navigator.mediaSession.setActionHandler('nexttrack', handlers.onNext);
      this.updateMediaSession();
    } catch {
      // Some browsers throw for unsupported actions
    }
  }

  private updateMediaSession(): void {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    try {
      const track = this.currentTrack;
      navigator.mediaSession.metadata = new MediaMetadata({
        title: track.title,
        artist: 'Zara Focus Audio',
        album: track.subtitle,
        artwork: [{ src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' }],
      });
      navigator.mediaSession.playbackState = this.playing ? 'playing' : 'paused';
    } catch {
      // ignore unsupported metadata
    }
  }

  private stopNodes(): void {
    for (const node of this.nodes) {
      try {
        if ('stop' in node && typeof (node as OscillatorNode).stop === 'function') {
          (node as OscillatorNode).stop();
        }
        node.disconnect();
      } catch {
        // ignore already stopped
      }
    }
    if (this.masterGain) {
      try {
        this.masterGain.disconnect();
      } catch {
        // ignore
      }
      this.masterGain = null;
    }
    this.nodes = [];
  }
}
