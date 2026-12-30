/**
 * EventBus adapted from Harsh-1600/jarvis (`core/events.py`).
 * Decouples tool execution, AI calls, TTS, and diagnostics.
 * Subscriber errors are isolated so one failing listener never crashes Zara.
 */
export interface ZaraEvent {
  topic: string;
  payload: Record<string, string | number | boolean | null>;
  timestamp: number;
}

export type EventHandler = (event: ZaraEvent) => void;

export class EventBus {
  private readonly listeners = new Map<string, Set<EventHandler>>();
  private readonly history: ZaraEvent[] = [];
  private readonly maxHistory: number;

  constructor(maxHistory = 200) {
    this.maxHistory = maxHistory;
  }

  subscribe(topic: string, handler: EventHandler): () => void {
    const key = topic.trim() || '*';
    let set = this.listeners.get(key);
    if (!set) {
      set = new Set();
      this.listeners.set(key, set);
    }
    set.add(handler);
    return () => {
      set?.delete(handler);
      if (set && set.size === 0) {
        this.listeners.delete(key);
      }
    };
  }

  emit(topic: string, payload: ZaraEvent['payload'] = {}): void {
    const event: ZaraEvent = { topic, payload, timestamp: Date.now() };
    this.history.push(event);
    if (this.history.length > this.maxHistory) {
      this.history.shift();
    }
    const targets = [
      ...(this.listeners.get(topic) ?? []),
      ...(this.listeners.get('*') ?? []),
    ];
    for (const handler of targets) {
      try {
        handler(event);
      } catch {
        // Isolate subscriber failures.
      }
    }
  }

  recent(limit = 20): ZaraEvent[] {
    return this.history.slice(-Math.max(1, limit));
  }
}
