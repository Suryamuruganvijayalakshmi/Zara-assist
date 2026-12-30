import { useEffect, useRef } from 'react';
import { Volume2 } from 'lucide-react';
import type { AssistantAction, AssistantState, ChatMessage } from '../types/assistant';
import { VoiceOrb } from './VoiceOrb';

interface ChatViewProps {
  messages: ChatMessage[];
  assistantState: AssistantState;
  stateLabel: string;
  speechSynthesisSupported: boolean;
  onQuickPrompt: (prompt: string) => void;
  onSpeakMessage: (text: string) => void;
  onConfirmAction: (messageId: string, action: AssistantAction) => void;
  onCancelAction: (messageId: string, action: AssistantAction) => void;
}

const STARTER_PROMPTS = [
  'Daily briefing',
  'Set a 5 minute timer',
  'Calculate 15% of 240',
  'Remind me to stretch at 4 PM',
  'Take a note: buy coffee beans',
  'Play focus audio',
  'Search the web for PWA best practices',
  'What can you do on my device?',
];

const STATUS_BADGE_TEXT: Record<AssistantAction['status'], string> = {
  suggested: 'Suggestion',
  pending_confirmation: 'Needs confirmation',
  confirmed: 'Confirmed',
  cancelled: 'Cancelled',
  unavailable: 'Unavailable',
  failed: 'Failed',
};

export function ChatView({
  messages,
  assistantState,
  stateLabel,
  speechSynthesisSupported,
  onQuickPrompt,
  onSpeakMessage,
  onConfirmAction,
  onCancelAction,
}: ChatViewProps) {
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, assistantState]);

  const formatTime = (iso: string) => {
    try {
      return new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(
        new Date(iso),
      );
    } catch {
      return '';
    }
  };

  return (
    <div className="chat-scroll" role="log" aria-live="polite" aria-label="Conversation history">
      {messages.length === 0 ? (
        <div className="chat-inner">
          <div className="hero-stage">
            <VoiceOrb state={assistantState} label={stateLabel} />
            <span className="orb-caption">{stateLabel}</span>
            <h2>Hi, I’m Zara.</h2>
            <p>
              Ask me a question, speak using push-to-talk, or try a browser-supported command. I’ll
              always ask before external or destructive actions and tell you honestly what I can and
              can’t control.
            </p>
            <div className="prompt-chips">
              {STARTER_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  className="chip-btn"
                  onClick={() => onQuickPrompt(prompt)}
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <div className="chat-inner">
          <div className="live-orb-strip">
            <VoiceOrb state={assistantState} compact label={stateLabel} />
            <div className="live-meta">
              <strong>Zara · {stateLabel}</strong>
              <span>
                {assistantState === 'listening'
                  ? 'Microphone is active. Tap Stop anytime.'
                  : assistantState === 'speaking'
                    ? 'Reading reply aloud. Tap Stop to interrupt.'
                    : assistantState === 'thinking'
                      ? 'Waiting for response…'
                      : 'History stays local in this browser by default.'}
              </span>
            </div>
          </div>

          {messages.map((msg) => (
            <article key={msg.id} className={`msg-row ${msg.role}`}>
              <div className="msg-bubble">{msg.text}</div>

              {msg.actions && msg.actions.length > 0 ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, width: '100%' }}>
                  {msg.actions.map((action) => (
                    <div key={action.id} className="action-card">
                      <div className="action-card-head">
                        <span className="action-card-title">{action.title}</span>
                        <span className={`action-badge ${action.status}`}>
                          {STATUS_BADGE_TEXT[action.status]}
                        </span>
                      </div>
                      <p className="action-card-desc">
                        {action.resultNote ?? action.description}
                      </p>
                      {action.status === 'pending_confirmation' ? (
                        <div className="action-card-buttons">
                          <button
                            type="button"
                            className={`btn btn-sm ${
                              action.type === 'clear_history' ? 'btn-danger' : 'btn-primary'
                            }`}
                            onClick={() => onConfirmAction(msg.id, action)}
                          >
                            Confirm
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => onCancelAction(msg.id, action)}
                          >
                            Cancel
                          </button>
                        </div>
                      ) : null}
                    </div>
                  ))}
                </div>
              ) : null}

              <div className="msg-meta">
                <span>
                  {msg.role === 'user' ? 'You' : msg.role === 'assistant' ? 'Zara' : 'Notice'}
                  {msg.source === 'voice' ? ' (voice)' : ''}
                  {msg.mode === 'local-tools-only' ? ' · local mode' : ''}
                  {msg.provider && msg.mode === 'provider' ? ` · ${msg.provider}` : ''}
                  {' · '}
                  {formatTime(msg.createdAt)}
                </span>
                {msg.role === 'assistant' && speechSynthesisSupported ? (
                  <button
                    type="button"
                    className="speak-inline-btn"
                    onClick={() => onSpeakMessage(msg.text)}
                    aria-label="Read this message aloud"
                  >
                    <Volume2 size={13} />
                    Speak
                  </button>
                ) : null}
              </div>
            </article>
          ))}

          {assistantState === 'thinking' ? (
            <div className="msg-row assistant" aria-label="Zara is thinking">
              <div className="msg-bubble">
                <div className="thinking-dots" aria-hidden="true">
                  <span />
                  <span />
                  <span />
                </div>
              </div>
            </div>
          ) : null}
        </div>
      )}
      <div ref={bottomRef} />
    </div>
  );
}
