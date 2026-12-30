import type { AssistantAction } from '../types/assistant';
import { evaluateMathQuery, formatDuration, parseTimerDurationMs } from './calculator';

export function isSafeHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function normalizeUrl(raw: string): string | null {
  const trimmed = raw.trim().replace(/[.,;!?]+$/, '');
  if (!trimmed) return null;
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) {
    return isSafeHttpUrl(trimmed) ? trimmed : null;
  }
  const withHttps = `https://${trimmed}`;
  if (trimmed.includes('.') && !trimmed.includes(' ') && isSafeHttpUrl(withHttps)) {
    return withHttps;
  }
  return null;
}

export interface LocalCommandMatch {
  reply: string;
  action?: AssistantAction;
}

function makeId(): string {
  return `act_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * Deterministic, honest client-side command parser for browser-supported actions.
 * Returns null if the request should be sent to the server-side AI assistant.
 */
export function matchLocalCommand(input: string, language = 'en-US'): LocalCommandMatch | null {
  const text = input.trim();
  const lower = text.toLowerCase();

  // 1. Daily Briefing (hydrated with real local state inside App.tsx)
  if (/\b(daily briefing|brief me|morning briefing|evening briefing|status report|give me (?:a|my) briefing)\b/.test(lower)) {
    return {
      reply: 'Preparing your live briefing from your local schedule, reminders, notes, and system status.',
      action: {
        id: makeId(),
        type: 'daily_briefing',
        title: 'Daily briefing',
        description: 'Compiled locally from real browser data.',
        status: 'confirmed',
        requiresConfirmation: false,
      },
    };
  }

  // 1b. Live Weather (via server Open-Meteo proxy, zero API key)
  const weatherInMatch = text.match(/\bweather\s+(?:in|for|at)\s+([a-zA-Z\s,.-]{2,60}?)(?:[?.!]*)$/i);
  if (weatherInMatch?.[1]) {
    const city = weatherInMatch[1].trim();
    return {
      reply: `Checking live weather for ${city}…`,
      action: {
        id: makeId(),
        type: 'weather',
        title: `Weather in ${city}`,
        description: 'Live lookup via Open-Meteo (zero API key).',
        status: 'confirmed',
        requiresConfirmation: false,
        payload: { city },
      },
    };
  }
  if (/\b(what('?s| is) the weather|check(?: the)? weather|weather today|current weather|how('?s| is) the weather)\b/.test(lower)) {
    return {
      reply: 'Checking live weather…',
      action: {
        id: makeId(),
        type: 'weather',
        title: 'Live weather',
        description: 'Live lookup via Open-Meteo (uses browser permission or ask “weather in <city>”).',
        status: 'confirmed',
        requiresConfirmation: false,
      },
    };
  }

  // 1c. Browser-free Quick Answer (DuckDuckGo Instant Answer JSON API)
  const quickMatch = text.match(/^(?:quick search|instant answer|quick lookup|quick answer)\s+(?:for\s+)?(.+)$/i);
  if (quickMatch?.[1]) {
    const query = quickMatch[1].trim();
    return {
      reply: `Looking up an instant answer for “${query}”…`,
      action: {
        id: makeId(),
        type: 'quick_answer',
        title: 'Instant web answer',
        description: query,
        status: 'confirmed',
        requiresConfirmation: false,
        payload: { query },
      },
    };
  }

  // 1d. Trace & performance analytics (adapted from Harsh-1600/jarvis `core/traces.py`)
  if (/\b(zara analytics|trace report|analytics report|performance report|system analytics|show metrics)\b/.test(lower)) {
    return {
      reply: 'Reading live server trace metrics…',
      action: {
        id: makeId(),
        type: 'analytics',
        title: 'Zara trace analytics',
        description: 'Success rate, average & P95 latency (no personal data stored).',
        status: 'confirmed',
        requiresConfirmation: false,
      },
    };
  }

  // 1e. Local Memory facts (remember / recall / forget with confirmation)
  const rememberNameMatch = text.match(/^(?:remember (?:that )?)?my name is\s+([a-zA-Z\s'-]{2,40})[.!?]*$/i);
  if (rememberNameMatch?.[1]) {
    const name = rememberNameMatch[1].trim();
    return {
      reply: `Got it — I’ll remember your name is ${name} locally in this browser.`,
      action: {
        id: makeId(),
        type: 'remember_fact',
        title: 'Remembered name',
        description: `Name: ${name}`,
        status: 'confirmed',
        requiresConfirmation: false,
        payload: { factKey: 'name', factValue: name },
      },
    };
  }
  if (/\b(what('?s| is) my name|who am i|do you remember my name)\b/.test(lower)) {
    return {
      reply: 'Checking local memory…',
      action: {
        id: makeId(),
        type: 'recall_memory',
        title: 'Memory recall',
        description: 'Lookup saved facts in local browser storage.',
        status: 'confirmed',
        requiresConfirmation: false,
        payload: { factKey: 'name' },
      },
    };
  }
  const rememberMatch = text.match(/^(?:remember(?: that)?|nyabagam|keep in mind)\s+(.+)$/i);
  if (rememberMatch?.[1]) {
    const value = rememberMatch[1].trim();
    return {
      reply: `Saved to local memory: “${value}”.`,
      action: {
        id: makeId(),
        type: 'remember_fact',
        title: 'Memory saved',
        description: value,
        status: 'confirmed',
        requiresConfirmation: false,
        payload: { factKey: 'fact', factValue: value },
      },
    };
  }
  if (/\b(forget|clear|delete)\b.*\b(memor(?:y|ies)|facts?)\b/.test(lower)) {
    return {
      reply: 'Before I clear your saved local memory facts, please confirm below.',
      action: {
        id: makeId(),
        type: 'forget_memory',
        title: 'Clear local memory',
        description: 'Deletes saved personal facts from this browser.',
        status: 'pending_confirmation',
        requiresConfirmation: true,
      },
    };
  }
  if (/\b(what do you remember|list memories|show memory|show my memories)\b/.test(lower)) {
    return {
      reply: 'Checking local memory…',
      action: {
        id: makeId(),
        type: 'recall_memory',
        title: 'Local memory list',
        description: 'All facts stored locally in this browser.',
        status: 'confirmed',
        requiresConfirmation: false,
      },
    };
  }

  // 1f. Recurring Daily Schedules (adapted from Harsh-1600/jarvis `features/timers.py`)
  if (/\b(cancel|clear|delete)\b.*\bschedules?\b/.test(lower)) {
    return {
      reply: 'Cleared all recurring daily schedules inside Zara.',
      action: {
        id: makeId(),
        type: 'cancel_schedules',
        title: 'Schedules cleared',
        description: 'Removed all recurring daily reminders.',
        status: 'confirmed',
        requiresConfirmation: false,
      },
    };
  }
  if (/\b(list|show|my)\b.*\bschedules?\b/.test(lower)) {
    return {
      reply: 'Checking your recurring daily schedules…',
      action: {
        id: makeId(),
        type: 'list_schedules',
        title: 'Daily schedules',
        description: 'Local recurring reminders triggered while Zara is open.',
        status: 'confirmed',
        requiresConfirmation: false,
      },
    };
  }
  const dailyMatch = text.match(/^daily\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\s+(.+)$/i);
  if (dailyMatch?.[1] && dailyMatch?.[4]) {
    let hour = Number.parseInt(dailyMatch[1], 10);
    const minute = dailyMatch[2] ? Number.parseInt(dailyMatch[2], 10) : 0;
    const meridiem = dailyMatch[3]?.toLowerCase();
    if (meridiem === 'pm' && hour < 12) hour += 12;
    if (meridiem === 'am' && hour === 12) hour = 0;
    if (hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59) {
      const label = dailyMatch[4].trim().replace(/\s*reminder$/i, '');
      const hhmm = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
      return {
        reply: `Scheduled daily reminder “${label}” at ${hhmm} (triggers while Zara is open).`,
        action: {
          id: makeId(),
          type: 'add_schedule',
          title: `Daily schedule (${hhmm})`,
          description: label,
          status: 'confirmed',
          requiresConfirmation: false,
          payload: { hour, minute, label },
        },
      };
    }
  }

  // 2. Current date / time
  if (/\b(what('?s| is) the time|current time|what time is it|tell me the time)\b/.test(lower)) {
    const now = new Date();
    const formatted = new Intl.DateTimeFormat(language, {
      hour: 'numeric',
      minute: '2-digit',
    }).format(now);
    return {
      reply: `It’s currently ${formatted}.`,
      action: {
        id: makeId(),
        type: 'read_time',
        title: 'Current time read',
        description: `Local device clock: ${formatted}`,
        status: 'confirmed',
        requiresConfirmation: false,
      },
    };
  }

  if (/\b(what('?s| is) (the )?date|today'?s date|what day is (it|today))\b/.test(lower)) {
    const now = new Date();
    const formatted = new Intl.DateTimeFormat(language, {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    }).format(now);
    return {
      reply: `Today is ${formatted}.`,
      action: {
        id: makeId(),
        type: 'read_time',
        title: 'Current date read',
        description: `Local device calendar: ${formatted}`,
        status: 'confirmed',
        requiresConfirmation: false,
      },
    };
  }

  // 3. Cancel active timers
  if (/\b(cancel|stop|clear|remove)\b.*\btimers?\b/.test(lower)) {
    return {
      reply: 'I cleared your active timers inside Zara.',
      action: {
        id: makeId(),
        type: 'cancel_timers',
        title: 'Active timers cleared',
        description: 'Stopped all running countdown timers in Zara.',
        status: 'confirmed',
        requiresConfirmation: false,
      },
    };
  }

  // 4. Start a countdown timer
  const timer = parseTimerDurationMs(text);
  if (timer) {
    return {
      reply: `Starting your ${timer.label} (${formatDuration(timer.durationMs)}). I’ll chime when it finishes while this tab is open.`,
      action: {
        id: makeId(),
        type: 'set_timer',
        title: `Timer started (${formatDuration(timer.durationMs)})`,
        description: timer.label,
        status: 'confirmed',
        requiresConfirmation: false,
        payload: { durationMs: timer.durationMs, label: timer.label },
      },
    };
  }

  // 5. Delete / clear chat history (always requires confirmation)
  if (/\b(clear|delete|wipe|erase)\b.*\b(chat|conversation|history|messages)\b/.test(lower)) {
    return {
      reply: 'Before I delete your saved conversation history from this device, please confirm below.',
      action: {
        id: makeId(),
        type: 'clear_history',
        title: 'Delete conversation history',
        description: 'Permanently removes saved chat messages from this browser.',
        status: 'pending_confirmation',
        requiresConfirmation: true,
      },
    };
  }

  // 6. Create reminder
  const reminderMatch = text.match(/^(?:remind me to|add(?: a)? reminder(?: to|:)?|create(?: a)? reminder(?: to|:)?)\s+(.+)$/i);
  if (reminderMatch?.[1]) {
    const body = reminderMatch[1].trim();
    return {
      reply: `I can save that reminder locally inside Zara: “${body}”. Confirm to add it.`,
      action: {
        id: makeId(),
        type: 'create_reminder',
        title: 'Save reminder in Zara',
        description: body,
        status: 'pending_confirmation',
        requiresConfirmation: true,
        payload: { text: body },
      },
    };
  }

  // 7. Create note
  const noteMatch = text.match(/^(?:take a note(?: that|:)?|create(?: a)? note(?: that|:)?|add(?: a)? note(?: that|:)?|note to self[:\s]+)\s*(.+)$/i);
  if (noteMatch?.[1]) {
    const body = noteMatch[1].trim();
    return {
      reply: `Ready to save this note locally inside Zara: “${body}”.`,
      action: {
        id: makeId(),
        type: 'create_note',
        title: 'Save note in Zara',
        description: body,
        status: 'pending_confirmation',
        requiresConfirmation: true,
        payload: { text: body },
      },
    };
  }

  // 8. Open URL (confirmation required)
  const openMatch = text.match(/^(?:open|go to|navigate to|visit)\s+(\S+)$/i);
  if (openMatch?.[1]) {
    const candidate = openMatch[1];
    const safeUrl = normalizeUrl(candidate);
    if (safeUrl) {
      return {
        reply: `I’m ready to open ${safeUrl} in a new tab. Please confirm since this leaves Zara.`,
        action: {
          id: makeId(),
          type: 'open_url',
          title: 'Open external website',
          description: safeUrl,
          status: 'pending_confirmation',
          requiresConfirmation: true,
          payload: { url: safeUrl },
        },
      };
    }
    return {
      reply: `I can’t launch arbitrary apps like “${candidate}” from a web browser. If you meant a website, share a full https:// address — or see Controls for the optional companion app design.`,
      action: {
        id: makeId(),
        type: 'unsupported_os',
        title: 'App launch unavailable in browser',
        description: `Browser security prevents websites from launching “${candidate}”.`,
        status: 'unavailable',
        requiresConfirmation: false,
      },
    };
  }

  // 9. Web search
  const searchMatch = text.match(/^(?:search(?: the web)? for|google|look up|find online)\s+(.+)$/i);
  if (searchMatch?.[1]) {
    const query = searchMatch[1].trim();
    const searchUrl = `https://duckduckgo.com/?q=${encodeURIComponent(query)}`;
    return {
      reply: `I can open a DuckDuckGo search for “${query}” in a new tab. Please confirm first.`,
      action: {
        id: makeId(),
        type: 'web_search',
        title: 'Search the web',
        description: `Query: ${query}`,
        status: 'pending_confirmation',
        requiresConfirmation: true,
        payload: { query, url: searchUrl },
      },
    };
  }

  // 10. Media playback controls (Zara's built-in focus player / Media Session)
  if (/\b(play|start|resume)\b.*\b(music|audio|focus|sound|ambient|player|media)\b/.test(lower)) {
    return {
      reply: 'Starting Zara’s built-in focus ambient audio. Note: browsers cannot control other apps like Spotify or Apple Music.',
      action: {
        id: makeId(),
        type: 'media_play',
        title: 'Start Zara focus audio',
        description: 'Controls Zara’s own media session only.',
        status: 'pending_confirmation',
        requiresConfirmation: false,
      },
    };
  }

  if (/\b(pause|stop)\b.*\b(music|audio|focus|sound|ambient|player|media)\b/.test(lower)) {
    return {
      reply: 'Pausing Zara’s built-in focus audio.',
      action: {
        id: makeId(),
        type: 'media_pause',
        title: 'Pause Zara focus audio',
        description: 'Stops Zara’s own media session.',
        status: 'pending_confirmation',
        requiresConfirmation: false,
      },
    };
  }

  if (/\b(next|skip)\b.*\b(track|sound|ambient|audio|song)\b/.test(lower)) {
    return {
      reply: 'Switching to the next focus soundscape in Zara’s built-in player.',
      action: {
        id: makeId(),
        type: 'media_next',
        title: 'Next focus soundscape',
        description: 'Switches Zara’s own media session track.',
        status: 'pending_confirmation',
        requiresConfirmation: false,
      },
    };
  }

  // 11. Location request
  if (/\b(where am i|my location|current location|get my location|share my location)\b/.test(lower)) {
    return {
      reply: 'I can request your approximate location from the browser just once. It won’t be stored or logged. Please confirm to continue.',
      action: {
        id: makeId(),
        type: 'get_location',
        title: 'Request one-time location',
        description: 'Uses browser Geolocation API; coordinates stay in this session only.',
        status: 'pending_confirmation',
        requiresConfirmation: true,
      },
    };
  }

  // 12. Honest refusal for OS/device controls a browser cannot perform
  if (
    /\b(turn on|turn off|toggle|change|set|adjust)\b.*\b(wifi|wi-fi|bluetooth|brightness|airplane mode|flashlight|do not disturb|volume|wallpaper|system settings?)\b/.test(lower) ||
    /\b(send (a )?(text|sms|whatsapp)|make a (phone )?call|read my files|open file explorer|open finder|shutdown|restart (my )?(laptop|computer|phone))\b/.test(lower)
  ) {
    return {
      reply:
        'A normal web app can’t change system settings, read device files, send SMS/calls, or control other apps. ' +
        'For those features, you would need the optional native companion app with explicit OS permissions and revocable auth — see Controls for details.',
      action: {
        id: makeId(),
        type: 'unsupported_os',
        title: 'Requires optional companion app',
        description: 'Blocked by standard browser & OS security boundaries.',
        status: 'unavailable',
        requiresConfirmation: false,
      },
    };
  }

  // 13. Safe local calculator (handles "calculate 15% of 240", "what is 48 * 12", "20 + 35")
  const mathResult = evaluateMathQuery(text);
  if (mathResult) {
    return {
      reply: `${mathResult.expression} = ${mathResult.formatted}.`,
      action: {
        id: makeId(),
        type: 'calculate',
        title: 'Calculation complete',
        description: `${mathResult.expression} = ${mathResult.formatted}`,
        status: 'confirmed',
        requiresConfirmation: false,
        payload: { expression: mathResult.expression, result: mathResult.formatted },
      },
    };
  }

  return null;
}
