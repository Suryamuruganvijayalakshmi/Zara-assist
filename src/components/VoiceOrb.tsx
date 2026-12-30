import type { AssistantState } from '../types/assistant';

interface VoiceOrbProps {
  state: AssistantState;
  compact?: boolean;
  label?: string;
}

const DEFAULT_LABELS: Record<AssistantState, string> = {
  idle: 'Ready',
  listening: 'Listening…',
  thinking: 'Thinking…',
  speaking: 'Speaking…',
  error: 'Attention needed',
};

export function VoiceOrb({ state, compact = false, label }: VoiceOrbProps) {
  const caption = label ?? DEFAULT_LABELS[state];
  return (
    <div
      className={`orb-wrap orb-state-${state} ${compact ? 'compact' : ''}`}
      role="status"
      aria-live="polite"
      aria-label={`Zara state: ${caption}`}
    >
      <div className="orb-halo" aria-hidden="true" />
      <div className="orb-ring" aria-hidden="true" />
      <div className="orb-core" aria-hidden="true" />
    </div>
  );
}
