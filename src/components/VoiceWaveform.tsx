interface VoiceWaveformProps {
  mode: 'listening' | 'speaking';
}

export function VoiceWaveform({ mode }: VoiceWaveformProps) {
  return (
    <div className={`voice-wave ${mode}`} aria-hidden="true">
      <span />
      <span />
      <span />
      <span />
      <span />
    </div>
  );
}
